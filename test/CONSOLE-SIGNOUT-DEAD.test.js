'use strict';
// ============================================================================
// test/CONSOLE-SIGNOUT-DEAD.test.js — ١ يناير ٢٠٢٧
// العيب: زر «خروج» في الكونسول بيبعت **صفر طلبات شبكة** والجلسة بتفضل شغالة على السيرفر.
//   السبب: `logout()` كانت بتبدأ بـ`await pushSub()`، و`pushSub` بتستنى `navigator.serviceWorker.ready`
//   — والـpromise دي مابتحلّش **أبدًا** لو مفيش Service Worker مسجّل، فطلب /api/logout عمره ما بيتبعت.
//   ده عيب أمان: اللي بيدوس خروج بيفتكر نفسه خرج والحساب فاضل مفتوح على الجهاز.
// الإصلاح: سقف زمني على انتظار الـService Worker (swReady) + الخروج بيتقدّم على أي تنظيف.
// التيست بيشغّل **الدوال الحقيقية من public/app.js** في ساندبوكس بحالتين: SW جاهز · SW مش مسجّل.
//   node test/CONSOLE-SIGNOUT-DEAD.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

const cut = (src, sig) => { const i = src.indexOf(sig); if (i < 0) return ''; const j = src.indexOf('{', i + sig.length - 1); let d = 0, k = j; for (; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (!d) break; } } return src.slice(j + 1, k); };

