'use strict';
// ============================================================================
// CONSOLE-SIGNOUT-DEAD — زر Sign out في الكونسول كان بيبعت صفر طلبات شبكة.
//   السبب: logout() كان بيبدأ بـ`await pushSub()`، وpushSub بيستنى
//   `navigator.serviceWorker.ready` اللي ممكن يعلّق للأبد (تعليق مش استثناء).
//   التيست بيشغّل **الدالة الحقيقية من public/app.js** وpushSub معلّق للأبد،
//   وبيتأكد إن api('logout') اتبعت، وإن الحالة اتنضفت، وإن الخروج ماعلقش.
//   node test/CONSOLE-SIGNOUT-DEAD.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const src = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
const i = src.indexOf('async function logout() {');
ok(i > 0, 'logout موجودة في public/app.js');
// استخراج بالأقواس (الدالة كانت سطر واحد قبل الإصلاح — البحث عن '\n}' كان بيسحب كود تاني)
const body = (() => {
  if (i < 0) return '';
  let d = 0, j = src.indexOf('{', i);
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (d === 0) return src.slice(i, k + 1); }
  }
  return '';
})();

function harness({ pushHangs = true, pushResolves = null } = {}) {
  const calls = [];
  const state = { entryShown: 0, cleared: 0 };
  const api = async (p, o) => { calls.push(p); return {}; };
  const pushSub = pushHangs ? () => new Promise(() => { }) : () => Promise.resolve(pushResolves);
  const DRV = { sharing: false, home: 'x', timer: 1 }, PORTAL = { home: 'x', timer: 1 }, APPL = { timer: 1 };
  const fn = new Function('DRV', 'drvStop', 'pushSub', 'api', 'NTF', 'S', 'PORTAL', 'APPL', 'trkTimer', 'clearInterval', 'location', 'history', 'showEntry', 'setTimeout', 'console',
    body + '; return logout;');
  const logout = fn(DRV, () => { }, pushSub, api, { unread: 5 }, { meta: 1, tmpPw: 'p', after: 1 }, PORTAL, APPL, 9,
    () => { state.cleared++; }, { hash: '#/x', pathname: '/' }, { replaceState: () => { } }, () => { state.entryShown++; },
    setTimeout, { warn: () => { }, log: () => { } });
  return { logout, calls, state, DRV, PORTAL, S: { meta: 1 } };
}

(async () => {
  // ١) pushSub معلّق للأبد ⇒ الخروج لازم يحصل ويخلص
  const h1 = harness({ pushHangs: true });
  const t0 = Date.now();
  await h1.logout();
  const ms = Date.now() - t0;
  ok(h1.calls.includes('logout'), 'api(\'logout\') اتبعت وpushSub معلّق', JSON.stringify(h1.calls));
  ok(h1.calls[0] === 'logout', 'الخروج هو **أول** نداء (مش بعد الإشعارات)', h1.calls[0]);
  ok(ms < 4000, 'الخروج ماعلقش (خلص في ' + ms + 'ms)');
  ok(h1.state.entryShown === 1, 'شاشة الدخول ظهرت');
  ok(h1.DRV.home === null && h1.PORTAL.home === null, 'الحالة اتنضفت');

  // ٢) pushSub بيرجّع اشتراك ⇒ بيعمل unsubscribe بعد الخروج
  const h2 = harness({ pushHangs: false, pushResolves: { endpoint: 'https://push/x' } });
  await h2.logout();
  ok(h2.calls[0] === 'logout' && h2.calls.includes('notify/unsubscribe'), 'الترتيب: logout ثم unsubscribe', JSON.stringify(h2.calls));

  // ٣) مفيش اشتراك ⇒ مفيش unsubscribe، والخروج لسه بيحصل
  const h3 = harness({ pushHangs: false, pushResolves: null });
  await h3.logout();
  ok(h3.calls[0] === 'logout' && !h3.calls.includes('notify/unsubscribe'), 'من غير اشتراك: logout وبس', JSON.stringify(h3.calls));

  console.log('\nPASS ' + pass + (fail ? ' · FAIL ' + fail : ''));
  process.exit(fail ? 1 : 0);
})();
