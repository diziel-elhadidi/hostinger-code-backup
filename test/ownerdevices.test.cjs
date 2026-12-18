"use strict";
/* بند 350 (نسخة 2026-12-18 على release/20261218 @ 740a042): سجل أجهزة المالك.
   ١) اسم الجهاز يقرا تلميحات العميل — كروم أندرويد بوضع سطح المكتب بيبعت Linux في الـUA.
   ٢) سقف الطلبات المستنية: الأقدم بيتقلّم، والمعتمد ما بيتمسحش.
   ٣) بند 454 ما اتلمسش: طلب الوكيل بيفضل «جهاز الوكيل — متصفح سحابي».
   node test/ownerdevices.test.cjs */
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const mem = new DatabaseSync(":memory:");
mem.exec("CREATE TABLE sessions(token TEXT PRIMARY KEY, user_id INTEGER, expires INTEGER)");
const fakeDb = { db: mem, isTestEnv: () => false, audit: () => {}, now: () => new Date().toISOString() };
const dbPath = require.resolve(path.join(__dirname, "..", "db.js"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb };
const fakeBx = { ownerNames: () => ["elhadidi"] };
const bxPath = require.resolve(path.join(__dirname, "..", "backupx.js"));
require.cache[bxPath] = { id: bxPath, filename: bxPath, loaded: true, exports: fakeBx };
const fakeMail = { config: () => null, EMAIL_RE: /^[^@]+@[^@]+$/, send: async () => {} };
const mailPath = require.resolve(path.join(__dirname, "..", "mail.js"));
require.cache[mailPath] = { id: mailPath, filename: mailPath, loaded: true, exports: fakeMail };
const DV = require("../devices");

let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log("ok   " + n); } else { fail++; console.log("FAIL " + n + (extra ? " → " + extra : "")); } };

const androidDesktop = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
ok("كروم أندرويد بوضع سطح المكتب = أندرويد", DV.label(androidDesktop, false, { platform: "\"Android\"", mobile: "?1" }) === "أندرويد - Chrome", DV.label(androidDesktop, false, { platform: "\"Android\"", mobile: "?1" }));
ok("لينكس حقيقي بدون تلميحات = لينكس", DV.label(androidDesktop) === "لينكس - Chrome", DV.label(androidDesktop));
ok("لينكس سطح مكتب بتلميح Linux = لينكس", DV.label(androidDesktop, false, { platform: "\"Linux\"", mobile: "?0" }) === "لينكس - Chrome");
ok("آيفون بتلميح iOS", DV.label("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)", false, { platform: "\"iOS\"", mobile: "?1" }) === "آيفون/آيباد");
ok("بند 454 سليم: طلب الوكيل = جهاز الوكيل", DV.label(androidDesktop, true, { platform: "\"Android\"" }) === "جهاز الوكيل — متصفح سحابي");
ok("بند 454 سليم: UA وكيل سحابي", DV.label("Mozilla/5.0 HeadlessChrome/120", false) === "جهاز الوكيل — متصفح سحابي");

// سقف الطلبات المستنية: ٩ صفوف معلّقة + صف معتمد، وبعد التقليم يفضل ٥ معلّق والمعتمد زي ما هو
mem.prepare("INSERT INTO registered_devices(user_id,did,label,ua,ip,first_seen,last_seen,status) VALUES(?,?,?,?,?,?,?,?)").run(7, "a".repeat(32), "ويندوز - Chrome", "", "10.0.0.1", 1, 1, "approved");
for (let i = 0; i < 9; i++) {
  mem.prepare("INSERT INTO registered_devices(user_id,did,label,ua,ip,first_seen,last_seen,status) VALUES(?,?,?,?,?,?,?,?)").run(7, String(i).repeat(32), "لينكس - Chrome", "", "10.0.1." + i, 100 + i, 100 + i, "pending");
}
ok("قبل التقليم: ٩ معلّقة", mem.prepare("SELECT COUNT(*) c FROM registered_devices WHERE user_id=7 AND status='pending'").get().c === 9);
const dropped = DV.trimPending(7);
const pend = mem.prepare("SELECT COUNT(*) c FROM registered_devices WHERE user_id=7 AND status='pending'").get().c;
const appr = mem.prepare("SELECT COUNT(*) c FROM registered_devices WHERE user_id=7 AND status='approved'").get().c;
ok("بعد التقليم: " + DV.MAX_PENDING + " معلّقة بس", pend === DV.MAX_PENDING, "pending=" + pend);
ok("المعتمد ما اتمسحش", appr === 1, "approved=" + appr);
ok("الأحدث اتحفظ (did=8)", !!mem.prepare("SELECT 1 FROM registered_devices WHERE user_id=7 AND did=?").get("8".repeat(32)));
ok("الأقدم اتقلّم (did=0)", !mem.prepare("SELECT 1 FROM registered_devices WHERE user_id=7 AND did=?").get("0".repeat(32)));
ok("trimPending بيرجع عدد اللي اتقلّم", dropped === 4, "dropped=" + dropped);

console.log("");
console.log(pass + " عدّوا · " + fail + " فشلوا");
process.exit(fail ? 1 : 0);
