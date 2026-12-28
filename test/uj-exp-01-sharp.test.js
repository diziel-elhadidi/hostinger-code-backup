'use strict';
// test/uj-exp-01-sharp.test.js — UJ-EXP-01 (دليل أحدّ)
// الشرط الخامس (إقرار العميل بدفع العهدة) كان بيقارن **وضع الإعداد الحالي** بوضع الإقرار المسجّل،
// فأول ما الإعداد يرجع «إلكتروني» (وهو الافتراضي) نقلة العميل أقر عليها ورقيًا كانت تتقفل تاني.
// القاعدة: الإعداد يحكم تسجيل إقرار جديد، مش يبطّل إقرار صحيح اتسجل.
// الأب: e7415252^ (modeOk بيقارن الإعداد) · البناء: e7415252.
const H = require('./_ujops');
const { D } = H.boot('exp01sharp');
const CF = require('../custodyflow');
const t = H.harness();
const setS = (k, v) => (D.setSetting ? D.setSetting(k, v) : D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)));

const s = H.seed(D);
H.seedCustody(D, s);
CF.recordDriverAck(s.op, { name: 'سواق تجربة', by_user: 'driver1' });

setS('custody_client_ack_mode', 'both');
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد: الإقرار الإلكتروني هو الأساس): الورقي بقى بطلب مسجّل من العميل.
CF.requestPaper(s.op, { requested_by: 'مسؤول العميل', source: 'portal' });
const paper = CF.recordClientAck(s.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', doc_no: 'DOC-S1', by_user: 'ops1' });
t.ok('إقرار العميل الورقي اتسجل برقم مستنده', paper.mode === 'paper' && paper.doc_no === 'DOC-S1', JSON.stringify(paper));
t.ok('البوابة مفتوحة وقت الإعداد «الاتنين»', CF.gate(s.op).ok === true, JSON.stringify(CF.gate(s.op).blocked));

setS('custody_client_ack_mode', 'electronic');
const g = CF.gate(s.op);
const cond = (g.conditions || []).find((c) => c.key === 'client_ack');
t.ok('شرط إقرار العميل لسه متحقق بعد رجوع الإعداد للافتراضي', !!cond && cond.ok === true, cond);
t.ok('البوابة لسه مفتوحة — النقلة ماتتقفلش على إقرار اتسجل', g.ok === true, JSON.stringify(g.blocked));
t.ok('«إقرار العميل» مش في قايمة المانع', !(g.blocked || []).some((x) => /إقرار العميل/.test(String(x))), JSON.stringify(g.blocked));

// (بديل الفحص القديم «الإعداد بيحكم التسجيل الجديد»: الحاكم بقى طلب العميل، مش مفتاح الإعداد)
const paper2 = CF.recordClientAck(s.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول تاني', doc_no: 'DOC-S2', by_user: 'ops1' });
t.ok('ورقي جديد بطلب مسجّل: بيتسجل ويبدل اللي قبله (مش مرفوض)', !!paper2 && paper2.mode === 'paper' && paper2.doc_no === 'DOC-S2', JSON.stringify(paper2 && paper2.doc_no));
const s2n = H.seed(D); H.seedCustody(D, s2n); CF.recordDriverAck(s2n.op, { name: 'سواق تجربة', by_user: 'driver1' });
let threw = null;
try { CF.recordClientAck(s2n.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول تاني', doc_no: 'DOC-S3', by_user: 'ops1' }); } catch (e) { threw = e; }
t.ok('ورقي من غير طلب العميل: مرفوض', !!threw && /ورقي/.test(threw.message), threw && threw.message);

t.done();
