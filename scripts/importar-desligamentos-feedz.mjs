// Importa os desligamentos do Feedz (Gestão de pessoas, decisões de 26/11/2026).
// Fonte: tela Turnover do Feedz (/turnover, histórico de 01/01/2017 a 26/11/2026), copiada em
// docs/feedz/desligamentos-feedz.json: [nome no Feedz, departamento, tipo, motivo, último dia, id do registro].
// Só entram os 16 que casam sem dúvida com um cadastro do ORQESTRAI; os outros 11 ficam de fora
// (sem cadastro aqui ou com nome incompleto no Feedz). Pode rodar de novo: usa o id do Feedz.
//
// Uso: node scripts/importar-desligamentos-feedz.mjs [--aplicar]

import fs from "node:fs";
import { createRequire } from "node:module";

const { createClient } = createRequire(`${process.cwd()}/package.json`)("@supabase/supabase-js");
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
const apply = process.argv.includes("--aplicar");

/** Nome no Feedz → nome completo no cadastro (conferido um a um em 26/11/2026). */
const MATCHES = {
  "Gabriela Consul": "Gabriela Nicolau Olmedo Consul",
  "Jorge Pecht": "Jorge Pecht Souza",
  "Rebeca Novais": "Rebeca Faganelli Novais",
  "Patrícia Antunes": "Patrícia Baldissera da Costa Antunes",
  "Michel Malaquias": "Michel Malaquias",
  "Ariany Bispo": "Ariany Elgenio Bispo",
  "Gustavo Siqueira": "Gustavo Ribeiro de Siqueira",
  "Letícia Miguel": "Leticia Miguel dos Santos",
  "Aline Dourado": "Aline Coltre Rodrigues Dourado",
  "Eduarda França": "Eduarda França Cândido",
  "Emanueli Lourenço": "Emanueli Cristina Lourenço",
  "Jansonn Mendonça": "Jansonn Mendonça Batista",
  "Kimberly Vaz": "Kimberly Gabriela Cordaço Vaz",
  "Maria Ismarsi": "Maria Eduarda Alessi Ismarsi",
  "LUCAS CORAN": "Lucas Coran da Mata",
  "MARIANA FELICIO": "Mariana Carolina Cerino Felicio",
};

const KIND = {
  Voluntário: "pedido_demissao",
  "Involuntário sem justa causa": "dispensa",
  "Comum Acordo": "comum_acordo",
};

const REASON = {
  outro: "Outro",
  salário: "Salário",
  "nova oportunidade": "Nova oportunidade",
  "insatisfação c/ chefia": "Insatisfação com a chefia",
  "baixo desempenho": "Baixo desempenho",
  "abandono de trabalho": "Abandono",
  "trancou a faculdade em razão de problemas financeiros.": "Trancou a faculdade",
};

const rows = JSON.parse(fs.readFileSync("docs/feedz/desligamentos-feedz.json", "utf8"));
const [{ data: employees, error: employeesError }, { data: reasons, error: reasonsError }] = await Promise.all([
  db.from("hr_employees").select("id, full_name, department, position, admission_date, manager_employee_id"),
  db.from("hr_termination_reasons").select("id, name"),
]);
if (employeesError || reasonsError) throw employeesError ?? reasonsError;
const byName = new Map(employees.map((row) => [row.full_name, row]));
const reasonId = new Map(reasons.map((row) => [row.name, row.id]));

const payload = [];
const skipped = [];
for (const [name, , tipo, motivo, lastDay, feedzId] of rows) {
  const fullName = MATCHES[name];
  const employee = fullName ? byName.get(fullName) : null;
  if (!employee) {
    skipped.push(`${name} (${lastDay})`);
    continue;
  }
  const reasonName = REASON[motivo.trim().toLowerCase()] ?? null;
  // Admissão depois do último dia não faz sentido: o tempo de casa fica "Não informado".
  const admission = employee.admission_date && employee.admission_date <= lastDay ? employee.admission_date : null;
  payload.push({
    employee_id: employee.id,
    last_day: lastDay,
    kind: KIND[tipo] ?? null,
    reason_id: reasonName ? reasonId.get(reasonName) ?? null : null,
    department: employee.department,
    position: employee.position,
    manager_employee_id: employee.manager_employee_id,
    admission_date: admission,
    source: "feedz",
    feedz_id: feedzId,
  });
}

console.log(`Casados: ${payload.length} · Fora: ${skipped.length}`);
console.log(`Fora (sem cadastro no ORQESTRAI ou nome incompleto no Feedz): ${skipped.join(", ")}`);
console.log(`Sem tempo de casa (admissão depois da saída): ${payload.filter((row) => !row.admission_date).length}`);
if (!apply) {
  console.log("Simulação. Rode com --aplicar para gravar.");
  process.exit(0);
}

const { error } = await db.from("hr_terminations").upsert(payload, { onConflict: "feedz_id" });
if (error) throw error;
for (const row of payload) {
  const { error: dateError } = await db.from("hr_employees").update({ termination_date: row.last_day }).eq("id", row.employee_id);
  if (dateError) console.error("data no cadastro:", dateError.message);
}
const { count } = await db.from("hr_terminations").select("id", { count: "exact", head: true }).eq("source", "feedz");
console.log(`Gravado. Desligamentos do Feedz no banco: ${count}`);
