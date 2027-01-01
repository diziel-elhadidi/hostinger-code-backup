'use strict';
// ============================================================================
// test/barrier-STAFF-APP-IGNORES-NEXT-AFTER-LOGIN.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: الموظف بيدخل من لينك فيه ?next=/app/staff/... وهو **مسجّل دخول أصلاً**
//   (لينك من رسالة/إيميل) — الـboot بيقف عند شل العميل، وdzLoginNext() ما كانتش بتتنادى
//   إلا جوه مسار «ضغط زرار الدخول»، فالتوجيه كان بيضيع.
//   الفحص سلوكي: بنشغّل **كود الإقلاع الحقيقي** من public/app.js و**الدالة الحقيقية**
//   dzLoginNext في vm، ونشوف location.href بالفعل — مش بحث نصي في الملف.
//   node test/barrier-STAFF-APP-IGNORES-NEXT-AFTER-LOGIN.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { harness } = require('./_barrier');
const T = harness('STAFF-APP-IGNORES-NEXT-AFTER-LOGIN');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ---- سحب الكود الحقيقي ----
function sliceBalanced(startIdx, openCh, closeCh) {
  let d = 0;
  for (let i = startIdx; i < SRC.length; i++) {
    const c = SRC[i];
    if (c === openCh) d++;
    else if (c === closeCh) { d--; if (d === 0) return SRC.slice(startIdx, i + 1); }
  }
  throw new Error('مش لاقي نهاية البلوك');
}
function grabFn(name) {
  const i = SRC.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('مفيش دالة ' + name);
  const b = SRC.indexOf('{', i);
  return SRC.slice(i, b) + sliceBalanced(b, '{', '}');
}
function grabBootIIFE() {
  const key = '(async () => { try { await Promise.race([L10N.ready';
  const i = SRC.indexOf(key);
  if (i < 0) throw new Error('مفيش بلوك الإقلاع');
  const j = SRC.indexOf('})();', i);
  if (j < 0) throw new Error('مفيش نهاية بلوك الإقلاع');
  return SRC.slice(i, j + 5);
}

const DZ = grabFn('dzLoginNext');
T.ok(/function dzLoginNext/.test(DZ) && DZ.length > 100, 'الدالة الحقيقية dzLoginNext اتقريت من public/app.js', DZ.length);
const BOOT = grabBootIIFE();
T.ok(BOOT.length > 200, 'بلوك الإقلاع الحقيقي (async IIFE) اتقري من public/app.js', BOOT.length);

// ---- تشغيل سيناريو: شخص مسجّل دخول بيفتح لينك فيه ?next ----
async function run(search, opts) {
  opts = opts || {};
  const loc = { hash: '', pathname: '/', search, href: 'http://x/', origin: 'http://x', replaceState() { } };
  let booted = 0, redirected = null;
  const sandbox = {
    console: { log() { }, error() { }, warn() { } },
    Promise, setTimeout, clearTimeout, URLSearchParams, Math, JSON, Date, String, Number, Object, Array, RegExp, Error,
    L10N: { ready: Promise.resolve() },
    SITE: false, LOGIN_FIRST: false,
    S: { account: null },
    location: loc,
    siteAccount: async () => null,
    openAccount() { }, showEntry() { }, showLogin() { }, bootFail() { },
    boot: async () => { booted++; if (opts.bootThrows) throw new Error('سجّل الدخول'); },
  };
  sandbox.document = { addEventListener() { }, getElementById: () => null };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  Object.defineProperty(loc, 'href', {
    get() { return this._h || 'http://x/'; },
    set(v) { this._h = v; redirected = v; },
  });
  vm.runInContext(DZ, sandbox);
  const p = vm.runInContext(BOOT, sandbox);
  await p; await new Promise((r) => setTimeout(r, 10));
  return { booted, redirected };
}

(async () => {
  // (١) الحالة اللي كانت مكسورة: مسجّل دخول + لينك لوحة الموظفين
  {
    const r = await run('?next=%2Fapp%2Fstaff%2F');
    T.ok(r.booted === 1, 'الـboot الحقيقي اتنفّذ مرة واحدة', r);
    T.ok(r.redirected === '/app/staff/', 'مسجّل دخول + ?next=/app/staff/ ⇒ بيتوجّه للوحة الموظفين (كان بيقف عند شل العميل)', r.redirected);
  }
  // (٢) مفيش next ⇒ مفيش تحويل (الشل العادي زي ما هو)
  {
    const r = await run('');
    T.ok(r.redirected === null, 'مفيش ?next ⇒ مفيش تحويل خالص', r.redirected);
  }
  // (٣) مسار جوه /app/ مختلف
  {
    const r = await run('?next=/app/staff/orders%3Fx%3D1');
    T.ok(r.redirected === '/app/staff/orders?x=1', 'المسار الداخلي كامل (بالـquery) بيتنقل زي ما هو', r.redirected);
  }
  // (٤-٧) الحدود: ممنوع أي تحويل خارجي أو بره /app/
  const bad = [
    ['//evil.example/app/', 'بروتوكول-نسبي //evil'],
    ['https://evil.example/app/', 'رابط خارجي كامل'],
    ['/admin', 'مسار إداري بره /app/'],
    ['/app', 'جذر /app من غير سلاش'],
    ['javascript:alert(1)//app/', 'جافاسكريبت URI'],
  ];
  for (const [nx, label] of bad) {
    const r = await run('?next=' + encodeURIComponent(nx));
    T.ok(r.redirected === null, 'مرفوض: ' + label + ' ⇒ مفيش تحويل', r.redirected);
  }
  // (٨) الـboot بيرمي (مش مسجّل دخول) ⇒ مفيش تحويل، وشاشة الدخول هي اللي تتولّى
  {
    const r = await run('?next=%2Fapp%2Fstaff%2F', { bootThrows: true });
    T.ok(r.redirected === null, 'لو مش مسجّل دخول مفيش تحويل (الدخول هو اللي بيتولّى)', r.redirected);
  }
  // (٩) مسار الدخول القديم لسه شغال (زرار الدخول) — نفس الدالة بتتنادى من مكانين
  {
    const loc = { hash: '', pathname: '/', search: '?next=/app/staff/', href: 'http://x/' };
    let got = null;
    Object.defineProperty(loc, 'href', { get() { return this._h || 'http://x/'; }, set(v) { got = v; } });
    const sb = { location: loc, URLSearchParams, console };
    vm.createContext(sb); vm.runInContext(DZ, sb);
    sb.location.search = '?next=%2Fapp%2Fstaff%2F';
    vm.runInContext('dzLoginNext()', sb);
    T.ok(got === '/app/staff/', 'الدالة بتشتغل لوحدها كمان (مسار زرار الدخول)', got);
  }
  T.done();
})();
