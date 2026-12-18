const { DatabaseSync } = require("node:sqlite");
const T = new DatabaseSync(process.argv[2], { readOnly: true });
const P = new DatabaseSync(process.argv[3]);
const tCols = T.prepare("PRAGMA table_info(dev_plan)").all().map(c=>c.name);
const pCols = P.prepare("PRAGMA table_info(dev_plan)").all().map(c=>c.name);
const cols = tCols.filter(c => c !== "id" && pCols.includes(c));
const key = (r) => String(r.plan_id||"") + "|" + String(r.title||"");
const tRows = T.prepare("SELECT * FROM dev_plan ORDER BY id").all();
const existing = new Set(P.prepare("SELECT * FROM dev_plan").all().map(key));
const sql = "INSERT INTO dev_plan(" + cols.join(",") + ") VALUES(" + cols.map(()=>"?").join(",") + ")";
const st = P.prepare(sql);
const map = {}; let ins = 0, skip = 0;
for (const r of tRows) {
  if (existing.has(key(r))) { skip++; continue; }
  let tries = 0, info;
  for (;;) { try { info = st.run(...cols.map(c => r[c])); break; } catch (e) { if (/locked|busy/i.test(e.message) && ++tries < 12) continue; throw e; } }
  map[r.id] = Number(info.lastInsertRowid); ins++; existing.add(key(r));
}
console.log("dev_plan test=", tRows.length, "inserted=", ins, "skipped=", skip, "prodNow=", P.prepare("SELECT COUNT(*) c FROM dev_plan").get().c);
// ربط الإثباتات: أي إثبات plan_id الخاص به من التيست وغير موجود في برود -> نحوّله إلى الـid الجديد
const prodIds = new Set(P.prepare("SELECT id FROM dev_plan").all().map(r=>r.id));
let relinked = 0;
for (const pr of P.prepare("SELECT id, plan_id FROM dev_plan_proof").all()) {
  if (prodIds.has(pr.plan_id)) continue;
  const nn = map[pr.plan_id];
  if (nn) { P.prepare("UPDATE dev_plan_proof SET plan_id=? WHERE id=?").run(nn, pr.id); relinked++; }
}
console.log("proofs relinked=", relinked);
console.log("orphans now:", P.prepare("SELECT COUNT(*) c FROM dev_plan_proof p WHERE NOT EXISTS (SELECT 1 FROM dev_plan d WHERE d.id=p.plan_id)").get().c);
