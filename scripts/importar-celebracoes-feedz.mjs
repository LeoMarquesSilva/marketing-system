// Importa o histórico de Celebrações do Feedz para o mural do ORQESTRAI (hr_celebration_posts).
//
// Entrada: JSON montado na sessão logada do Feedz (admin):
//   {
//     items: [{ ...GET /api/celebracoes?per_page=300 (autor, para quem, HTML, curtidas, data),
//               comments: GET /api/celebracoes/{id}/comentarios?per_page=100 (autor, HTML, data) }],
//     employees: [{ id, name, email }]   ← GET /api/empresa/colaboradores?page=N (só esses três campos)
//   }
//
// Uso:
//   node scripts/importar-celebracoes-feedz.mjs <arquivo.json>              → simulação (não grava nem baixa)
//   node scripts/importar-celebracoes-feedz.mjs <arquivo.json> --tamanho    → só mede as imagens (HEAD, sem baixar)
//   node scripts/importar-celebracoes-feedz.mjs <arquivo.json> --gravar     → baixa as imagens e grava
//
// Regras (decisão 8 de 24/11/2026, docs/feedz/proposta-celebracoes.md):
//   - Upsert por feedz_id: rodar de novo atualiza, não duplica (os comentários são refeitos).
//   - Tudo entra como post do Feedz, sem tipo (não deduzimos se era conquista ou aviso) e sem aviso no sino.
//   - Para quem: a pessoa do Feedz e as marcadas no texto viram "pessoas"; área vira "área"; o resto, "todos".
//   - A primeira imagem vira a foto (Storage "celebracoes", feedz/<id>.webp, 1600 px); o texto perde o HTML.
//   - Curtidas: o Feedz só dá o total (fica em feedz_likes). Comentários entram com autor e data; os de quem
//     não está no cadastro ficam de fora.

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
    }),
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const data = JSON.parse(fs.readFileSync(file, "utf8"));
const BUCKET = "celebracoes";

const normalize = (value) =>
  (value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
/** Horário do Feedz é de Brasília (sem horário de verão desde 2019). */
const fromFeedzStamp = (value) => (value ? new Date(`${String(value).slice(0, 10)}T${String(value).slice(11, 19) || "00:00:00"}-03:00`).toISOString() : null);

/* ------------------------------------------------------------- pessoas */

const [{ data: hrEmployees, error: employeesError }, { data: users, error: usersError }] = await Promise.all([
  db.from("hr_employees").select("id, user_id, full_name, email, department, is_active, is_automation"),
  db.from("users").select("id, email, is_active"),
]);
if (employeesError || usersError) throw employeesError ?? usersError;

const userById = new Map(users.map((user) => [user.id, user]));
const byEmail = new Map();
const byName = new Map();
const byFirstLast = new Map();
for (const employee of hrEmployees) {
  if (employee.is_automation) continue;
  for (const email of [employee.email, userById.get(employee.user_id)?.email]) if (email) byEmail.set(normalize(email), employee);
  byName.set(normalize(employee.full_name), employee);
  const parts = normalize(employee.full_name).split(" ");
  if (parts.length >= 2) byFirstLast.set(`${parts[0]} ${parts.at(-1)}`, employee);
}
const byEmailLocal = new Map();
const localCount = new Map();
for (const [email, employee] of byEmail) {
  const local = email.split("@")[0];
  localCount.set(local, (localCount.get(local) ?? 0) + (byEmailLocal.get(local)?.id === employee.id ? 0 : 1));
  byEmailLocal.set(local, employee);
}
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
  const id = Number(person.id);
  if (id) feedzProfiles.set(id, { name: person.name, email: person.email });
}

const unmatched = new Map();
function employeeFor({ profileId, name }) {
  const feedz = profileId ? feedzProfiles.get(Number(profileId)) : null;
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
  if (!found) {
    const key = feedz?.name ?? name ?? String(profileId);
    unmatched.set(key, (unmatched.get(key) ?? 0) + 1);
  }
  return found;
}
const shortName = (employee) => {
  const parts = (employee?.full_name ?? "").trim().split(/\s+/).filter(Boolean);
  return parts.length > 1 ? `${parts[0]} ${parts.at(-1)}` : (parts[0] ?? "");
};

/* ------------------------------------------------------------- texto */

const ENTITIES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", ordm: "º", ordf: "ª", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", bull: "•" };
const decode = (value) =>
  value
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(parseInt(code, 16)))
    .replace(/&([a-z]+);/gi, (match, name) => ENTITIES[name.toLowerCase()] ?? match);

/** Pessoas marcadas no texto (<span data-celebration-user-id="...">@Fulano</span>). */
function mentionedProfiles(html) {
  return [...String(html ?? "").matchAll(/data-celebration-user-id\s*=\s*"(\d+)"/gi)].map((match) => Number(match[1]));
}

