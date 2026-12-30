"use strict";
// 2026-12-30: التنبيهات اللي كانت بتضيع — procsafe ما بتصدّرش alert، والنداءات الأربعة بقت note.
const fs = require("node:fs"), path = require("node:path");
const DIR = "/tmp/ps-test-1230";
fs.mkdirSync(DIR, { recursive: true });
try { fs.unlinkSync(path.join(DIR, "api-errors.log")); } catch (e) {}
process.env.DATA_DIR = DIR;
const P = require("../procsafe");
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) pass++; else fails.push(n + (x !== undefined ? " :: " + JSON.stringify(x) : "")); };

ok("note موجودة كدالة", typeof P.note === "function");
ok("alert مش موجودة (عشان مايبقاش فيه نداء ميت)", typeof P.alert === "undefined");
const ret = P.note("test_kind", new Error("boom-1230"), { where: "test" });
ok("note بترجع سطر", typeof ret === "string" && ret.length > 10, ret);
const log = path.join(DIR, "api-errors.log");
ok("الملف اتكتب", fs.existsSync(log));
const lines = fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim().split("\n").filter(Boolean) : [];
ok("فيه سطر واحد على الأقل", lines.length >= 1, lines.length);
const last = lines.length ? JSON.parse(lines[lines.length - 1]) : {};
ok("السطر فيه النوع", last.kind === "test_kind", last.kind);
ok("السطر فيه الرسالة", String(last.message || "").includes("boom-1230"), last.message);
ok("السطر فيه extra", last.where === "test", last.where);

// صفر نداء ميت في الشجرة كلها
const files = fs.readdirSync(path.join(__dirname, "..")).filter(f => f.endsWith(".js"));
let dead = [];
for (const f of files) { const s = fs.readFileSync(path.join(__dirname, "..", f), "utf8"); if (/require\(.\.\/procsafe.\)\.alert\(/.test(s)) dead.push(f); }
ok("مفيش أي نداء procsafe.alert في الشجرة", dead.length === 0, dead);
const portal = fs.readFileSync(path.join(__dirname, "..", "portal.js"), "utf8");
ok("portal.js بينادي note", (portal.match(/require\(.\.\/procsafe.\)\.note\(/g) || []).length >= 3);
const dq = fs.readFileSync(path.join(__dirname, "..", "dqtrig.js"), "utf8");
ok("dqtrig.js بينادي note", /require\(.\.\/procsafe.\)\.note\(/.test(dq));

console.log("PROCSAFE-NOTE-1230 — " + pass + " ناجح، " + fails.length + " فاشل");
if (fails.length) { fails.forEach(f => console.log("  ✗ " + f)); process.exit(1); }
