'use strict';
// DEF-085: رفض شحن محفظة الوقود لازم يبقى مكتوب السبب — مفيش «مرفوض من الإدارة» الصامت.
const DIR = require('./_drill').mk('def085-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def085');
const FA = require('../fueladmin');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

try {
  const uid = H.user('fuel-admin', 'admin');
  const u = H.D.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  // بوابة تأكيد الحساب البنكي مش موضوع البند — بنسجّل طلب الشحن في حالته زي ما بيوصل للاعتماد
  try { require('../fueladmin').view(u); } catch (e) { }
  H.ins('fuel_topups', { code: 'FT-F1', truck: 'TRK-F1', amount: 5000, date: '2026-12-30', state: 'بانتظار الاعتماد', note: 'شحن تجريبي' });
  H.ins('fuel_topups', { code: 'FT-F2', truck: 'TRK-F2', amount: 1000, date: '2026-12-30', state: 'بانتظار الاعتماد', note: 'شحن ٢' });
  const row = H.D.db.prepare("SELECT code, state FROM fuel_topups WHERE code='FT-F1'").get();
  ok(!!row, '١) طلب الشحن اتسجل', row && row.code);
  const code = row.code;

  // ٢) رفض من غير سبب ⇒ رفض منظم، والحالة ما اتغيرتش
  let err = null; try { FA.decideTopup(u, code, false, {}); } catch (e) { err = e; }
  ok(err && err.status === 400 && err.code === 'REJECT_REASON_REQUIRED', '٢) رفض بلا سبب ⇒ ٤٠٠ برسالة', err && (err.status + ' ' + err.code));
  ok(String(H.D.db.prepare('SELECT state FROM fuel_topups WHERE code=?').get(code).state) === 'بانتظار الاعتماد', '٣) الحالة ما اتغيرتش', H.D.db.prepare('SELECT state FROM fuel_topups WHERE code=?').get(code).state);

  // ٤) سبب قصير جدًا («x») مش سبب
  let err2 = null; try { FA.decideTopup(u, code, false, { note: 'x' }); } catch (e) { err2 = e; }
  ok(err2 && err2.status === 400, '٤) سبب من حرف واحد مش مقبول', err2 && err2.status);

  // ٥) رفض بسبب مكتوب ⇒ بيتخزن زي ما هو
  const r = FA.decideTopup(u, code, false, { note: 'المبلغ مش مطابق لكشف البنك' });
  ok(r && r.state === 'مرفوض', '٥) الرفض اتنفذ', JSON.stringify(r).slice(0, 120));
  ok(H.D.db.prepare('SELECT note FROM fuel_topups WHERE code=?').get(code).note === 'المبلغ مش مطابق لكشف البنك', '٦) السبب المكتوب هو اللي متخزن', H.D.db.prepare('SELECT note FROM fuel_topups WHERE code=?').get(code).note);

  // ٧) الاعتماد ما اتغيرش: مش محتاج سبب
  const code2 = 'FT-F2';
  const r2 = FA.decideTopup(u, code2, true, {});
  ok(r2 && r2.state === 'معتمد', '٧) الاعتماد من غير سبب زي ما هو', JSON.stringify(r2).slice(0, 120));
} catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
