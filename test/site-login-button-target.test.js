// CLIENT-PATH-LOGIN-BUTTON (٢٩ ديسمبر ٢٠٢٦): زر «تسجيل الدخول» في صفحات الموقع لازم
// يودّي على دخول العميل الحقيقي على الداشبورد، مش على «/#login» بتاع المستند نفسه.
// (الموقع مستضاف على Hostinger ومفيهوش app.js، فـ«/#login» كان طريق مسدود.)
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const GOOD = 'https://dashboard.diziel.app/#login';

const files = fs.readdirSync(path.join(ROOT, 'public'))
  .filter((f) => f.endsWith('.html'))
  .map((f) => path.join(ROOT, 'public', f))
  .concat([path.join(ROOT, 'scripts', 'build-site-pages.js')]);

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' — ' + extra : '')); } };

const bad = [], good = [];
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8');
  if (/href="\/#login"/.test(s)) bad.push(path.basename(f));
  if (s.includes(GOOD)) good.push(path.basename(f));
}
ok(bad.length === 0, '١) مفيش ولا صفحة فيها href="/#login"', bad.join(', '));
ok(good.length >= 10, '٢) الصفحات بتودّي على ' + GOOD, good.length + ' ملف');
const gen = fs.readFileSync(path.join(ROOT, 'scripts', 'build-site-pages.js'), 'utf8');
ok(gen.includes(GOOD), '٣) المولّد نفسه بيطلّع الرابط الصح (مش هيرجع في البيلد الجاي)');

// الصفحة المولّدة الحقيقية: الزر موجود وبيشاور على الداشبورد
const cargo = fs.readFileSync(path.join(ROOT, 'public', 'cargo.html'), 'utf8');
const btn = (cargo.match(/<a[^>]*class="[^"]*dz-login-btn[^"]*"[^>]*>/) || [''])[0];
ok(btn.includes('dashboard.diziel.app/#login'), '٤) زر تسجيل الدخول في صفحة فعلية بيشاور على دخول العميل', btn.slice(0, 90));
ok(/تسجيل الدخول/.test(cargo), '٥) نص الزر لسه «تسجيل الدخول»');

console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
process.exit(fail ? 1 : 0);
