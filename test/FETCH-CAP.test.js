'use strict';
// ============================================================================
// test/FETCH-CAP.test.js — ١ يناير ٢٠٢٧
// القاعدة اللي طلعت من عيب «خروج»: **أي fetch خام لازم يبقى ورا سقف** — fetch من غير AbortController
//   ممكن يعلّق للأبد، وأي زرار مستنيه بيفضل مقفول (زي chat.js:555/705 وapp.js:17389/17502/21335).
// الإصلاح: `fetchCapped` في app.js (٢٠ ثانية + AbortController + clearTimeout في finally)، وسقف في
//   `chat.js` api و`contactinvites.js` CI.send. والفحص الآلي هنا بيمسك أي fetch جديد يتضاف من غير سقف.
//   node test/FETCH-CAP.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const P = path.join(__dirname, '..', 'public');
const APP = fs.readFileSync(path.join(P, 'app.js'), 'utf8');
const CHAT = fs.readFileSync(path.join(P, 'chat.js'), 'utf8');
const CI = fs.readFileSync(path.join(P, 'contactinvites.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } };
const cut = (src, sig) => { const i = src.indexOf(sig); if (i < 0) return ''; const j = src.indexOf('{', i + sig.length - 1); let d = 0, k = j; for (; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}') { d--; if (!d) break; } } return src.slice(j, k + 1); };

// ---- ١) الدالة المشتركة في app.js ----
ok(/const FETCH_CAP_MS = 20000;/.test(APP), '١) سقف ٢٠ ثانية معلن في app.js');
const fcSrc = (APP.match(/async function fetchCapped\([\s\S]*?\n\}/) || [''])[0];
ok(/AbortController/.test(fcSrc), '١) fetchCapped بتعمل AbortController');
ok(/finally \{ clearTimeout\(tid\); \}/.test(fcSrc), '١) التايمر بيتشال في finally (مفيش تسريب)');
ok(/x\.slow = true/.test(fcSrc), '١) السقف بيطلع خطأ مميّز (slow) عشان الرسالة تبقى مفهومة');

// ---- ٢) السلوك: fetch بيعلّق ⇒ السقف بيرجّع خطأ ----
const mkFetchCapped = (fetchStub) => new Function('AbortController', 'fetch', 'setTimeout', 'clearTimeout',
  'const FETCH_CAP_MS = 20000;\n' + fcSrc + '\nreturn fetchCapped;')(AbortController, fetchStub, setTimeout, clearTimeout);
(async () => {
  if (!fcSrc) {
    for (const l of ['٢) fetch معلّق ⇒ بيرمي خطأ «بطيء»', '٢) الحسم جوه السقف', '٢) الرد بيمرّ زي ما هو', '٣) dzSecCall بتستخدم fetchCapped', '٣) dzSecCall بترجّع رسالة السقف', '٤) chat.js api بسقف', '٤) chat.js api بتشيل التايمر', '٤) chat.js api رسالة السقف', '٤) CI.send بسقف', '٤) CI.send إشارة الإلغاء', '٥) مفيش fetch خام جديد']) ok(false, l + ' — مفيش سقف في الكود');
    console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); process.exit(1);
  }
  // fetch معلّق بيحترم الإلغاء (زي الحقيقي)
  const hangFetch = (url, opt) => new Promise((res, rej) => { if (opt && opt.signal) opt.signal.addEventListener('abort', () => { const e = new Error('aborted'); e.name = 'AbortError'; rej(e); }); });
  const capped = mkFetchCapped(hangFetch);
  const t0 = Date.now();
  let err = null;
  try { await capped('/api/x', {}, 300); } catch (e) { err = e; }
  ok(!!err && err.slow === true, '٢) fetch معلّق ⇒ بيرمي خطأ «بطيء» بدل ما يعلّق', err && err.message);
  ok(Date.now() - t0 < 1500, '٢) الحسم جوه السقف', Date.now() - t0);

  // fetch بيرد ⇒ بيمرّ زي ما هو والسقف بيتشال
  let timerCleared = 0;
  const goodFetch = async () => ({ ok: true, status: 200 });
  const capped2 = new Function('AbortController', 'fetch', 'setTimeout', 'clearTimeout',
    'const FETCH_CAP_MS = 20000;\n' + fcSrc + '\nreturn fetchCapped;')(AbortController, goodFetch, () => 1, () => { timerCleared++; });
  const r = await capped2('/api/x', {}, 300);
  ok(r && r.ok === true && timerCleared >= 1, '٢) الرد بيمرّ زي ما هو والتايمر بيتشال', { ok: r && r.ok, timerCleared });

  // ---- ٣) dzSecCall بقت ورا السقف ----
  const dz = (APP.match(/async function dzSecCall\([\s\S]*?\n\}/) || [''])[0];
  ok(/fetchCapped\(/.test(dz), '٣) dzSecCall بتستخدم fetchCapped', dz.slice(0, 120));
  const dzFn = new Function('fetchCapped', 'return ' + dz)(async () => { const e = new Error('السيرفر بطيء — جرّب تاني.'); e.slow = true; throw e; });
  const dzErr = await dzFn().catch((e) => e);
  ok(!!dzErr && /بطيء/.test(dzErr.message), '٣) dzSecCall بترجّع رسالة السقف مش «تعذر الاتصال»', dzErr && dzErr.message);

  // ---- ٤) chat.js وcontactinvites.js ----
  const chatApi = cut(CHAT, 'function api(path, opt)');
  ok(/AbortController/.test(chatApi) && /signal: ac \? ac\.signal/.test(chatApi), '٤) chat.js api بقت بسقف وإشارة إلغاء');
  ok(/clearTimeout\(tid\)/.test(chatApi), '٤) chat.js api بتشيل التايمر');
  ok(/AbortError/.test(chatApi) && /بطيء/.test(chatApi), '٤) chat.js api بتقول للمستخدم إن السيرفر بطيء');
  ok(/AbortController/.test(CI) && /clearTimeout\(tid\)/.test(CI), '٤) CI.send بقت بسقف وتايمر بيتشال');
  ok(/signal: ac \? ac\.signal : undefined/.test(CI), '٤) CI.send بتبعت إشارة الإلغاء');

  // ---- ٥) الفحص الآلي: كل fetch خام لازم يبقى معروف ----
  // مسموح: جوه الدوال المسقّفة نفسها. والباقي مسجّل بقائمة صريحة (سبب لكل واحد) —
  // أي fetch جديد مش في القايمة بيسقّط الفحص.
  // مسجّل بقايمة صريحة — و**كل استثناء لازم يكون جنبه سبب مكتوب**.
  // استثناء من غير سبب = فشل (كده اللي بيتضاف بعد كده لازم يقرر ليه مش مسقّف).
  const ALLOWED = [
    { p: "'/api/' + path", why: 'apiRawCore — مسقّفة فوق بـAbortController + سقف + clearTimeout' },
    { p: '/api/client-errors', why: 'إرسال أخطاء خلفي (fire-and-forget) — مش ورا زرار' },
    { p: '/api/backup-x', why: 'نسخة احتياطية streaming — سقف عليها بيقطع نسخة شغالة' },
    { p: '/api/notify/count', why: 'polling كل دقيقة، بيتخطى لو الصفحة مخفية' },
    { p: '/api/taskstats', why: 'قراءة خلفية لعرض عدّاد — مش ورا زرار' },
    { p: '/tasks?embed=1', why: 'تحميل iframe مرة واحدة — مش ورا زرار' },
    { p: '/api/tasks?page=0', why: 'قراءة قايمة خلفية — مش ورا زرار' },
    { p: '/api/invite-campaigns', why: 'قراءة/تحديث حملات خلفي — الشاشة بتعرض رسالة فشل' },
    { p: '/api/invite-links', why: 'تسجيل إرسال دعوة خلفي بعد المشاركة' },
    { p: '/api/open-items', why: 'قراءة خلفية لقايمة البنود' },
    { p: '/api/bol/', why: 'طباعة HTML — streaming، سقف عليها بيقطع المستند' },
    { p: '/api/pod-reports/', why: 'طباعة HTML — streaming' },
    { p: '/api/portal/bols/', why: 'طباعة HTML للعميل — streaming' },
    { p: '/api/geo/', why: 'بحث/عكس جغرافي أثناء الكتابة — كل ضغطة طلب' },
    { p: '/api/version', why: 'فحص نسخة خفيف' },
    { p: '/api/public', why: 'بيانات عامة للصفحة' },
    { p: '/api/public/ads', why: 'إعلانات الصفحة العامة' },
    { p: '/api/site-event', why: 'تحليلات fire-and-forget' },
    { p: '/api/pricing/options', why: 'قراءة خيارات التسعير' },
    { p: '/api/meta', why: 'قراءة الميتا' },
    { p: '/api/pay/review', why: 'قراءة مراجعة الدفع' },
  ];
  ok(ALLOWED.every((a) => a && a.p && a.why && String(a.why).trim().length >= 8), '٥) كل استثناء مكتوب جنبه سبب (استثناء من غير سبب = فشل)', ALLOWED.filter((a) => !(a && a.why && String(a.why).trim().length >= 8)));
  const scan = (src, file) => {
    const out = [];
    src.split('\n').forEach((ln, i) => {
      if (!/[^.a-zA-Z]fetch\(/.test(ln)) return;
      if (/fetchCapped\(|chatFetch\(/.test(ln)) return;            // الدوال المسقّفة نفسها
      if (/await fetch\(url, Object\.assign|var pr = fetch\(url, Object\.assign/.test(ln)) return;   // جسم fetchCapped / chatFetch
      out.push({ file, line: i + 1, txt: ln.trim(), show: ln.trim().slice(0, 110) });
    });
    return out;
  };
  const raw = scan(APP, 'app.js').concat(scan(CHAT, 'chat.js'));
  const unknown = raw.filter((r) => !ALLOWED.some((a) => a.why && r.txt.includes(a.p)));
  ok(unknown.length === 0, '٥) مفيش fetch خام جديد من غير سقف أو من غير تسجيل في القايمة', unknown.map((u) => u.file + ':' + u.line + ' · ' + u.show));
  console.log('   (fetch خام مسجّل بقايمة: ' + raw.length + ' · جديد: ' + unknown.length + ')');

  console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
