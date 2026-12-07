process.env.DATA_DIR=process.env.DATA_DIR||'/tmp/dbtest/ops-data';
const D=require('./db'); const OTP=require('./otp');
D.setSetting('twofa_deadline','2026-11-01');
const out=[116,117,118,119,120].map(id=>id+':'+OTP.enforced(id)).join(' ');
console.log('SIMULATED_PAST_DEADLINE enforced ->', out);
D.setSetting('twofa_deadline','2026-12-10');
console.log('copy deadline restored ->', D.getSettings().twofa_deadline, '| real settings require_2fa check next line');
