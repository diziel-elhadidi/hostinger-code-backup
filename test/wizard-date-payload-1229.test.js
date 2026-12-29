// ٢٩ ديسمبر ٢٠٢٦ (main): هوتفيكس b6e33394 غطّى domVal + سطر «آخر ميعاد تسليم» في المراجعة.
// الباقي كان لسه بيقرا المتغيّر المقفول عليه بدل الحقل الحيّ: الميعاد في المراجعة، الحمولة المرسلة،
// المسودة، وحد «التسليم مش قبل التحميل». التيست ده بيقفل الأربعة.
// [بنيوي] صريح: بيتأكد من مواضع القراءة في الكود — السلوك النهائي (طلب محفوظ بتاريخ صح) بيتقاس على الشاشة الحقيقية.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(process.env.APP_SRC || path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
// ١) شاشة المراجعة: سطر «الميعاد»
ok(/add\('الميعاد', mode\.value === 'حجز مسبق' \? \(\(domVal\('pickup_date', pdate\) \|\| ''\) \+ ' ' \+ \(domVal\('pickup_time', ptime\) \|\| ''\)\)\.trim\(\) : 'حجز الآن'\);/.test(SRC),
  '١) [بنيوي] «الميعاد» في المراجعة بيقرا من domVal');
// ٢) الحمولة المرسلة
ok(/b\.pickup_date = isoDate\(domVal\('pickup_date', pdate\)\); b\.pickup_time = domVal\('pickup_time', ptime\);/.test(SRC),
  '٢) [بنيوي] الحمولة المرسلة (pickup_date / pickup_time) من domVal');
ok(!/b\.pickup_date = isoDate\(pdate\.value\)/.test(SRC), '٣) [بنيوي] مفيش إرسال من المتغيّر المقفول عليه');
// ٣) المسودة
ok(/pdate: domVal\('pickup_date', pdate\), ptime: domVal\('pickup_time', ptime\)/.test(SRC),
  '٤) [بنيوي] snapshot المسودة بيحفظ من domVal');
// ٤) dlv.min
ok(/pdate\.addEventListener\('change', \(\) => \{ const _pd = domVal\('pickup_date', pdate\); if \(_pd\) dlv\.min = _pd; \}\)/.test(SRC),
  '٥) [بنيوي] حد «التسليم مش قبل التحميل» بيتحسب من الحقل الحيّ');
console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
