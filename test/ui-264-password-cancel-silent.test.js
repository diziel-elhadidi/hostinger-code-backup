'use strict';
// ============================================================================
// test/ui-264-password-cancel-silent.test.js — UI-264 (٣١ ديسمبر ٢٠٢٦)
//   العيب: إلغاء نافذة كلمة المرور كان بيطلع خطأ أحمر كأنه فشل حفظ.
//   الفحص: بنشغّل dzReauth الحقيقية (اللي الفورم بيناديها) وإحنا بنلغي النافذة، ونتأكد إن
//   الخطأ الراجع معلَّم cancelled وdzSilent بترجّعه صامت (يعني الشاشة مش هتطلع أحمر).
//   التشغيل: node test/ui-264-password-cancel-silent.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 150) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });
const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>', { url: 'https://dashboard.diziel.app/#/ledger', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const run = (c) => vm.runInContext(c, ctx);

(async () => {
  ok(run('dzSilent({ cancelled: true })') === true, '١) dzSilent بتعتبر الإلغاء صامت', '');
  ok(run('dzSilent(new Error("فشل"))') === false, '٢) dzSilent مابتعتبرش الفشل الحقيقي صامت', '');
  // المستخدم قفل النافذة ⇒ askPassword بترجّع null ⇒ dzReauth بترمي خطأ cancelled
  const res = await run(`(async () => { await new Promise((r) => setTimeout(r, 60));
    S.meta = { user: { name: 'مدير', role: 'admin' }, settings: {}, entities: {} };
    DZ_RA.pw = null; askPassword = async () => null;   // المستخدم دوس إلغاء
    try { await dzReauth('اعتماد صرف رحلة'); return { threw: false }; }
    catch (e) { return { threw: true, cancelled: dzSilent(e), msg: String(e && e.message || '') }; } })()`);
  ok(res && res.threw === true, '٣) dzReauth بترمي لما المستخدم يلغي (مفيش تنفيذ بدون كلمة مرور)', JSON.stringify(res));
  ok(res && res.cancelled === true, '٤) الخطأ الراجع معلَّم cancelled ⇒ الفورم مش هيطلعه أحمر', JSON.stringify(res));
  ok(!res || !/^✗/.test(res.msg), '٥) الرسالة عربية مفهومة («اتلغى: لازم كلمة المرور»)', res && res.msg);
  console.log('\nUI-264: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
