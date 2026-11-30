// Importa um ciclo da Avaliação de Competências do Feedz como histórico (decisão 1 de 24/11/2026:
// os ciclos terminam no Feedz e vêm para o ORQESTRAI depois de fechados).
//
// Fontes (baixadas com o OK do usuário e apagadas depois da importação):
//   - "Todas as respostas da Avaliação" (RelatorioRespostasAvaliacaoDesempenho...xlsx): nota de 1 a 4 e
//     comentário por critério, separados em Autoavaliação, Avaliação do gestor e Calibragem, com a data;
//   - "Participantes e entregas" (.xls): quem entregou o resultado ao participante e quando.
// Do relatório só saem nome, e-mail, gestor, notas, comentários e datas. CPF, ação salarial, estratégia de
// retenção e movimentação prevista NÃO são lidos nem gravados.
//
// Uso: node scripts/importar-avaliacao-feedz.mjs <respostas.xlsx> <entregas.xls> --ciclo=<json> [--aplicar]
//   --ciclo='{"feedz_id":143540,"period_start":"2025-04-01","period_end":"2025-09-30","self_due":"2025-10-24","manager_due":"2025-11-27"}'

import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(`${process.cwd()}/package.json`);
const XLSX = require("xlsx");
const { createClient } = require("@supabase/supabase-js");

const [respostasPath, entregasPath] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const apply = process.argv.includes("--aplicar");
const cycleArg = process.argv.find((arg) => arg.startsWith("--ciclo="));
if (!respostasPath || !entregasPath || !cycleArg) {
  console.error("Uso: node scripts/importar-avaliacao-feedz.mjs <respostas.xlsx> <entregas.xls> --ciclo=<json> [--aplicar]");
  process.exit(1);
}
const cycleInfo = JSON.parse(cycleArg.slice("--ciclo=".length));

const env = Object.fromEntries(
  fs
    .readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .filter((line) => line.includes("=") && !line.startsWith("#"))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index).trim(), line.slice(index + 1).trim().replace(/^"|"$/g, "")];
    })
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

// Escala de 4 conceitos (a mesma do Feedz e do DEFAULT_SCALE do módulo).
const SCALE = [
  { value: 1, label: "Não atende", description: "Não demonstra o comportamento ou demonstra em frequência muito baixa." },
  {
    value: 2,
    label: "Atende parcialmente",
    description: "Demonstra o comportamento em pelo menos 50% do tempo, ou seja, às vezes sim e às vezes não. Ainda não é algo constante, mas acontece.",
  },
  { value: 3, label: "Atende plenamente", description: "Demonstra o comportamento de forma constante, sempre age de acordo com o comportamento esperado." },
  { value: 4, label: "Supera", description: "Supera as expectativas no comportamento. Além de agir de forma constante, é referência e inspira os demais." },
];
const SETTINGS = { manager_sees_self: true, comment_required: true, ai_enabled: true, leadership_criteria: true };

const norm = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
const tokens = (value) => norm(value).replace(/[^a-z ]/g, " ").split(" ").filter(Boolean);

/** "06-10-2025" ou "02/12/2025 18:07" → ISO em São Paulo. */
function brDate(value) {
  const text = String(value ?? "").trim();
  const match = text.match(/^(\d{2})[-/](\d{2})[-/](\d{4})(?:\s+(\d{2}):(\d{2}))?/);
  if (!match) return null;
  const [, day, month, year, hour = "12", minute = "00"] = match;
  return `${year}-${month}-${day}T${hour}:${minute}:00-03:00`;
}

function sheetRows(path) {
  const book = XLSX.readFile(path);
  return XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { header: 1, defval: "" });
}

