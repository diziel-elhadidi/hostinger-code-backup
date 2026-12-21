'use strict';
// UJ-EXP-01-6 — التفويض بالنيابة: الاسم والصفة والوقت، ولو اللي أقر مفوَّض لازم التفويض يبقى مكتوب.
const H = require('./_ujops');
const { D } = H.boot('exp016');
const CF = require('../custodyflow');
const t = H.harness();

const s = H.seed(D);
const cu = H.seedCustody(D, s);
CF.recordDriverAck(s.op, { name: 'سواق تجربة', by_user: 'driver1' });

console.log('== التفويض نفسه ==');
let threw = null;
try { CF.recordDelegation(s.op, { name: 'أحمد مندوب', by_user: 'ops1' }); } catch (e) { threw = e; }
t.ok('تفويض من غير صفة مرفوض', !!threw && /صفة/.test(threw.message), threw && threw.message);
threw = null;
try { CF.recordDelegation(s.op, { name: 'أحمد مندوب', role: 'مندوب', at: 'مش تاريخ', by_user: 'ops1' }); } catch (e) { threw = e; }
t.ok('وقت التفويض لازم تاريخ صحيح', !!threw && /تاريخ/.test(threw.message), threw && threw.message);
const d = CF.recordDelegation(s.op, { name: 'أحمد مندوب', role: 'مندوب مشتريات', at: '2026-12-20T07:30:00.000Z', doc: 'توكيل ٢٠٢٦', by_user: 'ops1' });
const row = D.db.prepare('SELECT * FROM custody WHERE code=?').get(cu);
t.ok('التفويض اتسجل على سجل العهدة بالاسم والصفة والوقت', row.delegate_name === 'أحمد مندوب' && row.delegate_role === 'مندوب مشتريات' && row.delegate_at === '2026-12-20T07:30:00.000Z');
t.ok('مستند التفويض متسجل', row.delegate_doc === 'توكيل ٢٠٢٦');

console.log('== البوابة: المفوَّض لازم تفويضه مكتوب ==');
const s2 = H.seed(D);
H.seedCustody(D, s2);
CF.recordDriverAck(s2.op, { name: 'سواق تجربة', by_user: 'driver1' });
CF.recordClientAck(s2.op, { mode: 'electronic', signer_kind: 'delegate', signer_name: 'محمود', signer_role: 'مدير', by_user: 'client1' });
const g = CF.gate(s2.op);
t.ok('إقرار مفوَّض من غير تفويض = البوابة مقفولة', g.conditions.find((c) => c.key === 'delegation').ok === false);
t.ok('والسبب مكتوب على الشرط', /تفويض/.test(g.conditions.find((c) => c.key === 'delegation').reason || ''));
CF.recordDelegation(s2.op, { name: 'محمود', role: 'مدير', at: '2026-12-20T08:00:00.000Z', by_user: 'ops1' });
t.ok('بعد تسجيل التفويض الشرط بيتحقق', CF.gate(s2.op).conditions.find((c) => c.key === 'delegation').ok === true);

console.log('== الشاشة ==');
const M = require('../meta');
t.ok('حقل «المفوَّض بالنيابة» على سجل العهدة', !!M.entities.custody.fields.find((f) => f.k === 'delegate_name'));
t.ok('حقل «صفة المفوَّض» على سجل العهدة', !!M.entities.custody.fields.find((f) => f.k === 'delegate_role'));
t.ok('حقل «وقت التفويض» على سجل العهدة', !!M.entities.custody.fields.find((f) => f.k === 'delegate_at'));
t.ok('مسار التفويض موجود في السيرفر', /custody' && p\[1\] && p\[2\] === 'delegation'/.test(H.read('custodyflow.js')));

t.done();
