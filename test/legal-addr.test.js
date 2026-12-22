'use strict';
// ============================================================================
// UJ-LEGAL-ADDR-01 (2026-12-22)
// الصفحات القانونية كانت بتتبعت خام في مسار /account-deletion، فـ__ADDR__
// ظهر حرفيًا على صفحة حية (dashboard.diziel.app/account-deletion — مرتين).
// الاختبار بيحرس حاجتين:
//   ١) legaladdr.fill(): بعنوان / من غير عنوان — مفيش أي placeholder باقي.
//   ٢) كل مسار قانوني في server.js بيعدّي على الاستبدال (مش بيبعت الملف خام).
//   node test/legal-addr.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

let L = null;
try { L = require(path.join(ROOT, 'legaladdr')); } catch (e) { L = null; }
ok(L && typeof L.fill === 'function', 'legaladdr.js موجود وبيصدّر fill()');
if (!L || typeof L.fill !== 'function') { console.log('\n✗ FAILED — مفيش دالة استبدال موحّدة (الحالة القديمة: الملف بيتبعت خام)'); process.exit(1); }

const ADDR = '٦٦ شارع جامعة الدول العربية، الدور العاشر، المهندسين، الجيزة، مصر';
const SAMPLE = '<footer>ديزل — شركة الشبكة العنكبوتية للنقل البري. __ADDR__.</footer>__ADDR_BLOCK_OPEN__<dt>العنوان</dt><dd>__ADDR__</dd>__ADDR_BLOCK_CLOSE__';

const withAddr = L.fill(SAMPLE, ADDR);
ok(withAddr.indexOf('__ADDR') === -1, 'بعنوان: مفيش __ADDR باقي');
ok(withAddr.indexOf(ADDR) > 0, 'بعنوان: العنوان الحقيقي اتحط');
ok(withAddr.indexOf('__ADDR_BLOCK_OPEN__') === -1 && withAddr.indexOf('__ADDR_BLOCK_CLOSE__') === -1, 'بعنوان: علامات البلوك اتشالت');

const noAddr = L.fill(SAMPLE, '');
ok(noAddr.indexOf('__ADDR') === -1, 'من غير عنوان: مفيش __ADDR');
ok(noAddr.indexOf('<dt>العنوان</dt>') === -1, 'من غير عنوان: بلوك العنوان اتشال بالكامل');
ok(noAddr.indexOf('ديزل — شركة الشبكة العنكبوتية للنقل البري.') > 0, 'من غير عنوان: باقي الفوتر زي ما هو');

// 2026-12-22 (PROD-TERMS-NO-ADDRESS): الفوتر الحقيقي بيحط «·» جنب العنوان.
// لما العنوان يفضى، الفاصل لازم يمشي معاه — مش يفضل معلق في الفراغ.
const REAL = '<footer>ديزل — شركة الشبكة العنكبوتية للنقل البري. __ADDR__ · <a href="https://diziel.com/account-deletion/">حذف الحساب</a>.</footer>';
const realWith = L.fill(REAL, ADDR);
ok(realWith.indexOf(ADDR + ' · ') > 0, 'الفوتر بعنوان: العنوان وبعده الفاصل زي ما هو', realWith);
const realEmpty = L.fill(REAL, '');
ok(realEmpty.indexOf('·') === -1, 'الفوتر من غير عنوان: مفيش فاصل معلق', realEmpty);
ok(realEmpty.indexOf('  ') === -1, 'الفوتر من غير عنوان: مفيش مسافة مزدوجة', realEmpty);
ok(/البري\. <a /.test(realEmpty), 'الفوتر من غير عنوان: مسافة واحدة بين النقطة والرابط', realEmpty);
ok(realEmpty.indexOf('حذف الحساب') > 0, 'الفوتر من غير عنوان: رابط حذف الحساب باقي');

// ملفات المصدر اللي فيها placeholders: لازم تطلع نضيفة بعد الاستبدال
const files = ['public/account-deletion.html', 'public/account-deletion-en.html', 'public/terms.html', 'public/privacy.html', 'public/en/privacy.html']
  .filter((f) => { try { return rd(f).indexOf('__ADDR__') > 0; } catch (e) { return false; } });
ok(files.length >= 2, 'فيه ملفات مصدر فيها placeholders (الاختبار بيمسك حاجة حقيقية)', String(files.length));
for (const f of files) {
  const out = L.fill(rd(f), ADDR);
  ok(out.indexOf('__ADDR') === -1, f + ': بعد الاستبدال مفيش __ADDR');
  ok(out.indexOf(ADDR) > 0, f + ': العنوان الحقيقي ظاهر');
}

// كل مسار قانوني بيعدّي على الاستبدال
const S = rd('server.js');
ok(/require\('\.\/legaladdr'\)\.fill/.test(S), 'server.js: بيستخدم legaladdr.fill');
const fdelLine = S.split('\n').find((l) => l.indexOf('readFileSync(fdel') > 0) || '';
ok(/addrFill\(fs\.readFileSync\(fdel, 'utf8'\)\)/.test(fdelLine), 'مسار /account-deletion بيعدّي على الاستبدال (مش خام)', fdelLine.slice(0, 90));
const rawFdel = /res\.end\(fs\.readFileSync\(fdel\)\)/.test(S);
ok(!rawFdel, 'مفيش أي مسار بيبعت ملف حذف الحساب خام');

console.log('\n' + (fails ? ('✗ FAILED ' + fails + '/' + checks) : ('✓ OK ' + checks + '/' + checks)));
process.exit(fails ? 1 : 0);
