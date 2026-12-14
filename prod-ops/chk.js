process.env.DATA_DIR = process.env.HOME + "/domains/test.diziel.app/ops-data";
const D = require("./db");
const S = D.getSettings();
console.log("portal_login_otp:", S.portal_login_otp, "| staff_login_otp:", S.staff_login_otp, "| require_2fa:", S.require_2fa);