// ---------------------------------------------------------------- respostas
const respRows = sheetRows(respostasPath);
const cycleName = String(respRows[2]?.[1] ?? "").trim();
const feedzCycleId = Number(respRows[0]?.[1]);
if (feedzCycleId !== Number(cycleInfo.feedz_id)) throw new Error(`O relatório é do ciclo ${feedzCycleId}, não do ${cycleInfo.feedz_id}.`);
const head = respRows[4];
const col = (name) => {
  const index = head.indexOf(name);
  if (index < 0) throw new Error(`Coluna "${name}" não encontrada no relatório de respostas.`);
  return index;
};
const C = {
  nome: col("Nome"),
  email: col("E-mail"),
  gestor: col("Gestor(es) na avaliação"),
  avaliador: col("Avaliador"),
  competencia: col("Competência"),
  tipo: col("Tipo de Avaliação"),
  nota: col("Nota"),
  feedback: col("Feedback"),
  data: col("Data da resposta"),
};
const answers = respRows
  .slice(5)
  .filter((row) => row[C.nome])
  .map((row) => ({
    nome: String(row[C.nome]).trim(),
    email: norm(row[C.email]),
    gestor: String(row[C.gestor]).trim(),
    avaliador: String(row[C.avaliador]).trim(),
    competencia: String(row[C.competencia]).trim(),
    tipo: norm(row[C.tipo]),
    nota: row[C.nota] === "" ? null : Math.round(Number(row[C.nota])),
    feedback: String(row[C.feedback] ?? "").trim() || null,
    data: brDate(row[C.data]),
  }));

// ---------------------------------------------------------------- entregas
const entRows = sheetRows(entregasPath);
const entHead = entRows[4];
const ec = (prefix) => entHead.findIndex((title) => String(title).startsWith(prefix));
const E = { email: ec("E-mail"), paraParticipante: ec("Resultado entregue para o pa"), porQuem: ec("Entregue para o participante") };
const deliveries = new Map();
for (const row of entRows.slice(5)) {
  const email = norm(row[E.email]);
  if (!email) continue;
  const by = String(row[E.porQuem] ?? "");
  deliveries.set(email, { at: brDate(row[E.paraParticipante]), byEmail: norm((by.match(/\(([^)]+)\)/) || [])[1]) });
}

// ---------------------------------------------------------------- cadastro
const [{ data: employees, error: e1 }, { data: users, error: e2 }, { data: library, error: e3 }] = await Promise.all([
  db.from("hr_employees").select("id, full_name, email, user_id, is_automation"),
  db.from("users").select("id, email"),
  db.from("hr_review_criteria").select("id, name, description, civil_value, audience, sort_order"),
]);
if (e1 || e2 || e3) throw e1 ?? e2 ?? e3;
const people = employees.filter((row) => !row.is_automation);
const byEmail = new Map(people.filter((row) => row.email).map((row) => [norm(row.email), row]));
const userByEmail = new Map(users.filter((row) => row.email).map((row) => [norm(row.email), row.id]));

/** Pelo e-mail; senão pelo nome (todas as palavras do Feedz no nome do cadastro, e só uma pessoa). */
function findEmployee(name, email) {
  if (email && byEmail.has(email)) return byEmail.get(email);
  const wanted = tokens(name);
  if (!wanted.length) return null;
  const hits = people.filter((row) => {
    const have = tokens(row.full_name);
    return wanted.every((token) => have.includes(token));
  });
  return hits.length === 1 ? hits[0] : null;
}

const criterionByName = new Map(library.map((row) => [norm(row.name), row]));

// ---------------------------------------------------------------- agrupa por pessoa
const byPerson = new Map();
for (const answer of answers) {
  const key = answer.email || norm(answer.nome);
  const entry = byPerson.get(key) ?? { nome: answer.nome, email: answer.email, gestor: answer.gestor, rows: [] };
  entry.rows.push(answer);
  byPerson.set(key, entry);
}

const missingCriteria = [...new Set(answers.map((answer) => answer.competencia))].filter((name) => !criterionByName.has(norm(name)));
if (missingCriteria.length) throw new Error(`Critérios do Feedz sem par na biblioteca: ${missingCriteria.join(", ")}`);

