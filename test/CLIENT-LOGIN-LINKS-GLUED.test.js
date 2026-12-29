// CLIENT-LOGIN-LINKS-GLUED — روابط شاشة الدخول («إنشاء حساب») مش ملزوقة في كلمة واحدة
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
const i = APP.indexOf("إنشاء حساب");
ok(i > 0, "١) نص «إنشاء حساب» موجود", "");
ok(/<a[^>]*>[^<]*من غير حساب<\/a>\s*<a/.test(APP) === false, "٢) مفيش لزق مباشر بين لينكين من غير مسافة", "");
ok(/h\('button'[^)]*إنشاء حساب/.test(APP) || /إنشاء حساب جديد/.test(APP), "٣) «إنشاء حساب» عنصر مستقل (زرار/لينك)", "");
fin("CLIENT-LOGIN-LINKS-GLUED");
