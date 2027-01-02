// AGENT-SIGNUP-NOT-READY-TEXT — نص محرك داخلي بيوصل للمستخدم
// لما أول خطوة في الجولة ما تلاقيش هدفها على الشاشة (شاشة تسجيل الوكيل مثلًا)، tour.js كان
// بيقفل الجولة ويطلّع توست «هذه الشاشة غير جاهزة للجولة الآن.» — ده كلام محرك جولات، مش كلام
// مستخدم، وما بيقولوش يعمل إيه. البند: النص ده يتشال ويتبدل بنص يقول للمستخدم يفتح «دليل الخطوات».
const fs = require('fs'), path = require('path');
const R = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(R, p), 'utf8');

let ok = 0, bad = 0;
const chk = (name, cond, extra) => { if (cond) { ok++; console.log('  ✓ ' + name); } else { bad++; console.log('  ✗ ' + name + (extra ? ' — ' + extra : '')); } };

const tour = read('public/tour.js');
const INTERNAL = 'هذه الشاشة غير جاهزة للجولة الآن';

console.log('\n=== ١) النص الداخلي اتشال من محرك الجولة');
chk('public/tour.js ما فيهوش «' + INTERNAL + '»', tour.indexOf(INTERNAL) === -1,
  'لسه موجود ' + (tour.split(INTERNAL).length - 1) + ' مرة');

console.log('\n=== ٢) مكان التوست بقى بيقول للمستخدم يعمل إيه');
// نفس الفرع: أول خطوة ما لقيتش هدفها → close(false) + توست
const m = tour.match(/if \(S\.i === 0\) \{ close\(false\); toastIt\('([^']*)'\); return; \}/);
chk('فرع «أول خطوة بلا هدف» موجود', !!m);
if (m) {
  const txt = m[1];
  chk('التوست فيه إشارة لـ«دليل الخطوات»', txt.indexOf('دليل الخطوات') !== -1, 'النص: ' + txt);
  chk('التوست مابيوصفش حالة المحرك (جاهزة/غير جاهزة للجولة)', txt.indexOf('جاهزة للجولة') === -1, 'النص: ' + txt);
}

console.log('\n=== ٣) النص مش متكرر في أي ملف بيتبعت للمتصفح');
const served = fs.readdirSync(path.join(R, 'public')).filter(f => /\.(js|html)$/.test(f)).map(f => 'public/' + f);
const hits = served.filter(f => { try { return read(f).indexOf(INTERNAL) !== -1; } catch (e) { return false; } });
chk('مفيش ملف في public/ فيه النص', hits.length === 0, hits.join(', '));

console.log('\n=== ٤) «دليل الخطوات» ليبل حقيقي في الواجهة (النص الجديد بيشاور عليه)');
chk('public/tour.js فيه «دليل الخطوات»', tour.indexOf('دليل الخطوات') !== -1);

console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
