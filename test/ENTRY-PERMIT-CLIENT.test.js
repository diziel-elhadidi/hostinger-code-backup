'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند «تصريح دخول يطلعه العميل لسواق وعربية ويتأكد قبل الإصدار» (قرار محمد عبر Main):
// التصريح لازم يبان فيه اسم السواق ورقم اللوحة ورقم النقلة ومدة الصلاحية وحالة المستندات وقت الإصدار،
// ولينك تحقق عام لجهة التحميل بكود التصريح — من غير فلوس ولا تليفون سواق ولا رقم قومي.
// والمستندات على التصريح حالة + تاريخ انتهاء بس؛ الصور مكانها قسم مستندات العميل.
const N = require('./_named')('ENTRY-PERMIT-CLIENT');
const src = N.read('entrypermits.js');
const app = N.read('public/app.js');
const srv = N.read('server.js');

// ===== ١) التخزين: snapshot وقت الإصدار =====
N.ok(/driver_name TEXT, truck_plate TEXT, trailer_plate TEXT, docs TEXT/.test(src), '١) أعمدة snapshot (اسم السواق · اللوحة · المقطورة · المستندات) في جدول التصاريح');
N.ok(/for \(const c of \['warnings', 'driver_name', 'truck_plate', 'trailer_plate', 'docs'\]\)/.test(src), '٢) الأعمدة بتتضاف لقاعدة موجودة (ALTER) — التصاريح القديمة ما بتتكسرش');
N.ok(/const drvName = clip\(\(chk\.driver && chk\.driver\.name\)/.test(src) && /chk\.truck && chk\.truck\.head_plate/.test(src), '٣) الإصدار بيحفظ اسم السواق من بيانات السواق ورقم اللوحة من بيانات المركبة');
N.ok(/INSERT INTO entry_permits \(code,op_code,driver,truck,driver_name,truck_plate,trailer_plate,docs,/.test(src), '٤) الإصدار بيكتب الـsnapshot في نفس الصف');

// ===== ٢) المستندات: حالة + تاريخ بس =====
const D = N.boot();
const E = N.req('entrypermits');
E.ensure();
const past = '2020-01-01', future = '2099-12-31';
const docs = E.docsSnapshot({ license_exp: past }, { head_exp: future, insurance_exp: past });
N.ok(Array.isArray(docs) && docs.length === 3, '٥) المستندات وقت الإصدار = ٣ بنود (رخصة المركبة · التأمين · رخصة السواق)', docs && docs.length);
N.ok(docs.map((x) => x.label).join('|') === 'رخصة المركبة|تأمين المركبة|رخصة قيادة السواق', '٦) تسميات المستندات عربي زي ما هي', docs.map((x) => x.label));
N.ok(docs[0].ok === true && docs[1].ok === false && docs[2].ok === false && docs[1].exp === past, '٧) حالة كل مستند محسوبة من تاريخ انتهائه (ساري/منتهي + التاريخ)');
N.ok(!JSON.stringify(docs).match(/national|phone|plate_no|doc_no/i), '٨) snapshot المستندات مفيهوش أرقام مستندات ولا أرقام شخصية — حالة وتاريخ بس');

// ===== ٣) الشكل: view + التحقق العام =====
const now = new Date().toISOString();
D.db.prepare('INSERT INTO entry_permits (code,op_code,driver,truck,driver_name,truck_plate,trailer_plate,docs,site_name,permit_no,issued_at,issued_by,valid_from,valid_until,status,created_at,created_by,updated_at,updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
  .run('EP-2099-0001', 'OP-2099-001', 'DRV-1', 'TRK-1', 'أحمد محمد', 'ط ب ج ١٢٣٤', 'ر س م ٥٦٧٨', JSON.stringify(docs), 'ميناء الإسكندرية', 'EP-2099-0001', now, 'qa', '2099-01-01', '2099-01-05T23:59:59.000Z', 'active', now, 'qa', now, 'qa');
const v = E.view(E.row('EP-2099-0001')) || {};
N.ok(v.driver_name === 'أحمد محمد' && v.truck_plate === 'ط ب ج ١٢٣٤', '٩) عرض التصريح فيه اسم السواق ورقم اللوحة (مش أكواد بس)', { d: v.driver_name, p: v.truck_plate });
N.ok(v.op_code === 'OP-2099-001' && v.valid_from === '2099-01-01' && String(v.valid_until).slice(0, 10) === '2099-01-05', '١٠) رقم النقلة ومدة الصلاحية (من/لحد) في العرض');
const pub = E.verifyPublic('EP-2099-0001') || {};
const keys = Object.keys(pub).sort().join(',');
N.ok(keys === 'docs,driver_name,op_code,permit_no,site_name,status,status_label,trailer_plate,truck_plate,valid_from,valid_until', '١١) التحقق العام بيرجّع الحقول المعتمدة بس', keys);
N.ok(!/phone|national|client|price|amount|total|warning/i.test(JSON.stringify(pub)), '١٢) التحقق العام مفيهوش فلوس ولا عميل ولا تليفون سواق ولا رقم قومي ولا تحذيرات داخلية');
N.ok(pub.status_label === 'ساري' && pub.docs.length === 3, '١٣) التحقق العام بيوري الحالة بالعربي وحالة المستندات');
N.ok(E.verifyPublic('EP-2099-9999') === null, '١٤) كود مش موجود ⇒ مفيش أي بيانات');

// ===== ٤) المسارات العامة =====
N.ok(/if \(p\[0\] === 'public' && p\[1\] === 'permit' && p\[2\] && !p\[3\]\)/.test(src), '١٥) مسار الـAPI العام /api/public/permit/<الكود>');
N.ok(/pubpermit\|/.test(src) && /X-Robots-Tag', 'noindex, nofollow'/.test(src), '١٦) الـAPI العام محدود بعدد المحاولات وموسوم noindex');
N.ok(/require\('\.\/entrypermits'\)\.publicRoute/.test(srv), '١٧) المسار متوصّل في السيرفر');
N.ok(/\/\^\\\/permit\\\/EP-\\d\{4\}-\\d\{4\}\\\/\?\$\/i/.test(srv), '١٨) صفحة /permit/<كود التصريح> عامة');
N.ok(/pubpermitp\|/.test(srv) && /no-store/.test(srv), '١٩) صفحة التصريح محدودة المحاولات ومش متكاشة');
const page = E.pageHtml();
N.ok(/textContent/.test(page) && !/innerHTML/.test(page), '٢٠) صفحة التحقق بتبني النص بـtextContent (مفيش HTML من الرد)');
N.ok(/رقم التصريح/.test(page) && /السواق/.test(page) && /اللوحة/.test(page) && /رقم النقلة/.test(page) && /صالح لحد/.test(page) && /المستندات وقت الإصدار/.test(page), '٢١) الصفحة بتعرض رقم التصريح والنقلة والسواق واللوحة والصلاحية والمستندات');
N.ok(!/تليفون|موبايل|سعر|فاتورة/.test(page), '٢٢) الصفحة مفيهاش تليفون ولا فلوس');

// ===== ٥) بوابة العميل =====
const card = (app.match(/const permitCard = \(p\) =>[\s\S]*?cancelRow\(p\) : null\);/) || [''])[0];
N.ok(card.length > 0, '٢٣) كارت التصريح في بوابة العميل موجود');
N.ok(/line\('السواق'/.test(card) && /line\('اللوحة'/.test(card) && /line\('رقم النقلة'/.test(card), '٢٤) الكارت بيوري السواق واللوحة ورقم النقلة');
N.ok(/line\('صالح من'/.test(card) && /line\('صالح لحد'/.test(card), '٢٥) الكارت بيوري مدة الصلاحية');
N.ok(/المستندات وقت الإصدار/.test(card), '٢٦) الكارت بيوري حالة المستندات وقت الإصدار');
N.ok(/verifyUrl\(p\.code\)/.test(card) && /'\/permit\/'/.test(app) && /dzCopy\(verifyUrl/.test(card), '٢٧) زرار «لينك التحقق» بينسخ لينك التصريح العام لجهة التحميل');
N.ok(/rows\.map\(permitCard\)/.test(app), '٢٨) القائمة بقت بتستخدم الكارت الجديد');

// ===== ٦) التحقق قبل الإصدار زي ما هو =====
N.ok(/رخصة السائق منتهية أو غير مسجَّلة/.test(src) && /ترخيص المركبة منتهٍ أو غير مسجَّل/.test(src), '٢٩) شروط الإصدار الصارمة (رخصة السواق والمركبة) لسه بتمنع');
N.ok(/if \(!chk\.ok\) return \{ ok: false, blockers: chk\.blockers, warnings: chk\.warnings \}/.test(src), '٣٠) الإصدار بيرفض لو فيه مانع، والتحذيرات بتتسجل مش بتمنع');

N.done();
