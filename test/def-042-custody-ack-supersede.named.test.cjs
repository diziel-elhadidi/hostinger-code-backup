'use strict';
// DEF-042 (٣١ ديسمبر ٢٠٢٦): إقرار العميل بدفع العهدة — أي إقرار تاني على نفس النقلة كان بيترفض ٤٠٩
// «فيه إقرار ساري بالفعل للطرف client»، فإقرار إلكتروني بعد ورقي (أو العكس) ماكانش بيتسجل أبدًا
// والبوابة تفضل مقفولة على دليل قديم. الفحص بينادي الكود الحقيقي (custodyflow.recordClientAck) ويقرا الجدول.
const N = require('./_named')('DEF-042');
const H = require('./_ujops');
const { D } = H.boot('def042');
const CF = require('../custodyflow');

const s = H.seed(D);
H.seedCustody(D, s);
const setS = (k, v) => (D.setSetting ? D.setSetting(k, v) : D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)));
setS('custody_client_ack_mode', 'both');
// الزرع لازم يكون حقيقي: الطرف وسجل العهدة في الجدول، ومفيش إقرار قبل أي نداء.
const _pre = D.db.prepare("SELECT (SELECT COUNT(*) FROM parties WHERE code=?) p, (SELECT COUNT(*) FROM custody WHERE operation=?) c, (SELECT COUNT(*) FROM custody_acks WHERE operation=?) a").get(s.client, s.op, s.op);
N.ok(_pre.p === 1 && _pre.c === 1 && _pre.a === 0, 'الزرع حقيقي: الطرف والعهدة موجودين ومفيش إقرار قبل كده', JSON.stringify(_pre));

const rows = () => D.db.prepare("SELECT id, mode, signer_name, void, void_reason FROM custody_acks WHERE operation=? AND party='client' ORDER BY id").all(s.op);
const live = () => rows().filter((r) => !Number(r.void));

// ١) الأساس: إقرار ورقي موقّع (الورقي بيتطلب من العميل الأول — قرار محمد ٢٨ ديسمبر)
CF.requestPaper(s.op, { requested_by: 'مسؤول العميل', source: 'portal' });
const paper = CF.recordClientAck(s.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', doc_no: 'DOC-12', by_user: 'ops1' });
N.ok(paper && paper.mode === 'paper', 'الإقرار الورقي اتسجل', JSON.stringify(paper && paper.mode));
N.ok(live().length === 1, 'إقرار ساري واحد', JSON.stringify(rows()));

// ٢) إقرار إلكتروني على نفس الطرف: كان بيرمي ٤٠٩ — لازم يتسجل ويحل محل القديم (القديم يفضل ملغي مش متمسوح)
let threw = null, elec = null;
try { elec = CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'client', signer_name: 'مسؤول العميل', by_user: 'client1' }); } catch (e) { threw = e; }
N.ok(!threw, 'الإقرار الإلكتروني بعد الورقي عدّى (كان ٤٠٩ إقرار ساري بالفعل)', threw && threw.message);
N.ok(elec && elec.mode === 'electronic', 'الإقرار الجديد متسجل إلكتروني', JSON.stringify(elec && elec.mode));
const r2 = rows();
N.ok(r2.length === 2 && live().length === 1, 'صفّين في الجدول وإقرار ساري واحد بس', JSON.stringify(r2));
const old = r2[0] || {};
N.ok(Number(old.void) === 1 && !!old.void_reason, 'الإقرار القديم اتحفظ ملغي بسبب مكتوب (مفيش مسح ولا كتابة فوق)', JSON.stringify(old));
N.ok(live()[0].mode === 'electronic', 'الساري هو الإلكتروني', JSON.stringify(live()));

// ٣) تكرار نفس الإقرار بالحرف (دبل-تاب) ⇒ مفيش صف جديد ومفيش خطأ
const before = rows().length;
let again = null; threw = null;
try { again = CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'client', signer_name: 'مسؤول العميل', by_user: 'client1' }); } catch (e) { threw = e; }
N.ok(!threw && rows().length === before, 'نفس الإقرار تاني مايعملش صف جديد (idempotent)', threw ? threw.message : ('rows ' + before + '→' + rows().length));
N.ok(again && again.id === live()[0].id, 'وبيرجّع الإقرار الساري نفسه', JSON.stringify(again && again.id));

// ٤) إقرار إلكتروني لشخص تاني على نفس النقلة ⇒ مرفوض (توقيع مش تصحيح) — CUSTODY-ACK-OVERWRITE
let e2 = null;
try { CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'client', signer_name: 'حد تاني', signer_role: 'العميل', by_user: 'client1' }); } catch (e) { e2 = e; }
N.ok(!!e2 && e2.status === 409, 'إقرار إلكتروني لشخص تاني اترفض ٤٠٩ (التوقيع مايتكتبش فوقه)', e2 && (e2.status + ' ' + e2.message).slice(0, 160));
N.ok(rows().length === before && live().length === 1 && String(live()[0].signer_name) === 'مسؤول العميل', 'والساري فضل زي ما هو', JSON.stringify(live()));

// ٤أ) إقرار من المفوَّض بدل العميل (نوع الموقّع مختلف) ⇒ مسموح: تغيير صفة مش توقيع فوق توقيع
const dele = CF.recordClientAck(s.op, { mode: 'electronic', signer_kind: 'delegate', signer_name: 'مندوب العميل', signer_role: 'مندوب', by_user: 'client1' });
N.ok(!!dele && live().length === 1 && String(live()[0].signer_name) === 'مندوب العميل', 'إقرار المفوَّض بيستبدل إقرار العميل (الساري واحد)', JSON.stringify(rows()));

// ٤ب) تغيير الوضع (إلكتروني ← ورقي) بعد طلب العميل ⇒ استبدال مشروع، والساري واحد
CF.requestPaper(s.op, { requested_by: 'مسؤول العميل', source: 'portal' });
const backPaper = CF.recordClientAck(s.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', doc_no: 'DOC-55', by_user: 'ops1' });
N.ok(!!backPaper && backPaper.mode === 'paper' && live().length === 1, 'الورقي بيستبدل الإلكتروني بعد طلب العميل (الساري واحد)', JSON.stringify(rows()));

// ٥) الاستبدال الإداري الصريح لسه شغال وبيسجل سببه
const adm = CF.recordClientAck(s.op, { mode: 'paper', signer_kind: 'client', signer_name: 'مسؤول العميل', doc_no: 'DOC-77', by_user: 'ops1', replace: true });
N.ok(!!adm && live().length === 1, 'الاستبدال الصريح (replace) لسه بيعمل إقرار ساري واحد', JSON.stringify(rows()));

// ٦) بوابة التحرك بتقرا الإقرار الساري — مفيش «مفيش إقرار» بعد الاستبدال
const g = CF.gate(s.op).conditions.find((c) => c.key === 'client_ack');
N.ok(g && g.ok === true, 'شرط «إقرار العميل» متحقق بعد الاستبدال', JSON.stringify(g));

// ٧) الأثر في سجل التدقيق: كل إقرار وكل إلغاء مسجلين
const audits = D.db.prepare("SELECT action FROM audit WHERE code=? AND action LIKE 'custody_ack%'").all(s.op).map((r) => r.action);
N.ok(audits.filter((a) => a === 'custody_ack').length >= 3, 'كل إقرار اتسجل في التدقيق', JSON.stringify(audits));

N.done();
