process.env.DATA_DIR = process.env.HOME + "/domains/dashboard.diziel.app/ops-data/app.db".replace(/\/app\.db$/,"");
const D = require("./db");
const u = D.db.prepare("SELECT id,username,role FROM users WHERE id=?").get(201);
console.log("target:", JSON.stringify(u || null));
if (u && /^tmp\.shot\./.test(String(u.username))) {
  try { D.db.prepare("DELETE FROM sessions WHERE user_id=?").run(201); } catch (e) { console.log("sess:", e.message); }
  try { D.db.prepare("DELETE FROM login_otp WHERE user_id=?").run(201); } catch (e) {}
  D.db.prepare("DELETE FROM users WHERE id=?").run(201);
  console.log("deleted:", !D.db.prepare("SELECT id FROM users WHERE id=?").get(201));
} else console.log("skip: not a temp shot user");
