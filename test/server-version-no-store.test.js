'use strict';
// test/server-version-no-store.test.js — 2026-12-22 · كاش /api/version و/api/health
//
// العيب (تقرير لوحة القناة ٢٢ ديسمبر): /api/version كان بيطلع من غير أي هيدر كاش،
// و/api/health بيمسك النتيجة ١٥ ثانية من غير مخرج. أي تحقق نشر من برّه كان بيقرأ نسخة قديمة.
// الإصلاح: /api/version بـno-store صريح، و/api/health بياخد ?fresh=1 يتخطى الكاش الداخلي
// وبيقول عمر القراءة (cache_age_ms).
//
// بيفشل على الكود القديم (مفيش fresh ولا cache_age_ms) وبينجح على الجديد.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };

// ---- ١) المصدر: النسخة ما تتكاشش ----
const srv = read('server.js');
const vLine = (srv.match(/if \(p\[0\] === 'version'[^\n]*/) || [''])[0];
ok(vLine.length > 0, 'لقيت هاندلر /api/version');
ok(/no-store/.test(vLine), 'هاندلر /api/version بيرجع Cache-Control no-store', vLine.slice(0, 160));
ok(/must-revalidate|max-age=0/.test(vLine), 'ومعاه must-revalidate/max-age=0');

// ---- ٢) المصدر: الصحة فيها مخرج من الكاش ----
const hl = read('health.js');
ok(/searchParams\.get\('fresh'\)/.test(hl), 'health.js بيفهم ?fresh=1');
ok(/cache_age_ms/.test(hl), 'health.js بيقول عمر القراءة (cache_age_ms)');
ok(/fresh \|\| !cache\.data/.test(hl), 'الطلب بـfresh بيتخطى الكاش الداخلي');

// ---- ٣) سلوكي: نداءين ورا بعض — العادي بيتكرر، والـfresh بيقرأ من جديد ----
const health = require(path.join(ROOT, 'health.js'));
function call(search) {
  const sent = [];
  const ctx = {
    req: { method: 'GET' },
    res: {},
    url: new URL('http://x/api/health' + search),
    send: (res, status, body, headers) => sent.push({ status, body, headers }),
    D: { DATA_DIR: ROOT, db: null },
    PUB: path.join(ROOT, 'public'),
    appDir: ROOT,
    staffOf: () => false,
    adminOf: () => false,
  };
  health.serve(ctx);
  return sent[0];
}
call('');   // 2026-12-25: تسخين — الإقلاع (سكيما/نسخ) بره قياس الكاش، الفحص بيقيس الكاش نفسه
const a = call('');
ok(!!a && a.body && a.body.ts, 'النداء العادي بيرجع رد');
ok(a.headers && a.headers['Cache-Control'] === 'no-store', 'رد الصحة عليه no-store');
const b = call('');
ok(b.body.ts === a.body.ts, 'النداء التاني في نفس الـ١٥ ثانية بياخد نفس اللقطة (كاش داخلي)', a.body.ts + ' / ' + b.body.ts);
const c = call('?fresh=1');
ok(c.body.ts !== a.body.ts, 'النداء بـfresh=1 بيقرأ من جديد مش من الكاش', a.body.ts + ' / ' + c.body.ts);
ok(typeof c.body.cache_age_ms === 'number', 'الرد بيقول عمر القراءة', String(c.body.cache_age_ms));

console.log(fail ? '\nFAILED: ' + fail : '\nALL OK');
process.exit(fail ? 1 : 0);
