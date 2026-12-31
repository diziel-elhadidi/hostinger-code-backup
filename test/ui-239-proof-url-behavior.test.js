'use strict';
// ============================================================================
// test/ui-239-proof-url-behavior.test.js — UI-239 (٣١ ديسمبر ٢٠٢٦)
//   العيب: رابط الإثبات (proof_url) بيتاخد زي ما هو — ممكن يبقى javascript: ويتخزن ويتنفذ بعدين.
//   الفحص ده بيشغّل السلوك الحقيقي: بيفتح شاشة «إنهاء المهمة» الحقيقية (taskDone) في DOM (jsdom)،
//   بيكتب رابط javascript: ويضغط الزرار، ويتأكد إن مفيش أي نداء للسيرفر اتبعت.
//   وكمان بيتأكد إن رابط https عادي بيعدّي (عشان الفحص مايبقاش بيمنع كل حاجة).
//   التشغيل: node test/ui-239-proof-url-behavior.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
// بعد الإرسال الناجح الشاشة بتنادي route() اللي محتاج جلسة كاملة — مش موضوع الفحص
process.on('uncaughtException', () => { });
process.on('unhandledRejection', () => { });

const html = '<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>';
const dom = new JSDOM(html, { url: 'https://dashboard.diziel.app/#/tasks', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
const calls = [];
w.fetch = async (u, o) => { calls.push({ url: String(u), method: (o && o.method) || 'GET', body: o && o.body }); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({}), text: async () => '{}' }; };
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  // ── ١) رابط javascript: — لازم يترفض قبل أي نداء للسيرفر ──
  await run('(async () => { await new Promise((r) => setTimeout(r, 60)); taskDone({ code: "T-239", title: "مهمة فحص", needs_approval: "لا", proof_url: "" }); })()').catch(() => { });
  const pf = w.document.querySelector('.modal input');
  ok(!!pf, '١) شاشة «إنهاء المهمة» اتفتحت فيها خانة رابط الإثبات', pf ? 'ok' : 'مفيش خانة');
  if (pf) {
    pf.value = 'javascript:alert(document.cookie)';
    const btn = [...w.document.querySelectorAll('.modal .actions button')][0];
    ok(!!btn, '٢) زرار «إنهاء المهمة» موجود', btn && btn.textContent);
    const before = calls.filter((c) => /\/done/.test(c.url)).length;
    if (btn) { btn.click(); await new Promise((r) => setTimeout(r, 120)); }
    const after = calls.filter((c) => /\/done/.test(c.url)).length;
    ok(after === before, '٣) رابط javascript: مابعتش أي نداء للسيرفر (اترفض في الشاشة)', 'نداءات: ' + (after - before));
    const errTxt = (w.document.querySelector('.modal .err') || {}).textContent || '';
    ok(/http/i.test(errTxt), '٤) رسالة رفض عربية واضحة للمستخدم', errTxt);

    // ── ٢) رابط https عادي — لازم يعدّي (الفحص مش بيمنع كل حاجة) ──
    pf.value = 'https://drive.google.com/file/d/abc/view';
    if (btn) { btn.click(); await new Promise((r) => setTimeout(r, 150)); }
    const sent = calls.filter((c) => /\/done/.test(c.url));
    ok(sent.length === before + 1, '٥) رابط https عادي بيتبعت للسيرفر زي ما هو', 'نداءات: ' + (sent.length - before));
    const body = sent.length ? String(sent[sent.length - 1].body || '') : '';
    ok(/https:\/\/drive\.google\.com/.test(body), '٦) اللي اتبعت هو نفس الرابط السليم', body.slice(0, 80));
  }
  console.log('\nUI-239: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
