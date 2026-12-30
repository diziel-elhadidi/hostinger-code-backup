'use strict';
// test/tg-03-5xx-alert.test.js — 2026-12-22 · TG-03
//
// العيب: مفيش عدّاد 5xx ولا تنبيه — ١١ خطأ ٥٠٠ في ٥ دقايق كان بيمرّ في صمت.
// الإصلاح: monitor/errors.js بعدّاد في نافذة زمنية + تنبيه واحد على غرفة التحكم،
// و server.js بينادي عليه في مسار الـ500.
//
// بيفشل على الكود القديم (مفيش monitor/errors.js ولا نداء في server.js) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

(async function main() {
  let E = null;
  try { E = require(path.join(ROOT, 'monitor', 'errors')); } catch (e) { E = null; }
  ok(!!E && typeof E.record === 'function', 'فيه عدّاد 5xx: monitor/errors.js');
  if (!E) { console.log('\nFAILED: مفيش monitor/errors.js'); process.exit(1); }

  const sent = [];
  const send = async (o) => { sent.push(o); return { sent: true, via: 'telegram' }; };
  const env = { MONITOR_5XX_THRESHOLD: '10', MONITOR_5XX_WINDOW_MS: '300000', MONITOR_5XX_COOLDOWN_MS: '300000' };
  const T0 = Date.parse('2026-12-22T05:00:00Z');
  E.reset();

  // ---- ١) ٤xx مش بتتحسب ----
  const four = await E.record({ status: 404, url: '/api/x', now: T0, env, send });
  ok(four.counted === false, 'أخطاء 4xx مش داخلة في العدّاد', JSON.stringify(four));

  // ---- ٢) ٩ أخطاء: مفيش تنبيه لسه ----
  let r = null;
  for (let i = 0; i < 9; i++) r = await E.record({ status: 500, url: '/api/orders', ref: 'E' + i, now: T0 + i * 1000, env, send });
  ok(r.count === 9 && r.alerted === false && sent.length === 0, '٩ أخطاء ٥٠٠: مفيش تنبيه لسه', JSON.stringify(r));

  // ---- ٣) العاشر = تنبيه واحد ----
  r = await E.record({ status: 500, url: '/api/orders', ref: 'E10', msg: 'boom', now: T0 + 10000, env, send });
  ok(r.count === 10 && r.alerted === true, 'الخطأ العاشر: تنبيه', JSON.stringify(r));
  ok(sent.length === 1, 'رسالة واحدة اتبعتت');
  ok(sent[0] && sent[0].key === 'monitor:5xx', 'مفتاح التنبيه monitor:5xx', sent[0] && sent[0].key);
  ok(sent[0] && /عدد أخطاء 5xx: 10/.test(sent[0].body), 'الرسالة فيها العدد', sent[0] && String(sent[0].body).slice(0, 60));
  ok(sent[0] && /\/api\/orders/.test(sent[0].body), 'الرسالة فيها المسار اللي بيتكرر');

  // ---- ٤) الحداشر في نفس النافذة: مفيش تنبيه تاني ----
  r = await E.record({ status: 500, url: '/api/orders', now: T0 + 11000, env, send });
  ok(r.count === 11 && r.alerted === false && sent.length === 1, 'الحداشر في نفس النافذة: مفيش تكرار', JSON.stringify(r));

  // ---- ٥) بعد ما النافذة تعدّي: العدّاد يصفّر ----
  ok(E.count(T0 + 6 * 60000, env) === 0, 'بعد ٦ دقايق النافذة فاضية');
  r = await E.record({ status: 503, url: '/api/plans', now: T0 + 7 * 60000, env, send });
  ok(r.count === 1, 'بعد النافذة العدّاد بدأ من ١', JSON.stringify(r));

  // ---- ٦) سيرفر بينادي على العدّاد في مسار الـ500 ----
  const srv = read('server.js');
  ok(/require\('\.\/monitor\/errors'\)\.record\(/.test(srv), 'server.js بينادي عدّاد 5xx في مسار الخطأ');
  ok(/status: 500/.test(srv.split("require('./monitor/errors')")[1] || ''), 'النداء بيقول status 500');

  // ---- ٧) العدّاد ما بيوقعش الطلب لو الإرسال نفسه فشل ----
  E.reset();
  const badSend = async () => { throw new Error('telegram down'); };
  let threw = false;
  try {
    for (let i = 0; i < 10; i++) await E.record({ status: 500, url: '/api/x', now: T0 + i, env, send: badSend });
  } catch (e) { threw = true; }
  ok(!threw, 'فشل الإرسال ما بيكسرش الطلب');

  console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
  process.exit(fail ? 1 : 0);
})();
