"use strict";
// ── سبب تعديل التيست (M-268 · ١ يناير ٢٠٢٧ · فرع claude/project-thread-lh1o99 · كوميت aa9aaad3d) ──
//   اتغير إيه: الـregex بقى فيه fleet: true في صلاحيات المالك.
//   ليه: قرار محمد M-162: المالك ياخد «الأسطول» لحظة اعتماده (OWNER-FLEET-ON-APPROVAL).
//   القياس المستقل: onboard.js من release 59a6663d3 ⇒ owner-fleet-on-approval ٦/١.
// قرار محمد ٢٠٢٦-١٢-١٧ (استخراج من فرع prod-perms37-1217): حساب البوابة الجديد بيبدأ بصلاحيات
// { request, offers, accounts } — يطلب نقلة ويشوف طلباته وفلوسه، وأي حاجة تانية مقفولة.
// والمالك الفرد ليه مساره الخاص (accounts + driver_phone + map) ومس الملف ملموسهوش.
const fs = require("node:fs"), path = require("node:path");
const src = fs.readFileSync(path.join(__dirname, "..", "onboard.js"), "utf8");
let f = 0;
const ok = (c, l) => { if (c) console.log("ok   - " + l); else { f++; console.log("FAIL - " + l); } };
ok(/const PORTAL_PERMS = JSON\.stringify\(\{ request: true, offers: true, accounts: true, driver_phone: true, map: true \}\);/.test(src), "صلاحيات الحساب الجديد = {request, offers, accounts}");
ok(!/const PORTAL_PERMS = JSON\.stringify\(\{ accounts: false, driver_phone: true, map: true \}\);/.test(src), "الافتراضي القديم (accounts:false) اتشال");
// ١ يناير ٢٠٢٧ (OWNER-FLEET-ON-APPROVAL · قرار محمد M-162): المالك بياخد «الأسطول» كمان لحظة الاعتماد
ok(/accounts: true, driver_phone: true, map: true, fleet: true \}\) : PORTAL_PERMS/.test(src), "owner individual keeps accounts + driver_phone + map (+ fleet)");
console.log(f ? f + " ✗ — FAIL" : "0 ✗ — ALL OK");
process.exit(f ? 1 : 0);
