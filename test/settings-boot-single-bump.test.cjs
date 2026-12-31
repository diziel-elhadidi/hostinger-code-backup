'use strict';
// التهيئة من غير حلقة: bump واحد في آخر تهيئة db.js، والقيم كلها ظاهرة بعد الـboot.
// القياس: تشغيل السيرفر الحقيقي مرة واحدة، وبعدها نقرا عدّاد data_version وقيم الإعدادات من D.getSettings().
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const t0 = Date.now();
  const s = await H.start('bootbump');
  const bootMs = Date.now() - t0;
  console.log('  (الـboot خد ' + bootMs + 'ms)');
  ok(bootMs < 60000, 'التهيئة بتخلص (مفيش حلقة بتعلّق)', bootMs + 'ms');

  const D = require('../db');
  const raw = D.db.prepare("SELECT v FROM settings WHERE k='data_version'").get();
  const ver = raw ? Number(String(raw.v).replace(/"/g, '')) : NaN;
  console.log('  (data_version=' + ver + ')');
  ok(Number.isFinite(ver), 'عدّاد الإصدار موجود ورقم', String(raw && raw.v));
  ok(ver >= 1 && ver <= 100, 'عدد الـbump في التهيئة معقول (مفيش bump جوه كل كتابة)', 'ver=' + ver);

  const st = D.getSettings() || {};
  const keys = ['lists', 'pricing', 'company_name'];
  const seen = keys.filter(k => st[k] !== undefined && st[k] !== null);
  console.log('  (قيم ظاهرة بعد الـboot: ' + seen.join(',') + ')');
  ok(seen.length >= 2, 'قيم التهيئة ظاهرة للقارئ المتخزن بعد الـboot', seen.join(','));

  // القراءة التانية لازم تكون من الكاش ومتساوية
  const a = JSON.stringify(D.getSettings().lists || {});
  const b = JSON.stringify(D.getSettings().lists || {});
  ok(a === b, 'القارئ المتخزن مستقر بين قراءتين', a.length + 'B');

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' boot-bump — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
