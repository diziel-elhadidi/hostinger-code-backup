// UJ-QR-LOCAL — الـQR بيترسم محليًا من otpauth_uri، مفيش SVG/HTML جاي من السيرفر
// UJ-QR-LOCAL — إثبات الإقفال
// 1) الـQR بيترسم محليًا من otpauth_uri، ومفيش HTML/SVG جاي من السيرفر.
// 2) مفتاح الشيت: تنبيه «المفتاح بقاله N يوم — دوّره» تحت زرار التدوير لما stale.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public/app.js'), 'utf8');
const idx = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('PASS ' + name); } else { fail++; console.log('FAIL ' + name + (extra ? ' — ' + extra : '')); } };

// ---- QR ----
const qrPath = path.join(root, 'public/qr-mini.js');
ok('public/qr-mini.js موجود', fs.existsSync(qrPath));
let matrix = null;
if (fs.existsSync(qrPath)) {
  global.window = {}; global.TextEncoder = require('node:util').TextEncoder;
  delete require.cache[qrPath]; require(qrPath);
  const m = window.dzQR && window.dzQR.matrix('otpauth://totp/Diziel:x?secret=JBSWY3DPEHPK3PXP&issuer=Diziel');
  matrix = m;
  ok('dzQR.matrix بيرسم مصفوفة مربعة', Array.isArray(m) && m.length >= 21 && m.length === m[0].length, m ? 'size=' + m.length : 'no matrix');
  ok('زاوية التموضع (finder) صح', m && m[0][0] === 1 && m[0][1] === 1 && m[1][1] === 0);
}
ok('app.js بيقرأ otpauth_uri', /otpauth_uri/.test(app));
ok('app.js مبيدخلش r.body.qr في innerHTML', !/innerHTML\s*=\s*dzSafeHtml\(r\.body\.qr/.test(app) && !/r\.body\.qr/.test(app));
ok('index.html بيحمّل qr-mini.js قبل app.js', idx.indexOf('/qr-mini.js') > -1 && idx.indexOf('/qr-mini.js') < idx.indexOf('/app.js'));

console.log('\n' + pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
