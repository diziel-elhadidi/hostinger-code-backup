'use strict';
// ============================================================================
// البند: «تحقق آلي من السجل التجاري/البطاقة الضريبية» (Automatic CR / tax-card verification)
//
// فحص الاسم قبل البناء: المستندات موجودة (attachments entity='parties'، وSERVICE_PROVIDER_DOCS
// في onboard.js: السجل التجاري + البطاقة الضريبية)، والحقول موجودة في meta.js
// (parties.commercial_reg · parties.tax_no)، وفي veriflog.js سجل تحقق لكل حساب، وفي docscore.js
// درجة مستندات. اللي مش موجود: **التحقق نفسه** — مفيش فحص لصيغة الأرقام ولا تطابق الاسم ولا
// رفض للناقص ولا بوابة تشغّل/توقف التحقق.
//
// اللي بيثبته الاختبار:
//   ١) البوابة مقفولة افتراضيًا: من غير مفتاح، التحقق بيترفض ومافيش أي كتابة.
//   ٢) المطابق (مستندين + رقم سجل صحيح + رقم ضريبي ٩ أرقام + اسم متطابق) = «مطابق».
//   ٣) الناقص (مستند مش مرفوع، أو رقم غلط) = «ناقص».
//   ٤) الاسم المش متطابق = «غير مطابق».
//   ٥) رفض الناقص: إدارة/تنفيذي بس، وعلى طرف **مش معتمد** بس.
//
//   node test/docverify-auto-check.test.js
// ============================================================================
const H = require('./_stubdb');
const env = H.install();
const D = env.D;
const { ok, done } = H.runner();

D.db.exec('CREATE TABLE parties (code TEXT PRIMARY KEY, name TEXT, type TEXT, kind TEXT, supplier_class TEXT, approval TEXT, status TEXT, commercial_reg TEXT, tax_no TEXT)');
D.db.exec('CREATE TABLE attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT, ref_code TEXT, kind TEXT, name TEXT, created_at TEXT)');
const P = (c, n, cr, tx, appr) => D.db.prepare('INSERT INTO parties(code,name,type,kind,supplier_class,approval,status,commercial_reg,tax_no) VALUES(?,?,?,?,?,?,?,?,?)').run(c, n, 'مورد', 'supplier', 'عام', appr, 'نشط', cr, tx);
P('SUP-1', 'شركة النور للتوريدات', '123456', '123456789', 'قيد المراجعة');
P('SUP-2', 'مؤسسة الصفا', '987654', null, 'قيد المراجعة');
P('SUP-3', 'شركة الدلتا', '112233', '98765432', 'قيد المراجعة');
P('SUP-4', 'شركة الأمل', '556677', '111222333', 'معتمد');
const A = (ref, kind, name) => D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,created_at) VALUES(?,?,?,?,?)').run('parties', ref, kind, name, new Date().toISOString());
A('SUP-1', 'السجل التجاري', 'السجل التجاري — شركة النور للتوريدات');
A('SUP-1', 'البطاقة الضريبية', 'البطاقة الضريبية — شركة النور للتوريدات');
A('SUP-2', 'السجل التجاري', 'السجل التجاري — مؤسسة الصفا');
A('SUP-3', 'السجل التجاري', 'السجل التجاري — شركة الدلتا');
A('SUP-3', 'البطاقة الضريبية', 'البطاقة الضريبية — شركة الدلتا');
A('SUP-4', 'السجل التجاري', 'السجل التجاري — شركة مختلفة تماما');
A('SUP-4', 'البطاقة الضريبية', 'البطاقة الضريبية — شركة مختلفة تماما');

const DV = require('../docverify');
const OPS = { username: 'ops1', role: 'operations' };
const ADMIN = { username: 'admin1', role: 'admin' };

// ---------- ١: البوابة مقفولة افتراضيًا ----------
const g0 = DV.gate();
ok(g0.open === false && /مفتاح/.test(g0.reason), 'البوابة مقفولة افتراضيًا لعدم وجود مفتاح', g0);
let locked = null;
try { DV.verify('SUP-1', OPS); } catch (e) { locked = e; }
ok(!!locked && locked.status === 403, 'التحقق مرفوض والباب مقفول (403)', locked && locked.message);
ok(D.db.prepare('SELECT COUNT(*) c FROM doc_verifications').get().c === 0, 'مفيش أي نتيجة اتكتبت والباب مقفول');

