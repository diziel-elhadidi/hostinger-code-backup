'use strict';
// ============================================================================
// test/barrier-UJ-PRINT-01.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦ · نسخة بعد قرار main)
//   العيب الأصلي: الطباعة بتقصّ المستند (البنود ٧–١١ والتوقيعات ناقصة).
//   والفحص القديم كان بيطلب «فاصل صفحة لكل قسم» — ده اتغيّر بأمر main:
//   المهم في مستند قانوني إن **مفيش قسم بيتقطع نصّه**، مش شكل الفاصل.
//   الفحص هنا: PDF حقيقي من المتصفح، وبيتأكد من:
//     (١) ١٢ بند اتفاق + التوقيعات + إقرار التضامن موجودين في المستند.
//     (٢) المستند صفحتين A4، وكل صفحة فيها «صفحة X من Y» بالأرقام الحقيقية.
//     (٣) مفيش كتلة قانونية متقطعة: التوقيعات+إقرار العميل + إقرار التضامن + كل البنود
//         كلهم على صفحة واحدة، وآخر صف في الأجرة ظاهر على صفحة ١ (مش مقصوص تحت الفوتر).
//   node test/barrier-UJ-PRINT-01.test.js
// ============================================================================
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const H = require('./_ujops');
const T = require('./_barrier').harness('UJ-PRINT-01');

const { D } = H.boot('bolprint01');
const s = H.seed(D);
const B = require('../bol');
const snap = B.buildSnapshot(D.db.prepare('SELECT * FROM operations WHERE code=?').get(s.op), {});
const bol = B.issue({ opCode: s.op, snapshot: snap, isTest: true }, 'tester');
const full = B.get(bol.id);
const html = B.printHtml(full, 'client', { gate: false });

// (١) المستند نفسه
const terms = (html.match(/class="term"/g) || []).length;
T.ok(terms === 12, '١٢ بند اتفاق على المستند', terms);
['السداد', 'مدة الاتفاق', 'التعديل والتحقق', 'العطلة', 'مين يتحملها'].forEach((t) => T.ok(html.includes(t), 'بند «' + t + '» موجود في المستند'));
T.ok((html.match(/class="sig"/g) || []).length >= 3, '٣ خانات توقيع على الأقل', (html.match(/class="sig"/g) || []).length);
T.ok(/إقرار التضامن/.test(html), 'إقرار التضامن موجود');
T.ok(/sec-atomic/.test(html), 'الكتل القانونية معلّمة atomic (ما تتقطعش)');

// (٢+٣) PDF حقيقي من المتصفح
const chrome = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
if (!chrome) { T.ok(true, 'المتصفح مش متاح — اتخطى فحص الـPDF'); T.done(); }
const dir = fs.mkdtempSync(path.join(os.homedir(), '.dz-bolpdf-'));
const hp = path.join(dir, 'bol.html'), pp = path.join(dir, 'bol.pdf');
fs.writeFileSync(hp, html);
spawnSync(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-pdf-header-footer', '--print-to-pdf=' + pp, 'file://' + hp], { timeout: 90000 });
T.ok(fs.existsSync(pp) && fs.statSync(pp).size > 10000, 'الـPDF اتولّد فعلًا', fs.existsSync(pp) && fs.statSync(pp).size);
const info = spawnSync('pdfinfo', [pp], { encoding: 'utf8' });
const pages = Number((String(info.stdout || '').match(/Pages:\s+(\d+)/) || [])[1] || 0);
T.ok(pages === 2, 'A4 بيطلع صفحتين بالظبط', pages);

const pageText = (n) => String(spawnSync('pdftotext', ['-layout', '-f', String(n), '-l', String(n), pp, '-'], { encoding: 'utf8' }).stdout || '');
const p1 = pageText(1), p2 = pageText(2);

// (٣) مفيش كتلة قانونية متقطعة
T.ok(/المطلوب من العميل/.test(p1), 'آخر صف في الأجرة ظاهر على صفحة ١ (مش مقصوص تحت الفوتر)');
T.ok(!/إقرار العميل بمعرفة/.test(p1), 'إقرار العميل مش مقسوم على صفحتين (مش على صفحة ١)', 'found on p1');
T.ok(/إقرار العميل بمعرفة/.test(p2), 'إقرار العميل كامل على صفحة ٢');
['الشاحن', 'السائق', 'المستلم', 'المندوب'].forEach((r) => T.ok(p2.includes(r), 'خانة توقيع «' + r + '» على نفس صفحة الإقرار'));
T.ok(/إقرار التضامن/.test(p2) && /توقيع السواق/.test(p2) && /التضامن بين مالك الوحدة/.test(p2), 'إقرار التضامن وتوقيع السواق على صفحة واحدة');
T.ok(/بيانات الوسيط/.test(p2), 'بيانات الوسيط مطبوعة');
T.ok(/التصفية/.test(p2), 'آخر بند (التصفية) مطبوع — مفيش بنود مقصوصة');

// (٢) الفوتر بأرقام حقيقية: كل صفحة تقول رقمها من نفس العدد اللي طلع من الـPDF
const clean = (t) => String(t).replace(/[\u200e\u200f\u061c\u202a-\u202e]/g, '').replace(/\s+/g, '');
for (const i of [1, 2]) {
  const txt = clean(i === 1 ? p1 : p2);
  const line = (txt.match(new RegExp('صفحة' + i + 'من[·]{0,1}[0-9]{1,2}')) || [''])[0];
  T.ok(line.includes('صفحة' + i + 'من'), 'صفحة ' + i + ': الفوتر بيقول رقمها الصح', line);
  T.ok(new RegExp('صفحة' + i + 'من[·]{0,1}' + pages).test(txt), 'صفحة ' + i + ': العدد الكلي في الفوتر = عدد صفحات الـPDF (' + pages + ')', txt.slice(0, 80));
}
fs.rmSync(dir, { recursive: true, force: true });
T.done();
