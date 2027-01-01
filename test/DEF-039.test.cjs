'use strict';
// DEF-039 (FM-12): إقرار التأمين على الطلب — الأعمدة الأربعة موجودة في القاعدة، والحفظ بينجح
// (كان: no such column: ins_declared_by لأن الأعمدة في schema.sql مش في تعريف الكيان).
const DIR = require('./_drill').mk('def039-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def039');
const RS = require('../reqsteps');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

try {
  const cols = H.cols('offers');
  ok(cols.has('ins_declared_by'), '١) عمود ins_declared_by موجود في offers');
  ok(cols.has('ins_policy_no') && cols.has('ins_no_insurance_ack') && cols.has('ins_declared_at'), '٢) باقي أعمدة الإقرار موجودة');

  H.ins('parties', { code: 'CL-FM12', name: 'عميل إقرار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('offers', { code: 'OF-FM12', date: '2026-12-30', client: 'CL-FM12', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 20 });

  const r = RS.persistOnOffer('OF-FM12', { by: 'client', policy_no: 'POL-1', ack: true });
  ok(r && r.ok === true, '٣) الحفظ بيرجّع ok (مش PERSIST_FAILED)', JSON.stringify(r).slice(0, 160));
  const row = H.D.db.prepare('SELECT ins_declared_by, ins_policy_no, ins_no_insurance_ack FROM offers WHERE code=?').get('OF-FM12');
  ok(row && row.ins_declared_by === 'client', '٤) الجهة اللي أقرّت متسجلة', row && row.ins_declared_by);
  ok(row && String(row.ins_policy_no) === 'POL-1', '٥) رقم الوثيقة متسجّل', row && row.ins_policy_no);
  ok(row && Number(row.ins_no_insurance_ack) === 0, '٦) الطلب المؤمَّن مش متسجّل عليه «بدون تأمين»', row && row.ins_no_insurance_ack);
  // ٦ب) طلب «بدون تأمين» بإقرار صريح
  H.ins('offers', { code: 'OF-FM12B', date: '2026-12-30', client: 'CL-FM12', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', tons: 20 });
  const rn = RS.persistOnOffer('OF-FM12B', { by: 'none', ack: true });
  const rowN = H.D.db.prepare('SELECT ins_declared_by, ins_no_insurance_ack FROM offers WHERE code=?').get('OF-FM12B');
  ok(rn && rn.ok === true && rowN && Number(rowN.ins_no_insurance_ack) === 1, '٦ب) «بدون تأمين» بإقرار صريح بيتسجّل', JSON.stringify({ rn, rowN }).slice(0, 160));

  // ٧) الإقرار الغلط بيترفض برسالة، مش بيرمي
  const r2 = RS.persistOnOffer('OF-FM12', { by: 'كلام فاضي', ack: true });
  ok(r2 && r2.ok === false && r2.code, '٧) إقرار غير صالح ⇒ رفض منظم', JSON.stringify(r2).slice(0, 160));
} catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
