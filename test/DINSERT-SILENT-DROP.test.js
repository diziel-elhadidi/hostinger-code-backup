'use strict';
// ============================================================================
// DINSERT-SILENT-DROP — D.insert كان بيسقط أي عمود مش معرّف بهدوء، فالصف بيتكتب ناقص
//   من غير أي خطأ. المطلوب: يرمي DINSERT_UNKNOWN_COLUMN باسم العمود والكيان، والفحص على
//   أعمدة الجدول الحقيقية (PRAGMA table_info) مش على قايمة meta لوحدها.
//   node test/DINSERT-SILENT-DROP.test.js
// ============================================================================
const H = require('./_evharness').boot('dinsert');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const count = () => D.db.prepare('SELECT COUNT(*) c FROM parties').get().c;

// ---------- ١) عمود مش معرّف ⇒ يرمي بالكود والاسم ----------
const before = count();
let err = null;
try { D.insert('parties', { name: 'طرف اختبار', type: 'عميل مباشر', col_ghalat: 'x' }, 'test'); } catch (e) { err = e; }
ok(!!err, 'إدخال بعمود مش معرّف بيرمي (مش بيسقط بهدوء)');
eq(err && err.code, 'DINSERT_UNKNOWN_COLUMN', 'كود الخطأ DINSERT_UNKNOWN_COLUMN');
eq(err && err.entity, 'parties', 'الخطأ بيسمّي الكيان');
ok(err && Array.isArray(err.columns) && err.columns.includes('col_ghalat'), 'الخطأ بيسمّي العمود', err && err.columns);
eq(count(), before, 'الصف ماختش يتكتب ناقص — العدد زي ما هو');

// ---------- ٢) الإدخال السليم بيمشي ----------
let code = null;
try { code = D.insert('parties', { name: 'طرف سليم', type: 'عميل مباشر', status: 'نشط' }, 'test'); } catch (e) { code = null; }
ok(!!code, 'الإدخال السليم بينجح');
eq(count(), before + 1, 'الصف السليم اتكتب');

// ---------- ٣) الفحص على أعمدة الجدول الحقيقية: عمود موجود في القاعدة ومش في meta ----------
const cols = D.db.prepare('PRAGMA table_info(parties)').all().map((c) => c.name);
const extra = cols.find((c) => !['code', 'name', 'type', 'status', 'created_at', 'updated_at', 'created_by', 'updated_by', 'is_test'].includes(c));
if (extra) {
  let okExtra = true;
  try { D.insert('parties', { name: 'طرف عمود حقيقي', type: 'عميل مباشر', [extra]: null }, 'test'); } catch (e) { okExtra = false; }
  ok(okExtra, 'عمود موجود فعلًا في الجدول (PRAGMA) بيعدّي حتى لو مش في meta: ' + extra);
} else ok(true, 'مفيش عمود إضافي في parties للفحص — اتخطّى');

// ---------- ٤) مفاتيح مساعدة تبدأ بـ_ مش أعمدة ----------
let okUnder = true;
try { D.insert('parties', { name: 'طرف مساعد', type: 'عميل مباشر', _internal_hint: 1 }, 'test'); } catch (e) { okUnder = false; }
ok(okUnder, 'المفاتيح اللي بتبدأ بـ_ مش بتتحسب أعمدة');

console.log(fails ? 'DINSERT-SILENT-DROP: ' + fails + ' فاشل' : 'DINSERT-SILENT-DROP: كله ناجح · 0 فاشل');
process.exit(fails ? 1 : 0);
