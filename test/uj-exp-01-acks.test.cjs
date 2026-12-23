'use strict';
// ============================================================================
// UJ-EXP-01 — العهدة في موقع التحميل: إقرارات الطرفين · المكان والوقت · التفويض بالنيابة
//   البند: «العهدة في التحميل: مكان ووقت وإقرارات» (custodyflow.js — WP-13)
//   التيست ده بيغطي الجزء اللي التيست القديم (uj-exp-01.test.cjs) مابيغطيهوش:
//     ١) مكان العهدة ووقتها على سجل العهدة (custody_place / custody_at)
//     ٢) إقرار السواق باستلام العهدة
//     ٣) إقرار العميل — إلكتروني وورقي (الورقي لازمه مستند أو صورة)
//     ٤) التفويض بالنيابة (اسم / صفة / وقت / مستند) والشرط في البوابة
//     ٥) إلغاء إقرار بسبب مكتوب
//   node test/uj-exp-01-acks.test.cjs
// ============================================================================
const H = require('./_ujops');
const { D } = H.boot('exp01acks');
const CF = require('../custodyflow');
const t = H.harness();

const cond = (g, k) => (g.conditions || []).find((c) => c.key === k) || null;

console.log('== ١) مكان العهدة ووقتها ==');
const s = H.seed(D);
const cu = H.seedCustody(D, s, { amount: 7200, side: 'العميل فقط', notes: 'استلمها السواق في التحميل' });

t.ok('سجل العهدة من غير مكان/وقت ⇒ البوابة بتاخدهم من سجل وصول السواق (fallback مش شرط فاشل)', (() => {
  const g = CF.gate(s.op); const c = cond(g, 'place_time');
  const a = CF.arrival(s.op);
  return !!c && c.ok === true && !!a && (!!a.place || !!a.at);
})());

D.db.prepare('UPDATE custody SET custody_place=?, custody_at=? WHERE code=?')
  .run('مخزن العميل — السادس من أكتوبر', '2026-12-20T06:15:00.000Z', cu);
t.ok('بعد تسجيل المكان والوقت: الشرط بقى سليم', (() => {
  const c = cond(CF.gate(s.op), 'place_time');
  return !!c && c.ok === true;
})());
t.ok('المكان والوقت المسجلين على العهدة بيتقدموا على سجل الوصول', (() => {
  const r = D.db.prepare('SELECT custody_place, custody_at FROM custody WHERE code=?').get(cu);
  return r && /أكتوبر/.test(String(r.custody_place)) && String(r.custody_at).startsWith('2026-12-20');
})());

console.log('== ٢) إقرار السواق ==');
t.ok('قبل إقرار السواق: الشرط فاشل', (() => {
  const c = cond(CF.gate(s.op), 'driver_ack');
  return !!c && c.ok === false;
})());
const dAck = CF.recordDriverAck(s.op, { by_user: 'driver1', place: 'مخزن العميل — السادس من أكتوبر', lat: 30.21, lng: 31.51 });
t.ok('إقرار السواق اتسجل بمكان وإحداثيات ووقت', (() => {
  const a = CF.ackOf(s.op, 'driver');
  return !!a && a.id === dAck.id && /أكتوبر/.test(String(a.place)) && +a.lat === 30.21 && !!a.at;
})());
t.ok('بعد إقرار السواق: الشرط بقى سليم', (() => {
  const c = cond(CF.gate(s.op), 'driver_ack');
  return !!c && c.ok === true;
})());

