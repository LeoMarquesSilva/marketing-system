// Importa o histórico de Comunicados do Feedz para o ORQESTRAI (comms_*).
//
// Entrada: JSON montado na sessão logada do Feedz (admin), um item por comunicado:
//   {
//     items: [{
//       list,              → GET /api/comunicados/geral|destaque (assunto, etiquetas, totais de lidos e não lidos, destinatários)
//       message,           → GET /api/comunicados/{id}/visualizar (HTML; abrir por aqui não marca como lido)
//       comments_enabled,
//       general,           → GET /api/comunicados/{id}/detalhes/informacoes-gerais (autor, data de publicação, e-mail, expiração)
//       readers,           → GET /api/comunicados/{id}/detalhes/leitores (quem leu e quando)
//       likes, comments,   → GET /api/comunicados/{id}/comentarios
//     }],
//     employees: [...]     → GET /api/empresa/colaboradores?page=N (id, name, email)
//   }
//
// Uso:
//   node scripts/importar-comunicados-feedz.mjs <arquivo.json>              → simulação (não grava nem baixa)
//   node scripts/importar-comunicados-feedz.mjs <arquivo.json> --tamanho    → só mede as artes (HEAD, sem baixar)
//   node scripts/importar-comunicados-feedz.mjs <arquivo.json> --gravar     → baixa as artes e grava
//
// Regras (decisões de 24/11/2026, docs/feedz/proposta-comunicados.md):
//   - Upsert por feedz_id: rodar de novo atualiza, não duplica (destinatários, curtidas e comentários são refeitos).
//   - Tudo entra como "informativo" e publicado: o histórico não abre janela de leitura obrigatória.
//   - A primeira imagem do texto vira a arte (Storage "comunicados", arte/feedz/<id>.<ext>); o resto vira texto simples.
//   - O link que estava na imagem vira o botão de ação (link do ORQESTRAI vira caminho interno).
//   - Etiquetas: as 17 do Feedz caem na lista enxuta aprovada (5.1).
//   - Público: "só gestores" e "Sócios e Diretoria" quando o Feedz restringiu; o resto é "todos".
//   - Destinatários: quem tem acesso hoje e cabe no público, mais quem leu no Feedz (com a data de leitura).
//   - Números do Feedz (lidos e não lidos) ficam guardados; o relatório mostra os dois.
//   - Nenhum aviso é disparado.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";

const [, , file, flag] = process.argv;
if (!file) {
  console.error("Informe o arquivo JSON exportado do Feedz.");
  process.exit(1);
}
const WRITE = flag === "--gravar";
const SIZE_ONLY = flag === "--tamanho";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(root, ".env"), "utf8")
    .split(/\r?\n/)
    .filter((line) => /^[A-Z0-9_]+=/.test(line))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index), line.slice(index + 1).replace(/^["']|["']$/g, "")];
    })
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const BUCKET = "comunicados";

const normalize = (value) =>
  (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
/** Horário do Feedz é de Brasília (sem horário de verão desde 2019). */
const fromFeedzStamp = (value) => (value ? new Date(`${String(value).slice(0, 10)}T${String(value).slice(11, 19) || "00:00:00"}-03:00`).toISOString() : null);
const profileIdFromPhoto = (url) => {
  const match = /\/profiles\/(\d+)\//.exec(url ?? "");
  return match ? Number(match[1]) : null;
};

/* ------------------------------------------------------------- texto */

const ENTITIES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", ordm: "º", ordf: "ª", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", bull: "•" };
const decode = (value) =>
  value
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);