/** HTML do Feedz → texto com a formatação simples do ORQESTRAI; marcações viram o nome da pessoa. */
function htmlToBody(html) {
  if (!html) return "";
  let text = String(html)
    .replace(/\r/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<img[^>]*>/gi, "")
    .replace(/<span[^>]*data-celebration-user-id\s*=\s*"(\d+)"[^>]*>([\s\S]*?)<\/span>/gi, (_, id, label) => {
      const employee = employeeFor({ profileId: Number(id), name: null });
      return employee ? `@${shortName(employee)}` : decode(label.replace(/<[^>]+>/g, "")).trim();
    })
    .replace(/<a[^>]*href\s*=\s*"([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
      const clean = decode(label.replace(/<[^>]+>/g, "")).trim();
      const url = decode(href).trim();
      if (!clean) return /^https?:\/\//i.test(url) ? url : "";
      if (!/^https?:\/\//i.test(url)) return clean;
      return clean !== url ? `[${clean.replace(/[[\]]/g, "")}](${url})` : url;
    })
    .replace(/<\s*(strong|b)(\s[^>]*)?>([\s\S]*?)<\/\s*(strong|b)\s*>/gi, (_, _tag, _attrs, inner) => {
      const clean = inner.replace(/<[^>]+>/g, "").trim();
      return clean ? `**${clean}**` : "";
    })
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "\n- ")
    .replace(/<\/\s*(p|div|li|h[1-6]|tr|blockquote|table)\s*>/gi, "\n")
    .replace(/<\s*(p|div|h[1-6]|tr|blockquote|ul|ol|table|body)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  text = decode(text);
  return text
    .split("\n")
    .map((line) => line.replace(/[ \t ]+/g, " ").trim())
    .join("\n")
    // O "@todos" do Feedz era só o destino do post.
    .replace(/(^|\s)@(todos|todes|todxs)\b/gi, "$1")
    .replace(/\*\*\s*\*\*/g, "")
    .replace(/\n-\s*\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function firstImage(html) {
  const match = /<img[^>]*src\s*=\s*"([^"]+)"/i.exec(html ?? "");
  return match ? decode(match[1]) : null;
}

/* ------------------------------------------------------------- montagem */

const items = (data.items ?? []).filter(Boolean);
const departments = [...new Set(hrEmployees.map((row) => row.department).filter(Boolean))];
const planned = items.map((item) => {
  const author = employeeFor({ profileId: item.profile_from?.id, name: item.profile_from?.name });
  const mentioned = [item.profile_to?.id, ...mentionedProfiles(item.comment)].filter(Boolean);
  const people = [...new Set(mentioned.map((id) => employeeFor({ profileId: id, name: id === item.profile_to?.id ? item.profile_to?.name : null })?.id).filter(Boolean))];
  const departmentName = item.department_to?.name ?? null;
  const department = departmentName ? (departments.find((name) => normalize(name) === normalize(departmentName)) ?? departmentName) : null;
  const audience = department ? "area" : people.length ? "pessoas" : "todos";
  const comments = (Array.isArray(item.comments) ? item.comments : []).map((comment) => {
    const employee = employeeFor({ profileId: comment.profile?.id, name: comment.profile?.name });
    const marks = [...new Set(mentionedProfiles(comment.comment).map((id) => employeeFor({ profileId: id, name: null })?.id).filter(Boolean))];
    return {
      feedz_id: comment.id,
      author_employee_id: employee?.id ?? null,
      user_id: employee?.user_id ?? null,
      body: htmlToBody(comment.comment).slice(0, 2000),
      mentions: marks,
      created_at: fromFeedzStamp(comment.dt_comment),
    };
  });
  return {
    feedz_id: item.id,
    author_employee_id: author?.id ?? null,
    author_user_id: author?.user_id ?? null,
    body: htmlToBody(item.comment).slice(0, 5000),
    image: firstImage(item.comment),
    audience,
    people: audience === "pessoas" ? people : [],
    department: audience === "area" ? department : null,
    publish_at: fromFeedzStamp(item.dt_create),
    feedz_likes: Number(item.total_likes ?? 0),
    // Comentário de quem saiu e não está no cadastro fica de fora (como nos Comunicados).
    comments: comments.filter((comment) => comment.body && comment.author_employee_id),
    comments_total: item.comments_total,
  };
});

