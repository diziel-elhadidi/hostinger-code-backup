const { DatabaseSync } = require("node:sqlite");
const T = new DatabaseSync(process.argv[2], { readOnly: true });
const P = new DatabaseSync(process.argv[3]);
const key = (r) => String(r.plan_id||"") + "|" + String(r.title||"");
const prodByKey = new Map(P.prepare("SELECT id, plan_id, title FROM dev_plan").all().map(r => [key(r), r.id]));
const map = {};
for (const r of T.prepare("SELECT id, plan_id, title FROM dev_plan").all()) { const n = prodByKey.get(key(r)); if (n) map[r.id] = n; }
let fixed = 0, missing = 0;
for (const pr of P.prepare("SELECT id, plan_id FROM dev_plan_proof WHERE id > 13").all()) {
  const n = map[pr.plan_id];
  if (!n) { missing++; continue; }
  if (n !== pr.plan_id) { P.prepare("UPDATE dev_plan_proof SET plan_id=? WHERE id=?").run(n, pr.id); fixed++; }
}
console.log("relinked:", fixed, "unmapped:", missing);
console.log("orphans:", P.prepare("SELECT COUNT(*) c FROM dev_plan_proof p WHERE NOT EXISTS (SELECT 1 FROM dev_plan d WHERE d.id=p.plan_id)").get().c);
console.log("sample:", JSON.stringify(P.prepare("SELECT p.id, p.title, d.title plan_title FROM dev_plan_proof p LEFT JOIN dev_plan d ON d.id=p.plan_id ORDER BY p.id DESC LIMIT 3").all()).slice(0,500));
