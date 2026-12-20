'use strict';
// اختبار تغيير العربية وإلغاء النقلة (optruck.js) — UJ-TRUCK-16
//   node test/optruck.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(Math.abs((+g) - (+w)) <= 0.011, l, `متوقع ${w} · طلع ${g}`);
const same = (g, w, l) => ok(String(g) === String(w), l, `متوقع ${w} · طلع ${g}`);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'optruck-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, truck TEXT, driver TEXT, driver_name TEXT,
  start_date TEXT, delivery_date TEXT, assigned_at TEXT, assigned_by TEXT, settled TEXT, settle_status TEXT,
  cancel_reason TEXT, cancel_fee REAL, cancel_fee_basis TEXT, cancel_fee_state TEXT, client_name TEXT, is_test INTEGER DEFAULT 0);
CREATE TABLE trucks (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, status TEXT, type TEXT, tons REAL, is_test INTEGER DEFAULT 0);
CREATE TABLE audit (id INTEGER PRIMARY KEY AUTOINCREMENT, u TEXT, act TEXT, e TEXT, c TEXT, d TEXT, at TEXT);
`);
const io = db.prepare('INSERT INTO operations(code,status,truck,start_date,delivery_date,client_name,is_test) VALUES(?,?,?,?,?,?,0)');
io.run('OP-1', 'جاري التنفيذ', 'T-1', '2026-12-21', '', 'شركة أ');
io.run('OP-2', 'في الطريق', 'T-1', '2026-12-18', '', 'شركة ب');
io.run('OP-3', 'تم التسليم', 'T-2', '2026-12-10', '2026-12-12', 'شركة ج');
io.run('OP-4', 'ملغاة', 'T-1', '2026-12-05', '', 'شركة د');
io.run('OP-5', 'جاري التنفيذ', 'T-3', '2026-12-21', '', 'شركة هـ');
const tr = db.prepare('INSERT INTO trucks(code,status,type,tons,is_test) VALUES(?,?,?,?,0)');
tr.run('T-1', 'في عملية', 'قلاب', 40); tr.run('T-2', 'متاحة', 'قلاب', 40); tr.run('T-3', 'متاحة', 'فرش', 30); tr.run('T-9', 'خارج الخدمة', 'قلاب', 40);

const settings = { cancel: { before_move: 0, after_move: 500, after_load: 1000, after_delivery: 1500 } };
const inj = { db, getSettings: () => settings, setSetting: (k, v) => { settings[k] = v; }, noTest: () => '' };
const O = require('../optruck').setDb(inj);
O.ensure();

// تغيير العربية
const ch = O.changeTruck('OP-1', 'T-2', { username: 'ops1' }, {});
ok(ch.ok, 'تغيير العربية قبل التحرك من غير سبب');
same(ch.from, 'T-1', 'العربية القديمة');
same(ch.to, 'T-2', 'العربية الجديدة');
same(db.prepare('SELECT truck FROM operations WHERE code=?').get('OP-1').truck, 'T-2', 'الجدول اتحدث');
let err = null; try { O.changeTruck('OP-1', 'T-9', { username: 'ops1' }, {}); } catch (e) { err = e.message; }
ok(err && /خارج الخدمة/.test(err), 'عربية خارج الخدمة مرفوضة', err);
err = null; try { O.changeTruck('OP-1', 'T-404', { username: 'ops1' }, {}); } catch (e) { err = e.message; }
ok(err && /غير موجودة/.test(err), 'عربية غير موجودة مرفوضة', err);
err = null; try { O.changeTruck('OP-1', 'T-3', { username: 'ops1' }, {}); } catch (e) { err = e.message; }
ok(err && /نقلة تانية/.test(err), 'عربية مشغولة في نفس اليوم مرفوضة', err);
err = null; try { O.changeTruck('OP-4', 'T-3', { username: 'ops1' }, {}); } catch (e) { err = e.message; }
ok(err && /ملغاة/.test(err), 'نقلة ملغاة مرفوضة', err);
err = null; try { O.changeTruck('OP-2', 'T-3', { username: 'ops1' }, {}); } catch (e) { err = e.message; }
ok(err && /سبب مكتوب/.test(err), 'نقلة بدأت: تغيير العربية محتاج سبب', err);
const ch2 = O.changeTruck('OP-2', 'T-3', { username: 'ops1' }, { reason: 'عطل في العربية' });
ok(ch2.ok, 'نقلة بدأت + سبب = مسموح');

// الإلغاء
err = null; try { O.cancelOp('OP-1', { username: 'ops1' }, {}); } catch (e) { err = e.message; }
ok(err && /سبب الإلغاء/.test(err), 'إلغاء من غير سبب مرفوض', err);
const cx = O.cancelOp('OP-1', { username: 'ops1' }, { reason: 'العميل ألغى الطلب' });
ok(cx.ok, 'إلغاء بسبب');
same(cx.status, 'ملغاة', 'الحالة اتغيرت');
eq(cx.fee, 0, 'قبل التحرك: لا رسوم');
same(cx.basis, 'قبل تحرك الشاحنة', 'أساس الرسوم');
const row1 = db.prepare('SELECT status, cancel_reason, cancel_fee, cancel_fee_state FROM operations WHERE code=?').get('OP-1');
same(row1.status, 'ملغاة', 'الجدول: الحالة');
eq(row1.cancel_fee, 0, 'الجدول: الرسوم');
same(row1.cancel_fee_state, 'لا رسوم', 'الجدول: حالة الرسوم');
err = null; try { O.cancelOp('OP-1', { username: 'ops1' }, { reason: 'تاني مرة' }); } catch (e) { err = e.message; }
ok(err && /بالفعل/.test(err), 'إلغاء نقلة ملغاة مرفوض', err);
const cx2 = O.cancelOp('OP-2', { username: 'ops1' }, { reason: 'الشاحنة عطلت' });
eq(cx2.fee, 1000, 'بعد التحميل: رسوم من الإعدادات');
same(cx2.basis, 'بعد التحميل', 'أساس الرسوم بعد التحميل');
db.prepare("UPDATE operations SET settled='نعم' WHERE code='OP-3'").run();
err = null; try { O.cancelOp('OP-3', { username: 'ops1' }, { reason: 'محاولة' }); } catch (e) { err = e.message; }
ok(err && /اتسوّت/.test(err), 'إلغاء نقلة اتسوّت ماليًا مرفوض', err);

// معلومات + إعدادات
const inf = O.info('OP-3');
ok(inf.settled === true, 'معلومات النقلة بتبين التسوية');
same(inf.cancel_basis, 'بعد التسليم', 'الأساس المتوقع للإلغاء لنقلة متسلّمة');
eq(inf.cancel_fee, 1500, 'شريحة بعد التسليم أعلى من بعد التحميل');
// شريحة «بعد التسليم» لازم متقلش عن «بعد التحميل» حتى لو الإعدادات اتظبطت غلط
same(O.saveSettings({ after_delivery: 300 }, { username: 'admin' }).settings.after_delivery, 300, 'حفظ شريحة بعد التسليم');
eq(O.info('OP-3').cancel_fee, 1000, 'الشريحة مبتنزلش تحت شريحة بعد التحميل');
const sv = O.saveSettings({ after_load: 1500 }, { username: 'admin' });
eq(sv.settings.after_load, 1500, 'حفظ رسوم الإلغاء');
eq(O.cfg().after_load, 1500, 'القراءة من الإعدادات');
eq(O.cfg().before_move, 0, 'الباقي زي ما هو');

try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? `\nFAIL ${fails}` : '\nOK optruck all checks');
process.exit(fails ? 1 : 0);
