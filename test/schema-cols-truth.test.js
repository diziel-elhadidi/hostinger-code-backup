'use strict';
// build/SCHEMA-COLS-TRUTH — ٢٢ ديسمبر ٢٠٢٦
// تلات أعمدة الكود بيقراها ومش موجودة في الكود ولا في قاعدة الإنتاج:
//   parties.kind · attachments.status · operations.client
// الإصلاح: الاستعلام يقرا الحقيقة الموجودة (parties.type · attachments.review · offers.client / trucks.supplier)
// مش عمود فاضي بيتضاف للقاعدة. كل تأكيد هنا بيفشل قبل الإصلاح وبينجح بعده.
const H = require('./_ujops');
const { D } = H.boot('cols-truth');
// SCHEMA-COLS-TRUTH-TEST-BROKEN (2026-12-25): البوت كان بيعمل قاعدة من تعريفات الكيانات بس (db.js:482 بينادي
// schemaboot بـschema:false)، فالجداول اللي في schema.sql بس (load_posts · campaigns · client_addresses …)
// مش موجودة، وأول INSERT في الفيكستشر كان بيموت بـERR_SQLITE_ERROR قبل أي تأكيد. المخطط الكامل (IF NOT EXISTS) هنا.
require('../schemaboot').applyOn(D.db);
const h = H.harness();
const db = D.db;
const s = H.seed(D);

// مالك + عربية باسمه + حمل منشور (لوحة الأحمال للملاك)
const owner = H.code(D.insert('parties', { name: 'مالك تجربة', type: 'مالك فرد', phone: '01000000009', status: 'نشط', approval: 'معتمد' }, 'test'));
D.insert('trucks', { head_plate: 'OWN-9', type: 'تريلا', supplier: owner, status: 'متاحة' }, 'test');
db.prepare("INSERT INTO load_posts(code,from_place,to_place,cargo,tons,status,published_by,published_at,created_at) VALUES('LDT1','القاهرة','الإسكندرية','حديد',30,'منشور','test',?,?)").run(D.now(), D.now());
// مستند على الطرف (attachments ملهاش status — فيها review)
db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,stored,created_at,created_by) VALUES('parties',?,?,?,?,?,'test')").run(s.client, 'سجل تجاري', 'سجل تجاري.pdf', 'att/test/cr.pdf', D.now());

const LB = require('../loadboard');
const DV = require('../docverify');
const IDV = require('../idverify');
const WD = require('../weightdeficit');
const AS = require('../assist');

// ١) parties.kind — لوحة أحمال المالك
let boardErr = null, board = null;
try { board = LB.boardFor(owner); } catch (e) { boardErr = (e && e.message) || String(e); }
h.ok(!boardErr, 'لوحة الأحمال بتفتح للمالك (parties.type = مالك فرد)', boardErr);
h.ok(Array.isArray(board), 'لوحة الأحمال بترجع قايمة مش خطأ', JSON.stringify(board));

// ١ب) الحارس ما اتفكّش: العميل لسه ممنوع من لوحة الملاك
let clientErr = null;
try { LB.boardFor(s.client); } catch (e) { clientErr = (e && e.message) || String(e); }
h.ok(/للملاك/.test(String(clientErr)), 'العميل لسه ممنوع من لوحة الملاك (الحارس شغال)', clientErr);

// ٢) نفس العمود — التحقق من السجل التجاري (المسار الحقيقي: verify)
try { db.prepare("INSERT INTO settings(k,v) VALUES('docverify_key','t'),('docverify_enabled','1') ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(); } catch (e) { /* الإعداد بيتكتب في مكان تاني */ }
let dvErr = null;
try { DV.verify(s.client, { username: 'tester', role: 'admin' }); } catch (e) { dvErr = (e && e.message) || String(e); }
h.ok(!dvErr || !/الطرف غير موجود/.test(dvErr), 'التحقق بيرى الطرف بدل «الطرف غير موجود»', dvErr);

// ٣) attachments.status
const docs = IDV.docsFromEntity('parties', s.client);
h.ok(docs.length === 1 && docs[0].kind === 'سجل تجاري', 'docsFromEntity بترجع مستندات الطرف', JSON.stringify(docs));

// ٤) operations.client — فحص عجز الوزن
const wd = WD.check(s.op, 'test');
h.ok(wd && wd.ok === true && wd.why !== 'DB', 'فحص عجز الوزن بيشتغل مش بيرجع DB', JSON.stringify(wd));

// ٥) نفس العمود — شحنات العميل في المساعد (portal)
let ans = null, ansErr = null;
try { ans = AS.answer({ u: { role: 'portal', party: s.client } }, 'p_shipment'); } catch (e) { ansErr = (e && e.message) || String(e); }
h.ok(!ansErr && ans && Array.isArray(ans.rows) && ans.rows.length > 0, 'العميل بيشوف شحناته في المساعد', ansErr || JSON.stringify(ans && ans.rows));

h.done();