/** HTML do Feedz → texto com a formatação simples do ORQESTRAI (negrito, listas, links). */
function htmlToBody(html) {
  if (!html) return "";
  let text = String(html)
    .replace(/\r/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<img[^>]*>/gi, "")
    .replace(/<a[^>]*href\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
      const clean = decode(label.replace(/<[^>]+>/g, "")).trim();
      const url = decode(href).trim();
      // Link que só envolvia a imagem vira o botão do comunicado (ver imageLink); sai do texto.
      if (!clean) return "";
      if (!/^https?:\/\//i.test(url)) return clean;
      return clean && clean !== url ? `[${clean.replace(/[[\]]/g, "")}](${url})` : url;
    })
    .replace(/<\s*(strong|b)(\s[^>]*)?>([\s\S]*?)<\/\s*(strong|b)\s*>/gi, (_, _tag, _attrs, inner) => {
      const clean = inner.replace(/<[^>]+>/g, "").trim();
      return clean ? `**${clean}**` : "";
    })
    .replace(/<\/\s*(td|th)\s*>\s*<\s*(td|th)[^>]*>/gi, " | ")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "\n- ")
    .replace(/<\/\s*(p|div|li|h[1-6]|tr|blockquote|table)\s*>/gi, "\n")
    .replace(/<\s*(p|div|h[1-6]|tr|blockquote|ul|ol|table)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  text = decode(text);
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim())
    .join("\n")
    .replace(/\*\*\s*\*\*/g, "")
    .replace(/\n-\s*\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** No Feedz o link ia na imagem: <a href="..."><img></a> vira o botão de ação. */
function imageLink(html) {
  const match = /<a[^>]*href\s*=\s*"([^"]+)"[^>]*>\s*(?:<(?!\/a)[^>]+>\s*)*<img/i.exec(html ?? "");
  if (!match) return null;
  const raw = decode(match[1]).trim();
  const own = /^https?:\/\/(?:www\.)?orqestrai\.com\.br(\/[^\s]*)?$/i.exec(raw);
  const url = own ? (own[1] && own[1] !== "/" ? own[1] : "/") : /^https?:\/\//i.test(raw) ? raw : null;
  if (!url) return null;
  return { url, label: ctaLabelFor(url) };
}

const CTA_LABELS = [
  [/^\/bp-awards/, "Fazer minha indicação"],
  [/^\/festa-10-anos/, "Confirmar minha presença"],
  [/^\/avaliacao/, "Fazer minha autoavaliação"],
  [/\/pesquisas?\//, "Responder a pesquisa"],
  [/^\/dress-code/, "Ver o dress code"],
  [/^\/cafe-com-cultura/, "Ver o Café com Cultura"],
  [/^\/fotos-eventos/, "Ver as fotos"],
  [/^\/minha-ficha/, "Atualizar minha ficha"],
  [/forms\.(office|cloud\.microsoft)|forms\.gle|docs\.google\.com\/forms/i, "Responder o formulário"],
  [/sharepoint\.com|onedrive|drive\.google/i, "Abrir o arquivo"],
];
function ctaLabelFor(url) {
  for (const [pattern, label] of CTA_LABELS) if (pattern.test(url)) return label;
  return url.startsWith("/") ? "Abrir no ORQESTRAI" : "Abrir o link";
}

function firstImage(html) {
  const match = /<img[^>]*src\s*=\s*"([^"]+)"/i.exec(html ?? "");
  return match ? decode(match[1]) : null;
}

/* ------------------------------------------------------------- etiquetas e público */

const TAG_MAP = new Map(
  Object.entries({
    "ciclo de avaliacao de competencias": "Avaliação de Competências",
    "gestao de pessoas": "Pessoas e Cultura",
    "equipe de clima": "Pessoas e Cultura",
    "fotos corporativas": "Pessoas e Cultura",
    "programa legacy - formacao de lideres": "Desenvolvimento e liderança",
    "cafe com cultura": "Café com Cultura",
    confraternizacao: "Eventos e confraternizações",
    "arraia bp 2026": "Eventos e confraternizações",
    "festa 10 anos": "Eventos e confraternizações",
    "feijoada solidaria": "Eventos e confraternizações",
    bpm: "BPM",
    feriados: "Expediente, feriados e recesso",
    "recesso e bonus": "Expediente, feriados e recesso",
    facilities: "Facilities",
    responsum: "Sistemas",
    "socios e diretoria": "Sócios e Diretoria",
    "comercial | financeiro": "Comercial e Financeiro",
  })
);

function audienceOf(receivers) {
  const names = (receivers ?? []).map((item) => normalize(item.name));
  if (names.some((name) => name.includes("socios e diretoria"))) return { audience: { type: "socios" }, label: "Sócios e Diretoria" };
  const manager = names.includes("papel gestor");
  const collaborator = names.includes("papel colaborador");
  if (manager && !collaborator) return { audience: { type: "gestores" }, label: "Gestores" };
  return { audience: { type: "todos" }, label: "Todos" };
}

const LEADER_POSITION = /coordenador|gerente|supervisor|s[oó]cio|gestor|diretor/i;

/* ------------------------------------------------------------- pessoas */

