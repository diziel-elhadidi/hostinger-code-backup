// CLIENT-NEW-ACCOUNT-AUTOSUSPENDED — الحساب الجديد مابيتعلّقش تلقائيًا بعد التسجيل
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
    const phone = "01001115551", pw = "Abc12345";
    const su = await call("POST", "/api/signup", { kind: "client", name: "عميل تعليق", phone, password: pw, client_class: "فرد", accept_terms: true });
    ok(su.status === 200 || su.status === 201, "١) التسجيل نجح", su.status);
    const row = D.withTest(() => D.db.prepare("SELECT active FROM users WHERE username=?").get(phone));
    ok(!!row, "٢) صف المستخدم اتكتب في الداتابيز", JSON.stringify(row));
    ok(row && Number(row.active) === 1, "٣) users.active = ١ بعد التسجيل (مش معلّق)", row && row.active);
    const lg = await call("POST", "/api/login", { username: phone, password: pw, remember: 1 });
    ok(lg.status === 200, "٤) الدخول بيعدي (مفيش «الحساب موقوف»)", lg.status + " " + String(lg.body).slice(0, 100));
    const st = D.withTest(() => D.db.prepare("SELECT status FROM signups WHERE phone=? ORDER BY id DESC").get(phone));
    ok(!st || !/مرفوض/.test(String(st.status)), "٥) طلب التسجيل مش مرفوض", st && st.status);
  } catch (e) { fail++; console.log("FAIL استثناء: " + (e && e.message)); }
  try { server.close(); } catch (e) { }
  fin("CLIENT-NEW-ACCOUNT-AUTOSUSPENDED");
});
