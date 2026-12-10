process.env.DATA_DIR = process.env.HOME + "/domains/test.diziel.app/ops-data";
const D = require("./db"), OTPm = require("./otp");
const B = "https://test.diziel.app";
(async () => {
  const u = D.db.prepare("SELECT * FROM users WHERE username=?").get("tmp.shot.client");
  D.db.prepare("DELETE FROM login_otp WHERE user_id=?").run(u.id);
  const code = OTPm.issue(u);
  console.log("CODE:", code);
  const r = await fetch(B + "/api/login", { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "app", "X-App-Area": "client", Cookie: "dzops=" + process.env.DZOPS_TOKEN }, body: JSON.stringify({ username: "tmp.shot.client", password: process.argv[2], otp: code, remember: true }) });
  console.log("LOGIN2", r.status, (await r.text()).slice(0,140));
})();
