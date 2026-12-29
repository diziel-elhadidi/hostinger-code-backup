// CLIENT-PW-POLICY-TWO-SOURCES — سياسة كلمة السر مصدر واحد: /api/public من pwpolicy.cfg() زي assert()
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
const PWP = require(path.join(ROOT, "pwpolicy.js"));
const { server } = require(path.join(ROOT, "server.js"));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const _inproc = require("./_inproc")(server);
const call = (m, p, b) => _inproc(m, p, { body: b });
server.listen(0, "127.0.0.1", async () => {
  try {
    D.setSetting("password_policy", JSON.stringify({ partner: 6, staff: 12 }));
    const pub = await call("GET", "/api/public");
    ok(pub.status === 200, "١) /api/public بتفتح", pub.status);
    ok(pub.json && pub.json.pw_min === PWP.minFor("client"), "٢) pw_min === pwpolicy.minFor(client)", pub.json && (pub.json.pw_min + " vs " + PWP.minFor("client")));
    ok(pub.json && pub.json.pw_min_staff === PWP.minFor("staff"), "٣) pw_min_staff === pwpolicy.minFor(staff)", pub.json && (pub.json.pw_min_staff + " vs " + PWP.minFor("staff")));
    ok(pub.json && pub.json.pw_min === 6 && pub.json.pw_min_staff === 12, "٤) القيم من الإعداد ٦/١٢", pub.json && (pub.json.pw_min + "/" + pub.json.pw_min_staff));
    const five = await call("POST", "/api/signup", { kind: "client", name: "عميل خمسة", phone: "01001113341", password: "Abc12", client_class: "فرد", accept_terms: true });
    ok(five.status === 400, "٥) السيرفر بيرفض ٥ حروف (نفس الرقم اللي الشاشة بتقوله)", five.status);
    const six = await call("POST", "/api/signup", { kind: "client", name: "عميل ستة", phone: "01001113342", password: "Abc123", client_class: "فرد", accept_terms: true });
    ok(six.status === 200 || six.status === 201, "٦) بيقبل ٦ حروف", six.status);
  } catch (e) { fail++; console.log("FAIL استثناء: " + (e && e.message)); }
  try { server.close(); } catch (e) { }
  fin("CLIENT-PW-POLICY-TWO-SOURCES");
});
