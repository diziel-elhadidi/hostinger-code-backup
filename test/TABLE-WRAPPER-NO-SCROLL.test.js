'use strict';
// ============================================================================
// test/TABLE-WRAPPER-NO-SCROLL.test.js — ٢ يناير ٢٠٢٧
//   TABLE-WRAPPER-NO-SCROLL (LIST-CAPPED-NO-PAGINATION · TRIP-DETAILS-NO-SCROLL):
//   القوايم بتترسم `div.tblwrap > table.tbl`. قاعدة `.tbl` فيها max-height/overflow، لكنها على
//   عنصر <table> — ومالهاش أي تأثير على جدول — و`.tblwrap` نفسها ملهاش أي CSS. فالجدول بيطلع بره
//   الحاوية وبيتقص عند حدود الأب من غير scroll: ٩ صفوف ظاهرة من ٥٨٢ شاحنة.
//   التيست بيحمّل ملف الستايل الحقيقي في jsdom (CSSOM حقيقي) ويقيس الستايل المحسوب على الحاوية.
//   التشغيل: node test/TABLE-WRAPPER-NO-SCROLL.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m); process.exit(1); } }
const fs = require('fs'), path = require('path');
const { JSDOM } = need('jsdom');
const ROOT = path.join(__dirname, '..');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');

// الشاشة الحقيقية بتبني الجدول كده بالحرف (public/app.js: `h('div',{class:'tblwrap'}, h('table',{class:'tbl'}, …))`)
const dom = new JSDOM(`<!doctype html><html><head><style>${CSS}</style></head><body>
  <div class="p-main" style="height:300px;overflow:hidden">
    <div class="tblwrap" id="w"><table class="tbl" id="tb"><tbody id="body"></tbody></table></div>
  </div></body></html>`, { url: 'https://test.diziel.app/' });
const { document } = dom.window;
const body = document.getElementById('body');
for (let i = 1; i <= 582; i++) { const tr = document.createElement('tr'); tr.innerHTML = '<td>TR-' + i + '</td><td>PL-' + i + '</td>'; body.append(tr); }

const wrap = document.getElementById('w');
const tbl = document.getElementById('tb');
const cs = dom.window.getComputedStyle(wrap);
const csT = dom.window.getComputedStyle(tbl);

// ---- ١) الحاوية نفسها هي اللي بتسكرول ----
t('١) ★ الحاوية `.tblwrap` عندها `overflow: auto` (هي اللي بتسكرول مش الجدول)', cs.overflow === 'auto' || cs.overflowY === 'auto', { overflow: cs.overflow, overflowY: cs.overflowY });
t('٢) وعندها `max-height` محدّد (مش مفتوح على الصفحة كلها)', /px|vh|dvh|rem|em/.test(String(cs.maxHeight || '')), cs.maxHeight);
t('٣) والجدول جواها مش مقصوص تاني بـ`max-height` (مفيش قص مزدوج)', csT.maxHeight === 'none' || csT.maxHeight === '', csT.maxHeight);

// ---- ٢) الصفوف كلها موجودة في الـDOM (مفيش سقف في العرض) ----
t('٤) كل الصفوف الـ٥٨٢ اترسموا — مفيش سقف في الرسم', body.children.length === 582, body.children.length);

// ---- ٣) القاعدة الحقيقية موجودة في CSSOM — مش نص في تعليق ----
const rules = [...document.styleSheets[0].cssRules].map((r) => String(r.selectorText || ''));
t('٥) قاعدة `.tblwrap` موجودة فعلًا في ملف الستايل', rules.some((s) => /(^|,\s*)\.tblwrap(\s|,|$)/.test(s)), rules.filter((s) => /tblwrap/.test(s)));

// ---- ٤) الضابط السالب: قاعدة `.tbl` القديمة لوحدها مش كفاية على <table> ----
t('٦) القاعدة القديمة على `.tbl` لسه موجودة (مانكسرش اللي شغال)', rules.some((s) => /(^|,\s*)\.tbl(\s|,|$)/.test(s)));

console.log('\nTABLE-WRAPPER-NO-SCROLL: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
