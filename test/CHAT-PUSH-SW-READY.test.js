'use strict';
// ============================================================================
// test/CHAT-PUSH-SW-READY.test.js — ١ يناير ٢٠٢٧
// نفس عيب «خروج» في صفحة الشات: كل انتظار لـ`navigator.serviceWorker.ready` كان من غير سقف،
//   وزر «فعّل الإشعارات» بيفضل `disabled` للأبد لو مفيش Service Worker مسجّل — المستخدم مش عارف يعمل حاجة.
// الإصلاح: ملف مشترك `public/sw-ready.js` (dzSwReady.ready) بسقف ٨٠٠ms + clearTimeout،
//   وchat.js بيمر منه، وكل مسار بيرجّع الزرار. ولوحة التحكم (app.js) بقت بتستخدم نفس الملف.
// التيست بيشغّل الملف المشترك الحقيقي وينفّذ منطقه في ساندبوكس.
//   node test/CHAT-PUSH-SW-READY.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const P = path.join(__dirname, '..', 'public');
const SWR = fs.readFileSync(path.join(P, 'sw-ready.js'), 'utf8');
const CHAT = fs.readFileSync(path.join(P, 'chat.js'), 'utf8');
const APP = fs.readFileSync(path.join(P, 'app.js'), 'utf8');
const HTML = fs.readFileSync(path.join(P, 'chat.html'), 'utf8');
const IDX = fs.readFileSync(path.join(P, 'index.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };

// ---- ١) الملف المشترك موجود وبيسجّل نفسه على window ----
ok(/root\.dzSwReady = \{/.test(SWR), '١) sw-ready.js بيعرّف dzSwReady على window');
ok(/Promise\.race\(\[navigator\.serviceWorker\.ready/.test(SWR), '١) السقف بـPromise.race على ready');
ok(/clearTimeout\(tid\)/.test(SWR), '١) التايمر بيتشال بعد الحسم');
ok(/Math\.max\(50, \+ms \|\| MS\)/.test(SWR), '١) السقف مش صفر (مفيش تعطيل للانتظار)');

// ---- ٢) الملف بيشتغل فعلًا في الحالتين ----
const load = (readyPromise) => {
  const win = { PushManager: function () { }, Notification: function () { } };
  const navigator = { serviceWorker: { ready: readyPromise } };
  new Function('window', 'navigator', SWR)(win, navigator);
  return win.dzSwReady;
};
(async () => {
  // (أ) SW مش مسجّل: ready معلّقة للأبد
  const bad = load(new Promise(() => { }));
  const t0 = Date.now();
  const r1 = await Promise.race([bad.ready().then((v) => ({ done: true, v })), new Promise((res) => setTimeout(() => res({ done: false }), 3000))]);
  ok(r1.done === true && r1.v === null, '٢) SW مش مسجّل ⇒ بترجّع null بدل ما تعلّق', r1);
  ok(Date.now() - t0 < 2000, '٢) الحسم جوه السقف', Date.now() - t0);

  // (ب) SW جاهز
  const reg = { pushManager: { getSubscription: async () => null } };
  const good = load(Promise.resolve(reg));
  const r2 = await good.ready();
  ok(r2 === reg, '٢) SW جاهز ⇒ بترجّع الـregistration زي ما هي');

  // (ج) مفيش دعم للـpush أصلاً
  const win3 = {};
  new Function('window', 'navigator', SWR)(win3, {});
  const r3 = await win3.dzSwReady.ready();
  ok(r3 === null, '٢) متصفح مش داعم ⇒ null فورًا');

  // ---- ٣) chat.js بيمر من الملف المشترك ومفيش ready عريانة ----
  const chatCode = CHAT.replace(/\/\/[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  ok(!/navigator\.serviceWorker\.ready/.test(chatCode), '٣) chat.js مفيش فيه انتظار عريان لـserviceWorker.ready', { n: (chatCode.match(/serviceWorker\.ready/g) || []).length });
  ok(/window\.dzSwReady/.test(chatCode), '٣) chat.js بيستخدم dzSwReady');
  ok((chatCode.match(/swReady\(\)/g) || []).length >= 3, '٣) كل المواضع التلاتة (فحص الزرار · الكليك · التسجيل) بتمر من السقف', { n: (chatCode.match(/swReady\(\)/g) || []).length });
  ok(/function resetBtn\(\) \{ btn\.disabled = false; \}/.test(chatCode), '٣) فيه دالة بترجّع الزرار');
  ok(/\.then\(resetBtn, resetBtn\)/.test(chatCode), '٣) سلسلة الكليك بترجّع الزرار في النجاح والفشل');
  ok(/if \(!r\) throw new Error\(/.test(chatCode), '٣) لو الإشعارات مش جاهزة بيطلع رسالة للمستخدم مش زرار مقفول');

  // ---- ٤) الصفحتين بيحمّلوا الملف المشترك قبل سكربتاتهم ----
  const iChat = HTML.indexOf('/sw-ready.js'), iChatJs = HTML.indexOf('/chat.js');
  ok(iChat > -1 && iChatJs > iChat, '٤) chat.html بيحمّل sw-ready.js قبل chat.js', { iChat, iChatJs });
  const iIdx = IDX.indexOf('/sw-ready.js'), iApp = IDX.indexOf('/app.js');
  ok(iIdx > -1 && iApp > iIdx, '٤) index.html بيحمّل sw-ready.js قبل app.js', { iIdx, iApp });
  ok(/window\.dzSwReady && window\.dzSwReady\.ready\) return window\.dzSwReady\.ready\(\)/.test(APP), '٤) app.js بيستخدم الملف المشترك (مش نسخة تانية)');

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
