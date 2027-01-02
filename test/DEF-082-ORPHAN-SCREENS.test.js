'use strict';
// DEF-082 — ملفات JS يتيمة في public/ مش محمّلة من أي صفحة ولا مشار لها، وكانت بتتخدم 200 على برود.
const fs = require('fs'), path = require('path');
const H = require('./_evharness').boot('def082');
const PUB = path.join(__dirname, '..', 'public');
const ORPHANS = ['dz-avatar.js', 'followups.js', 'livemap-trips.js', 'sw-boot.js', 'track-client.js'];
let pass = 0, bad = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ok DEF-082: ' + n); } else { bad++; console.log('✗ x DEF-082: ' + n + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
setTimeout(() => { console.log('✗ x DEF-082: HARD TIMEOUT'); process.exit(3); }, 90000);
(async () => {
  try {
    for (const f of ORPHANS) {
      const r = await H.call('GET', '/' + f);
      ok(r.status === 404, '١) ' + f + ' مش بيتخدم (٤٠٤)', r.status);
    }
    const a = await H.call('GET', '/app.js');
    ok(a.status === 200, '٢) الأصول الحقيقية زي ما هي (/app.js = ٢٠٠)', a.status);
    // مفيش أي ملف وقت تشغيل بيشاور على اليتامى
    const runtime = fs.readdirSync(path.join(__dirname, '..')).filter((f) => f.endsWith('.js'))
      .concat(fs.readdirSync(PUB).filter((f) => f.endsWith('.js')).map((f) => 'public/' + f));
    const hits = [];
    for (const f of ORPHANS) {
      const re = new RegExp(f.replace(/\./g, '\\.'));
      for (const rf of runtime) {
        if (rf === 'public/' + f || rf === f || rf === 'server.js') continue;
        let src = ''; try { src = fs.readFileSync(path.join(__dirname, '..', rf), 'utf8'); } catch (e) { continue; }
        if (re.test(src)) hits.push(f + ' ← ' + rf);
      }
    }
    ok(hits.length === 0, '٣) مفيش كود وقت تشغيل بيشاور على أي ملف يتيم', hits.slice(0, 5).join(' · '));
  } catch (e) { bad++; console.log('✗ x DEF-082: استثناء — ' + e.message); }
  console.log('COUNTER ok=' + pass + ' bad=' + bad);
  process.exit(bad || !pass ? 1 : 0);
})();
