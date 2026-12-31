'use strict';
// PERMS-SEEDDEPT-BY — مسح الأقسام الزيادة كان بيقع صامت.
//   العيب: جوه seedDepts كان `by: u && u.username` و`u` مش في النطاق (الدالة بلا باراميتر)
//   ⇒ ReferenceError جوه try ⇒ المسح/الأرشفة ماكانوش بيتمّوا، والخطأ بيتبلع (مفيش أثر في اللوج).
//   الفحص: نادي seedDepts الحقيقي على قاعدة فيها قسم زيادة، ونتأكد إن الصف الزيادة اتمسح واتأرشف.
const H = require('./_evharness').boot('perms-seeddept');
const D = H.D;
let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); } };

(async () => {
  const P = require('../perms');
  P.ensure();
  const now = new Date().toISOString();
  // قسم مش في القائمة المعتمدة — المفروض يتشال ويتأرشف
  D.db.prepare("INSERT OR REPLACE INTO dept(key,label,parent,active,created_at,note) VALUES('zz-extra','قسم زيادة',NULL,1,?, 'test')").run(now);
  const before = (D.db.prepare("SELECT COUNT(*) c FROM dept WHERE key='zz-extra'").get() || {}).c || 0;
  ok('١) القسم الزيادة موجود قبل', before === 1, 'count=' + before);

  let threw = null;
  try { P.seedDepts({ username: 'admin-test' }); } catch (e) { threw = String((e && e.message) || e); }
  ok('٢) seedDepts مابيرميش', threw === null, threw ? threw.slice(0, 70) : 'نضيف');

  const after = (D.db.prepare("SELECT COUNT(*) c FROM dept WHERE key='zz-extra'").get() || {}).c || 0;
  ok('٣) القسم الزيادة اتمسح فعلًا', after === 0, 'count=' + after);

  // الأرشفة: صف في deleted_rows أو سطر تدقيق بمسح dept
  let archived = 0;
  try { archived = (D.db.prepare("SELECT COUNT(*) c FROM deleted_rows WHERE tbl='dept'").get() || {}).c || 0; } catch (e) { archived = -1; }
  let audit = 0;
  try { audit = (D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action LIKE '%dept%'").get() || {}).c || 0; } catch (e) { audit = -1; }
  ok('٤) فيه أثر أرشفة أو تدقيق', archived > 0 || audit > 0, 'deleted_rows=' + archived + ' audit=' + audit);

  // (٥) من غير باراميتر: بيمشي بـ'system' مش بيرمي
  D.db.prepare("INSERT OR REPLACE INTO dept(key,label,parent,active,created_at,note) VALUES('zz-extra2','قسم زيادة ٢',NULL,1,?, 'test')").run(now);
  let threw2 = null;
  try { P.seedDepts(); } catch (e) { threw2 = String((e && e.message) || e); }
  const after2 = (D.db.prepare("SELECT COUNT(*) c FROM dept WHERE key='zz-extra2'").get() || {}).c || 0;
  ok('٥) من غير مستخدم: بيمشي ويمسح', threw2 === null && after2 === 0, threw2 ? threw2.slice(0, 50) : 'ok count=' + after2);

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass: pass });
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
