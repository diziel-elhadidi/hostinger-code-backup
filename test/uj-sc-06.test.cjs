'use strict';
// test/uj-sc-06.test.cjs — بند UJ-SC-06: سجل من شاف إيه (الطبقة الأولى: القراءة).
// السؤال اللي البند بيجاوب عليه: «مين فتح العميل ده / شاف الفاتورة دي؟» — مش «مين عدّل».
const path = require('node:path'); const fs = require('node:fs');
const EXT = process.env.DATA_DIR || null;
const DIR = EXT || path.join(__dirname, '..', '.testdata-uj-sc-06');
const OWN = !EXT;
if (OWN) { fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true }); }
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const VL = require('../viewlog');
VL.ensure();

// ١) التسجيل الأساسي: مين شاف أنهي كيان
const u1 = { id: 1, username: 'acc1', role: 'accountant' };
ok(VL.note({ user: u1, entity: 'invoice', code: 'INV-100', detail: 'فتح الفاتورة', ip: '10.0.0.1' }) === true, 'قراءة فاتورة بتتسجل');
const rows = VL.recent({ entity: 'invoice', code: 'INV-100' });
ok(rows.length === 1 && rows[0].username === 'acc1' && rows[0].role === 'accountant', 'السجل فيه مين (المستخدم والدور) وأنهي فاتورة', JSON.stringify(rows[0] || {}));
ok(rows[0] && rows[0].at && rows[0].detail === 'فتح الفاتورة', 'السجل فيه الوقت والتفصيل', JSON.stringify(rows[0] || {}));

// ٢) التجميع: نفس المستخدم على نفس الكيان خلال النافذة = مرة واحدة
VL.note({ user: u1, entity: 'invoice', code: 'INV-100' });
VL.note({ user: u1, entity: 'invoice', code: 'INV-100' });
ok(VL.recent({ entity: 'invoice', code: 'INV-100' }).length === 1, 'تحديث الشاشة مش بيعمل صفوف مكررة', String(VL.recent({ entity: 'invoice', code: 'INV-100' }).length));
// ومستخدم تاني = صف
VL.note({ user: { username: 'mgr1', role: 'admin' }, entity: 'invoice', code: 'INV-100' });
ok(VL.recent({ entity: 'invoice', code: 'INV-100' }).length === 2, 'مستخدم تاني = صف تاني', '');
const who = VL.byUser('invoice', 'INV-100');
ok(who.length === 2 && who.every((r) => r.n === 1), 'إحصائية «مين شاف» بترجّع الاتنين', JSON.stringify(who));

// ٣) مش أي كيان بيتسجل — قايمة مقفولة
ok(VL.note({ user: u1, entity: 'whatever', code: 'X' }) === false, 'كيان غير معروف مابيتسجلش');
ok(VL.note({ user: { username: '' }, entity: 'invoice', code: 'INV-1' }) === false, 'قراءة بلا مستخدم مابيتسجلش');

// ٤) السجل إضافة بس — مفيش تعديل ولا حذف
let upd = null, del = null;
try { D.db.prepare("UPDATE view_log SET username='x' WHERE id=1").run(); } catch (e) { upd = e; }
try { D.db.prepare('DELETE FROM view_log WHERE id=1').run(); } catch (e) { del = e; }
ok(!!upd, 'تعديل صف في السجل مرفوض', upd ? String(upd.message).slice(0, 60) : '');
ok(!!del, 'حذف صف من السجل مرفوض', del ? String(del.message).slice(0, 60) : '');

// ٥) التسجيل مش بيفشل الطلب لو الجدول وقع
D.db.exec('ALTER TABLE view_log RENAME TO view_log_hidden');
let threw = null, ret = null;
try { ret = VL.note({ user: u1, entity: 'client', code: 'C-1' }); } catch (e) { threw = e; }
ok(!threw && ret === false, 'فشل التسجيل مايرميش — القراءة نفسها مابتتوقفش', threw ? String(threw.message) : String(ret));
D.db.exec('ALTER TABLE view_log_hidden RENAME TO view_log');

// ٦) الفلترة بالمستخدم
VL.note({ user: { username: 'mgr1', role: 'admin' }, entity: 'client', code: 'C-9' });
ok(VL.recent({ username: 'MGR1' }).length >= 2, 'الفلترة بالمستخدم شغالة (بحالة حروف مختلفة)', String(VL.recent({ username: 'MGR1' }).length));

console.log('\n' + pass + ' pass · ' + fail + ' fail');
if (OWN) fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
