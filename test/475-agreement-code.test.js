'use strict';
// 475 — كود الموافقة على الاتفاق: بيتبعت بالإيميل لحظة «تم الاتفاق» بس، مربوط برقم العرض وسعره النهائي،
// صالح 10 دقايق، استخدام مرة واحدة، 5 محاولات. النجاح بيتسجل في سجل التأكيدات بس (audit) — من غير ما يقفل
// أو يمنع أي حاجة تانية (منع بدء الرحلة نفسه بند 168 منفصل، لما يجي دوره).
//   node test/475-agreement-code.test.js
const fs = require('node:fs');
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const acPath = path.join(__dirname, '..', 'agreementcode.js');
ok(fs.existsSync(acPath), 'agreementcode.js موجود');
const ac = fs.readFileSync(acPath, 'utf8');
const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
const portal = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

// أمان: الكود نفسه ميتخزنش، بس الهاش والملح
const createCodesTbl = (ac.match(/CREATE TABLE IF NOT EXISTS agreement_offer_codes \([^)]*\)/) || [''])[0];
ok(!!createCodesTbl, 'جدول agreement_offer_codes موجود (منفصل عن جدول agreement.js)');
ok(/hash TEXT NOT NULL/.test(createCodesTbl) && /salt TEXT NOT NULL/.test(createCodesTbl), 'الجدول بيخزن hash+salt بس، مش الكود');
ok(!/\bcode\b/.test(createCodesTbl.replace(/agreement_offer_codes/, '')), 'مفيش عمود اسمه code (الكود الصافي) في تعريف الجدول نفسه');
ok(/createHash\('sha256'\)/.test(ac), 'الهاش بـ sha256 زي نمط otp.js');
ok(/timingSafeEqual/.test(ac), 'المقارنة بـ timingSafeEqual (مش ==) زي نمط otp.js');
ok(/randomInt\(100000, 1000000\)/.test(ac), 'الكود رقم من 6 خانات');

// الصلاحية والاستخدام الواحد والمحاولات
ok(/TTL = 10 \* 60 \* 1000/.test(ac), 'صلاحية الكود 10 دقايق');
ok(/MAX_TRIES = 5/.test(ac), 'حد أقصى 5 محاولات');
ok(/DELETE FROM agreement_offer_codes WHERE offer=\?/.test(ac), 'الكود بيتمسح بعد الاستخدام الناجح (استخدام مرة واحدة)');
ok(/UPDATE agreement_offer_codes SET attempts=attempts\+1/.test(ac), 'المحاولات الغلط بتتعد');
ok(/attempts >= MAX_TRIES/.test(ac), 'الكود بيتقفل بعد تجاوز حد المحاولات');
ok(/Date\.now\(\) > row\.expires/.test(ac), 'الكود بيترفض لو انتهت صلاحيته');

// التسجيل عند النجاح بس (audit) — جدول منفصل عن أي قفل أو منع
ok(/CREATE TABLE IF NOT EXISTS agreement_confirmations/.test(ac), 'جدول agreement_confirmations (سجل التأكيدات) موجود');
ok(/INSERT OR REPLACE INTO agreement_confirmations/.test(ac), 'التأكيد الناجح بيتسجل في سجل التأكيدات');
ok(!/require\(['"]\.\/(pflow|stages)['"]\)/.test(ac), 'الموديول ميستدعيش منطق منع/بدء الرحلة (pflow أو stages) — تسجيل في سجل التأكيدات بس (audit)، من غير قفل أو منع');

// ربط التوليد بلحظة «تم الاتفاق» بس، وإرسال غير مانع (fire-and-forget) جوه معاملة الحفظ
// OFFER-ACCEPT-CODE-SILENT (٢ يناير ٢٠٢٧): الدالة القديمة `sendAgreementCode` كانت بترجع صامت لو البريد مش
// متظبط، والكود ماكانش بيتصدر أصلًا. الفحص القديم كان بيقيس **شكل** الدالة القديمة — بنقيس هنا العقد الجديد
// بدل الشكل القديم (السلوك نفسه متغطي سلوكيًا في test/OFFER-ACCEPT-CODE-SILENT.test.js).
ok(/function issueAgreementCode\(offerCode, price\)/.test(srv), 'issueAgreementCode موجودة (إصدار الكود في كل الأحوال — مش معلّق على البريد)');
ok(/async function sendAgreementCodeMail\(offerCode, clientCode, code, price, expiresInMin\)/.test(srv), 'sendAgreementCodeMail منفصلة — الإرسال محاولة مش شرط للإصدار');
ok(/function mailReady\(clientCode\)/.test(srv), 'mailReady بتحدد حالة الإرسال بالتزامن قبل الرد');
ok(/if \(agreedNow\) \{ const prevAfter4 = after;/.test(srv), 'الإرسال متربط بلحظة agreedNow (تم الاتفاق) بس، جوه سلسلة after() الحالية');
ok(/sendAgreementCodeMail\(code, clientCode, _ag && _ag\.code[^;]*\.catch\(\(\) =>/.test(srv), 'النداء fire-and-forget (مش await) عشان ميأخرش ولا يوقف حفظ العرض جوه المعاملة');
ok(/role='portal' AND active=1 AND party=\?/.test(srv.slice(srv.indexOf('function mailReady'), srv.indexOf('function mailReady') + 1200)), 'الإيميل بيتبعت لحسابات البوابة الفعالة بتاعة عميل العرض بس');
ok(/return \{ sent: false, reason: st\.reason \}/.test(srv) && /return \{ sent: true, reason: null \}/.test(srv), 'كل مسارات الإرسال بترجع نتيجة صريحة (sent + reason) — مفيش رجوع صامت');

// مسار البوابة: العميل بيأكد الكود، بس على عرضه هو (محصور بـ party.code)
ok(/p\[1\] === 'requests' && p\[2\] && p\[3\] === 'agreement-code' && !p\[4\] && kind === 'client'/.test(portal), 'مسار /api/portal/requests/:code/agreement-code موجود ومحصور على العميل');
ok(/c\.R\.offers\.find\(r => r\.code === p\[2\] && r\.client === party\.code\)/.test(portal.slice(portal.indexOf("p[3] === 'agreement-code'"))), 'العرض بيتلاقى بس لو العميل صاحبه (party.code) — نفس نمط requests/cancel الموجود');
ok(/AC\.verify\(f\.code, code, f\.price == null \? null : \+f\.price, u\.username, clientIp\(req, 60\)\)/.test(portal), 'التحقق بيستخدم agreementcode.verify مع رقم العرض والسعر النهائي وهوية من أكّد والـIP');

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK 475 — كل الفحوصات نجحت');
