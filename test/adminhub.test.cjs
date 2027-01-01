"use strict";
/* بند 242 — «الإدارة» على داشبورد الويب (18 ديسمبر 2026، أساس 55d81b3): هَب واحد + مسار #/admin.
   الاختبار بيتأكد من العقد الثابت في public/app.js ومن إن قواعد الصلاحية القديمة ما اتلمستش. */
const fs = require("fs");
const path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
let pass = 0, fail = 0;
const ok = (n, c) => { if (c) { pass++; console.log("ok   " + n); } else { fail++; console.log("FAIL " + n); } };
const iTiles = src.indexOf("function adminHubTiles(");
const iHub = src.indexOf("async function pageAdminHub(");
const iUsers = src.indexOf("async function pageUsers(", iHub);
const tiles = iTiles < 0 ? "" : src.slice(iTiles, iHub);
const hub = iHub < 0 ? "" : src.slice(iHub, iUsers > iHub ? iUsers : iHub + 4000);
ok("المدخل في NAV", src.includes("const NAV = [['admin', 'الإدارة']"));
const _gAdm = (src.match(/\['الإدارة',\s*\[([^\]]*)\]/) || [])[1];
const _kAdm = _gAdm ? _gAdm.split(',').map(x => x.trim().replace(/^'|'$/g, '')) : [];
ok(_kAdm[0] === 'admin' && _kAdm[1] === 'hq', 'المدخل أول مجموعة الإدارة', _kAdm.slice(0, 4));
ok("شرط صلاحية للمفتاح الجديد", src.includes("k === 'admin' ? (!!m.user.is_owner || ['admin', 'executive'].includes(m.user.role))"));
ok("التوجيه #/admin", src.includes("else if (k === 'admin') await pageAdminHub(main)"));
ok("دالة الهَب موجودة", hub.length > 400 && hub.includes("الإدارة"));
ok("بطاقات القايمة موجودة", tiles.length > 400);
[["#/users", "المستخدمين والموظفين"], ["#/itperms", "الأدوار والصلاحيات"], ["#/audit", "سجل التدقيق"], ["#/settings", "الإعدادات"], ["#/examarchive", "أرشيف نتايج الفحص"]].forEach(function (p) {
  ok("بطاقة " + p[1] + " (" + p[0] + ")", tiles.includes("'" + p[0] + "'"));
});
// 2026-12-19 (DEF-01، قرار محمد): بطاقة «متابعة التنبيهات» اتشالت من الهَب — التيست كان لسه بيطلبها
ok("بطاقة متابعة التنبيهات اتشالت من الهَب", !tiles.includes("'#/alertfollow'"));
ok("مفيش مسار الموظفين الملغي", !src.includes("employeesadmin"));
// محدّث 22/12 — القاعدة اتغيّرت بقرار محمد 12:06 (UI-005): my2fa مفتوح لأي مستخدم مسجّل على حسابه هو بس.
ok("my2fa مفتوح لأي مستخدم مسجّل على حسابه (قرار محمد 22/12 12:06، ألغى قفل 462)", src.includes("k === 'my2fa' ? !!(m.user && m.user.id)"));
ok("S.allowed مربوط زي ما هو", src.includes("S.allowed = allowed;"));
ok("بقية قواعد allowed زي ما هي", src.includes("k === 'acctdel' ? ['admin', 'executive'].includes(m.user.role)") && src.includes("k === 'sos' ? (!!m.user.is_owner"));
console.log("");
console.log(pass + " عدّوا · " + fail + " فشلوا");
process.exit(fail ? 1 : 0);
