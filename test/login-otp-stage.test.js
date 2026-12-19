// شاشة الدخول لازم تنقل لخطوة الكود لما السيرفر يرد need_email_otp (عيب 2026-12-19)
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let n = 0; const t = (name, fn) => { fn(); n++; };
t('server response branch exists', () => assert.ok(/d\.need_email_otp \|\| d\.need2fa/.test(src)));
t('branch sets stage otp', () => assert.ok(/stage = d\.need2fa \? 'totp' : 'otp';/.test(src)));
t('branch stores pending otp for re-render', () => assert.ok(/window\.__dzOtpPending = \{/.test(src)));
t('stage initialised from pending', () => assert.ok(/let stage = \(window\.__dzOtpPending \? 'otp' : ''\)/.test(src)));
t('code pane shown on otp stage', () => assert.ok(/codePane\.style\.display = \(stage === 'otp'/.test(src)));
t('focus moved to code cell', () => assert.ok(/\.otp-cell|otp-box input/.test(src)));
t('cleared after success', () => assert.ok(/window\.__dzOtpPending = null/.test(src)));
t('server still requires otp (not weakened globally)', () => {
  const s = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  assert.ok(/need_email_otp: true/.test(s));
});
console.log(`login-otp-stage: ${n}/${n} ok`);
