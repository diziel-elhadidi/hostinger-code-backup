'use strict';
// ============================================================================
// بند المستندات المعتمدة (١٩ ديسمبر ٢٠٢٦) — فحص ساكن للكود اللي اتنفّذ على التيست.
// القايمة اللي محمد اعتمدها: شروط الخدمة · عقد خدمة للعميل الشركة · إقرار حد ائتماني ·
// ملكية العربية · الفحص الفني · عقد الوكالة · إقرار سرية (٤ أطراف) · مستندات الموظف ·
// المخدرات والفيش إجباريين للسواق · تصاريح الموانئ والمعابر · مستندات المالك اختيارية.
//   node test/docs-1219.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');
const R = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DQ = R('docreq.js'), ONB = R('onboard.js'), META = R('meta.js'), PLACES = R('places.js'), PORTAL = R('portal.js'), HR = R('hr.js'), APP = R('public/app.js'), JOIN = R('public/join.html'), SERVER = R('server.js');

// ---- ١) شروط الخدمة وقت التسجيل، محفوظة بتاريخ وإصدار ----
ok(/CREATE TABLE IF NOT EXISTS terms_accept/.test(ONB), 'جدول terms_accept موجود (تاريخ + إصدار + مصدر)');
// 2026-12-24 (أمر-٣٠٥): السلوك اتغيّر بأمر لاحق — التسجيل بيمشي والحساب بيتعلّم terms_need،
// والموافقة بتتطلب عند أول دخول. التيست القديم كان بيختبر السلوك المرفوض.
ok(/const _termsOk = \(b\.accept_terms === true\)/.test(ONB) && /UPDATE users SET terms_need=1 WHERE id=/.test(ONB), 'الموافقة على الشروط مطلوبة — بتتسجل عند التسجيل أو بتتطلب عند أول دخول (أمر-٣٠٥)');
ok(/need_terms_accept: true/.test(ONB), 'الرد بيقول للواجهة إنها محتاجة شاشة موافقة (need_terms_accept)');
ok(/p\[0\] === 'terms' && method === 'GET'/.test(ONB), 'GET /api/terms بيرجّع الإصدار والتاريخ والرابط');
ok(/recordTerms\(uid, \(signupOf\(uid\) \|\| \{\}\)\.id, kind, b, req, ip, 'web'\)/.test(ONB), 'الموافقة بتتسجل على الحساب بعد إنشائه');
ok(/id="terms"/.test(JOIN) && /accept_terms: \$\('terms'\)\.checked/.test(JOIN), 'فورم التسجيل فيه شيك بوكس شروط الخدمة وبيبعت accept_terms');

