// فحص «القسم الفاضي بيتكلم» — بندين 231 (الأقسام) و238 (التسعير).
// الأمر: node test/emptystate.test.cjs [231|238]
// شغال = PASS (فيه فرع للفاضي + نفس نص الكيان العام) · مش شغال = FAIL مع اسم الناقص.
const fs = require("fs");
const path = require("path");
const NOTE = 'لا توجد بيانات بعد — الشاشة تعمل ولا يوجد أي سجل فيها حتى الآن. بمجرد تسجيل أول سجل سيظهر هنا فورًا.';
const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
const dec = fs.readFileSync(path.join(__dirname, "..", "public", "declog.js"), "utf8");
const only = process.argv[2] || "";
const ITEMS = {
  "231": ["الأقسام", [["فرع الفاضي", "if (!d.rows.length) {", dec], ["النص", NOTE, dec]]],
  "238": ["التسعير", [["فرع الفاضي", "if (!cfg.factors.length) {", app], ["النص", NOTE, app]]],
};
let bad = 0;
for (const id of Object.keys(ITEMS)) {
  if (only && only !== id) continue;
  const name = ITEMS[id][0], checks = ITEMS[id][1];
  const missing = checks.filter(function (c) { return !c[2].includes(c[1]); }).map(function (c) { return c[0]; });
  if (missing.length) { bad++; console.log("FAIL " + id + " — " + name + " ناقص: " + missing.join(", ")); }
  else console.log("PASS " + id + " — " + name + " (" + checks.length + "/" + checks.length + ")");
}
process.exit(bad ? 1 : 0);
