const { DatabaseSync } = require("node:sqlite");
const T = new DatabaseSync(process.argv[2], { readOnly: true });
const P = new DatabaseSync(process.argv[3]);
const key = (r) => [r.plan_id, r.item_ref || "", r.title || ""].join("|");
function copyTable(tab) {
  const tCols = T.prepare("PRAGMA table_info(" + tab + ")").all().map(c => c.name);
  const pCols = P.prepare("PRAGMA table_info(" + tab + ")").all().map(c => c.name);
  const cols = tCols.filter(c => c !== "id" && pCols.includes(c));
  const tRows = T.prepare("SELECT * FROM " + tab + " ORDER BY id").all();
  const existing = new Set(P.prepare("SELECT * FROM " + tab).all().map(key));
  let ins = 0, skip = 0;
  const sql = "INSERT INTO " + tab + "(" + cols.join(",") + ") VALUES(" + cols.map(() => "?").join(",") + ")";
  const st = P.prepare(sql);
  for (const r of tRows) {
    if (existing.has(key(r))) { skip++; continue; }
    let tries = 0;
    for (;;) { try { st.run(...cols.map(c => r[c])); break; } catch (e) { if (/locked|busy/i.test(e.message) && ++tries < 12) { continue; } throw e; } }
    ins++; existing.add(key(r));
  }
  console.log(tab, "test=", tRows.length, "inserted=", ins, "skipped(existing)=", skip, "prodNow=", P.prepare("SELECT COUNT(*) c FROM " + tab).get().c);
}
console.log("BEFORE prod proof:", P.prepare("SELECT COUNT(*) c FROM dev_plan_proof").get().c, "log:", P.prepare("SELECT COUNT(*) c FROM dev_plan_log").get().c);
copyTable("dev_plan_proof");
copyTable("dev_plan_log");
console.log("AFTER  prod proof:", P.prepare("SELECT COUNT(*) c FROM dev_plan_proof").get().c, "log:", P.prepare("SELECT COUNT(*) c FROM dev_plan_log").get().c);
console.log("SAMPLE:", JSON.stringify(P.prepare("SELECT id,plan_id,item_ref,kind,title FROM dev_plan_proof ORDER BY id DESC LIMIT 3").all()).slice(0,400));
