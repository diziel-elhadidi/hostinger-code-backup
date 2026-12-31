'use strict';
// test/tg-01-alert-bot.test.js — 2026-12-22 · TG-01
//
// العيب: التنبيهات متوزعة على ٤ ملفات، وكلها بترجع لتوكن بوت الموردين (TELEGRAM_BOT_TOKEN)
// وشات الأدمن (ADMIN_CHAT_ID) لو متغيرات المراقبة فاضية.
// الإصلاح: monitor/tg.js مرسل واحد ببوت وشات مستقلين (MONITOR_TELEGRAM_TOKEN + MONITOR_CHAT_ID)،
// ومفيش رجوع لأي متغير تاني.
//
// بيفشل على الكود القديم (مفيش monitor/tg.js، وalert.js بيرجع لتوكن الموردين) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

(async function main() {
  // ---- ١) الموديول الواحد ----
  let tg = null;
  try { tg = require(path.join(ROOT, 'monitor', 'tg')); } catch (e) { tg = null; }
  ok(!!tg, 'فيه مرسل واحد للتنبيهات: monitor/tg.js');
  if (!tg) { console.log('\nFAILED: مفيش monitor/tg.js'); process.exit(1); }
  ok(typeof tg.send === 'function' && typeof tg.target === 'function', 'tg.js بيصدّر send و target');

  // ---- ٢) مفيش رجوع لتوكن الموردين ولا لشات الأدمن ----
  const supplierOnly = { TELEGRAM_BOT_TOKEN: 'SUPPLIER_TOKEN', ADMIN_CHAT_ID: 'ADMIN_CHAT' };
  const t1 = tg.target(supplierOnly);
  ok(t1.token === '' && t1.chat === '', 'tg.target بيتجاهل توكن الموردين وشات الأدمن', JSON.stringify(t1));
  ok(tg.missing(supplierOnly).length === 2, 'tg.missing بيقول المتغيرين الناقصين', JSON.stringify(tg.missing(supplierOnly)));

  const monitorEnv = { MONITOR_TELEGRAM_TOKEN: 'MON_TOKEN', MONITOR_CHAT_ID: '-100123' };
  const t2 = tg.target(monitorEnv);
  ok(t2.token === 'MON_TOKEN' && t2.chat === '-100123', 'tg.target بياخد متغيرات المراقبة', JSON.stringify(t2));
  ok(tg.configured(monitorEnv) === true, 'tg.configured بيقول الإعداد كامل');
  ok(tg.configured(supplierOnly) === false, 'tg.configured بيرفض توكن الموردين');

  // ---- ٣) الإرسال: توكن الموردين لوحده = مفيش إرسال ----
  let calls = 0; let lastUrl = '';
  const fakeFetch = async (u) => { calls++; lastUrl = String(u); return { status: 200, json: async () => ({ ok: true }) }; };
  const r1 = await tg.send('تنبيه تجربة', { env: supplierOnly, fetch: fakeFetch });
  ok(r1.ok === false && r1.via === 'noenv' && calls === 0, 'توكن الموردين لوحده ما بيبعتش تنبيه نظام', JSON.stringify(r1));

  // ---- ٤) الإرسال: الإعداد الصح بيبعت بالتوكن الصح ----
  const r2 = await tg.send('تنبيه تجربة', { env: monitorEnv, fetch: fakeFetch });
  ok(r2.ok === true && r2.via === 'telegram' && calls === 1, 'الإعداد الصح بيبعت', JSON.stringify(r2));
  ok(lastUrl.indexOf('MON_TOKEN') > 0, 'الإرسال استخدم توكن بوت المراقبة', lastUrl.slice(0, 60));
  ok(lastUrl.indexOf('SUPPLIER_TOKEN') < 0, 'الإرسال ما استخدمش توكن الموردين');

  // ---- ٥) المصدر: مفيش مرسل تنبيهات لسه على توكن الموردين ----
  const alertSrc = read('monitor/alert.js');
  ok(alertSrc.length > 0, 'monitor/alert.js مقروء');
  ok(!/TELEGRAM_BOT_TOKEN|ADMIN_CHAT_ID/.test(alertSrc), 'alert.js مبقى فيه رجوع لتوكن الموردين/شات الأدمن');
  ok(/require\('\.\/tg'\)/.test(alertSrc), 'alert.js بيستخدم monitor/tg');

  for (const f of ['adminwatch.js', 'payreview.js']) {
    const s = read(f);
    ok(s.length > 0, f + ' مقروء');
    ok(!/TELEGRAM_BOT_TOKEN|ADMIN_CHAT_ID/.test(s), f + ' مبقى فيه توكن الموردين/شات الأدمن');
    ok(/require\('\.\/monitor\/tg'\)/.test(s), f + ' بيستخدم monitor/tg');
  }

  // ---- ٦) بوت الموردين نفسه زي ما هو ----
  const vendor = read('telegrambot.js');
  ok(/process\.env\.TELEGRAM_BOT_TOKEN/.test(vendor), 'بوت الموردين لسه على توكنه (مش اتغيّر)');

  console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
  process.exit(fail ? 1 : 0);
})();