const plan = [];
const unmatched = [];
for (const entry of byPerson.values()) {
  const employee = findEmployee(entry.nome, entry.email);
  if (!employee) {
    unmatched.push(entry.nome);
    continue;
  }
  const self = entry.rows.filter((row) => row.tipo === "autoavaliacao");
  const boss = entry.rows.filter((row) => row.tipo === "avaliacao do gestor");
  // Com mais de um gestor na avaliação ("A,B"), fica quem de fato avaliou.
  const managers = entry.gestor
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean)
    .map((name) => findEmployee(name, null))
    .filter(Boolean);
  const evaluatorFirst = boss[0]?.avaliador ? findEmployee(boss[0].avaliador, null) : null;
  const manager = managers.find((row) => row.id === evaluatorFirst?.id) ?? (managers.length === 1 ? managers[0] : null);
  const calib = entry.rows.filter((row) => row.tipo === "calibragem");
  const used = new Set(entry.rows.map((row) => norm(row.competencia)));
  const managerScores = new Map(boss.filter((row) => row.nota).map((row) => [norm(row.competencia), row.nota]));
  const calibrated = new Map(calib.filter((row) => row.nota).map((row) => [norm(row.competencia), row]));
  const finalScores = [...managerScores].map(([name, score]) => calibrated.get(name)?.nota ?? score);
  const average = (list) => (list.length ? Math.round((list.reduce((sum, value) => sum + value, 0) / list.length) * 100) / 100 : null);
  const latest = (list) => list.map((row) => row.data).filter(Boolean).sort().at(-1) ?? null;
  const evaluator = boss[0]?.avaliador ? findEmployee(boss[0].avaliador, null) : null;
  const delivery = deliveries.get(entry.email) ?? null;
  plan.push({
    entry,
    employee,
    manager,
    evaluator,
    isLeader: used.has(norm("Gestão de pessoas e desenvolvimento de talentos")) || used.has(norm("Tomada de decisão estratégica orientada a resultados")),
    self,
    boss,
    calib,
    selfAt: self.length ? latest(self) : null,
    managerAt: boss.length ? latest(boss) : null,
    finalScore: average(finalScores),
    originalScore: average([...managerScores.values()]),
    releasedAt: delivery?.at && boss.length ? delivery.at : null,
    releasedBy: delivery?.byEmail ? userByEmail.get(delivery.byEmail) ?? null : null,
  });
}

// ---------------------------------------------------------------- resumo
const withManager = plan.filter((item) => item.boss.length);
console.log(`Ciclo: ${cycleName} (Feedz ${feedzCycleId})`);
console.log(`Pessoas no relatório: ${byPerson.size} · casadas com o cadastro: ${plan.length} · sem cadastro: ${unmatched.length}`);
if (unmatched.length) console.log(`Sem cadastro no ORQESTRAI (ficam de fora): ${unmatched.join(", ")}`);
console.log(`Respostas: ${plan.reduce((sum, item) => sum + item.self.length, 0)} autoavaliação · ${plan.reduce((sum, item) => sum + item.boss.length, 0)} gestor · ${plan.reduce((sum, item) => sum + item.calib.length, 0)} calibragens`);
console.log(`Com avaliação do gestor: ${withManager.length} · resultado entregue: ${plan.filter((item) => item.releasedAt).length} · gestor sem par no cadastro: ${plan.filter((item) => item.entry.gestor && !item.manager).length}`);
const lostManagers = [...new Set(plan.filter((item) => item.entry.gestor && !item.manager).map((item) => item.entry.gestor))];
if (lostManagers.length) console.log(`Gestor da avaliação sem par único no cadastro: ${lostManagers.join(", ")}`);
console.log(`Notas finais (final;original), para conferir com o Feedz: ${withManager.map((item) => `${item.finalScore};${item.originalScore}`).sort().join(" ")}`);
if (!apply) {
  console.log("Simulação. Rode com --aplicar para gravar.");
  process.exit(0);
}

// ---------------------------------------------------------------- grava
const { data: existing } = await db.from("hr_review_cycles").select("id").eq("feedz_id", feedzCycleId).maybeSingle();
let cycleId = existing?.id;
const firstRelease = plan.map((item) => item.releasedAt).filter(Boolean).sort()[0] ?? null;
const cyclePayload = {
  name: cycleName,
  description: `Ciclo do Feedz importado em ${new Date().toLocaleDateString("pt-BR")} como histórico.`,
  period_start: cycleInfo.period_start,
  period_end: cycleInfo.period_end,
  self_due: cycleInfo.self_due,
  manager_due: cycleInfo.manager_due,
  status: "encerrado",
  scale: SCALE,
  settings: SETTINGS,
  opened_at: answers.map((row) => row.data).filter(Boolean).sort()[0] ?? null,
  results_started_at: firstRelease,
  feedz_id: feedzCycleId,
};
if (cycleId) {
  const { error } = await db.from("hr_review_cycles").update(cyclePayload).eq("id", cycleId);
  if (error) throw error;
} else {
  const { data, error } = await db.from("hr_review_cycles").insert(cyclePayload).select("id").single();
  if (error) throw error;
  cycleId = data.id;
}

