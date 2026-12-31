'use strict';
// ============================================================================
// test/barrier-UI-287.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «مفيش تأكيد قبل إرسال طلب تغيير الوجهة (اللي بيأثر على السعر)، والأخطاء toast بس».
//   الفحص: بنشغّل **كود الزر الحقيقي** من public/app.js في vm بضغطة واحدة، ونتأكد:
//     (١) من غير تأكيد = صفر نداء للسيرفر،
//     (٢) بعد التأكيد = نداء واحد بالوجهة الصح،
//     (٣) لو السيرفر رفض = الخطأ بيظهر في مكان ثابت (مش toast طاير)،
//     (٤) وجهة فاضية = مفيش نداء ورسالة واضحة.
//   node test/barrier-UI-287.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { harness } = require('./_barrier');
const T = harness('UI-287');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// بنلاقي بلوك زر التحويلة بالكامل (من h('button' بتاع التحويلة لحد 'سجّل طلب التحويلة')
const START = "h('button', { class: 'btn gold sm', onclick: async () => {";
const i = SRC.indexOf("// UI-287 (٣١ ديسمبر ٢٠٢٦): التحويلة بتأثر على السعر");
if (i < 0) throw new Error('بلوك UI-287 مش موجود في app.js');
const st = SRC.lastIndexOf(START, i);
const end = SRC.indexOf("} }, 'سجّل طلب التحويلة')", st);
const block = SRC.slice(st, end + "} }, 'سجّل طلب التحويلة')".length);
T.ok(block.length > 200, 'الكود الحقيقي للزر اتقرا من app.js', block.length);

// بيئة وهمية: عناصر الإدخال + askConfirm + api
function run(env) {
  const calls = [], toasts = [], confirms = [];
  const el = (v) => ({ value: v, textContent: '' });
  const sandbox = {
    console, Promise, JSON, String, Number, encodeURIComponent, Math,
    to: el(env.to || ''), km: el(env.km || ''), note: el(env.note || ''),
    err: el(''),
    row: { code: 'OP-287' },
    load: () => { calls.push({ load: true }); },
    toast: (m) => toasts.push(String(m)),
    tr: (m) => String(m), dzSilent: () => false,
    askConfirm: async (m) => { confirms.push(String(m)); return !!env.confirm; },
    api: async (u, o) => { calls.push({ url: u, body: (o && o.body) || null }); if (env.reject) { const e = new Error('مرفوض من السيرفر'); throw e; } return { ok: true }; },
  };
  sandbox.h = (tag, attrs) => ({ tag, attrs });
  vm.createContext(sandbox);
  const btn = vm.runInContext('(function(h){ return ' + block + '; })', sandbox)(sandbox.h);
  return Promise.resolve(btn.attrs.onclick()).then(() => ({ calls, toasts, confirms, err: sandbox.err.textContent }));
}

(async () => {
  // (١) المستخدم ما أكّدش
  {
    const r = await run({ to: 'الإسكندرية', confirm: false });
    T.ok(r.confirms.length === 1, '١ · بيسأل تأكيد قبل أي إرسال', r.confirms.length);
    T.ok(/الوجهة مش بتتغير/.test(r.confirms[0] || ''), '١ · والتأكيد بيشرح إن الوجهة مش بتتغير على طول', (r.confirms[0] || '').slice(0, 80));
    T.ok(r.calls.length === 0, '١ · ولو قال لأ: صفر نداء للسيرفر', r.calls);
  }
  // (٢) أكّد
  {
    const r = await run({ to: 'الإسكندرية', km: '40', confirm: true });
    const post = r.calls.find((c) => c.url);
    T.ok(!!post, '٢ · بعد التأكيد: نداء واحد للسيرفر', r.calls.length);
    T.ok(/\/diversions$/.test(post.url) && post.body && post.body.to_place === 'الإسكندرية' && String(post.body.km_added) === '40', '٢ · والنداء بالوجهة والمسافة الصح', post);
    T.ok(r.err === '', '٢ · ومفيش رسالة خطأ', r.err);
  }
  // (٣) السيرفر رفض: الخطأ ثابت في الصفحة مش toast
  {
    const r = await run({ to: 'أسوان', confirm: true, reject: true });
    T.ok(/مرفوض/.test(r.err), '٣ · رفض السيرفر ظاهر في مكان ثابت (مش toast)', r.err);
    T.ok(!r.toasts.some((t) => /مرفوض/.test(t)), '٣ · ومش بيتبعت toast وخلاص', r.toasts);
  }
  // (٤) وجهة فاضية
  {
    const r = await run({ to: '   ', confirm: true });
    T.ok(r.calls.length === 0 && /اكتب الوجهة/.test(r.err), '٤ · وجهة فاضية: مفيش نداء ورسالة واضحة', { calls: r.calls, err: r.err });
  }
  T.done();
})();
