process.env.DATA_DIR = process.env.HOME + "/domains/dashboard.diziel.app/ops-data";
const D = require("./db"), T = require("./totp"), crypto = require("node:crypto");
const B = "https://dashboard.diziel.app";
(async () => {
  const uname = "tmp.shot.staff";
  for (const o of D.db.prepare("SELECT id FROM users WHERE username=?").all(uname)) { try { D.db.prepare("DELETE FROM sessions WHERE user_id=?").run(o.id); } catch {} D.db.prepare("DELETE FROM users WHERE id=?").run(o.id); }
  const pw = "Sh!" + crypto.randomBytes(9).toString("base64url");
  const h = D.hashPw(pw), sec = T.newSecret();
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change,review_account,created_at,email,totp_secret,totp_enabled,twofa_grace) VALUES(?,?,?,?,?,1,0,1,?,?,?,1,?)").run(uname,"مؤقت — تصوير شاشات","sales",h.salt,h.hash,D.now(),"tmp.shot.staff@example.com",sec,"2099-01-01").lastInsertRowid);
  const code = T.hotp(sec, T.stepNow());
  const r = await fetch(B + "/api/login", { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "app", "X-App-Area": "staff" }, body: JSON.stringify({ username: uname, password: pw, code }) });
  const ck = (r.headers.getSetCookie ? r.headers.getSetCookie() : []).map(c => c.split(";")[0]).join("; ");
  console.log("LOGIN", r.status, (await r.text()).slice(0,140));
  console.log("COOKIES:", ck.slice(0,80));
  console.log("PW:", pw, "ID:", id, "SECRET:", sec);
  const s = await fetch(B + "/api/meta", { headers: { cookie: ck } });
  console.log("META", s.status, (await s.text()).slice(0,160));
})();