// Critérios do ciclo: cópia da biblioteca, só os que aparecem nas respostas.
const usedCriteria = [...new Set(answers.map((row) => norm(row.competencia)))].map((name) => criterionByName.get(name));
const { data: currentCriteria } = await db.from("hr_review_cycle_criteria").select("id, criterion_id").eq("cycle_id", cycleId);
const cycleCriterion = new Map((currentCriteria ?? []).map((row) => [row.criterion_id, row.id]));
for (const criterion of usedCriteria) {
  if (cycleCriterion.has(criterion.id)) continue;
  const { data, error } = await db
    .from("hr_review_cycle_criteria")
    .insert({
      cycle_id: cycleId,
      criterion_id: criterion.id,
      name: criterion.name,
      description: criterion.description,
      civil_value: criterion.civil_value,
      audience: criterion.audience,
      sort_order: criterion.sort_order,
    })
    .select("id")
    .single();
  if (error) throw error;
  cycleCriterion.set(criterion.id, data.id);
}
const criterionId = (name) => cycleCriterion.get(criterionByName.get(norm(name)).id);

let saved = 0;
for (const item of plan) {
  const { data: participant, error } = await db
    .from("hr_review_participants")
    .upsert(
      {
        cycle_id: cycleId,
        employee_id: item.employee.id,
        manager_employee_id: item.manager?.id ?? null,
        is_leader: item.isLeader,
        self_submitted_at: item.selfAt,
        manager_submitted_at: item.managerAt,
        manager_submitted_by: item.evaluator?.id ?? null,
        final_score: item.finalScore,
        released_at: item.releasedAt,
        released_by: item.releasedAt ? item.releasedBy : null,
        received_at: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "cycle_id,employee_id" }
    )
    .select("id")
    .single();
  if (error) throw error;

  const rows = [];
  for (const row of item.self) {
    rows.push({ participant_id: participant.id, criterion_id: criterionId(row.competencia), reviewer_type: "auto", reviewer_employee_id: item.employee.id, score: row.nota, comment: row.feedback });
  }
  for (const row of item.boss) {
    const calibration = item.calib.find((entry) => norm(entry.competencia) === norm(row.competencia) && entry.nota);
    rows.push({
      participant_id: participant.id,
      criterion_id: criterionId(row.competencia),
      reviewer_type: "gestor",
      reviewer_employee_id: findEmployee(row.avaliador, null)?.id ?? item.evaluator?.id ?? null,
      score: calibration ? calibration.nota : row.nota,
      comment: row.feedback,
      original_score: calibration ? row.nota : null,
      calibrated_at: calibration ? calibration.data : null,
      calibrated_by: calibration ? findEmployee(calibration.avaliador, null)?.id ?? null : null,
      calibration_note: calibration ? (calibration.feedback ?? "Calibrado no comitê do Feedz.").slice(0, 2000) : null,
    });
  }
  if (rows.length) {
    const { error: answersError } = await db.from("hr_review_answers").upsert(rows, { onConflict: "participant_id,criterion_id,reviewer_type" });
    if (answersError) throw answersError;
  }

  // Histórico da calibragem (refaz a cada importação).
  await db.from("hr_review_calibration_log").delete().eq("participant_id", participant.id);
  const logs = item.calib
    .filter((row) => row.nota)
    .map((row) => ({
      participant_id: participant.id,
      criterion_id: criterionId(row.competencia),
      from_score: item.boss.find((entry) => norm(entry.competencia) === norm(row.competencia))?.nota ?? null,
      to_score: row.nota,
      note: (row.feedback && row.feedback.length >= 3 ? row.feedback : "Calibrado no comitê do Feedz.").slice(0, 2000),
      changed_by_employee: findEmployee(row.avaliador, null)?.id ?? null,
      created_at: row.data ?? new Date().toISOString(),
    }));
  if (logs.length) {
    const { error: logError } = await db.from("hr_review_calibration_log").insert(logs);
    if (logError) throw logError;
  }
  saved += 1;
}
console.log(`Gravado: ciclo ${cycleId} com ${saved} participantes.`);