// ---- ١) الكود الحقيقي موجود ومربوط صح ----
const pushSrc = (APP.match(/const pushSupported = \(\) =>[^\n]*\n/) || [''])[0] + (APP.match(/const SW_READY_MS = \d+;/) || [''])[0] + '\n' + (APP.match(/async function swReady\(\) \{[\s\S]*?\n\}/) || [''])[0] + '\n' + (APP.match(/async function pushSub\(\) \{[^\n]*\n/) || [''])[0];
ok(/SW_READY_MS = \d+/.test(pushSrc), '١) فيه سقف زمني معلن لانتظار الـService Worker', pushSrc.slice(0, 60));
ok(/Promise\.race\(\[navigator\.serviceWorker\.ready/.test(pushSrc), '١) السقف بـPromise.race على ready');
ok(/clearTimeout\(tid\)/.test(pushSrc), '١) التايمر بيتشال بعد الحسم (مفيش تسريب تايمرز)');
ok(/await swReady\(\)/.test((APP.match(/async function pushSub\(\) \{[^\n]*\n/) || [''])[0]), '١) pushSub بتمر من السقف مش من ready مباشرة');
ok(/const reg = await swReady\(\);/.test(APP), '١) pushEnable (تفعيل الإشعارات) كمان بيمر من السقف');
// الكود الحقيقي بس (بدون تعليقات): كل استخدام لـready لازم يبقى جوه swReady
const codeOnly = APP.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
const swReadyBlock = (codeOnly.match(/async function swReady\(\) \{[\s\S]*?\n\}/) || [''])[0];
const outside = codeOnly.split(swReadyBlock).join('');
ok((codeOnly.match(/navigator\.serviceWorker\.ready/g) || []).length === 1 && !/navigator\.serviceWorker\.ready/.test(outside),
  '١) مفيش await على serviceWorker.ready في app.js غير اللي جوه swReady (من غير سقف)',
  { total: (codeOnly.match(/navigator\.serviceWorker\.ready/g) || []).length });

// ---- ٢) الحالة اللي مابتحلّش: SW مش مسجّل ----
const makeSb = (readyPromise) => new Function('navigator', 'window', pushSrc + '\nreturn { pushSupported, swReady, pushSub };')(
  { serviceWorker: { ready: readyPromise } }, { PushManager: function () { }, Notification: function () { } });

const hasSwReady = /async function swReady/.test(pushSrc);

(async () => {
  // الكود القديم: مفيش swReady خالص — بنسجّل الفشل بدل ما التيست يقع بكراش
  if (!hasSwReady) {
    for (const l of ['٢) swReady بتحسم بـnull بدل ما تعلّق', '٢) الحسم جوه السقف', '٢) pushSub بترجّع null بدل ما تعلّق', '٣) logout بتحسم حتى لو مفيش Service Worker مسجّل', '٣) أول طلب شبكة هو /api/logout', '٣) الشاشة رجعت للدخول', '٣) طلب الخروج اتبعت فعلًا', '٤) logout بتخلص مع SW جاهز', '٤) الخروج الأول', '٤) تنظيف الاشتراك لسه بيحصل']) ok(false, l + ' — مفيش سقف على ready في الكود');
    console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
    process.exit(1);
  }
  const never = new Promise(() => { });
  const sbBad = makeSb(never);

  const t0 = Date.now();
  const r = await Promise.race([sbBad.swReady().then((v) => ({ done: true, v })), new Promise((res) => setTimeout(() => res({ done: false }), 3000))]);
  ok(r.done === true && r.v === null, '٢) swReady بتحسم بـnull بدل ما تعلّق', { r, ms: Date.now() - t0 });
  ok(Date.now() - t0 < 2000, '٢) الحسم جوه السقف (أقل من ثانيتين)', Date.now() - t0);
  const ps = await Promise.race([sbBad.pushSub().then((v) => ({ done: true, v })), new Promise((res) => setTimeout(() => res({ done: false }), 3000))]);
  ok(ps.done === true && ps.v === null, '٢) pushSub بترجّع null بدل ما تعلّق', ps);

  // ---- ٣) logout() الحقيقية في نفس الظرف ----
  const body = cut(APP, 'async function logout() {');
  ok(!!body, '٣) جسم logout() اتقرأ من الملف');
  const runLogout = (sb) => {
    const calls = [];
    const api = (u) => { calls.push(u); return Promise.resolve({ ok: true }); };
    const f = new Function('DRV', 'drvStop', 'pushSub', 'api', 'NTF', 'S', 'showEntry', 'trkTimer', 'PORTAL', 'APPL', 'location', 'history', 'clearInterval',
      'return (async () => {' + body + '})();');
    return { calls, run: () => f({ sharing: false }, () => { }, sb.pushSub, api, { unread: 0 }, { meta: {} }, () => { calls.push('showEntry'); }, 0, { timer: 0 }, { timer: 0 }, { hash: '' }, { replaceState: () => { } }, () => { }) };
  };

  const bad = runLogout(sbBad);
  const t1 = Date.now();
  const fin = await Promise.race([bad.run().then(() => 'خلصت'), new Promise((res) => setTimeout(() => res('علّقت'), 3000))]);
  ok(fin === 'خلصت', '٣) logout بتحسم حتى لو مفيش Service Worker مسجّل', { fin, ms: Date.now() - t1 });
  ok(bad.calls[0] === 'logout', '٣) أول طلب شبكة هو /api/logout — قبل أي تنظيف', bad.calls);
  ok(bad.calls.includes('showEntry'), '٣) الشاشة رجعت للدخول بعد الخروج', bad.calls);
  ok(bad.calls.includes('logout'), '٣) طلب الخروج اتبعت فعلًا (مش صفر طلبات)', bad.calls);

  // ---- ٤) الحالة العادية: SW جاهز ----
  const reg = { pushManager: { getSubscription: async () => ({ endpoint: 'https://push.example/x', unsubscribe: async () => { } }) } };
  const good = runLogout(makeSb(Promise.resolve(reg)));
  const fin2 = await Promise.race([good.run().then(() => 'خلصت'), new Promise((res) => setTimeout(() => res('علّقت'), 3000))]);
  ok(fin2 === 'خلصت', '٤) logout بتخلص مع SW جاهز', fin2);
  ok(good.calls[0] === 'logout', '٤) الخروج الأول برضه', good.calls);
  await new Promise((r) => setTimeout(r, 150));
  ok(good.calls.includes('notify/unsubscribe'), '٤) تنظيف الاشتراك لسه بيحصل (بعد الخروج)', good.calls);

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