const [{ data: hrEmployees, error: employeesError }, { data: users, error: usersError }] = await Promise.all([
  db.from("hr_employees").select("id, user_id, full_name, email, department, position, is_active, is_automation, manager_employee_id"),
  db.from("users").select("id, email, is_active"),
]);
if (employeesError || usersError) throw employeesError ?? usersError;

const userById = new Map(users.map((user) => [user.id, user]));
const byEmail = new Map();
const byName = new Map();
for (const employee of hrEmployees) {
  if (employee.is_automation) continue;
  for (const email of [employee.email, userById.get(employee.user_id)?.email]) if (email) byEmail.set(normalize(email), employee);
  byName.set(normalize(employee.full_name), employee);
}
const byFirstLast = new Map();
for (const employee of hrEmployees) {
  const parts = normalize(employee.full_name).split(" ");
  if (parts.length >= 2) byFirstLast.set(`${parts[0]} ${parts.at(-1)}`, employee);
}
// Parte antes do @: o Feedz usa @bismarchipires e parte do cadastro ainda está em @bpplaw.
const byEmailLocal = new Map();
const localCount = new Map();
for (const [email, employee] of byEmail) {
  const local = email.split("@")[0];
  localCount.set(local, (localCount.get(local) ?? 0) + (byEmailLocal.get(local)?.id === employee.id ? 0 : 1));
  byEmailLocal.set(local, employee);
}
/** "Samuel Willian" casa com "Samuel Willian Silva" quando só uma pessoa tem todos os nomes. */
function byContainedTokens(name) {
  const tokens = normalize(name).split(" ").filter((token) => token.length > 1);
  if (tokens.length < 2) return null;
  const found = hrEmployees.filter((employee) => {
    if (employee.is_automation) return false;
    const own = new Set(normalize(employee.full_name).split(" "));
    return tokens.every((token) => own.has(token));
  });
  return found.length === 1 ? found[0] : null;
}

const feedzProfiles = new Map();
for (const person of data.employees ?? []) {
  const id = Number(person.id ?? person.id_profile ?? person.profile_id);
  if (id) feedzProfiles.set(id, { name: person.name ?? person.nome, email: person.email ?? person.corporate_email });
}

const unmatched = new Map();
function employeeFor({ profileId, name }) {
  const feedz = profileId ? feedzProfiles.get(profileId) : null;
  const email = feedz?.email ? normalize(feedz.email) : null;
  const fullName = normalize(feedz?.name ?? name);
  const parts = fullName.split(" ");
  const local = email ? email.split("@")[0] : null;
  const found =
    (email && byEmail.get(email)) ||
    (local && localCount.get(local) === 1 ? byEmailLocal.get(local) : null) ||
    byName.get(fullName) ||
    (parts.length >= 2 ? byFirstLast.get(`${parts[0]} ${parts.at(-1)}`) : null) ||
    byContainedTokens(fullName) ||
    null;
  if (!found) unmatched.set(feedz?.name ?? name ?? String(profileId), (unmatched.get(feedz?.name ?? name ?? String(profileId)) ?? 0) + 1);
  return found;
}

const managers = new Set(hrEmployees.filter((row) => row.is_active).map((row) => row.manager_employee_id).filter(Boolean));
const candidates = hrEmployees.filter((row) => row.is_active && !row.is_automation && row.user_id && userById.get(row.user_id)?.is_active !== false);
function recipientsFor(audience) {
  if (audience.type === "gestores") return candidates.filter((row) => managers.has(row.id) || LEADER_POSITION.test(row.position ?? "")).map((row) => row.id);
  if (audience.type === "socios") return candidates.filter((row) => /^s[oó]cio/i.test(row.position ?? "") || normalize(row.department) === "socio").map((row) => row.id);
  return candidates.map((row) => row.id);
}

/* ------------------------------------------------------------- artes */

async function headSize(url) {
  try {
    const response = await fetch(url, { method: "HEAD" });
    return Number(response.headers.get("content-length") ?? 0);
  } catch {
    return 0;
  }
}

const EXT = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" };

/**
 * Baixa a arte (só em memória) e guarda reduzida: largura máxima de 1600 px em WebP.
 * As artes do Feedz vêm em tamanho de impressão (cerca de 2,4 MB cada); GIF fica como veio.
 */
