'use strict';
// TG-01 (2026-12-22): بوت تليجرام واحد لرسائل التشغيل — مفيش توكن الموردين في أي مسار داخلي.
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
let fails = 0;
const ok = (c, m) => { if (c) console.log('✓ ' + m); else { fails++; console.log('✗ ' + m); } };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

let B = {};
try { B = require(path.join(root, 'opsbot')); } catch (e) { console.log('load opsbot: ' + e.message); B = {}; }

ok(typeof B.send === 'function' && typeof B.configured === 'function', 'opsbot بيصدّر send و configured');
if (typeof B.configured === 'function') {
  ok(B.configured({ OPS_TELEGRAM_TOKEN: 't', OPS_CHAT_ID: '1' }) === true, 'OPS_TELEGRAM_TOKEN + OPS_CHAT_ID → متظبط');
  ok(B.configured({ MONITOR_TELEGRAM_TOKEN: 't', MONITOR_CHAT_ID: '1' }) === true, 'أسماء MONITOR_* القديمة لسه مقبولة');
  ok(B.configured({ TELEGRAM_BOT_TOKEN: 't', ADMIN_CHAT_ID: '1' }) === false, 'توكن بوت الموردين لوحده → مش متظبط (مفيش رجوع)');
  ok(B.configured({ ADVISOR_TELEGRAM_BOT_TOKEN: 't', ADMIN_CHAT_ID: '1' }) === false, 'توكن المستشار لوحده → مش متظبط');
  ok(eq(B.target({ TELEGRAM_BOT_TOKEN: 'sup', ADMIN_CHAT_ID: '9' }), { token: '', chat: '' }), 'target مش بيرجّع توكن الموردين أبدًا');
}

(async () => {
  let seen = null;
  const fakeFetch = async (url, opt) => { seen = { url, opt }; return { status: 200, json: async () => ({ ok: true }) }; };
  const r = await B.send('تجربة', { env: { OPS_TELEGRAM_TOKEN: 'OPSTOK', OPS_CHAT_ID: '42' }, fetch: fakeFetch });
  ok(r.ok === true && r.via === 'ops', 'الإرسال بينجح عبر بوت التشغيل');
  ok(!!seen && /\/botOPSTOK\/sendMessage$/.test(seen.url), 'الطلب رايح على توكن التشغيل');
  ok(!!seen && JSON.parse(seen.opt.body).chat_id === '42', 'الغرفة هي غرفة التشغيل');
  const n = await B.send('تجربة', { env: {}, fetch: fakeFetch });
  ok(n.ok === false && n.via === 'noenv', 'من غير متغيرات → noenv (مش إرسال صامت)');

  // الملفات الأربعة: بتستعمل opsbot، ومفيش فيها توكن موردين
  const files = ['monitor/alert.js', 'adminwatch.js', 'payreview.js', 'telegrambot.js'];
  for (const f of files) {
    const s = fs.readFileSync(path.join(root, f), 'utf8');
    ok(/require\('\.\.?\/opsbot'\)|require\('\.\/opsbot'\)/.test(s), f + ' بيستعمل opsbot');
  }
  const internals = ['monitor/alert.js', 'adminwatch.js', 'payreview.js'].map((f) => [f, fs.readFileSync(path.join(root, f), 'utf8')]);
  for (const [f, s] of internals) {
    ok(!/TELEGRAM_BOT_TOKEN/.test(s), f + ' مش بيلمس توكن بوت الموردين');
  }
  const tb = fs.readFileSync(path.join(root, 'telegrambot.js'), 'utf8');
  const notify = tb.slice(tb.indexOf('async function notifyOps'), tb.indexOf('async function notifyOps') + 400);
  ok(!/ADVISOR_TELEGRAM_BOT_TOKEN/.test(notify), 'notifyOps مش بيستعمل توكن المستشار');

  console.log(fails ? (fails + ' فشل') : 'كله نجح');
  process.exit(fails ? 1 : 0);
})();
