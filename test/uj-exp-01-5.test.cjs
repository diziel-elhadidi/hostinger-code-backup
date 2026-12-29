'use strict';
// UJ-EXP-01-5 — إقرار العميل بدفع العهدة: مسار إلكتروني من التطبيق ومسار ورقي موقّع، والاتنين بيمروا من مكان واحد.
const H = require('./_ujops');
const { D } = H.boot('exp015');
const CF = require('../custodyflow');
const t = H.harness();

const setS = (k, v) => (D.setSetting ? D.setSetting(k, v) : D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)));
const s = H.seed(D);
H.seedCustody(D, s);

console.log('== الإقرار الإلكتروني ==');
t.ok('قبل الإقرار: العميل مقفول عليه شرط البوابة', CF.gate(s.op).conditions.find((c) => c.key === 'client_ack').ok === false);
const ack = CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'client', signer_name: 'مسؤول العميل', by_user: 'client1', ip: '127.0.0.1' });
t.ok('الإقرار اتسجل باسم العميل ووقته', ack.signer_name === 'مسؤول العميل' && ack.party === 'client' && !!ack.at);
t.ok('المسار متسجل إلكتروني', ack.mode === 'electronic');
t.ok('شرط «إقرار العميل بدفع العهدة» بقى متحقق', CF.gate(s.op).conditions.find((c) => c.key === 'client_ack').ok === true);

console.log('== المسار الورقي ==');
setS('custody_client_ack_mode', 'both');
const s2 = H.seed(D);
H.seedCustody(D, s2);
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد: الإقرار الإلكتروني هو الأساس): الورقي بقى بطلب مسجّل من العميل.
CF.requestPaper(s2.op, { requested_by: 'مسؤول العميل', source: 'portal' });
let threw = null;
try { CF.recordClientAck(s2.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', by_user: 'ops1' }); } catch (e) { threw = e; }
t.ok('الورقي من غير رقم مستند أو صورة مرفوض', !!threw && /رقم المستند|صورة/.test(threw.message), threw && threw.message);
const paper = CF.recordClientAck(s2.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', doc_no: 'DOC-12', by_user: 'ops1' });
t.ok('الورقي برقم المستند بيتسجل', paper.mode === 'paper' && paper.doc_no === 'DOC-12');

console.log('== الإعداد مايقفلش الإلكتروني، والورقي بطلب العميل ==');
// (بديل الفحصين القديمين «الإعدادات بتقفل المسار»: مفتاح الإعداد مش هو الحاكم — طلب العميل هو الحاكم)
setS('custody_client_ack_mode', 'paper');
// ٢٩ ديسمبر ٢٠٢٦: الإعداد مش هو الحاكم — بنجرّب على نقلة جديدة عشان مفيش إقرار ساري عليها
const s4 = H.seed(D); H.seedCustody(D, s4);
threw = null;
try { CF.recordClientAck(s4.op, { mode: 'electronic', signer_kind: 'client', signer_name: 'مسؤول العميل', by_user: 'client1' }); } catch (e) { threw = e; }
t.ok('الإقرار الإلكتروني بيتسجل مهما كان الإعداد (هو الأساس)', !threw, threw && threw.message);
setS('custody_client_ack_mode', 'electronic');
CF.requestPaper(s4.op, { requested_by: 'مسؤول العميل', source: 'portal' });
let threwPaper = null;
try { CF.recordClientAck(s4.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', doc_no: 'DOC-13', by_user: 'ops1' }); } catch (e) { threwPaper = e; }
t.ok('إقرار جديد فوق موقّع ساري مرفوض بالصمت (٤٠٩)', !!threwPaper && threwPaper.code === 'CUSTODY_ACK_EXISTS', threwPaper && threwPaper.code);
const paper2 = CF.recordClientAck(s4.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', doc_no: 'DOC-13', by_user: 'ops1', replace: true });
t.ok('والورقي بيتسجل ولو الإعداد «إلكتروني» — بطلب العميل المسجّل + استبدال صريح', !!paper2 && paper2.mode === 'paper', JSON.stringify(paper2 && paper2.mode));
const s4live = D.db.prepare("SELECT COUNT(*) n FROM custody_acks WHERE operation=? AND party='client' AND void=0").get(s4.op).n;
const s4all = D.db.prepare("SELECT COUNT(*) n FROM custody_acks WHERE operation=? AND party='client'").get(s4.op).n;
t.ok('الاستبدال الصريح: إقرار ساري واحد بس، والقديم متحفظ ملغي مش متمسوح', s4live === 1 && s4all === 2, 'live=' + s4live + ' all=' + s4all);
const s3 = H.seed(D); H.seedCustody(D, s3); CF.recordDriverAck(s3.op, { name: 'سواق تجربة', by_user: 'driver1' });
let threw3 = null;
try { CF.recordClientAck(s3.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', doc_no: 'DOC-15', by_user: 'ops1' }); } catch (e) { threw3 = e; }
t.ok('ومن غير طلب: الورقي مرفوض في أي إعداد', !!threw3 && /ورقي/.test(threw3.message), threw3 && threw3.message);

console.log('== الإقرار القديم بيتحفظ ملغي مش بيتمسح ==');
setS('custody_client_ack_mode', 'both');
const before = D.db.prepare("SELECT COUNT(*) n FROM custody_acks WHERE operation=? AND party='client'").get(s2.op).n;
CF.recordClientAck(s2.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول تاني', doc_no: 'DOC-14', by_user: 'ops1', replace: true });
const after = D.db.prepare("SELECT COUNT(*) n FROM custody_acks WHERE operation=? AND party='client'").get(s2.op).n;
const live = D.db.prepare("SELECT COUNT(*) n FROM custody_acks WHERE operation=? AND party='client' AND void=0").get(s2.op).n;
t.ok('الاستبدال الصريح بيبدل القديم من غير مسح', after === before + 1 && live === 1, 'before=' + before + ' after=' + after + ' live=' + live);

console.log('== الشاشة ==');
t.ok('شاشة العميل بتستقبل الإقرار (portal)', /recordClientAck\(code/.test(H.read('portal.js')));
t.ok('حالة العهدة بتظهر للعميل في تفاصيل الرحلة', /custody_state/.test(H.read('portal.js')));

t.done();
