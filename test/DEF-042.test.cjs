'use strict';
// DEF-042 (UJ-EXP-01-5): الضغط مرتين على نفس الإقرار ما يترفضش بـ٤٠٩ — التكرار المطابق idempotent،
// والإقرار المختلف لسه محمي (٤٠٩) والإقرار الموقّع ما بيتكتبش فوقه.
const DIR = require('./_drill').mk('def042-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def042');
const CF = require('../custodyflow');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

try {
  H.ins('parties', { code: 'CL-042', name: 'عميل إقرار', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('offers', { code: 'OF-042', date: '2026-12-30', client: 'CL-042', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق' });
  H.ins('operations', { code: 'OP-042', offer: 'OF-042', client: 'CL-042', status: 'تم التسليم', start_date: '2026-12-30', has_custody: 'نعم' });

  // سجل عهدة ساري على النقلة (شرط الإقرار)
  try { CF.ensureRecord('OP-042'); } catch (e) { console.log('WARN ensureRecord: ' + (e && e.message)); }
  H.ins('custody', { operation: 'OP-042', code: 'CST-042', party: 'CL-042', custody_place: 'القاهرة', at: '2026-12-30' });
  if (!H.D.db.prepare("SELECT count(*) c FROM custody_acks WHERE operation='OP-042'").get()) { }
  const ack = { mode: 'electronic', signer_kind: 'client', signer_name: 'مسؤول العميل', signer_role: 'العميل', by_user: 'u1' };
  const a1 = CF.recordClientAck('OP-042', ack);
  ok(a1 && a1.id, '١) الإقرار الأول اتسجل', JSON.stringify(a1).slice(0, 140));

  // ٢) نفس الضغطة تاني ⇒ نفس الإقرار، مش ٤٠٩
  let a2 = null, err = null;
  try { a2 = CF.recordClientAck('OP-042', ack); } catch (e) { err = e; }
  ok(!err, '٢) تكرار مطابق ما بيرميش ٤٠٩', err && (err.status + ' ' + err.message));
  ok(a2 && a2.existing === true && a2.id === a1.id, '٣) بيرجّع نفس الإقرار الموجود', JSON.stringify(a2 || {}).slice(0, 160));
  const cur = CF.ackOf('OP-042', 'client');
  ok(cur && cur.id === a1.id, '٤) لسه إقرار واحد ساري بنفس الرقم', cur && cur.id);

  // ٥) إقرار مختلف (اسم موقّع مختلف) ⇒ لسه ٤٠٩
  let err2 = null; try { CF.recordClientAck('OP-042', Object.assign({}, ack, { signer_name: 'شخص تاني' })); } catch (e) { err2 = e; }
  ok(err2 && err2.status === 409, '٥) إقرار مختلف لسه مرفوض ٤٠٩', err2 && err2.status);
  const cur2 = CF.ackOf('OP-042', 'client');
  ok(cur2 && cur2.signer_name === 'مسؤول العميل', '٦) الإقرار الموقّع ما اتكتبش فوقه', cur2 && cur2.signer_name);
} catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
