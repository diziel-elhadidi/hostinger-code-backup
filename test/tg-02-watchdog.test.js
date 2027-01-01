'use strict';
// test/tg-02-watchdog.test.js — 2026-12-22 · TG-02
//
// العيب: المراقبة جوّه نفس العملية اللي بتراقبها (monitor/index.js من startBackground)،
// فلو العملية وقعت مفيش تنبيه. وكمان الرجوع كان بيقفل الحوادث من غير رسالة.
// الإصلاح: monitor/watchdog.js عملية مستقلة بتراقب /api/health من برّه وبتنبّه على الوقوع
// وعلى الرجوع، + monitor/index.js بيبعت رسالة رجوع لما الحوادث تتقفل.
//
// بيفشل على الكود القديم (مفيش watchdog.js، ومفيش monitor:recovered) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

(async function main() {
  // ---- ١) الملف موجود ومستقل ----
  let wd = null;
  try { wd = require(path.join(ROOT, 'monitor', 'watchdog')); } catch (e) { wd = null; }
  ok(!!wd && typeof wd.run === 'function', 'فيه مراقب برّه العملية: monitor/watchdog.js');
  if (!wd) { console.log('\nFAILED: مفيش monitor/watchdog.js'); process.exit(1); }

  const src = read('monitor/watchdog.js');
  ok(!/require\('\.\.\/db'\)|require\('\.\/db'\)/.test(src), 'المراقب ما بيعتمدش على db (لازم يشتغل والسيرفر واقف)');
  ok(!/require\('\.\.\/server'\)/.test(src), 'المراقب ما بيعتمدش على server.js');
  ok(/require\('\.\/tg'\)/.test(src), 'المراقب بيبعت من نفس بوت غرفة التحكم (monitor/tg)');

  // ---- ٢) الدورة: عتبة فشل → تنبيه وقوع → رسالة رجوع، مرة واحدة لكل تحوّل ----
  const stFile = path.join(os.tmpdir(), 'wd-tg02-' + process.pid + '.json');
  try { fs.unlinkSync(stFile); } catch (e) { /* أول مرة */ }
  const env = {
    WATCHDOG_URL: 'https://example.test/api/health',
    WATCHDOG_FAIL_THRESHOLD: '2',
    MONITOR_TELEGRAM_TOKEN: 'MON_TOKEN',
    MONITOR_CHAT_ID: '-100999',
  };
  let healthUp = false; const sends = [];
  const fakeFetch = async (u, o) => {
    const url = String(u);
    if (url.indexOf('api.telegram.org') >= 0) {
      sends.push(JSON.parse((o && o.body) || '{}').text || '');
      return { status: 200, json: async () => ({ ok: true }) };
    }
    if (healthUp) return { status: 200, json: async () => ({ ok: true, status: 'ok', sha: 'abc123' }) };
    throw new Error('connect ECONNREFUSED');
  };
  const run = () => wd.run({ env, fetch: fakeFetch, state_file: stFile });

  const r1 = await run();
  ok(r1.ok === false && r1.fails === 1 && r1.alerted === null, 'أول فحص فاشل: مفيش تنبيه لسه (عتبة ٢)', JSON.stringify(r1));
  ok(sends.length === 0, 'مفيش رسالة على أول فشل');

  const r2 = await run();
  ok(r2.ok === false && r2.fails === 2 && r2.alerted === 'down', 'تاني فحص فاشل: تنبيه وقوع', JSON.stringify(r2));
  ok(sends.length === 1 && /واقف/.test(sends[0]), 'الرسالة بتقول إن الموقع واقف', String(sends[0]).slice(0, 80));
  ok(/example\.test/.test(sends[0]), 'الرسالة فيها عنوان الفحص');

  const r3 = await run();
  ok(r3.fails === 3 && r3.alerted === null, 'فشل متكرر: مفيش رسالة تانية (الحالة محفوظة)', JSON.stringify(r3));
  ok(sends.length === 1, 'عدد الرسايل لسه واحدة والموقع واقف');

  healthUp = true;
  const r4 = await run();
  ok(r4.ok === true && r4.alerted === 'recovered', 'أول فحص ناجح بعد الوقوع: رسالة رجوع', JSON.stringify(r4));
  ok(sends.length === 2 && /رجع/.test(sends[1]), 'الرسالة بتقول إن الموقع رجع', String(sends[1]).slice(0, 80));

  const r5 = await run();
  ok(r5.ok === true && r5.alerted === null && sends.length === 2, 'سليم وبعديه سليم: مفيش تكرار', JSON.stringify(r5));

  // ---- ٣) الحالة بتتحفظ في ملف (الكرون بيفتح عملية كل مرة) ----
  const saved = JSON.parse(fs.readFileSync(stFile, 'utf8'));
  ok(saved.down === false && Number(saved.fails) === 0, 'ملف الحالة اتكتب صح', JSON.stringify(saved));
  try { fs.unlinkSync(stFile); } catch (e) { /* تنظيف */ }

  // ---- ٤) رسالة الرجوع من جوّه العملية كمان (monitor/index.js) ----
  const idx = read('monitor/index.js');
  ok(/monitor:recovered/.test(idx), 'monitor/index.js بيبعت تنبيه رجوع لما الحوادث تتقفل');
  ok(/level: 'info'/.test(idx), 'تنبيه الرجوع مستواه info');

  const alertSrc = read('monitor/alert.js');
  ok(/level === 'info'/.test(alertSrc) && /\u2705/.test(alertSrc), 'رسالة الرجوع بعلامة ✅ مش 🚨');

  console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
  process.exit(fail ? 1 : 0);
})();
