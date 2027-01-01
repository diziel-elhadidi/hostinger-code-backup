'use strict';
// ============================================================================
// test/UI-192-SIGNED-IN-NOT-SIGNUP.test.js — ٢ يناير ٢٠٢٧
//   عيب محمد (سكرين شوت /downloads/cloud-browser-20270101-181941-a7a4e9fa.png): على الموقع العام،
//   مستخدم **مسجّل دخول** بيدوس «اطلب رحلة» بيتحوّل لـ«إنشاء حساب جديد».
//   كل أزرار الطلب على الموقع بتوصل لـ`#signup` (اللينكات الثابتة) أو لـ`showSignup('client')` (اللاندنج).
//   القاعدة اللي الحارس بيثبّتها: **مسجّل ⇒ حسابه**، وغير المسجّل بس هو اللي يشوف التسجيل.
//   التشغيل: node test/UI-192-SIGNED-IN-NOT-SIGNUP.test.js
// ============================================================================
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
function need(m) { try { return require(m); } catch (e) { console.log('✗ اعتماد التيست مش موجود: ' + m + ' — الفحص ماتعملش، وده فشل مش نجاح.'); process.exit(1); } }
const fs = require('fs'), vm = require('vm');
const { JSDOM } = need('jsdom');
const SRC = fs.readFileSync(process.argv[2] || 'public/app.js', 'utf8');
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });

// جلسة واحدة على الموقع العام: نفس المسار اللي بيجي منه الزرار (اللاندنج + لينك /index.html#signup)
async function bootAt(url, signedIn) {
  const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="splash"></div><div id="app"><div id="main"></div></div><div id="toast"></div><div id="sos"></div></body></html>',
    { url, runScripts: 'outside-only', pretendToBeVisual: true });
  const W = dom.window; const calls = [];
  const CLIENT = { user: { username: 'c1', name: 'C', role: 'client', kind: 'client', must_change: false }, kind: 'client', settings: { brand_name: 'Diziel', currency: 'EGP' }, lists: {}, attach: { kinds: [] } };
  W.fetch = async (u, o) => {
    const u2 = String(u); calls.push(((o && o.method) || 'GET') + ' ' + u2);
    let j = {};
    if (/\/api\/portal\/me/.test(u2)) { if (!signedIn) return { ok: false, status: 401, headers: { get: () => null }, json: async () => ({ error: 'سجّل الدخول' }), text: async () => '{}' }; j = { kind: 'client', name: 'C', role: 'client', username: 'c1' }; }
    else if (/\/api\/portal\/home/.test(u2)) j = { kind: 'client', perms: { request: true }, requests: [], lists: {} };
    else if (/\/api\/(me|meta)$/.test(u2)) { if (!signedIn) return { ok: false, status: 401, headers: { get: () => null }, json: async () => ({ error: 'سجّل الدخول' }), text: async () => '{}' }; j = CLIENT; }
    return { ok: true, status: 200, headers: { get: () => null }, json: async () => j, text: async () => '{}' };
  };
  W.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
  W.scrollTo = () => { }; W.alert = () => { }; W.print = () => { };
  const ctx = dom.getInternalVMContext();
  vm.runInContext(SRC, ctx, { filename: 'app.js' });
  const run = (c) => vm.runInContext(c, ctx);
  await new Promise((r) => setTimeout(r, 700));
  return { run, calls, W, dom };
}
const signupShown = (run) => run(`(() => {
  const pw = !!document.querySelector('[name="password"]');
  const txt = String((document.getElementById('app') || {}).textContent || '');
  const heading = /إنشاء حساب جديد|أنشئ حساب|سجّل حسابك|Sign up|Create account/i.test(txt);
  return { pw, heading, txt: txt.slice(0, 120) };
})()`);

(async () => {
  // ١) الضابط: غير المسجّل على لينك «اطلب رحلة» الثابت ⇒ فورم التسجيل يظهر
  let a = await bootAt('https://test.diziel.app/index.html#signup', false);
  let s = signupShown(a.run);
  t('١) غير المسجّل على #signup بيشوف فورم إنشاء حساب (الضابط)', s.pw === true || s.heading === true, s);

  // ٢) المسجّل على نفس اللينك الثابت (ده اللي كل صفحات الموقع بتعمله) ⇒ مفيش فورم تسجيل
  let b = await bootAt('https://test.diziel.app/index.html#signup', true);
  s = signupShown(b.run);
  t('٢) المسجّل على #signup مابيشوفش فورم التسجيل', s.pw === false && s.heading === false, s);
  t('٣) والموقع ودّاه لحسابه فعلًا (نداء /api/me بتاع الجلسة)', b.calls.some((c) => /\/api\/me/.test(c)) === true, b.calls.slice(0, 6));
  t('٤) والهاش مبقاش #signup', b.run("String(location.hash)") !== '#signup', b.run("String(location.hash)"));

  // ٣) المسجّل على اللاندنج وبيدوس زرار «اطلب رحلة» (بينادي showSignup('client') مباشرة)
  let c = await bootAt('https://test.diziel.app/', true);
  c.run("try{ showSignup('client'); }catch(e){}");
  await new Promise((r) => setTimeout(r, 400));
  s = signupShown(c.run);
  t('٥) المسجّل اللي داس «اطلب رحلة» من اللاندنج مابيشوفش تسجيل', s.pw === false && s.heading === false, s);

  // ٤) وغير المسجّل على اللاندنج لسه بيشوفه (مفيش قفل زيادة)
  let d = await bootAt('https://test.diziel.app/', false);
  d.run("try{ showSignup('client'); }catch(e){}");
  await new Promise((r) => setTimeout(r, 400));
  s = signupShown(d.run);
  t('٦) غير المسجّل على اللاندنج لسه بيشوف فورم التسجيل', s.pw === true || s.heading === true, s);

  console.log('\nUI-192-SIGNED-IN-NOT-SIGNUP: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(0);
})();
