// 61-patch-plan4.js — يضيف راوت /api/plan4 لسيرفر التيست، دون أي لمس للبرود.
// التشغيل من داخل مجلد nodejs:  node 61-patch-plan4.js
const fs = require('fs');
const path = require('path');

const DIR = __dirname;
const SRV = path.join(DIR, 'server.js');
const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 13);

let src = fs.readFileSync(SRV, 'utf8');

// 1) إن كان الراوت موجودًا بالفعل، اخرج بأمان
if (src.includes("p[0] === 'plan4'")) { console.log('already patched'); process.exit(0); }

// 2) مرساة فريدة: أول سطر بلوك devplan
const ANCHOR = "  if (p[0] === 'devplan') {";
const hits = src.split(ANCHOR).length - 1;
if (hits !== 1) { console.error('ANCHOR COUNT = ' + hits + ' — وقفت'); process.exit(2); }

const BLOCK = `  if (p[0] === 'plan4') {   // المراحل الأربعة (خطة محمد): قراءة للجميع المسجلين، إعادة التوزيع للمدير فقط
    const P4 = require('./plan4');
    if (p[1] === 'overview' && method === 'GET') return send(res, 200, P4.overview());
    if (p[1] === 'reassign' && method === 'POST') {
      const DD4 = require('./devdocs');
      if (!DD4.isMgr(u)) throw forbid('إعادة التوزيع للمدير فقط');
      const rows4 = P4.reassign({});
      D.audit(u.username, 'plan4_reassign', 'devplan', '', { n: rows4.length });
      return send(res, 200, P4.overview());
    }
    throw nf();
  }
`;

fs.copyFileSync(SRV, SRV + '.bak-plan4-' + stamp);
src = src.replace(ANCHOR, BLOCK + ANCHOR);
fs.writeFileSync(SRV, src);

// 3) فحوصات بعد الكتابة
const { execFileSync } = require('child_process');
try { execFileSync(process.execPath, ['--check', SRV], { stdio: 'pipe' }); console.log('node --check: OK'); }
catch (e) { console.error('node --check FAILED — رجّع النسخة: ' + SRV + '.bak-plan4-' + stamp); process.exit(3); }

const after = fs.readFileSync(SRV, 'utf8');
for (const marker of ['tasks/no-login', 'nologin', 'rgba(74,179,203']) {
  const n = after.split(marker).length - 1;
  console.log('marker ' + marker + ' = ' + n);
}
console.log('plan4 route = ' + (after.split("p[0] === 'plan4'").length - 1));
console.log('backup = ' + SRV + '.bak-plan4-' + stamp);