const withImage = planned.filter((post) => post.image);
console.log(`Celebrações: ${planned.length} (com imagem: ${withImage.length}; sem texto: ${planned.filter((post) => !post.body).length})`);
console.log(`Para quem: ${["pessoas", "area", "todos"].map((kind) => `${kind} ${planned.filter((post) => post.audience === kind).length}`).join(", ")}`);
console.log(`Comentários: ${planned.reduce((sum, post) => sum + post.comments.length, 0)} (no Feedz: ${planned.reduce((sum, post) => sum + (post.comments_total ?? post.comments.length), 0)})`);
console.log(`Curtidas (total do Feedz): ${planned.reduce((sum, post) => sum + post.feedz_likes, 0)}`);
console.log(`Sem autor casado: ${planned.filter((post) => !post.author_employee_id).length}; sem cadastro: ${[...unmatched.entries()].map(([name, count]) => `${name} (${count})`).join(", ") || "ninguém"}`);
const sample = planned.find((post) => post.body && post.audience === "pessoas");
if (sample) console.log("Exemplo:", JSON.stringify({ ...sample, comments: sample.comments.slice(0, 1) }).slice(0, 600));

if (SIZE_ONLY) {
  let bytes = 0;
  let failed = 0;
  for (let index = 0; index < withImage.length; index += 8) {
    const batch = withImage.slice(index, index + 8);
    const sizes = await Promise.all(
      batch.map(async (post) => {
        try {
          const response = await fetch(post.image, { method: "HEAD" });
          return Number(response.headers.get("content-length") ?? 0);
        } catch {
          failed += 1;
          return 0;
        }
      }),
    );
    bytes += sizes.reduce((sum, size) => sum + size, 0);
  }
  console.log(`Imagens: ${withImage.length}, ${(bytes / 1024 / 1024).toFixed(1)} MB para baixar${failed ? ` (${failed} sem resposta)` : ""}.`);
  process.exit(0);
}

if (!WRITE) {
  console.log("Simulação: nada foi gravado. Use --tamanho para medir as imagens e --gravar para importar.");
  process.exit(0);
}

/* ------------------------------------------------------------- gravação */

async function storeImage(post) {
  const target = `feedz/${post.feedz_id}.webp`;
  const existing = await db.storage.from(BUCKET).list("feedz", { search: `${post.feedz_id}.webp` });
  if (existing.data?.some((entry) => entry.name === `${post.feedz_id}.webp`)) {
    const meta = await db.from("hr_celebration_posts").select("image_width, image_height").eq("feedz_id", post.feedz_id).maybeSingle();
    return { path: target, width: meta.data?.image_width ?? null, height: meta.data?.image_height ?? null };
  }
  const response = await fetch(post.image);
  if (!response.ok) throw new Error(`imagem ${post.feedz_id}: HTTP ${response.status}`);
  const input = Buffer.from(await response.arrayBuffer());
  const { data: output, info } = await sharp(input, { limitInputPixels: false })
    .rotate()
    .resize({ width: 1600, withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer({ resolveWithObject: true });
  const { error } = await db.storage.from(BUCKET).upload(target, output, { contentType: "image/webp", upsert: true });
  if (error) throw error;
  return { path: target, width: info.width, height: info.height };
}

let savedBytes = 0;
let done = 0;
for (const post of planned) {
  let image = { path: null, width: null, height: null };
  if (post.image) {
    try {
      image = await storeImage(post);
    } catch (error) {
      console.error(`Imagem da celebração ${post.feedz_id} falhou:`, error.message ?? error);
    }
  }
  const row = {
    kind: "post",
    topic: null,
    source: "feedz",
    feedz_id: post.feedz_id,
    author_employee_id: post.author_employee_id,
    author_user_id: post.author_user_id,
    body: post.body,
    image_path: image.path,
    image_width: image.width,
    image_height: image.height,
    audience: post.audience,
    people: post.people,
    department: post.department,
    publish_at: post.publish_at,
    created_at: post.publish_at,
    updated_at: post.publish_at,
    feedz_likes: post.feedz_likes,
    notified_at: post.publish_at,
  };
  const { data: saved, error } = await db.from("hr_celebration_posts").upsert(row, { onConflict: "feedz_id" }).select("id").single();
  if (error) throw error;
  await db.from("hr_celebration_post_comments").delete().eq("post_id", saved.id).eq("source", "feedz");
  if (post.comments.length) {
    const { error: commentsError } = await db.from("hr_celebration_post_comments").insert(
      post.comments.map((comment) => ({ ...comment, post_id: saved.id, source: "feedz" })),
    );
    if (commentsError) throw commentsError;
  }
  done += 1;
  if (done % 20 === 0) console.log(`… ${done} de ${planned.length}`);
}
const { data: stored } = await db.storage.from(BUCKET).list("feedz", { limit: 1000 });
savedBytes = (stored ?? []).reduce((sum, entry) => sum + Number(entry.metadata?.size ?? 0), 0);
console.log(`Gravadas ${done} celebrações; imagens guardadas: ${(stored ?? []).length} (${(savedBytes / 1024 / 1024).toFixed(1)} MB).`);
