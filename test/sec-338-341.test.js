"use strict";
// بنود 338/339/340/341 — الاختبار على الدوال الحقيقية في sec2fa.js (مش على نص متكرر).
const assert = require("node:assert/strict");
const { DatabaseSync } = require("node:sqlite");
const SEC = require("../sec2fa");
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };

// ---------- 341: TOTP للأدوار الحساسة بس ----------
ok(SEC.isSensitive("admin") === true, "admin حساس");
ok(SEC.isSensitive("accountant") === true, "accountant حساس (فلوس)");
ok(SEC.isSensitive("operations") === true, "operations حساس (بيكتب على كيان مالي)");
ok(SEC.isSensitive("it") === true, "it حساس (بيدير الأمان)");
ok(SEC.isSensitive("driver") === false, "driver مش حساس");
ok(SEC.isSensitive("hr") === false, "hr مش حساس");
const filtered = SEC.onlySensitive(["admin", "executive", "sales", "operations", "accountant", "data", "sales_mgr", "hr"]);
ok(filtered.includes("admin") && filtered.includes("accountant"), "الحساسين فضلوا في قايمة الإجبار");
ok(!filtered.includes("sales_mgr") && !filtered.includes("hr"), "غير الحساسين اتشالوا من الإجبار");
ok(SEC.enforcedNow("hr", { mandatory: false, mode: "now" }) === false, "موظف عادي: مش إجباري");
ok(SEC.enforcedNow("hr", { mandatory: true, mode: "now" }) === false, "حتى لو الإعداد حاول يوسّع، غير الحساس مش إجباري");

// ---------- 338: مفيش مهلة ٧ أيام على الأدوار الحساسة ----------
const future = "2099-01-01";
ok(SEC.graceDaysFor("accountant", 7) === 0, "مهلة الحسابات = صفر");
ok(SEC.graceDaysFor("hr", 7) === 7, "مهلة الموظف العادي زي ما هي");
ok(SEC.enforcedNow("accountant", { mandatory: true, mode: "grace", grace_until: future, today: "2026-12-18" }) === true, "محاسب بمهلة مستقبلية: إجباري برضه");
ok(SEC.enforcedNow("admin", { mode: "deadline", grace_until: future, today: "2026-12-18" }) === true, "أدمن بوضع deadline: إجباري فورًا");
ok(SEC.enforcedNow("accountant", { totp_enabled: 1 }) === false, "اللي مفعّل مصادق مش إجباري عليه");
ok(SEC.enforcedNow("admin", { owner: true }) === false, "حساب المالك مستثنى من القفل (زي السياسة الحالية)");

// ---------- 339: إيميل غير متحقق = وقف ----------
const owners = ["elhadidi"];
ok(SEC.emailGate({ username: "dev.manager", email: "d@x.com", email_verified: 0 }, owners).reason === "email_unverified", "إيميل غير متحقق = وقف");
ok(SEC.emailGate({ username: "dev.manager", email: "d@x.com", email_verified: 1 }, owners).block === false, "إيميل متحقق = يعدي");
ok(SEC.emailGate({ username: "dev.manager", email: "" }, owners).reason === "no_email", "من غير إيميل = مسار إضافة إيميل");
ok(SEC.emailGate({ username: "elhadidi", email: "e@x.com", email_verified: 0 }, owners).block === false, "المالك مستثنى");
ok(SEC.emailGate({ username: "review.staff", email: "r@x.com", email_verified: 0, review_account: 1 }, owners).block === false, "حساب المراجعة مستثنى");

// ---------- 340: مفتاح طوارئ البريد ----------
const now = Date.parse("2026-12-18T01:00:00Z");
ok(SEC.breakglassActive({ otp_breakglass_until: new Date(now + 3600000).toISOString() }, now) === true, "مفتاح شغال جوه المدة");
ok(SEC.breakglassActive({ otp_breakglass_until: new Date(now - 1000).toISOString() }, now) === false, "مفتاح منتهي مش شغال");
ok(SEC.breakglassActive({}, now) === false, "مفيش مفتاح = مقفول");
ok(SEC.setBreakglass(new Date(now + 2 * 3600000).toISOString(), now).ok === true, "ساعتين مقبول");
ok(SEC.setBreakglass(new Date(now + 7 * 3600000).toISOString(), now).ok === false, "٧ ساعات مرفوض");
ok(SEC.setBreakglass(new Date(now - 3600000).toISOString(), now).ok === false, "وقت فات مرفوض");
ok(SEC.setBreakglass("", now).ok === true && SEC.setBreakglass("", now).iso === "", "المسح مقبول");

// ---------- 339 ترحيل: على قاعدة حقيقية (sqlite) ----------
const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, email TEXT, email_verified INTEGER DEFAULT 0)");
db.exec("CREATE TABLE audit (id INTEGER PRIMARY KEY, user TEXT, action TEXT)");
const ins = db.prepare("INSERT INTO users(username,email,email_verified) VALUES(?,?,0)");
ins.run("proved", "p@x.com"); ins.run("never", "n@x.com"); ins.run("noemail", "");
db.prepare("INSERT INTO audit(user,action) VALUES(?,?)").run("proved", "login_otp_sent");
const changed = SEC.verifyLegacyEmails(db);
const rows = db.prepare("SELECT username,email_verified FROM users ORDER BY username").all();
ok(changed === 1, "اتحقق واحد بس (اللي عنده دليل)");
ok(rows.find((r) => r.username === "proved").email_verified === 1, "صاحب الدليل بقى متحقق");
ok(rows.find((r) => r.username === "never").email_verified === 0, "اللي مالوش دليل فضل غير متحقق");
ok(SEC.verifyLegacyEmails(db) === 0, "الترحيل idempotent (تشغيل تاني بيغير صفر)");

console.log("OK SEC-338-341 " + n + " checks");
