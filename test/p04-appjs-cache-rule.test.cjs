'use strict';
// P04 · APPJS-CACHE-RULE-MISS — /app.js?v=<بصمة> بياخد immutable سنة كاملة، مع إن اسم الملف ثابت
// فالتحديث مش بيوصل للمستخدم اللي خد النسخة القديمة.
// القياس: طلب HTTP حقيقي وقراءة هيدر التخزين.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04cache');
  const get = async (p) => { const r = await fetch(s.base + p, { headers: { cookie: s.cookie } }); return { st: r.status, cc: r.headers.get('cache-control') || '', len: (await r.text()).length }; };
  const plain = await get('/app.js');
  const versioned = await get('/app.js?v=deadbeef99');
  console.log('  (/app.js: ' + plain.st + ' cc=' + plain.cc);
  console.log('  (/app.js?v=: ' + versioned.st + ' cc=' + versioned.cc);
  ok(versioned.st === 200, 'الملف بيتحمّل', 'status=' + versioned.st);
  ok(!/immutable/i.test(versioned.cc), '/app.js?v= مش immutable (الاسم ثابت فالتحديث لازم يوصل)', 'cc=' + versioned.cc);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-cache — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
