process.env.DATA_DIR = process.env.HOME + "/domains/test.diziel.app/ops-data";
const D = require("./db"), crypto = require("node:crypto");
const B = "https://test.diziel.app";
(async () => {
  const uname = "tmp.shot.client";
  for (const o of D.db.prepare("SELECT id FROM users WHERE username=?").all(uname)) { try { D.db.prepare("DELETE FROM sessions WHERE user_id=?").run(o.id); } catch {} D.db.prepare("DELETE FROM users WHERE id=?").run(o.id); }
  const pw = "Cl!" + crypto.randomBytes(9).toString("base64url");
  const h = D.hashPw(pw);
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,active,must_change,review_account,created_at,email,party,perms) VALUES(?,?,?,?,?,1,0,1,?,?,?,?)").run(uname,"عميل تصوير مؤقت","portal",h.salt,h.hash,D.now(),"tmp.shot.client@example.com","CD-001",JSON.stringify({owner:true,accounts:true,map:true,driver_phone:true,request:true,approve_truck:true,fleet:true,docs:true})).lastInsertRowid);
  const r = await fetch(B + "/api/login", { method: "POST", headers: { "Content-Type": "application/json", "X-Requested-With": "app", "X-App-Area": "client", Cookie: "dzops=" + process.env.DZOPS_TOKEN }, body: JSON.stringify({ username: uname, password: pw }) });
  console.log("LOGIN1", r.status, (await r.text()).slice(0,160));
  const code = D.db.prepare("SELECT * FROM login_otp WHERE user_id=? ORDER BY rowid DESC LIMIT 1").get(id);
  console.log("OTP ROW:", code ? JSON.stringify(Object.keys(code)) : "none");
  console.log("PW:", pw, "ID:", id);
})();
