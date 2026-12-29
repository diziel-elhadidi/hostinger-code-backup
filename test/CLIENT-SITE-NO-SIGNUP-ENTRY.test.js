// CLIENT-SITE-NO-SIGNUP-ENTRY — هيدر الموقع العام فيه «افتح حساب» صريح جنب «تسجيل الدخول»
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
ok(/dz-login-btn/.test(APP), "١) زرار تسجيل الدخول موجود", "");
ok(/dz-signup-btn/.test(APP), "٢) زرار التسجيل موجود", "");
const seg = (APP.match(/dz-signup-btn[\s\S]{0,220}/) || [""])[0];
ok(/افتح حساب/.test(seg), "٣) نص الزرار «افتح حساب»", seg.slice(0, 140));
ok(/showSignup\('client'\)/.test(seg) || /showSignup\("client"\)/.test(seg), "٤) بينادي showSignup('client')", "");
ok(/تسجيل الدخول/.test(APP.slice(Math.max(0, APP.indexOf("dz-login-btn") - 200), APP.indexOf("dz-login-btn") + 200)), "٥) «تسجيل الدخول» جنبه", "");
fin("CLIENT-SITE-NO-SIGNUP-ENTRY");