// ---------- ٢+٣+٤: بعد فتح البوابة ----------
env.settings.docverify_key = 'test-gate-key';
env.settings.docverify_enabled = '1';
ok(DV.gate().open === true, 'البوابة بتفتح بالمفتاح + التشغيل', DV.gate());
const r1 = DV.verify('SUP-1', OPS);
ok(r1.verdict === 'مطابق' && r1.reasons.length === 0, 'المستندين + الأرقام الصح = مطابق', r1);
const r2 = DV.verify('SUP-2', OPS);
ok(r2.verdict === 'ناقص' && r2.reasons.some((x) => x.includes('البطاقة الضريبية')), 'بطاقة ضريبية ناقصة = ناقص', r2.reasons);
const r3 = DV.verify('SUP-3', OPS);
ok(r3.verdict === 'ناقص' && r3.reasons.some((x) => x.includes('٩ أرقام')), 'رقم ضريبي ٨ أرقام = ناقص', r3.reasons);
const r4 = DV.verify('SUP-4', OPS);
ok(r4.verdict === 'غير مطابق' && r4.reasons.some((x) => x.includes('مش متطابق')), 'اسم المستند مختلف = غير مطابق', r4.reasons);
ok(D.db.prepare('SELECT COUNT(*) c FROM doc_verifications').get().c === 4, 'كل نتيجة اتسجلت في doc_verifications');
ok(env.audit.some((x) => x.a === 'doc_verify' && x.c === 'SUP-1'), 'كل تحقق اتسجل في التدقيق');

// ---------- ٥: رفض الناقص ----------
let opsReject = null;
try { DV.reject('SUP-2', { reason: 'بطاقة ضريبية ناقصة' }, OPS); } catch (e) { opsReject = e; }
ok(!!opsReject && opsReject.status === 403, 'الأوبريشن مايرفضش طرف (403)', opsReject && opsReject.message);
let approvedReject = null;
try { DV.reject('SUP-4', { reason: 'اسم مختلف' }, ADMIN); } catch (e) { approvedReject = e; }
ok(!!approvedReject && approvedReject.status === 400, 'طرف معتمد مايترفضش من شاشة التحقق', approvedReject && approvedReject.message);
const rej = DV.reject('SUP-2', { reason: 'بطاقة ضريبية ناقصة' }, ADMIN);
ok(rej.approval === 'مرفوض', 'الطرف الناقص بيترفض بأمر الإدارة', rej);
ok(D.db.prepare("SELECT approval FROM parties WHERE code='SUP-2'").get().approval === 'مرفوض', 'الرفض مكتوب على الطرف فعلاً');
let noRun = null;
try { DV.reject('SUP-3', {}, ADMIN); } catch (e) { noRun = e; }
ok(!!noRun && noRun.status === 400, 'الرفض من غير سبب بيترفض', noRun && noRun.message);

// ---------- الطابور ----------
const pend = DV.pending();
ok(Array.isArray(pend.rows) && pend.rows.every((r) => String(r.approval) !== 'معتمد'), 'طابور التحقق فيه الأطراف غير المعتمدة بس', pend.rows.map((r) => r.code));

// ---------- منطق نقي ----------
ok(DV.checkCommercialReg('123456').ok === true && DV.checkCommercialReg('12345').ok === false, 'صيغة السجل التجاري: ٦ أرقام على الأقل');
ok(DV.checkTaxNo('123456789').ok === true && DV.checkTaxNo('12345678').ok === false, 'الرقم الضريبي ٩ أرقام بالظبط');
ok(DV.checkTaxNo('١٢٣٤٥٦٧٨٩').ok === true, 'الأرقام العربية الهندية بتتحول قبل الفحص');
ok(DV.nameSimilar('شركة النور للتوريدات', 'السجل التجاري — شركة النور للتوريدات') >= 0.6, 'تشابه الاسم بيعدّي للاسم المطابق');
ok(DV.nameSimilar('شركة النور للتوريدات', 'مؤسسة الصفا') < 0.2, 'تشابه الاسم بيقل للأسماء المختلفة');
done('docverify-auto-check');