// ---- ٢) عقد خدمة موقّع للعميل الشركة ----
ok(/CLIENT_SERVICE_CONTRACT = 'عقد خدمة موقّع'/.test(DQ), 'نوع «عقد خدمة موقّع» معرّف في docreq');
ok(/client: \[[\s\S]{0,400}?DQ\.CLIENT_SERVICE_CONTRACT/.test(ONB), 'عقد الخدمة مطلوب في مستندات العميل الشركة');

// ---- ٣) إقرار حد ائتماني ----
ok(/CREDIT_ACK = 'إقرار حد ائتماني'/.test(DQ), 'نوع «إقرار حد ائتماني» معرّف في docreq');
ok(/CREATE TABLE IF NOT EXISTS credit_acks/.test(PORTAL), 'جدول credit_acks موجود (الحد + الأيام + التوقيع)');
ok(/p\[1\] === 'credit-ack' && !p\[2\]/.test(PORTAL), 'مسار /api/portal/credit-ack للقراءة والتوقيع');
ok(/const _ack = creditAckValid\(party\); if \(!_ack\.ok\) throw bad\('البيع الآجل محتاج/.test(PORTAL), 'الطلب الآجل مرفوض من غير إقرار موقّع على الحد الحالي');

// ---- ٤ و٥) مستندات الشاحنة: ملكية/عقد شراء + فحص فني ----
ok(/TRUCK_OWNERSHIP = 'ملكية العربية \/ عقد الشراء'/.test(DQ), 'نوع «ملكية العربية / عقد الشراء» معرّف');
ok(/TRUCK_INSPECTION = 'فحص فني'/.test(DQ), 'نوع «فحص فني» معرّف');
ok(/concat\(require\('\.\/docreq'\)\.ALL\)/.test(META), 'أنواع المستندات الجديدة مضافة لأنواع المرفقات في meta');
ok(/فحص فني/.test(DQ) && !/فحص فني[^\n]*0\]/.test(ONB), 'الفحص الفني مش إجباري في أي قايمة تسجيل (اختياري)');

// ---- ٦) عقد الوكالة الموقّع ----
ok(/AGENCY_CONTRACT = 'عقد وكالة موقّع'/.test(DQ), 'نوع «عقد وكالة موقّع» معرّف');
ok(/agent: \[[\s\S]{0,400}?DQ\.AGENCY_CONTRACT/.test(ONB), 'عقد الوكالة إجباري في مستندات الوكيل');

// ---- ٧) إقرار سرية على أربعة أطراف ----
ok((ONB.match(/\[DQ\.NDA, 0\]/g) || []).length >= 4, 'إقرار السرية مطلوب في ٤ قوايم (عميل شركة · مورد/مالك · سواق · وكيل)', String((ONB.match(/\[DQ\.NDA, 0\]/g) || []).length));

// ---- ٨) مستندات الموظف في حسابه ----
ok(/const EMPLOYEE = \['بطاقة الرقم القومي', 'المؤهل الدراسي', 'عقد العمل', 'إقرار سرية', 'إقرار استخدام النظام', 'بيانات التأمينات', 'صورة شخصية'\]/.test(DQ), 'قايمة مستندات الموظف السبعة معرّفة في docreq');
ok(/staff: DQ\.EMPLOYEE\.map/.test(ONB), 'مستندات الموظف بتتطلب في التسجيل');
ok(/p\[1\] === 'my-docs'/.test(HR) && /employeeDocs\(me\)/.test(HR), 'مسار hr/my-docs بيرجّع مستندات الموظف ويرفعها');
ok(/async function hrEmpDocsPanel/.test(APP) && /hrEmpDocsPanel\(\),/.test(APP), 'شاشة «حضوري وإجازاتي» فيها قايمة مستنداتي');

// ---- ٩) المخدرات والفيش إجباريين للسواق ----
ok(/DRIVER_MANDATORY = \['شهادة تحليل مخدرات', 'فيش جنائي'\]/.test(DQ), 'المخدرات والفيش معرّفين كإجباريين');
ok(/driver: \[[\s\S]{0,400}?\]\.concat\(DQ\.DRIVER_MANDATORY\.map\(\(t\) => \[t, 0\]\)\)/.test(ONB), 'قايمة السواق بتضمهم إجباريين (اختياري = 0)');
ok(/DRIVER_OPTIONAL = \['تصريح دخول', 'تأشيرة'\]/.test(DQ), 'الاختياري اللي فضل: تصريح دخول وتأشيرة بس');

// ---- ١٠) تصاريح الميناء والمعبر على المكان ----
ok(/PLACE = \['تصريح ميناء', 'تصريح معبر'\]/.test(DQ), 'نوعا تصريح الميناء والمعبر معرّفين');
ok(/concat\(require\('\.\/docreq'\)\.PLACE\)/.test(PLACES), 'أنواع مستندات المكان بتقرا من docreq (اختياريين)');
ok(/تصريح ميناء', 'تصريح معبر/.test(APP), 'شاشة المكان بتعرض النوعين');

// ---- ١١) مستندات المالك اختيارية بدل «واحد منهم إجباري» ----
ok(!/السجل التجاري أو البطاقة الضريبية/.test(ONB), '«السجل التجاري أو البطاقة الضريبية» اتشال من مستندات المورد');
ok(/supplier: \[\[.*\['السجل التجاري', 1\], \['البطاقة الضريبية', 1\]/.test(ONB), 'السجل التجاري والبطاقة الضريبية للمورد اختياريين (1)');

// ---- الحارس: تسجيل مسارات جديدة ----
ok(/\/portal\/credit-ack/.test(SERVER) && /\/hr\/my-docs/.test(SERVER), 'المسارات الجديدة مسجلة في حارس مرجع المهمة (GUARD_ALLOW)');

console.log(fails ? `\nFAILED (${fails})` : '\nALL OK');
process.exit(fails ? 1 : 0);
