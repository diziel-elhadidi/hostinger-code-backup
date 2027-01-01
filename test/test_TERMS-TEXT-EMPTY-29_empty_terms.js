// ١ يناير ٢٠٢٧ (تحويل الفصحى — instinct/msa-0101): نص التوست اتحوّل، واتصحّحت صياغته المكسورة «يجب أن موافقة» ← «يجب الموافقة … أولًا». التيست بيدوّر على النص، فاتحدّث. مفيش منطق اتغيّر.
'use strict';
// ============================================================================
// TERMS-TEXT-EMPTY-29 — نافذة «شروط الدفع» بتفتح فاضية والعميل مطالب يوافق.
//
//   اللي كان: النص بييجي من إعداد السيرفر `pay_terms_text`؛ لو فاضي، الشاشة كانت
//   بتعرض جملة مكتوبة للتشغيل («الشروط متاحة على السيرفر، ولو النص فاضي كلّم التشغيل»)
//   وتفتح تشيك بوكس وتزرار «موافق» — يعني بتسجّل موافقة على نص مش موجود.
//
//   التيست بيشغّل دالة الشاشة الحقيقية من public/app.js على DOM حقيقي ويقيس
//   اللي العميل بيشوفه واللي بيتبعت للسيرفر. النص نفسه قرار محمد — التيست
//   بيتأكد إن الكود مابيخترعش نص ومابيسجّلش موافقة على لا شيء.
//   node test/test_TERMS-TEXT-EMPTY-29_empty_terms.js
// ============================================================================
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://test.diziel.app/' });
const doc = dom.window.document;

// سحب دالة حقيقية من app.js بالمطابقة على الأقواس (مش نسخة مكتوبة بإيدي)
function grab(name) {
  const start = APP.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('مش لاقي الدالة: ' + name);
  let d = 0, seen = false;
  for (let i = start; i < APP.length; i++) {
    if (APP[i] === '{') { d++; seen = true; }
    else if (APP[i] === '}') { d--; if (seen && d === 0) return APP.slice(start, i + 1); }
  }
  throw new Error('قوس مش مقفول في: ' + name);
}

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } };

let lastModal = null;
const posts = [];
const toasts = [];
function mkSheet(apiImpl) {
  const tr = (s) => String(s);
  const trf = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v ? String(v[k]) : m));
  const guard = (el, fn) => fn;
  const TR_ATTR = new Set();
  const modal = (title, body, actions, width) => { lastModal = { title, body, actions: actions || [], width }; doc.body.appendChild(body); };
  const api = apiImpl || ((p, o) => { posts.push({ p, o }); return Promise.resolve({ ok: true }); });
  const toast = (m, bad) => { toasts.push({ m, bad: !!bad }); };
  const closeModal = () => { lastModal = null; };
  const route = () => { };
  const h = new Function('document', 'window', 'tr', 'guard', 'TR_ATTR', grab('h') + '\nreturn h;')(doc, dom.window, tr, guard, TR_ATTR);
  const sheet = new Function('document', 'window', 'h', 'tr', 'trf', 'modal', 'api', 'toast', 'closeModal', 'route',
    grab('payTermsSheet') + '\nreturn payTermsSheet;')(doc, dom.window, h, tr, trf, modal, api, toast, closeModal, route);
  return sheet;
}

// ---------- ١) النص فاضي: مفيش موافقة على لا شيء ----------
doc.body.innerHTML = ''; lastModal = null; posts.length = 0; toasts.length = 0;
mkSheet()({ text: '', required_version: 'v1', accepted: false });
ok('الشيت فتح', !!lastModal);
ok('العنوان «شروط الدفع»', lastModal && lastModal.title === 'شروط الدفع', lastModal && lastModal.title);
const bodyTxt = lastModal ? lastModal.body.textContent : '';
ok('بيقول للعميل إن النص لسه ما اتنشرش', bodyTxt.includes('ما اتنشرش'), bodyTxt.slice(0, 120));
ok('مش بيوري جملة التشغيل القديمة', !bodyTxt.includes('الشروط متاحة على السيرفر'), bodyTxt.slice(0, 120));
ok('مفيش تشيك بوكس موافقة', !doc.getElementById('dz-terms-ok'));
const okBtn = lastModal && lastModal.actions[0];
ok('زرار «موافق» موجود', !!okBtn);
ok('زرار «موافق» متعطّل', !!okBtn && okBtn.disabled === true, okBtn && okBtn.disabled);
if (okBtn) { okBtn.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true })); }
ok('كليك على الزرار المتعطّل مابيبعتش موافقة للسيرفر', posts.filter((x) => String(x.p).includes('accept')).length === 0, posts.map((x) => x.p));

// ---------- ٢) فيه نص: الشاشة بتعرضه والموافقة بتتسجل ----------
doc.body.innerHTML = ''; lastModal = null; posts.length = 0; toasts.length = 0;
const TXT = '٥٠٪ عربون عند التحميل · ٥٠٪ قبل التفريغ.';
mkSheet()({ text: TXT, required_version: 'v1', accepted: false });
const b2 = lastModal ? lastModal.body.textContent : '';
ok('النص اللي جاي من السيرفر بيظهر زي ما هو', b2.includes(TXT), b2.slice(0, 120));
const cb = doc.getElementById('dz-terms-ok');
ok('التشيك بوكس موجود لما فيه نص', !!cb);
const ok2 = lastModal && lastModal.actions[0];
ok('الزرار شغال لما فيه نص', !!ok2 && ok2.disabled !== true, ok2 && ok2.disabled);
if (ok2) {
  ok2.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  ok('من غير تعليم: مفيش موافقة بتتبعت', posts.filter((x) => String(x.p).includes('accept')).length === 0, posts.map((x) => x.p));
  ok('من غير تعليم: بيقول للعميل يوافق الأول', toasts.some((x) => String(x.m).includes('يجب الموافقة')), toasts);
  if (cb) cb.checked = true;
  ok2.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  const acc = posts.filter((x) => String(x.p).includes('accept'));
  ok('بعد التعليم: الموافقة بتتبعت للسيرفر', acc.length === 1, posts.map((x) => x.p));
  ok('وبإصدار الشروط اللي السيرفر طلبه', acc.length === 1 && acc[0].o && acc[0].o.body && acc[0].o.body.version === 'v1', acc[0] && acc[0].o);
}

console.log('\nTERMS-TEXT-EMPTY-29: ' + pass + ' passed, ' + fail + ' failed');
try { dom.window.close(); } catch (e) { }
process.exit(fail ? 1 : 0);