async function storeArt(feedzId, url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`arte ${feedzId}: HTTP ${response.status}`);
  const type = (response.headers.get("content-type") ?? "").split(";")[0].trim();
  if (!EXT[type]) throw new Error(`arte ${feedzId}: tipo ${type} não aceito`);
  const original = Buffer.from(await response.arrayBuffer());
  let buffer = original;
  let contentType = type;
  if (type !== "image/gif") {
    // Algumas artes passam do limite padrão de pixels (arte de impressão enorme).
    buffer = await sharp(original, { limitInputPixels: false }).rotate().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
    contentType = "image/webp";
  }
  const meta = await sharp(buffer, { limitInputPixels: false }).metadata();
  const storagePath = `arte/feedz/${feedzId}.${EXT[contentType]}`;
  const { error } = await db.storage.from(BUCKET).upload(storagePath, buffer, { contentType, upsert: true });
  if (error) throw new Error(`arte ${feedzId}: ${error.message}`);
  return { path: storagePath, width: meta.width ?? null, height: meta.height ?? null, bytes: buffer.length, originalBytes: original.length };
}

/* ------------------------------------------------------------- montagem */

const { data: tags, error: tagsError } = await db.from("comms_tags").select("id, name");
if (tagsError) throw tagsError;
const tagByName = new Map(tags.map((tag) => [tag.name, tag.id]));

const items = data.items ?? [];
if (SIZE_ONLY) {
  const urls = items.map((item) => firstImage(item.message)).filter(Boolean);
  let total = 0;
  for (const url of urls) total += await headSize(url);
  console.log(`${urls.length} artes, ${(total / 1024 / 1024).toFixed(1)} MB no total (medido por HEAD, nada foi baixado).`);
  process.exit(0);
}

// Rodar de novo não baixa outra vez a arte que já está guardada.
const { data: existingRows, error: existingError } = await db
  .from("comms_announcements")
  .select("feedz_id, image_path, image_width, image_height")
  .not("feedz_id", "is", null);
if (existingError) throw existingError;
const existingArt = new Map(existingRows.filter((row) => row.image_path).map((row) => [Number(row.feedz_id), row]));

