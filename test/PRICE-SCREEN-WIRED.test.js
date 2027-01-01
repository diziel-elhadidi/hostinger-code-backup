'use strict';
// ============================================================================
// PRICE-SCREEN-WIRED — أمر محمد ١ يناير ٢٠٢٧: شاشة التسعير في تطبيق الموظفين كانت read-only.
//   المسار موجود (POST /api/orderflow/price/<code>) — الشاشة بتناديه، ومفيش تسعير جديد.
//   التيست بيرندر لوحة التسعير **الحقيقية** من public/app.js بـ h() الحقيقية في jsdom:
//     الزرار معطّل برسالة قبل الإرسال (سعر · وحدة حساب · سبب ٥ حروف) ·
//     الضغط بينادي المسار الصح بالجسم الصح · خطأ 402/409 بيظهر بنص السيرفر ومفيش «تم» ·
//     الهامش بعد التسعير من السجل (سعر العميل − تكلفة المالك) ومش بيخترع صفر لما التكلفة ناقصة.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const need = (m) => { try { return require(m); } catch (e) { return require(path.join('/workspace/fix2/node_modules', m)); } };
const { JSDOM } = need('jsdom');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
function sliceFn(src, marker) {
  const i = src.indexOf(marker); if (i < 0) throw new Error('مش لاقي ' + marker);
  let d = 0, started = false;
  for (let k = src.indexOf('{', i); k < src.length; k++) {
    const c = src[k];
    if (c === '"' || c === "'" || c === '`') { const q = c; k++; while (k < src.length) { if (src[k] === '\\') { k += 2; continue; } if (src[k] === q) break; k++; } continue; }
    if (c === '{') { d++; started = true; } else if (c === '}') { d--; if (started && !d) return src.slice(i, k + 1); }
  }
  throw new Error('قوس مش مقفول: ' + marker);
}
const SRC_H = sliceFn(APP, 'function h(tag, attrs, ...kids)');
let SRC_P = null;   // بيتقرا جوه try — لو اللوحة مش موجودة، فشل واضح مش كراش

function setup(opts) {
  opts = opts || {};
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { pretendToBeVisual: true });
  const { document, window } = dom.window;
  const tr = (s) => String(s == null ? '' : s);
  const h = new Function('document', 'tr', 'TR_ATTR', 'guard', SRC_H + '; return h;')(document, tr, new Set(), (el, fn) => fn);
  const calls = []; const toasts = [];
  const api = async (u, o) => {
    calls.push({ u, o });
    if (u.indexOf('price-history') > 0) return { history: [{ price: 8000, at: '2027-01-01', by: 'qa.ops', note: 'عرض أول' }], price: 8000 };
    if (u.indexOf('orderflow/stage/') === 0) return opts.stage || {};
    if (u.indexOf('orderflow/price/') === 0) { if (opts.priceErr) { const e = new Error(opts.priceErr); e.status = opts.priceErrStatus || 409; throw e; } return { ok: true, price: 9000, status: 'قيد التسعير' }; }
    return {};
  };
  const S = { meta: { lists: { price_units_selectable: ['طن', 'كيلو', 'عربية'] } } };
  const panel = new Function('h', 'api', 'tr', 'money', 'toast', 'S', SRC_P + '; return pricePanel;')(h, api, tr, (x) => String(x), (m) => toasts.push(m), S);
  const row = Object.assign({ code: 'ORD-2027-000143', unit: 'طن', price: null, exp_cost: 7000 }, opts.row || {});
  const el = panel(row);
  document.getElementById('root').appendChild(el);
  return { el, document, window, calls, toasts, row };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const btnOf = (x) => Array.from(x.el.querySelectorAll('button')).find((b) => b.textContent.indexOf('سعّر') >= 0);
const inputOf = (x) => Array.from(x.el.querySelectorAll('input')).find((i) => i.getAttribute('aria-label') === 'السعر');
const whyOf = (x) => Array.from(x.el.querySelectorAll('input')).find((i) => i.getAttribute('aria-label') === 'سبب التسعير');
const unitOf = (x) => x.el.querySelector('select');

