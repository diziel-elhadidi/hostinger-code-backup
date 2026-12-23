'use strict';
// ============================================================================
// PROD-TERMS-NO-ADDRESS (2026-12-22)
// على الإنتاج company_address فاضي، فصفحة /terms كانت بتطلع بفاصل معلّق:
//   <footer>ديزل — ... البري.  · <a ...>حذف الحساب</a>.</footer>
// الاختبار بيحرس:
//   ١) فوتر terms.html من غير عنوان: مفيش «·» معلّق ومفيش __ADDR__.
//   ٢) نفس الفوتر بعنوان موجود: العنوان + الفاصل + اللينك كلهم ظاهرين.
//   ٣) legaladdr.fill() نفسها بتنضّف أي فاصل متعلّق حوالين __ADDR__ (شبكة أمان).
//   ٤) صفحات legal العامة من غير عنوان: صفر placeholders وصفر فاصل معلّق.
//   node test/prod-terms-no-address.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { fill } = require('../legaladdr');
// ٢٣ ديسمبر ٢٠٢٦: صفحة الشروط بقى فيها علامة نسبة عمولة الوكيل (__AGENT_PCT__)،
// والاستبدال بتاعها في legalpct — نفس خط التقديم في server.js (legalFill = addrFill ثم legalpct.fill).
const { fill: pctFill } = require('../legalpct');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const footerOf = (h) => { const m = h.match(/<footer>[\s\S]*?<\/footer>/); return m ? m[0] : ''; };

// ١) terms من غير عنوان
{
  const empty = fill(rd('templates/legal/terms.html'), '');
  const f = footerOf(empty);
  ok(f.length > 0, 'terms: الفوتر موجود');
  ok(!/__ADDR/.test(empty), 'terms (فاضي): مفيش __ADDR__ باقي');
  ok(f.indexOf('·') === -1, 'terms (فاضي): مفيش «·» معلّق في الفوتر', f.slice(0, 160));
  ok(!/\.\s+\./.test(f), 'terms (فاضي): مفيش نقطتين ورا بعض', f.slice(0, 160));
  ok(/account-deletion/.test(f), 'terms (فاضي): لينك حذف الحساب لسه موجود');
  ok(f.indexOf('البري. <a') > 0, 'terms (فاضي): مسافة بين النقطة واللينك', f.slice(0, 120));
  ok(!/\.\s*\./.test(f) && !/\s{2,}/.test(f), 'terms (فاضي): مفيش نقطتين ولا مسافتين', f.slice(0, 120));
}

// ٢) terms بعنوان موجود
{
  const withAddr = fill(rd('templates/legal/terms.html'), 'مصر');
  const f = footerOf(withAddr);
  ok(f.indexOf('مصر') !== -1, 'terms (بعنوان): العنوان ظاهر');
  ok(f.indexOf('·') !== -1, 'terms (بعنوان): الفاصل لسه موجود');
  ok(/مصر[^<]*·\s*<a/.test(f), 'terms (بعنوان): العنوان قبل الفاصل وقبل اللينك', f.slice(0, 160));
  ok((f.match(/·/g) || []).length === 1, 'terms (بعنوان): فاصل واحد بس', f.slice(0, 160));
  ok(!/\s{2,}/.test(f), 'terms (بعنوان): مفيش مسافتين', f.slice(0, 160));
}

// ٣) شبكة أمان في fill() نفسها — الفاصل في أي اتجاه
{
  const a = fill('<p>س. __ADDR__ · <a>x</a>.</p>', '');
  ok(a.indexOf('·') === -1, 'fill: «__ADDR__ ·» من غير عنوان مابيسيبش فاصل', a);
  const b = fill('<p>س · __ADDR__ · ص</p>', '');
  ok(b === '<p>س · ص</p>', 'fill: «· __ADDR__ ·» بيبقى « · » واحد', b);
  const c = fill('<p>س. __ADDR__.</p>', '');
  ok(c === '<p>س.</p>', 'fill: «. __ADDR__.» مابيسيبش نقطتين', c);
}

// ٤) صفحات legal العامة من غير عنوان
for (const p of ['templates/legal/terms.html', 'templates/legal/privacy.html', 'templates/legal/account-deletion.html']) {
  const h = pctFill(fill(rd(p), ''), null);
  const f = footerOf(h);
  ok(!/__[A-Z][A-Z_]*__/.test(h), p + ' (فاضي): صفر placeholders');
  ok(f.indexOf('·') === -1, p + ' (فاضي): مفيش فاصل معلّق في الفوتر', f.slice(0, 160));
}

console.log('\n' + (checks - fails) + '/' + checks + ' نجحوا');
process.exit(fails ? 1 : 0);
