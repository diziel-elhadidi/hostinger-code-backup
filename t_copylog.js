const { DatabaseSync } = require("node:sqlite");
const T = new DatabaseSync(process.argv[2], { readOnly: true });
const P = new DatabaseSync(process.argv[3]);
const tab = "dev_plan_log";
const tCols = T.prepare("PRAGMA table_info(" + tab + ")").all().map(c => c.name);
const pCols = P.prepare("PRAGMA table_info(" + tab + ")").all().map(c => c.name);
const cols = tCols.filter(c => c !== "id" && pCols.includes(c));
const key = (r) => cols.map(c => String(r[c] === null ? "" : r[c])).join("\u0001");
const tRows = T.prepare("SELECT * FROM " + tab + " ORDER BY id").all();
const existing = new Set(P.prepare("SELECT * FROM " + tab).all().map(key));
const sql = "INSERT INTO " + tab + "(" + cols.join(",") + ") VALUES(" + cols.map(() => "?").join(",") + ")";
const st = P.prepare(sql);
let ins = 0, skip = 0;
for (const r of tRows) {
  if (existing.has(key(r))) { skip++; continue; }
  let tries = 0;
  for (;;) { try { st.run(...cols.map(c => r[c])); break; } catch (e) { if (/locked|busy/i.test(e.message) && ++tries < 12) continue; throw e; } }
  ins++; existing.add(key(r));
}
console.log(tab, "test=", tRows.length, "inserted=", ins, "skipped=", skip, "prodNow=", P.prepare("SELECT COUNT(*) c FROM " + tab).get().c);
console.log(JSON.stringify(P.prepare("SELECT id,plan_id,action,ver,substr(detail,1,60) d FROM dev_plan_log ORDER BY id").all()).slice(0,600));
