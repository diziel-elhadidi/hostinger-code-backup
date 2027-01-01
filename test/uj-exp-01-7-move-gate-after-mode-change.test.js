'use strict';
// test/uj-exp-01-7-move-gate-after-mode-change.test.js — UJ-EXP-01-7 (٢٥ ديسمبر ٢٠٢٦)
// البند: بوابة التحرك من التحميل (المرحلة ١٠). الشرط الخامس «إقرار العميل بدفع العهدة»
// كان بيقارن **وضع الإقرار الحالي** بوضع الإقرار المسجّل، مش بيقيس وجود إقرار صحيح.
// النتيجة: أي نقلة العميل أقر عليها ورقيًا، وأول ما الإعداد يرجع «إلكتروني» (وهو الافتراضي)،
// البوابة تقفل تاني على نقلة متسجّلة ومتوقّعة — والتحرك من التحميل يقف.
//
// القاعدة الصح: الإعداد بيحكم **تسجيل إقرار جديد** (وده متطبق في recordClientAck)،
// مش بيبطّل إقرار اتسجل قبل كده برقم مستنده.
const H = require('./_ujops');
const { D } = H.boot('exp017');
const CF = require('../custodyflow');
const t = H.harness();

const setS = (k, v) => (D.setSetting ? D.setSetting(k, v) : D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)));

const s = H.seed(D);
H.seedCustody(D, s);                       // عهدة + حدث وصول للتحميل (مكان ووقت)
CF.recordDriverAck(s.op, { name: 'سواق تجربة', by_user: 'driver1' });

console.log('== الإقرار الورقي بيتسجل لما الإعدادات تسمح ==');
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد: «الإقرار الإلكتروني هو الأساس، والورقي بس لما العميل يطلبه»):
// الورقي مابقاش مفتوح بمجرد إن الإعداد «الاتنين» — لازم طلب مسجّل من العميل الأول.
// ده مش تغيير في هدف البند (تغيير الإعداد مايبطّلش إقرار اتسجل) — ده خطوة إعداد بقت مطلوبة.
setS('custody_client_ack_mode', 'both');
let paperNoReq = null;
try { CF.recordClientAck(s.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول تالت', doc_no: 'DOC-79', by_user: 'ops1' }); } catch (e) { paperNoReq = e; }
t.ok('ورقي من غير طلب العميل = مرفوض حتى ولو الإعداد «الاتنين»', !!paperNoReq && /ورقي/.test(paperNoReq.message), paperNoReq && paperNoReq.message);
CF.requestPaper(s.op, { requested_by: 'مسؤول العميل', source: 'portal' });
const paper = CF.recordClientAck(s.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', doc_no: 'DOC-77', by_user: 'ops1' });
t.ok('الإقرار الورقي اتسجل برقم مستنده', paper.mode === 'paper' && paper.doc_no === 'DOC-77');
t.ok('البوابة مفتوحة وقت ما الإعدادات «الاتنين»', CF.gate(s.op).ok === true, JSON.stringify(CF.gate(s.op).blocked));

console.log('== الإعداد يرجع للافتراضي «إلكتروني» — الإقرار المسجّل مايتبطّلش ==');
setS('custody_client_ack_mode', 'electronic');
const g = CF.gate(s.op);
const clientCond = (g.conditions || []).find((c) => c.key === 'client_ack');
t.ok('إقرار العميل المسجّل لسه متحقق بعد تغيير الإعداد', !!clientCond && clientCond.ok === true, clientCond);
t.ok('البوابة لسه مفتوحة — النقلة ماتتقفلش على إقرار اتسجل', g.ok === true, JSON.stringify(g.blocked));
t.ok('مفيش شرط «إقرار العميل» في قايمة المانع', !(g.blocked || []).some((x) => /إقرار العميل/.test(String(x))), JSON.stringify(g.blocked));

// (بديل الفحص القديم «الإعداد بيحكم التسجيل الجديد (الورقي مرفوض)»)
// القرار الجديد: اللي بيحكم هو **طلب العميل**، مش مفتاح الإعداد. فبنقيس الحالتين على نقلة نضيفة.
console.log('== الورقي في وضع «إلكتروني»: من غير طلب مرفوض، وبطلب بيتسجل ==');
const s3 = H.seed(D);
H.seedCustody(D, s3);
CF.recordDriverAck(s3.op, { name: 'سواق تجربة', by_user: 'driver1' });
setS('custody_client_ack_mode', 'electronic');
let threw = null;
try { CF.recordClientAck(s3.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول تاني', doc_no: 'DOC-78', by_user: 'ops1' }); } catch (e) { threw = e; }
t.ok('من غير طلب العميل: الورقي مرفوض حتى في وضع «إلكتروني»', !!threw && /ورقي/.test(threw.message), threw && threw.message);
CF.requestPaper(s3.op, { requested_by: 'مسؤول العميل', source: 'portal' });
const paperOk = CF.recordClientAck(s3.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', doc_no: 'DOC-78', by_user: 'ops1' });
t.ok('بطلب مسجّل من العميل: الورقي بيتسجل حتى ولو الإعداد «إلكتروني»', !!paperOk && paperOk.mode === 'paper', JSON.stringify(paperOk && paperOk.mode));

console.log('== عكس الحالة: إقرار إلكتروني والإعدادات ورقي ==');
const s2 = H.seed(D);
H.seedCustody(D, s2);
CF.recordDriverAck(s2.op, { name: 'سواق تجربة', by_user: 'driver1' });
setS('custody_client_ack_mode', 'both');
CF.recordClientAck(s2.op, { mode: 'electronic', signer_kind: 'client', signer_name: 'مسؤول العميل', by_user: 'client1' });
setS('custody_client_ack_mode', 'paper');
t.ok('إقرار إلكتروني مسجّل بيفضل محسوب بعد ما الإعداد يبقى «ورقي»', CF.gate(s2.op).ok === true, JSON.stringify(CF.gate(s2.op).blocked));

console.log('== شاشة الشروط (unload-ready) بتقرا نفس البوابة ==');
const src = H.read('stages.js');
t.ok('راوت unload-ready موجود وبيقرا custodyflow.gate', /unload-ready/.test(src) && /custodyflow'\)\.gate\(code\)/.test(src));

t.done();
