// فحص هَب «التقارير» — بند 240 (18 ديسمبر 2026).
// الأمر: node test/reportshub.test.cjs
const fs = require("fs");
const path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log("ok   " + n); } else { fail++; console.log("FAIL " + n); } };
const iT = src.indexOf("function reportTiles(");
const iH = src.indexOf("async function pageReports(");
const iU = src.indexOf("async function pageUsers(", iH);
const tiles = iT < 0 ? "" : src.slice(iT, iH);
const hub = iH < 0 ? "" : src.slice(iH, iU > iH ? iU : iH + 3000);
ok("المدخل في NAV", src.includes("['reports', 'التقارير']"));
const _gRep = (src.match(/\['التقارير والضرايب',\s*\[([^\]]*)\]/) || [])[1];
const _kRep = _gRep ? _gRep.split(',').map(x => x.trim().replace(/^'|'$/g, '')) : [];
ok(_kRep[0] === 'reports', 'المدخل في مجموعة التقارير والضرايب', _kRep.slice(0, 4));
ok("شرط الصلاحية للمفتاح", src.includes("k === 'reports' ? (!!m.user.finance || !!m.user.is_owner || ['admin', 'executive'].includes(m.user.role))"));
ok("التوجيه #/reports", src.includes("else if (k === 'reports') await pageReports(main)"));
ok("دالة الهَب موجودة", hub.length > 300 && hub.includes("التقارير"));
ok("بطاقات القايمة موجودة", tiles.length > 300);
[["trialbal","ميزان المراجعة"],["income","قائمة الدخل"],["balancesheet","المركز المالي"],["cashproj","التوقعات النقدية"],["aging","أعمار المديونيات"],["statement","كشف حساب"],["journal","دفتر اليومية"],["tax","الضرايب"]].forEach(function (p) {
  ok("بطاقة " + p[1], tiles.includes("['" + p[0] + "',"));
});
// بوابة الصلاحية: كل بطاقة لازم تعدي على S.allowed بمفتاحها.
// مسموح بمفتاح مُعاد توجيهه (زي agentfuel → kpi في UJ-RP-12) — المهم إن مفيش بطاقة بتفلت.
const gate = /return all\.filter\(function \(t\) \{ return typeof S\.allowed === 'function' \? S\.allowed\(t\[0\](\s*===\s*'[a-z-]+'\s*\?\s*'[a-z-]+'\s*:\s*t\[0\])?\)/.exec(tiles);
ok("البطاقات بتمر ببوابة الصلاحية", !!gate);
ok("مفيش بطاقة بتفلت من البوابة (مفيش return all بدون فلتر)", !/return all;/.test(tiles));
ok("حالة فاضية بنص", hub.includes("لا توجد تقارير متاحة لحسابك"));
console.log("");
console.log(pass + " عدّوا · " + fail + " فشلوا");
process.exit(fail ? 1 : 0);
