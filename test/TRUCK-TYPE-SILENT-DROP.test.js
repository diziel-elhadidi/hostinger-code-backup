'use strict';
// ============================================================================
// TRUCK-TYPE-SILENT-DROP (١ يناير ٢٠٢٧) — عيب منتج من الفحص على البناء:
//   القايمة بتفتح، العميل يختار نوع الشاحنة، الشيت يقفل — والقيمة تتمسح في نفس اللحظة
//   (`syncScope` كان بيعمل `vehP.value = ''` طالما النطاق محلي/دولي لسه فاضي).
//   فيشوف اختياره اتأكد، والنظام يرميه، والمنع يقول «Local/international and truck type».
// الحكم: القيمة بتتحفظ دايماً — الترتيب إرشاد مش شرط خفي.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// ---------- الدوال الحقيقية من الملف ----------
const syncLine = (SRC.match(/const syncScope = \(\) => \{[^\n]*\};/) || [])[0] || '';
const getLine = (SRC.match(/get: \(\) => \{ const r = String\(scopeP\.value[^\n]*/) || [])[0] || '';
ok(!!syncLine, '١) لقيت syncScope في الكود');
ok(!!getLine, '٢) لقيت getter قيمة الحقل');

// ---------- هارنس صغير بنفس المتغيرات ----------
function make(pref) {
  const scopeP = { value: '' }, vehP = { value: '' }, tempP = { value: '', style: {} };
  const syncScope = new Function('scopeP', 'vehP', 'tempP', 'prefType', syncLine.replace(/^const syncScope = /, 'return ') + '\n')(scopeP, vehP, tempP, pref);
  const get = new Function('scopeP', 'vehP', 'tempP', 'prefType', 'return ' + getLine.replace(/^get: /, '').replace(/,$/, '') + ';')(scopeP, vehP, tempP, pref);
  return { scopeP, vehP, tempP, syncScope, get };
}

// ---------- ١) اختيار النوع قبل النطاق ----------
const A = make('');
A.vehP.value = 'تريلا ستارة';
A.syncScope();
ok(A.vehP.value === 'تريلا ستارة', '٣) النوع بيفضل بعد ما القايمة تقفل (مفيش مسح)', A.vehP.value);
ok(A.get() === 'تريلا ستارة', '٤) والقيمة بتتقرا — الفحص مش هيقول «ناقص»', A.get());

// ---------- ٢) وبعد النطاق ----------
A.scopeP.value = 'محلي';
ok(A.get() === 'محلي › تريلا ستارة', '٥) النطاق بيتضاف لو موجود', A.get());

// ---------- ٣) تغيير النطاق مابيمسحش النوع ----------
const B = make('');
B.vehP.value = 'جامبو'; B.scopeP.value = 'دولي'; B.syncScope();
ok(B.vehP.value === 'جامبو', '٦) تغيير النطاق مابيمسحش النوع', B.vehP.value);
ok(B.get() === 'دولي › جامبو', '٧) والقيمة مركّبة صح', B.get());

// ---------- ٤) النوع المسبق (prefType) لسه شغال ----------
const C = make('دولي');
C.vehP.value = 'تريلا مبردة'; C.tempP.value = 'مجمد';
ok(C.get() === 'دولي › تريلا مبردة › مجمد', '٨) النوع المسبق + حالة البضاعة زي الأول', C.get());

// ---------- ٥) فاضي فعلًا ⇒ فاضي ----------
const D = make('');
ok(D.get() === '', '٩) مفيش اختيار ⇒ فاضي (مش بيخترع قيمة)');

// ---------- ٦) التحكم السلبي: السلوك القديم ----------
const oldSync = () => { /* النسخة القديمة */ };
function makeOld() {
  const scopeP = { value: '' }, vehP = { value: '' }, tempP = { value: '', style: {} };
  const pref = '';
  const syncScope = () => { tempP.style.display = (scopeP.value === 'دولي') ? '' : 'none'; if (!scopeP.value && !pref) vehP.value = ''; };
  const get = () => { const r = String(scopeP.value || '') || String(pref || ''), s2 = vehP.value; if (!r || !s2) return ''; return r + ' › ' + s2; };
  return { scopeP, vehP, syncScope, get };
}
const O = makeOld();
O.vehP.value = 'تريلا ستارة'; O.syncScope();
ok(O.vehP.value === '' && O.get() === '', '١٠) القديم: الاختيار اتمسح والقيمة رجعت فاضية (العيب)');

console.log('\nTRUCK-TYPE-SILENT-DROP: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