(async () => {
 try {
  SRC_P = sliceFn(APP, 'function pricePanel(row) {');
  // (١) الحالة الابتدائية: الزرار معطّل بسبب مكتوب
  const A = setup();
  ok(!!inputOf(A) && !!unitOf(A) && !!whyOf(A) && !!btnOf(A), '(١) الشاشة فيها السعر ووحدة الحساب والسبب وزرار «سعّر»');
  ok(btnOf(A).disabled === true, '(٢) الزرار معطّل قبل ما تتكتب الشروط');
  ok(A.el.textContent.indexOf('اكتب سعر أكبر من صفر') >= 0, '(٣) والسبب مكتوب على الشاشة قبل الإرسال', A.el.textContent.slice(0, 160));

  // (٢) سبب أقل من ٥ حروف ⇒ معطّل برسالة
  inputOf(A).value = '9000'; whyOf(A).value = 'abc';
  inputOf(A).dispatchEvent(new A.window.Event('input', { bubbles: true }));
  whyOf(A).dispatchEvent(new A.window.Event('input', { bubbles: true }));
  ok(btnOf(A).disabled === true && A.el.textContent.indexOf('٥ حروف') >= 0, '(٤) سبب أقل من ٥ حروف ⇒ معطّل برسالة واضحة');
  ok(A.calls.filter((c) => c.u.indexOf('orderflow/price') === 0).length === 0, '(٥) ومفيش أي نداء للسيرفر قبل استكمال الشروط');

  // (٣) وحدة الحساب مش محددة ⇒ معطّل
  const B = setup({ row: { unit: '' } });
  inputOf(B).value = '9000'; whyOf(B).value = 'سعر السوق للخط';
  inputOf(B).dispatchEvent(new B.window.Event('input', { bubbles: true }));
  whyOf(B).dispatchEvent(new B.window.Event('input', { bubbles: true }));
  ok(btnOf(B).disabled === true && B.el.textContent.indexOf('وحدة الحساب') >= 0, '(٦) من غير وحدة حساب ⇒ معطّل برسالة (مش السيرفر هو اللي يرفض)');

  // (٤) الشروط كاملة ⇒ الزرار شغال، والضغط بينادي المسار الصح
  whyOf(A).value = 'سعر السوق للخط';
  whyOf(A).dispatchEvent(new A.window.Event('input', { bubbles: true }));
  ok(btnOf(A).disabled === false, '(٧) الشروط كاملة ⇒ الزرار بقى شغال');
  btnOf(A).click(); await wait(60);
  const pc = A.calls.find((c) => c.u.indexOf('orderflow/price') === 0);
  ok(!!pc && pc.u === 'orderflow/price/ORD-2027-000143', '(٨) الضغط بينادي POST /api/orderflow/price/<code>', pc && pc.u);
  ok(!!pc && pc.o.method === 'POST' && Number(pc.o.body.price) === 9000 && String(pc.o.body.reason).trim().length >= 5, '(٩) وبيبعث السعر والسبب اللي اتكتبوا', pc && JSON.stringify(pc.o.body));
  ok(A.toasts.some((m) => m.indexOf('اتسعّر') >= 0), '(١٠) نجاح ⇒ رسالة نجاح', A.toasts.join(' | '));

  // (٥) الهامش بعد التسعير من السجل
  const mtxt = A.el.textContent;
  ok(mtxt.indexOf('الهامش') >= 0 && mtxt.indexOf('2000') >= 0, '(١١) الهامش ظهر من بيانات السجل (٩٠٠٠ − ٧٠٠٠ = ٢٠٠٠)', mtxt.slice(0, 240));

  // (٦) تكلفة المالك مش مسجلة ⇒ مايخترعش صفر
  const C = setup({ row: { exp_cost: null, price: 9000 } });
  ok(C.el.textContent.indexOf('تكلفة المالك لسه مش مسجّلة') >= 0, '(١٢) التكلفة ناقصة ⇒ بيقول كده ومش بيحسب هامش وهمي', C.el.textContent.slice(0, 200));

  // (٧) 402 من بوابة الائتمان ⇒ نص السيرفر على الشاشة ومفيش «تم»
  const D = setup({ priceErr: 'الطلب فوق حد الائتمان — الحد ٥٠٠٠٠ والمستحق ٦٨٠٠٠', priceErrStatus: 402 });
  inputOf(D).value = '9000'; whyOf(D).value = 'سعر السوق للخط';
  inputOf(D).dispatchEvent(new D.window.Event('input', { bubbles: true }));
  whyOf(D).dispatchEvent(new D.window.Event('input', { bubbles: true }));
  btnOf(D).click(); await wait(60);
  ok(D.el.textContent.indexOf('فوق حد الائتمان') >= 0, '(١٣) خطأ ٤٠٢ بيظهر بنص السيرفر (مش مبلوع)', D.el.textContent.slice(-200));
  ok(!D.toasts.some((m) => m.indexOf('اتسعّر') >= 0), '(١٤) ومفيش رسالة نجاح كدب', D.toasts.join(' | '));

  // (٨) 409 من بوابة المستندات
  const E = setup({ priceErr: 'مستندات العميل لسه ما عدّتش — التسعير موقوف', priceErrStatus: 409 });
  inputOf(E).value = '9000'; whyOf(E).value = 'سعر السوق للخط';
  inputOf(E).dispatchEvent(new E.window.Event('input', { bubbles: true }));
  whyOf(E).dispatchEvent(new E.window.Event('input', { bubbles: true }));
  btnOf(E).click(); await wait(60);
  ok(E.el.textContent.indexOf('مستندات العميل') >= 0, '(١٥) خطأ ٤٠٩ بيظهر بنص السيرفر', E.el.textContent.slice(-200));

  // (٩) السببين المختلفين — «مش موزّع» غير «حاجز مستندات»
  const F = setup({ stage: { stage: 'sales', sales_emp: '', docs: { state: 'ناقص' } } });
  await wait(60);
  ok(F.el.textContent.indexOf('مش موزّع على مبيعات') >= 0 && F.el.textContent.indexOf('وزّعه من طابور توزيع المبيعات') >= 0, '(١٧) مش موزّع ⇒ بيقول وزّعه، ومش بيقول حاجة عن المستندات', F.el.textContent.slice(-200));
  ok(btnOf(F).disabled === true, '(١٧ب) والزرار معطّل بالسبب ده');
  ok(F.el.textContent.indexOf('حاجز مستندات') < 0, '(١٧ج) وما بيخلطش السببين');

  const G = setup({ stage: { stage: 'docs', sales_emp: 'e1', docs: { state: 'ناقص', why: 'بطاقة ضريبية' } } });
  await wait(60);
  ok(G.el.textContent.indexOf('حاجز مستندات') >= 0 && G.el.textContent.indexOf('الطلب نفسه ماشي عادي') >= 0, '(١٨) حاجز مستندات ⇒ بيقول الطلب ماشي والسعر بس مستني', G.el.textContent.slice(-240));
  const link = G.el.querySelector('a[href="#/clientdocs"]');
  ok(!!link, '(١٨ب) وفيه لينك يوديه على مستندات العملاء');
  ok(G.el.textContent.indexOf('بطاقة ضريبية') >= 0, '(١٨ج) وسبب المستند من السيرفر ظاهر');
  ok(btnOf(G).disabled === true, '(١٨د) والزرار معطّل بالسبب ده');

  const H = setup({ stage: { stage: 'pricing', sales_emp: 'e1', docs: { state: 'معتمد' } } });
  inputOf(H).value = '9000'; whyOf(H).value = 'سعر السوق للخط';
  inputOf(H).dispatchEvent(new H.window.Event('input', { bubbles: true }));
  whyOf(H).dispatchEvent(new H.window.Event('input', { bubbles: true }));
  await wait(60);
  ok(btnOf(H).disabled === false && H.el.textContent.indexOf('حاجز') < 0 && H.el.textContent.indexOf('مش موزّع') < 0, '(١٩) موزّع ومستنداته معتمدة ⇒ مفيش حاجز والزرار شغال');

  // (١٠) سجل الأسعار في نفس الشاشة
  ok(A.el.textContent.indexOf('سجل الأسعار') >= 0 && A.el.textContent.indexOf('عرض أول') >= 0, '(١٦) سجل الأسعار ظاهر في نفس الشاشة');
 } catch (e) { fails++; console.log('✗ الاعتماد الناقص: ' + String((e && e.message) || e)); }
  console.log('');
  if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
  console.log('OK PRICE-SCREEN-WIRED — الشاشة بتنادي المسار القائم، معطّلة بالسبب قبل الإرسال، وبتعرض نص السيرفر');
  process.exit(0);
})();
