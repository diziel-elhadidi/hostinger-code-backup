'use strict';
// FND-04 — صفحات الشروط والخصوصية: مفيش __ADDR__ في الرد، والعنوان بيتحط من الإعدادات.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('ok FND-04: ' + l); } else { fail++; console.log('x FND-04: ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
const PAGES = ['terms.html', 'privacy.html', 'account-deletion.html'];
const iA = SRV.indexOf('const addrFill = (htm) =>');
ok('دالة addrFill موجودة في server.js', iA > 0);
const src = iA > 0 ? SRV.slice(iA, SRV.indexOf('\n', iA)) : '';
const mk = (settings) => (iA > 0 ? new Function('D', 'require', src + '\nreturn addrFill;')({ getSettings: () => settings }, (m) => require(path.join(ROOT, m))) : (h) => h);
for (const pg of PAGES) {
  const f = path.join(ROOT, 'templates', 'legal', pg);
  if (!fs.existsSync(f)) { ok(pg + ': الملف موجود', false); continue; }
  const htm = fs.readFileSync(f, 'utf8');
  const withAddr = mk({ company_address: '٦٦ شارع جامعة الدول العربية، المهندسين' })(htm);
  ok(pg + ': عنوان موجود → مفيش __ADDR__', !withAddr.includes('__ADDR__'));
  ok(pg + ': العنوان نفسه ظهر', withAddr.includes('جامعة الدول') || !htm.includes('__ADDR__'));
  const empty = mk({ company_address: '' })(htm);
  ok(pg + ': عنوان فاضي → مفيش __ADDR__', !empty.includes('__ADDR__'));
}
ok('/terms بيمر على addrFill', /pth === '\/terms'[\s\S]{0,600}addrFill\(/.test(SRV));
ok('/privacy بيمر على addrFill', /privacy[\s\S]{0,600}addrFill\(/.test(SRV));
console.log('g3a-FND-04: ' + pass + ' pass, ' + fail + ' fail');
process.exit(fail ? 1 : 0);
