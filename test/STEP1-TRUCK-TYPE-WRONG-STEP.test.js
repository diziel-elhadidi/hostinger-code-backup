// STEP1-TRUCK-TYPE-WRONG-STEP — خطوة ١ مابقتش تطالب بحقل «نوع الشاحنة» اللي في خطوة ٢
const fs = require("fs"), os = require("os"), path = require("path");
const ROOT = path.join(__dirname, "..");
const DIR = path.join(os.homedir(), ".dz-test-b8-" + Math.random().toString(36).slice(2));
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = "test"; process.env.BOOTFP_STORE = path.join(DIR, "bootfp.json");
try { const ep = require.resolve(path.join(ROOT, "envguard")); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: "DZ_ENVGUARD_TEST_ALLOW", assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, "procsafe")); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, "db.js"));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log("ok " + n); } else { fail++; console.log("FAIL " + n + (x !== undefined ? " — " + x : "")); } };
const fin = (code) => { console.log("\n" + code + ": " + pass + " ok / " + fail + " fail"); if (fail) process.exit(1); process.exit(0); };
const APP = fs.readFileSync(path.join(ROOT, "public", "app.js"), "utf8");
const m = APP.match(/const STEP_WORDS = \{([\s\S]*?)\n  \};/);
ok(!!m, "١) STEP_WORDS موجودة", "");
const block = m ? m[1] : "";
const one = (block.match(/1:\s*\[([^\]]*)\]/) || [])[1] || "";
const two = (block.match(/2:\s*\[([^\]]*)\]/) || [])[1] || "";
ok(one.length > 0, "٢) كلمات خطوة ١ متعرّفة", one.slice(0, 80));
ok(!/نوع الشاحنة|نوع العربية|محلي\/دولي/.test(one), "٣) خطوة ١ مش بتطلب نوع الشاحنة", one);
ok(/نوع الشاحنة/.test(two), "٤) نوع الشاحنة اتنقل لخطوة ٢", two.slice(0, 80));
ok(/stepMissing\s*=/.test(APP), "٥) دالة stepMissing موجودة وبتستخدم STEP_WORDS", "");
fin("STEP1-TRUCK-TYPE-WRONG-STEP");