const summary = { comunicados: 0, botoes: {}, artes: 0, reaproveitadas: 0, bytes: 0, originalBytes: 0, destinatarios: 0, leitores: 0, curtidas: 0, comentarios: 0, porEtiqueta: {}, porPublico: {}, semAutor: 0 };
for (const item of items) {
  const list = item.list;
  const general = item.general ?? {};
  const feedzId = Number(list.id);
  const firstTag = (list.tags ?? [])[0] ?? null;
  const tagName = firstTag ? TAG_MAP.get(normalize(firstTag)) ?? null : null;
  const tagId = tagName ? tagByName.get(tagName) ?? null : null;
  const { audience, label } = audienceOf(list.receiver);
  const author = employeeFor({ profileId: Number(general.profile?.id ?? list.id_owner), name: general.profile?.name });
  if (!author) summary.semAutor += 1;
  const publishedAt = fromFeedzStamp(general.publication_date?.date) ?? fromFeedzStamp(list.created_at?.split("/").reverse().join("-"));
  const expiresAt = fromFeedzStamp(general.expiration_date ?? list.expiration_date);
  const imageUrl = firstImage(item.message);
  const body = htmlToBody(item.message);
  const cta = imageLink(item.message);
  if (cta) summary.botoes[cta.url] = (summary.botoes[cta.url] ?? 0) + 1;

  const readers = [];
  for (const reader of item.readers ?? []) {
    const employee = employeeFor({ profileId: profileIdFromPhoto(reader.profile?.photo), name: reader.profile?.name });
    if (employee) readers.push({ employee, at: fromFeedzStamp(reader.created_at) });
  }
  const likes = [];
  for (const like of item.likes ?? []) {
    const employee = employeeFor({ profileId: Number(like.id), name: like.name });
    if (employee) likes.push(employee);
  }
  const comments = [];
  for (const comment of item.comments ?? []) {
    const employee = employeeFor({ profileId: profileIdFromPhoto(comment.profile?.photo), name: comment.profile?.visible_name ?? comment.profile?.name });
    const text = htmlToBody(comment.message);
    if (text) comments.push({ employee, body: text, at: fromFeedzStamp(comment.created_at) });
  }

  const recipientIds = new Set(recipientsFor(audience));
  for (const reader of readers) recipientIds.add(reader.employee.id);
  if (author) recipientIds.delete(author.id);

  summary.comunicados += 1;
  summary.destinatarios += recipientIds.size;
  summary.leitores += readers.length;
  summary.curtidas += likes.length;
  summary.comentarios += comments.length;
  summary.porEtiqueta[tagName ?? "sem etiqueta"] = (summary.porEtiqueta[tagName ?? "sem etiqueta"] ?? 0) + 1;
  summary.porPublico[label] = (summary.porPublico[label] ?? 0) + 1;
  if (imageUrl) summary.artes += 1;

  if (!WRITE) continue;

  let art = null;
  const stored = existingArt.get(feedzId);
  if (imageUrl && stored) {
    art = { path: stored.image_path, width: stored.image_width, height: stored.image_height };
    summary.reaproveitadas += 1;
  } else if (imageUrl) {
    art = await storeArt(feedzId, imageUrl);
    summary.bytes += art.bytes;
    summary.originalBytes += art.originalBytes;
  }
  const record = {
    subject: String(list.subject ?? general.subject ?? "Comunicado").trim().slice(0, 160),
    body: body.slice(0, 12000),
    tag_id: tagId,
    kind: "informativo",
    image_path: art?.path ?? null,
    image_width: art?.width ?? null,
    image_height: art?.height ?? null,
    audience,
    audience_label: label,
    status: "publicado",
    publish_at: publishedAt,
    published_at: publishedAt,
    expires_at: expiresAt,
    comments_enabled: Boolean(item.comments_enabled),
    email_enabled: Boolean(general.is_send_email),
    cta_label: cta?.label ?? null,
    cta_url: cta?.url ?? null,
    author_user_id: author?.user_id ?? null,
    author_employee_id: author?.id ?? null,
    notified_at: publishedAt,
    source: "feedz",
    feedz_id: feedzId,
    feedz_read_count: Number(list.total_readers ?? 0),
    feedz_unread_count: Number(list.total_sent ?? 0),
    created_at: publishedAt,
    updated_at: new Date().toISOString(),
  };
  const { data: saved, error } = await db.from("comms_announcements").upsert(record, { onConflict: "feedz_id" }).select("id").single();
  if (error) throw new Error(`comunicado ${feedzId}: ${error.message}`);
  const id = saved.id;
  for (const table of ["comms_recipients", "comms_likes", "comms_comments"]) {
    const { error: clearError } = await db.from(table).delete().eq("announcement_id", id);
    if (clearError) throw new Error(`limpar ${table} de ${feedzId}: ${clearError.message}`);
  }
  const readAt = new Map(readers.map((reader) => [reader.employee.id, reader.at]));
  const recipientRows = [...recipientIds].map((employeeId) => ({ announcement_id: id, employee_id: employeeId, seen_at: readAt.get(employeeId) ?? null }));
  if (recipientRows.length) {
    const { error: recipientsError } = await db.from("comms_recipients").insert(recipientRows);
    if (recipientsError) throw new Error(`destinatários de ${feedzId}: ${recipientsError.message}`);
  }
  const likeRows = [...new Map(likes.map((employee) => [employee.id, employee])).values()].map((employee) => ({ announcement_id: id, employee_id: employee.id, created_at: publishedAt }));
  if (likeRows.length) {
    const { error: likesError } = await db.from("comms_likes").insert(likeRows);
    if (likesError) throw new Error(`curtidas de ${feedzId}: ${likesError.message}`);
  }
  const commentRows = comments.map((comment) => ({ announcement_id: id, employee_id: comment.employee?.id ?? null, body: comment.body.slice(0, 2000), created_at: comment.at ?? publishedAt }));
  if (commentRows.length) {
    const { error: commentsError } = await db.from("comms_comments").insert(commentRows);
    if (commentsError) throw new Error(`comentários de ${feedzId}: ${commentsError.message}`);
  }
  process.stdout.write(".");
}

console.log(WRITE ? "\nGravado." : "Simulação (nada foi gravado nem baixado).");
console.log(
  JSON.stringify({ ...summary, mb_guardados: (summary.bytes / 1024 / 1024).toFixed(1), mb_baixados: (summary.originalBytes / 1024 / 1024).toFixed(1) }, null, 2),
);
if (unmatched.size) console.log("Sem cadastro no ORQESTRAI (ficam de fora):", JSON.stringify(Object.fromEntries(unmatched)));
