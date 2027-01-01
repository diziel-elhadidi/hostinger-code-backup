// APPOINTMENT-TIME-SHIFTED (١ يناير ٢٠٢٧): المعالج بيكتب «2028-09-20 09:00» والطلب كان بيعرض «20/09/2028 12:00»
//   (+٣ ساعات). السبب: fmtCairo كانت بتقرا الطابع بلا منطقة كأنه UTC وتعيد تنسيقه بتوقيت القاهرة.
//   الاختبار بيستخرج الدالة من المصدر ويشغّلها — سلوك، مش grep.
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const m = src.match(/const fmtCairo = \(v\) => \{[\s\S]*?؛?[\s\S]*?format\(d\)\.replace\(',', ''\); \};/);
let pass = 0, fail = 0;
const t = (n, c) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n); } };
if (!m) { console.log('✗ ٠) الدالة اتلقت'); process.exit(1); }
const ctx = { Intl, Date, String, Number, RegExp };
vm.createContext(ctx); vm.runInContext(m[0].replace('const fmtCairo =', 'var fmtCairo ='), ctx);
const f = ctx.fmtCairo;

t('١) طابع بلا منطقة (توقيت القاهرة) بيتعرض زي ما هو — ٠٩:٠٠ مش ١٢:٠٠', f('2028-09-20T09:00:00') === '20/09/2028 09:00');
t('٢) نفس القيمة بمسافة بدل T', f('2028-09-20 09:00:00') === '20/09/2028 09:00');
t('٣) طابع بمنطقة Z بيتحوّل لتوقيت القاهرة (١٢:٠٠)', f('2028-09-20T09:00:00Z') === '20/09/2028 12:00');
t('٤) تاريخ يوم بس', f('2028-09-20') === '20/09/2028');
t('٥) فاضي ⇒ فاضي', f('') === '');
t('٦) مفيش +Z على الطابع المحلي في المصدر', !/\+\s*'Z'\s*:/.test(m[0]) && !/'Z'/.test(m[0]));
console.log('\nAPPOINTMENT-TIME-CAIRO: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
