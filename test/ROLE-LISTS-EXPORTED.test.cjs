// ROLE-LISTS-EXPORTED — كل قايمة أدوار لازم تكون مقروءة من برّه ملفها (١ يناير ٢٠٢٧)
// السبب: ٩ قوايم كانت حبيسة جوه ملفاتها، فمفيش مصدر واحد للصلاحيات والـ٣٨٤ مقارنة اتكررت.
// الضابط السالب: شيل أي export من ملفه ⇒ الفحص بتاعه يقع.
const P = require('../permsseed');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };

const seen = new Set();
for (const s of P.SOURCES) {
  const key = s.file + '.' + s.name;
  if (seen.has(key)) continue;
  seen.add(key);
  let v = null;
  try { const m = require(require('path').join(__dirname, '..', s.file)); v = m && m[s.name]; } catch (e) { v = null; }
  ok(Array.isArray(v) && v.length > 0, key + ' مصدَّرة ومش فاضية', Array.isArray(v) ? v.length : typeof v);
}
const { caps, missing } = P.capRoles();
ok(missing.length === 0, 'مفيش قايمة مش مقروءة', missing);
ok(Object.keys(caps).length >= 10, 'عدد القدرات المزروعة معقول', Object.keys(caps).length);
// مدير القسم لازم ياخد قدرات قسمه (المطابقة بالشكل الأساسي والمدير)
{ const pl = P.plan([{ username: 'z1', role: 'ops_mgr' }]);
  ok(pl.rows.length > 0, 'مدير التشغيل (ops_mgr) بياخد قدرات مش فاضية', pl.rows.length); }
console.log(fail ? ('ROLE-LISTS-EXPORTED: ' + fail + ' فحص فاشل') : 'ROLE-LISTS-EXPORTED PASS');
process.exit(fail ? 1 : 0);
