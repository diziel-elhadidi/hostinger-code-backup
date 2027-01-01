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
// ١ يناير ٢٠٢٧ (UJ-EXP-01-5): الفحص ده سؤاله عن **الإعداد** بس — فبياخد نقلة نضيفة.
// قبل كده كان بيستخدم s2 اللي عليها إقرار ورقي ساري، فكان بيقع على حماية «الإقرار الموقّع مايتكتبش فوقه»
// (custodyflow.js writeAck — CUSTODY-ACK-OVERWRITE) مش على الإعداد. الفحص كان بيقيس حاجة تانية.
setS('custody_client_ack_mode', 'paper');
const s4 = H.seed(D); H.seedCustody(D, s4);
threw = null;
try { CF.recordClientAck(s4.op, { mode: 'electronic', signer_kind: 'client', signer_name: 'مسؤول العميل', by_user: 'client1' }); } catch (e) { threw = e; }
t.ok('الإقرار الإلكتروني بيتسجل مهما كان الإعداد (هو الأساس)', !threw, threw && threw.message);
setS('custody_client_ack_mode', 'electronic');
const s5 = H.seed(D); H.seedCustody(D, s5);
CF.requestPaper(s5.op, { requested_by: 'مسؤول العميل', source: 'portal' });
const paper2 = CF.recordClientAck(s5.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', doc_no: 'DOC-13', by_user: 'ops1' });
t.ok('والورقي بيتسجل ولو الإعداد «إلكتروني» — بطلب العميل المسجّل', !!paper2 && paper2.mode === 'paper', JSON.stringify(paper2 && paper2.mode));
const s3 = H.seed(D); H.seedCustody(D, s3); CF.recordDriverAck(s3.op, { name: 'سواق تجربة', by_user: 'driver1' });
let threw3 = null;
try { CF.recordClientAck(s3.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', doc_no: 'DOC-15', by_user: 'ops1' }); } catch (e) { threw3 = e; }
t.ok('ومن غير طلب: الورقي مرفوض في أي إعداد', !!threw3 && /ورقي/.test(threw3.message), threw3 && threw3.message);

console.log('== الإقرار القديم بيتحفظ ملغي مش بيتمسح ==');
setS('custody_client_ack_mode', 'both');
const before = D.db.prepare("SELECT COUNT(*) n FROM custody_acks WHERE operation=? AND party='client'").get(s2.op).n;
// من غير replace: مرفوض 409 — الحماية ما اتضعفتش
let threw4 = null;
try { CF.recordClientAck(s2.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول تالت', doc_no: 'DOC-16', by_user: 'ops1' }); } catch (e) { threw4 = e; }
t.ok('من غير استبدال صريح: الإقرار الساري مابيتكتبش فوقه (409)', !!threw4 && threw4.status === 409, threw4 && threw4.message);
// الاستبدال المتعمد بس بـ replace:true (مسار إداري صريح) — من غيره 409 والإقرار القديم يفضل زي ما هو
CF.recordClientAck(s2.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول تاني', doc_no: 'DOC-14', by_user: 'ops1', replace: true });
const after = D.db.prepare("SELECT COUNT(*) n FROM custody_acks WHERE operation=? AND party='client'").get(s2.op).n;
const live = D.db.prepare("SELECT COUNT(*) n FROM custody_acks WHERE operation=? AND party='client' AND void=0").get(s2.op).n;
const voided = D.db.prepare("SELECT COUNT(*) n FROM custody_acks WHERE operation=? AND party='client' AND void=1").get(s2.op).n;
t.ok('الإقرار الجديد بيبدل القديم من غير مسح', after === before + 1 && live === 1, 'before=' + before + ' after=' + after + ' live=' + live);
t.ok('والقديم متحفظ ملغي بسبب (مش متمسح)', voided === before, 'voided=' + voided);

console.log('== الشاشة ==');
t.ok('شاشة العميل بتستقبل الإقرار (portal)', /recordClientAck\(code/.test(H.read('portal.js')));
t.ok('حالة العهدة بتظهر للعميل في تفاصيل الرحلة', /custody_state/.test(H.read('portal.js')));

t.done();
