'use strict';
// ============================================================================
// test/test_AUTH-ERROR-BANNER-DISAPPEARS-01_toast.js — AUTH-ERROR-BANNER-DISAPPEARS-01
//   العيب (١ يناير ٢٠٢٧): رسالة الخطأ كانت بتختفي بعد ٦ ثواني (toast(msg,true) → setTimeout remove)
//   والشاشة بتفضل فاضية — المستخدم بيشوف شاشة بيضا من غير أي تفسير.
//   الحل: رسالة الخطأ بتفضل لحد ما المستخدم يقفلها بزرار ×، أو تيجي رسالة تانية؛
//   وليها role="alert" لقارئ الشاشة؛ وبحد أقصى ٤ رسائل خطأ في نفس الوقت.
//   الفحص بيشغّل toast الحقيقي من public/app.js في jsdom وبيمشي الوقت لقدام — مش grep.
//   التشغيل: node test/test_AUTH-ERROR-BANNER-DISAPPEARS-01_toast.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CSS = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);

(async () => {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><head><style>' + CSS + '</style></head><body><div id="toast"></div></body></html>',
    { url: 'https://dashboard.diziel.app/app/#/login', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window;
  w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
  w.fetch = async () => ({ ok: false, status: 500, headers: { get: () => null }, json: async () => ({ error: 'x' }), text: async () => '{}' });
  w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
  const ctx = dom.getInternalVMContext();
  let err = null;
  try { vm.runInContext(SRC, ctx, { filename: 'app.js' }); } catch (e) { err = e; }
  ok(!err, 'app.js اتحمّل في DOM حقيقي', err && (err.name + ': ' + err.message));
  if (err) { console.log('\nالنتيجة: ' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }
  await vm.runInContext('new Promise((r) => setTimeout(r, 60))', ctx);

  // ── ١) رسالة خطأ: لازم تفضل بعد ٦ ثواني و١٢ ثانية ──
  w.document.getElementById('toast').replaceChildren();   // أي رسالة من البوت مش جزء من الفحص
  vm.runInContext("toast('كلمة المرور غير صحيحة', true)", ctx);
  const box = w.document.getElementById('toast');
  ok(box.children.length === 1, 'رسالة الخطأ ظهرت', box.children.length);
  const el = box.children[0];
  ok(el.getAttribute('role') === 'alert', 'الرسالة معلّمة role="alert" لقارئ الشاشة', el.getAttribute('role'));
  const btn = el.querySelector('.toast-x');
  ok(!!btn, 'فيها زرار إغلاق واضح', el.innerHTML.slice(0, 60));

  await new Promise((r) => setTimeout(r, 7000));
  ok(box.children.length === 1, 'بعد ٧ ثواني: الرسالة لسه ظاهرة (كانت بتختفي عند ٦)', box.children.length);

  // ── ٢) زرار الإغلاق بيشيلها ──
  if (btn) { btn.dispatchEvent(new w.Event('click')); }
  ok(box.children.length === 0, 'الزرار قفل الرسالة', box.children.length);

  // ── ٣) رسالة عادية (مش خطأ) لسه بتختفي لوحدها بعد ٣ ثواني ──
  w.document.getElementById('toast').replaceChildren();
  vm.runInContext("toast('اتحفظ')", ctx);
  ok(box.children.length === 1, 'رسالة النجاح ظهرت', box.children.length);
  await new Promise((r) => setTimeout(r, 3600));
  ok(box.children.length === 0, 'رسالة النجاح اختفت لوحدها زي الأول', box.children.length);

  // ── ٤) بحد أقصى ٤ رسائل خطأ (مش كومة لا نهائية) ──
  w.document.getElementById('toast').replaceChildren();
  vm.runInContext("for (let i = 0; i < 7; i++) toast('خطأ رقم ' + i, true)", ctx);
  const errs = [...box.children].filter((n) => n.classList.contains('e'));
  ok(errs.length <= 4, 'عدد رسائل الخطأ محدود بـ٤', errs.length);
  ok(errs.length > 0 && /خطأ رقم 6/.test(errs[errs.length - 1].textContent || ''), 'آخر رسالة هي الأحدث', errs.length && errs[errs.length - 1].textContent);

  console.log('\nAUTH-ERROR-BANNER-DISAPPEARS-01: ' + pass + ' نجح · ' + fail + ' فشل');
  process.exit(fail ? 1 : 0);
})();
