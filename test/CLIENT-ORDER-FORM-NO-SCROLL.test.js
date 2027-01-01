'use strict';
// ============================================================================
// test/CLIENT-ORDER-FORM-NO-SCROLL.test.js — ٢ يناير ٢٠٢٧
//   CLIENT-ORDER-FORM-NO-SCROLL: فورم «طلب جديد» في تطبيق العميل مش بيتعمل له scroll —
//   الحمولة ونوع الشاحنة ووسيلة السداد موجودين في الشجرة ومستحيل توصلهم (scrollHeight = innerHeight).
//   السبب: قاعدة `.dz-req-modal{height:auto !important}` كانت بتشيل قيد الارتفاع عن الحاوية المرنة،
//   فـ`.modal-b` مابيتحوّلش لمنطقة سكرول، و`.overlay` نفسه `overflow:hidden` ⇒ المحتوى بيتقص.
//   التيست بيحمّل ملف الستايل الحقيقي في jsdom (CSSOM) ويقيس الستايل المحسوب على نفس البنية اللي
//   `modal()` بيعملها بالحرف: `.overlay > .modal.dz-req-modal > (h3 · .modal-b · .actions)`.
//   التشغيل: node test/CLIENT-ORDER-FORM-NO-SCROLL.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m); process.exit(1); } }
const fs = require('fs'), path = require('path');
const { JSDOM } = need('jsdom');
const CSS = fs.readFileSync(path.join(__dirname, '..', 'public', 'style.css'), 'utf8');

const dom = new JSDOM(`<!doctype html><html lang="ar" dir="rtl"><head><style>${CSS}</style></head><body class="brand">
  <div class="overlay" id="ov">
    <div class="modal dz-req-modal" id="md">
      <h3>طلب نقل جديد</h3>
      <div class="modal-b" id="mb"><div id="fields"></div></div>
      <div class="actions"><button>إرسال الطلب</button></div>
    </div>
  </div></body></html>`, { url: 'https://test.diziel.app/' });
const { document } = dom.window;
const f = document.getElementById('fields');
for (let i = 0; i < 40; i++) { const d = document.createElement('div'); d.textContent = 'حقل ' + i; f.append(d); }

const ov = document.getElementById('ov'), md = document.getElementById('md'), mb = document.getElementById('mb');
const csM = dom.window.getComputedStyle(md), csB = dom.window.getComputedStyle(mb), csO = dom.window.getComputedStyle(ov);

t('٠) البنية هي بنية modal() الحقيقية (modal-b جوه المودال)', !!md.querySelector(':scope > .modal-b'), md.children.length);
t('١) ★ المودال عنده ارتفاع مقفول (مش auto) — القيد اللي بيخلي المحتوى يسكرول', csM.height !== 'auto' && /px|dvh|vh/.test(String(csM.height)), csM.height);
t('٢) ★ ومنطقة المحتوى `.modal-b` بتسكرول فعلاً (overflow-y: auto)', csB.overflowY === 'auto', { overflowY: csB.overflowY, overflow: csB.overflow });
t('٣) والمحتوى بيفضل مرن ومقيد (flex + min-height:0) عشان يقدر يقلّ ويظهر السكرول', /1 1 auto|1 1 0/.test(String(csB.flex)) && (csB.minHeight === '0px' || csB.minHeight === '0'), { flex: csB.flex, minHeight: csB.minHeight });
t('٤) والـoverlay مش بيقص المحتوى (المودال هو اللي بيدير المساحة)', csO.overflow === 'hidden', csO.overflow);
t('٥) القاعدة موجودة في CSSOM (مش في تعليق)', [...document.styleSheets[0].cssRules].some((r) => /\.dz-req-modal/.test(String(r.selectorText || ''))));

console.log('\nCLIENT-ORDER-FORM-NO-SCROLL: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
