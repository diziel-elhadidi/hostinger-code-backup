// SITE-LOGIN-SIGNUP-BUTTONS-FIXED — أزرار الدخول/التسجيل بتشاور على index.html#login / #signup مش المسار الميت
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
const html = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name === "node_modules" || e.name === ".git") continue; const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.html?$/i.test(e.name)) html.push(p); } })(ROOT);
ok(html.length > 0, "١) في صفحات HTML في الريبو", html.length);
let dead = 0, fixed = 0;
for (const f of html) { const t = fs.readFileSync(f, "utf8"); if (/dashboard\.diziel\.app\/#(login|signup)/.test(t)) dead++; if (/index\.html#(login|signup)/.test(t)) fixed++; }
ok(dead === 0, "٢) صفر صفحات بتشاور على المسار الميت", dead);
ok(fixed > 0, "٣) صفحات بتشاور على index.html#login|#signup", fixed);
fin("SITE-LOGIN-SIGNUP-BUTTONS-FIXED");
