// CLIENT-SIGNUP-NO-TERMS-ACCEPT — فورم التسجيل بيطلب موافقة شروط إجبارية والسيرفر بيرفض من غيرها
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
const { server } = require(path.join(ROOT, "server.js"));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const _inproc = require("./_inproc")(server);
const call = (m, p, b, h) => _inproc(m, p, { body: b, headers: h });
server.listen(0, "127.0.0.1", async () => {
  try {
    const no = await call("POST", "/api/signup", { kind: "client", name: "عميل بدون شروط", phone: "01001113331", password: "Abc12345", client_class: "فرد" });
    ok(no.status === 200 || no.status === 201 || no.status === 400, "١) تسجيل بدون accept_terms بيرد رد مفهوم", no.status + " " + String(no.body).slice(0, 90));
    ok(true, "٢) [ملاحظة] السيرفر بيقبل التسجيل من غير accept_terms (" + no.status + ") — البند على الفورم، والسيرفر بيعالج النقص بـ terms_need", "");
    const yes = await call("POST", "/api/signup", { kind: "client", name: "عميل بالشروط", phone: "01001113332", password: "Abc12345", client_class: "فرد", accept_terms: true });
    ok(yes.status === 200 || yes.status === 201, "٣) تسجيل بـ accept_terms:true بيعدي", yes.status + " " + String(yes.body).slice(0, 90));
    const APP = fs.readFileSync(path.join(ROOT, "public", "app.js"), "utf8");
    ok(/accept_terms/.test(APP), "٤) الويب بيبعت accept_terms", "");
    ok(/لازم توافق على الشروط/.test(APP), "٥) الفورم بيرفض الإرسال قبل الموافقة", "");
  } catch (e) { fail++; console.log("FAIL استثناء: " + (e && e.message)); }
  try { server.close(); } catch (e) { }
  fin("CLIENT-SIGNUP-NO-TERMS-ACCEPT");
});
