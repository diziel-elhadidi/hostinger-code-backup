// STALE-BLOCKER-MESSAGE: رسالة التحقق لازم تتمسح أول ما الحقل يتملا (حارس مصدر + عقد السلوك).
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, ok) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n)); };
t('١) فيه مستمع على الحقل يتمسح لما يتملا', /dataset\.miss === '1' && String\(t\.value \|\| ''\)\.trim\(\)/.test(src));
t('٢) علامة الحقل بتتشال معاه', /_mk\) _mk\.remove\(\)/.test(src));
t('٣) الرسالة بتتمسح لما ميفضلش حقل ناقص', /if \(!root\.querySelector\('\[data-miss="1"\]'\)\) \{ try \{ if \(err && err\.textContent\) err\.textContent = '';/.test(src));
t('٤) المستمع بيتسجل مرة واحدة على الجذر', /!root\.__staleWatch/.test(src));
t('٥) بيلقط input و change', /addEventListener\('input', _stale, true\); root\.addEventListener\('change', _stale, true\)/.test(src));
console.log('\nSTALE-BLOCKER-MESSAGE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
