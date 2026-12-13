process.env.DATA_DIR = process.env.HOME + "/domains/test.diziel.app/ops-data";
const D = require("./db");
D.db.prepare("DELETE FROM settings WHERE k=?").run("portal_login_otp");
console.log("otp setting:", JSON.stringify(D.db.prepare("SELECT v FROM settings WHERE k=?").get("portal_login_otp") || null), "getSettings:", JSON.stringify(D.getSettings().portal_login_otp));
