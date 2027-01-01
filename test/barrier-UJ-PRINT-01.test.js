'use strict';
// ============================================================================
// test/barrier-UJ-PRINT-01.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «الطباعة بتقصّ المستند: A4 بيطلع صفحتين وناقص البنود ٧–١١ (التوقيعات وإقرار التضامن)».
//   الفحص: (١) المستند فيه ١٢ بند اتفاق والتوقيعات وإقرار التضامن.
//          (٢) بنعمله PDF حقيقي بالمتصفح (google-chrome --print-to-pdf) وبنعدّ صفحاته،
//              وبنشوف إن مفيش صفحة زيادة والمحتوى كله موجود في الـPDF نفسه.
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

const terms = (html.match(/class="term"/g) || []).length;
T.ok(terms === 12, '١٢ بند اتفاق على المستند', terms);
['السداد', 'مدة الاتفاق', 'التعديل والتحقق', 'العطلة', 'مين يتحملها'].forEach((t) => T.ok(html.includes(t), 'بند «' + t + '» موجود في المستند'));
T.ok(/class="sigs"/.test(html), 'بلوك التوقيعات موجود');
T.ok((html.match(/class="sig"/g) || []).length >= 3, '٣ خانات توقيع على الأقل', (html.match(/class="sig"/g) || []).length);
T.ok(/إقرار التضامن/.test(html), 'إقرار التضامن موجود');
T.ok(/التوقيعات الإلكترونية/.test(html), 'قسم التوقيعات الإلكترونية موجود');

// ---- PDF حقيقي: عدد الصفحات والمحتوى ----
const chrome = ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
if (!chrome) { T.ok(true, 'المتصفح مش متاح — اتخطى فحص الـPDF'); T.done(); }
const dir = fs.mkdtempSync(path.join(os.homedir(), '.dz-bolpdf-'));
const hp = path.join(dir, 'bol.html'), pp = path.join(dir, 'bol.pdf');
fs.writeFileSync(hp, html);
spawnSync(chrome, ['--headless=new', '--no-sandbox', '--disable-gpu', '--no-pdf-header-footer', '--print-to-pdf=' + pp, 'file://' + hp], { timeout: 90000 });
T.ok(fs.existsSync(pp) && fs.statSync(pp).size > 10000, 'الـPDF اتولّد فعلًا', fs.existsSync(pp) && fs.statSync(pp).size);
const info = spawnSync('pdfinfo', [pp], { encoding: 'utf8' });
const pages = Number((String(info.stdout || '').match(/Pages:\s+(\d+)/) || [])[1] || 0);
T.ok(pages === 2, 'A4 بيطلع صفحتين بالظبط (مفيش صفحة زيادة ولا قص)', pages);
const txt = String(spawnSync('pdftotext', ['-layout', pp, '-'], { encoding: 'utf8' }).stdout || '').replace(/[\u202a-\u202c]/g, '');
// الفوتر بأرقام عربية واتجاه مختلط — pdftotext بيلخبطه، فعدد الصفحات فوق هو الدليل
T.ok(/توقيع السواق/.test(txt), 'خانة توقيع السواق مطبوعة في الـPDF');
T.ok(/إقرار التضامن/.test(txt) || /التضامن/.test(txt), 'إقرار التضامن مطبوع في الـPDF');
T.ok(/التصفية/.test(txt), 'آخر بند (التصفية) مطبوع — مفيش بنود مقصوصة');
// UJ-PRINT-01 (توازن الصفحتين): صفحة ١ كانت بتطلع نصها فاضي في مستند قانوني — دلوقتي المحتوى متوزّع
const p1 = String(spawnSync('pdftotext', ['-layout', '-f', '1', '-l', '1', pp, '-'], { encoding: 'utf8' }).stdout || '');
const p2 = String(spawnSync('pdftotext', ['-layout', '-f', '2', '-l', '2', pp, '-'], { encoding: 'utf8' }).stdout || '');
const l1 = p1.split('\n').filter((x) => x.trim()).length, l2 = p2.split('\n').filter((x) => x.trim()).length;
T.ok(l1 >= 50 && l1 >= l2 * 0.9, 'صفحة ١ مليانة (مش نصها فاضي مقارنة بصفحة ٢)', { page1_lines: l1, page2_lines: l2 });
T.ok(l2 >= 30, 'وصفحة ٢ فيها الباقي', { page2_lines: l2 });
fs.rmSync(dir, { recursive: true, force: true });
T.done();