console.log('== ٣) إقرار العميل (إلكتروني / ورقي) ==');
D.setSetting('custody_client_ack_mode', 'both');
D.setSetting('custody_client_ack_signer', 'either');
t.ok('إلكتروني من العميل بيتسجل والشرط بيفتح', (() => {
  CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'client', signer_name: 'محمد العميل', by_user: 'client1' });
  const a = CF.ackOf(s.op, 'client');
  const c = cond(CF.gate(s.op), 'client_ack');
  return !!a && a.mode === 'electronic' && a.signer_kind === 'client' && !!c && c.ok === true;
})());
t.ok('الورقي من غير رقم مستند ولا صورة ⇒ مرفوض', (() => {
  try { CF.recordClientAck(s.op, { mode: 'paper', signer_kind: 'client', signer_name: 'محمد العميل' }); return false; }
  catch (e) { return e.status === 400 && /مستند|صورة/.test(e.message); }
})());
t.ok('الورقي برقم مستند ⇒ مقبول ومخزّن', (() => {
  CF.recordClientAck(s.op, { mode: 'paper', signer_kind: 'client', signer_name: 'محمد العميل', doc_no: 'DOC-778' });
  const a = CF.ackOf(s.op, 'client');
  return a.mode === 'paper' && a.doc_no === 'DOC-778';
})());
t.ok('الإقرار القديم بيتلغي بسبب الاستبدال (مفيش حذف)', (() => {
  const rows = D.db.prepare("SELECT * FROM custody_acks WHERE operation=? AND party='client' ORDER BY id").all(String(s.op).toUpperCase());
  return rows.length === 2 && rows.filter((r) => +r.void === 1).length === 1;
})());
t.ok('من غير اسم اللي بيقر ⇒ مرفوض', (() => {
  try { CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'client' }); return false; }
  catch (e) { return e.status === 400 && /اسم/.test(e.message); }
})());

console.log('== ٤) التفويض بالنيابة ==');
t.ok('إقرار «مفوَّض» من غير صفة ⇒ مرفوض', (() => {
  try { CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'delegate', signer_name: 'أحمد' }); return false; }
  catch (e) { return e.status === 400 && /صفة/.test(e.message); }
})());
t.ok('إقرار «مفوَّض» من غير تفويض مسجل ⇒ شرط التفويض فاشل', (() => {
  CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'delegate', signer_name: 'أحمد', signer_role: 'مدير' });
  const c = cond(CF.gate(s.op), 'delegation');
  return !!c && c.ok === false && String(c.reason || '').length > 5;
})());
t.ok('تفويض بتاريخ مش صحيح ⇒ مرفوض', (() => {
  try { CF.recordDelegation(s.op, { name: 'أحمد', role: 'مدير', at: 'مش تاريخ' }); return false; }
  catch (e) { return e.status === 400 && /تاريخ/.test(e.message); }
})());
t.ok('تفويض باسم وصفة ووقت ومستند ⇒ بيتخزن على سجل العهدة والشرط بيفتح', (() => {
  CF.recordDelegation(s.op, { name: 'أحمد', role: 'مدير', at: '2026-12-20T07:00:00.000Z', doc: 'TPL-99', by_user: 'client1' });
  const r = D.db.prepare('SELECT delegate_name, delegate_role, delegate_at, delegate_doc FROM custody WHERE code=?').get(cu);
  const c = cond(CF.gate(s.op), 'delegation');
  return r && r.delegate_name === 'أحمد' && r.delegate_role === 'مدير' && r.delegate_doc === 'TPL-99' && !!c && c.ok === true;
})());

console.log('== ٥) إلغاء الإقرار ==');
t.ok('إلغاء من غير سبب ⇒ مرفوض', (() => {
  try { CF.voidAck(s.op, 'client', { reason: '' }); return false; }
  catch (e) { return e.status === 400 && /سبب/.test(e.message); }
})());
t.ok('إلغاء بسبب ⇒ الإقرار بيتلغي وشرط إقرار العميل يرجع فاشل', (() => {
  CF.voidAck(s.op, 'client', { reason: 'الإقرار اتملى بالغلط', by_user: 'ops1' });
  const a = CF.ackOf(s.op, 'client');
  const c = cond(CF.gate(s.op), 'client_ack');
  return a === null && !!c && c.ok === false;
})());

console.log('== ٦) البوابة بتجمع الخمسة ==');
t.ok('البوابة بترجّع خمس شروط بأرقامها', (() => {
  const g = CF.gate(s.op);
  return Array.isArray(g.conditions) && g.conditions.length === 5 && g.conditions.every((c, i) => +c.no === i + 1);
})());
t.ok('طول ما فيه شرط فاشل: البوابة مقفولة وblocked بيسمّي الشرط', (() => {
  const g = CF.gate(s.op);
  return g.ok === false && Array.isArray(g.blocked) && g.blocked.length >= 1;
})());

t.done();
