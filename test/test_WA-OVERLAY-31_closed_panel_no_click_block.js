'use strict';
// ============================================================================
// WA-OVERLAY-31 — طبقة واتساب المخفية كانت بتاكل الكليكات.
//
//   اللي كان: #dzw-host بيتحط على كل صفحة (`/` هي شل التطبيق نفسه)، واللوحة جوّاه
//   `opacity:0` بس مع `pointer-events:auto` — يعني مستطيل ٣٧٤×٦٢٠ (وعلى الموبايل
//   ٨٨vh) قاعد فوق الشاشة وبيمسك الكليك وهو مش باين. زر «Next» في فوتر المودال
//   و«اقرأ ووافق» على الرئيسية كانوا تحته.
//
//   التيست بيشغّل الويدجت الحقيقي في DOM ويقيس اللي المتصفح بيفهمه من الـCSS
//   اللي الويدجت نفسه ركّبه: اللوحة المقفولة مش بتستقبل كليك، والمفتوحة بتستقبل.
//   (بنلغي shadow عشان jsdom يطبّق الـCSS على العناصر الحقيقية — نفس مسار
//   الفولباك اللي في الويدجت نفسه `host.attachShadow ? … : host`.)
//   node test/test_WA-OVERLAY-31_closed_panel_no_click_block.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'landing-widget.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } };

const dom = new JSDOM('<!doctype html><html><head></head><body><button id="under">Next</button></body></html>', {
  url: 'https://test.diziel.app/', runScripts: 'outside-only', pretendToBeVisual: true
});
const w = dom.window;
// نفس مسار الفولباك في الويدجت: من غير shadow الـCSS بيتطبّق على عناصر حقيقية
Object.defineProperty(w.HTMLElement.prototype, 'attachShadow', { value: undefined, configurable: true });
w.fetch = () => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) });
try { w.eval(SRC); } catch (e) { console.log('✗ الويدجت وقع وقت التحميل: ' + e.message); process.exit(1); }

const host = w.document.getElementById('dzw-host');
ok('الويدجت ركب نفسه على الصفحة', !!host);
if (!host) { dom.window.close(); process.exit(1); }

const panel = host.querySelector('.panel');
const launch = host.querySelector('.launch');
ok('اللوحة والزرار موجودين', !!panel && !!launch);

const cs = (el) => w.getComputedStyle(el);
ok('الحاوية نفسها مش بتستقبل كليك', cs(host).pointerEvents === 'none', cs(host).pointerEvents);

// ١) مقفولة = مش موجودة للكليك ولا للعين
ok('اللوحة المقفولة pointer-events:none (مش بتاكل كليك)', cs(panel).pointerEvents === 'none', cs(panel).pointerEvents);
ok('اللوحة المقفولة visibility:hidden (مش بتستقبل فوكس ولا كليك)', cs(panel).visibility === 'hidden', cs(panel).visibility);
ok('اللوحة مش مفتوحة في الأول', !panel.classList.contains('on'));

// ٢) زرار «كلّمنا» نفسه لازم يفضل شغال
ok('زرار الفتح بيفضل بيستقبل كليك', cs(launch).pointerEvents === 'auto', cs(launch).pointerEvents);

// ٣) بعد الفتح = بتستقبل كليك
launch.click();
ok('الفتح بيضيف .on', panel.classList.contains('on'));
ok('اللوحة المفتوحة pointer-events:auto', cs(panel).pointerEvents === 'auto', cs(panel).pointerEvents);
ok('اللوحة المفتوحة visibility:visible', cs(panel).visibility === 'visible', cs(panel).visibility);

// ٤) بعد القفل = ترجع مش بتستقبل كليك
const x = host.querySelector('.x');
ok('زرار القفل موجود', !!x);
if (x) {
  x.click();
  ok('القفل بيشيل .on', !panel.classList.contains('on'));
  ok('بعد القفل رجعت pointer-events:none', cs(panel).pointerEvents === 'none', cs(panel).pointerEvents);
  ok('بعد القفل رجعت visibility:hidden', cs(panel).visibility === 'hidden', cs(panel).visibility);
}

// ٥) الزرار اللي تحت الطبقة لازم يكون هو اللي بياخد الكليك في المتصفح
//    (jsdom مابيعملش hit-testing؛ الدليل الحقيقي من المتصفح في التقرير)
const under = w.document.getElementById('under');
ok('الزرار اللي تحت موجود في الصفحة', !!under);

console.log('\nWA-OVERLAY-31: ' + pass + ' passed, ' + fail + ' failed');
try { dom.window.close(); } catch (e) { }
process.exit(fail ? 1 : 0);
