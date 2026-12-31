'use strict';
// P10 · STALE-BACKUP-FILES-IN-PUBLIC-HTML — هل ملفات النسخ الاحتياطية القديمة (.before · deploys/ · .bak)
// متاحة على الويب؟ القياس: طلب HTTP حقيقي على السيرفر لكل ملف معروف الاسم من المستودع.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p10bak');
  const get = async (p) => { const r = await fetch(s.base + p, { headers: { cookie: s.cookie } }); const t = await r.text(); return { st: r.status, t: t.slice(0, 120) }; };

  // ١) ملفات نسخ احتياطية معروفة الاسم من المستودع
  for (const f of ['/server.js.before-reqctx-20261211T124302', '/deploys/20261214T011731Z-demodefault/server.js.before', '/server.js.bak']) {
    const r = await get(f);
    ok(r.st === 404, 'ملف نسخة قديمة مش متاح: ' + f, 'status=' + r.st);
  }

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p10-backup-files — ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : (pass ? 0 : 2));
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
