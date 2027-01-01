'use strict';
// ============================================================================
// test/SCREEN-EN-NO-ARABIC-DIVERSION.test.js — ١ يناير ٢٠٢٧
//   القاعدة (main): الكتالوج فيه المفتاح ≠ الشاشة بتعرض إنجليزي. لازم الشاشة نفسها تتشغّل
//   بالإنجليزي ويتقرا اللي ظهر. أي عربي ظاهر = الدفعة مش خالصة.
//   الحارس بيشغّل tripDiversionBox الحقيقية من app.js في jsdom، بيدّيها رد سيرفر كامل،
//   وبيقرا النص المرسوم: لازم مفيش حرف عربي، والعناوين تطلع إنجليزي.
//   التشغيل: node test/SCREEN-EN-NO-ARABIC-DIVERSION.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };
const AR = /[\u0600-\u06FF]/;

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
function sliceFn(decl) {
  const i = SRC.indexOf(decl); if (i < 0) throw new Error('not found ' + decl);
  let d = 0, j = i;
  for (; j < SRC.length; j++) { const ch = SRC[j]; if (ch === '{') d++; else if (ch === '}') { d--; if (!d) { j++; break; } } }
  return SRC.slice(i, j);
}

// قاموس الواجهة الحقيقي
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://test.diziel.app/' });
const document = dom.window.document, window = dom.window;
const EN = {};
vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8'), { window: window });
Object.assign(EN, window.I18N_EN || {});
t('١) قاموس الإنجليزي اتحمّل', Object.keys(EN).length > 1000, Object.keys(EN).length);

const tr = (s) => { const k = String(s == null ? '' : s); return (EN[k] != null && String(EN[k]) !== '') ? String(EN[k]) : k; };
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v == null) continue;
    if (k === 'class') el.className = v; else if (k === 'style') el.style.cssText = v;
    else if (k === 'value') el.value = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; el.append(kid && kid.nodeType ? kid : document.createTextNode(tr(kid))); }
  return el;
}

const DATA = { can_request: true, can_price: true, items: [
  // بيانات بحروف لاتينية عشان أي عربي فاضل في النص يبقى نص واجهة مش بيانات
  { id: 1, old_to: 'Alex', new_to: 'Tanta', km_added: 40, c_amount: 500, c_cur: 'EGP', s_amount: 400, s_cur: 'EGP', status: 'APPROVED', requested_by: 'ops', priced_by: 'ops', approved_by: 'admin' },
  { id: 2, old_to: 'Tanta', new_to: 'Mansoura', km_added: 15, c_amount: 0, c_cur: 'EGP', s_amount: 0, s_cur: 'EGP', status: 'REJECTED', reject_reason: 'price not suitable' }
] };

const NET = { data: null };
const sb = {
  document: document, window: window, console: console,
  h: h, tr: tr, dzVal: (x) => document.createTextNode(String(x == null ? '' : x)), trf: (s, o) => String(s).replace(/\{(\w+)\}/g, (m, k) => (o && o[k] != null ? String(o[k]) : m)),
  S: { meta: { user: { role: 'admin', username: 'admin' } } },
  // الحاوية متغيّرة: كل تشغيل بيحط بياناته — الدالة بتشوف نفس المرجع
  api: async (url) => { if (/diversions$/.test(url)) return NET.data; return {}; },
  fmtNum: (n) => String(n), fmtDate: (d) => String(d), toast: () => {}, invalidate: () => {},
  askConfirm: async () => false, askText: async () => '', modal: () => {}, valEn: (x) => x, tr_attr: null
};
const code = sliceFn('function tripDiversionBox(row) {');
const fn = new Function(...Object.keys(sb), code + '\nreturn tripDiversionBox;')(...Object.keys(sb).map((k) => sb[k]));
t('٢) الدالة الحقيقية اتستخرجت', typeof fn === 'function');

async function render(data) {
  NET.data = data;
  const b = fn({ code: 'OP-1' });
  await new Promise((r) => setTimeout(r, 60));
  return String(b.textContent || '');
}

(async () => {
  NET.data = DATA;
  const box = fn({ code: 'OP-1' });
  await new Promise((r) => setTimeout(r, 60));
  const text = String(box.textContent || '');
  const ar = text.match(/[\u0600-\u06FF]+/g) || [];
  t('٣) الشاشة رسمت محتوى', text.length > 100, text.slice(0, 120));
  t('٤) مفيش ولا كلمة عربي ظاهرة على الشاشة بالإنجليزي', ar.length === 0, ar.slice(0, 8));
  t('٥) عناوين الجدول إنجليزي', /From|To|Status|Requested|Priced|Approved/i.test(text), text.slice(0, 200));
  t('٦) مفيش «من وجهة» ولا «فرق المالك» في النص', text.indexOf('من وجهة') < 0 && text.indexOf('فرق المالك') < 0);
  // ── SCREEN-EN-ARABIC-DATA-OK: بيانات عميل عربية حقيقية ──────────────────────
  //   في الحياة العميل بيكتب «الإسكندرية» — العربي في البيانات مش عيب، والعربي في الواجهة عيب.
  //   بنشيل قيم البيانات من النص، وأي عربي فاضل بعد كده = نص واجهة = أحمر.
  const AR_DATA = { can_request: true, can_price: true, items: [
    { id: 3, old_to: 'الإسكندرية', new_to: 'طنطا', km_added: 40, c_amount: 500, c_cur: 'EGP', s_amount: 400, s_cur: 'EGP', status: 'معتمدة', requested_by: 'ops', priced_by: 'ops', approved_by: 'admin' },
    { id: 4, old_to: 'طنطا', new_to: 'المنصورة', km_added: 15, c_amount: 0, c_cur: 'EGP', s_amount: 0, s_cur: 'EGP', status: 'مرفوضة', reject_reason: 'السعر مش مناسب' }
  ] };
  const arText = await render(AR_DATA);
  // «معتمدة/مرفوضة» مش في القايمة: دول قيم نظامية لازم تتترجم — لو فضلوا عربي يبقى ده اللي الفحص ٧ بيمسكه
  const dataVals = ['الإسكندرية', 'طنطا', 'المنصورة', 'السعر مش مناسب', 'ops', 'admin'];
  let stripped = arText;
  for (const v of dataVals) stripped = stripped.split(v).join(' ');
  const arLeft = stripped.match(/[\u0600-\u06FF]+/g) || [];
  t('٧) بيانات عربية حقيقية ⇒ الواجهة تفضل إنجليزي (مفيش عربي غير البيانات)', arLeft.length === 0, arLeft.slice(0, 8));
  t('٨) بيانات العميل العربية ظاهرة زي ما هي', arText.indexOf('الإسكندرية') >= 0 && arText.indexOf('المنصورة') >= 0, arText.slice(0, 160));
  t('٩) الواجهة مع بيانات عربية لسه فيها العناوين الإنجليزي', /From|To|Status/i.test(arText), arText.slice(0, 200));
  // ١٠) قيمة نظامية (قايمة ثابتة) ⇒ تتترجم للعرض
  t('١٠) حالة «معتمدة» بتظهر Approved في الواجهة الإنجليزية', arText.indexOf('Approved') >= 0, arText.slice(0, 200));
  // ١١) نص كتبه المستخدم ⇒ يتعرض زي ما هو
  t('١١) سبب رفض مكتوب بإيد («السعر مش مناسب») يفضل عربي', arText.indexOf('السعر مش مناسب') >= 0, arText.slice(0, 200));

  console.log('\nSCREEN-EN-NO-ARABIC-DIVERSION: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
