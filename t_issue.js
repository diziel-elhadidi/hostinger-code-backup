process.env.DATA_DIR = process.env.HOME + "/domains/test.diziel.app/ops-data";
const D = require("./db"), OTPm = require("./otp");
const u = D.db.prepare("SELECT * FROM users WHERE username=?").get("tmp.shot.client");
D.db.prepare("DELETE FROM login_otp WHERE user_id=?").run(u.id);
console.log("CODE:", OTPm.issue(u), "AT:", new Date().toISOString());
