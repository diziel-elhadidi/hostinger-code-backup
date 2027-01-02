'use strict';
// ============================================================================
// DRIVER-LINK-GOES-TO-DOWNLOAD — إشعارات السواق بتوّدي على صفحة تحميل
// ----------------------------------------------------------------------------
// `/driver/*` بقى ٣٠١ على `/download` (server.js:6250 — قرار main ٢٩ ديسمبر: تطبيق السواق Flutter،
// ومدخل النقلة الحقيقي `/t/<token>`). لكن إشعارات السواق كانت لسه بتبعت `/driver/#/trip/<code>`
// و`/driver/#/home` ⇒ السواق يدوس على الإشعار يلاقي صفحة تحميل.
// الإصلاح: `driverurl.forTrip(code)` = `/t/<token>` لو فيه توكن ساري، وإلا `/download` (ومفيش توليد
// توكن من مكان الإشعار).
//
// node test/DRIVER-LINK-GOES-TO-DOWNLOAD.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('drvlink');
const D = H.D;
const U = require('../driverurl');

let PASS = 0; const FAILS = [];
const ok = (c, l, x) => { if (c) { PASS++; console.log('✓ ' + l); } else { FAILS.push(l); console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const R = path.join(__dirname, '..');
const src = (f) => fs.readFileSync(path.join(R, f), 'utf8');

console.log('\n=== ١) مفيش إشعار بيسوق السواق على مسار بيحوّل لصفحة تحميل');
const files = ['portal.js', 'opsaccept.js', 'entrypermits.js', 'agent.js', 'docs.js', 'notify.js', 'server.js'];
const bad = [];
for (const f of files) {
  const s = src(f);
  s.split('\n').forEach((line, i) => {
    if (/url: '\/driver/.test(line)) bad.push(f + ':' + (i + 1));
  });
}
ok(bad.length === 0, 'مفيش url بيسوق على /driver/#/trip أو /driver/#/home', bad);

console.log('\n=== ٢) الإشعارات اللي معاها نقلة بتاخد لينك النقلة');
const tripSites = [['entrypermits.js', 'forTrip(o.code)'], ['entrypermits.js', 'forTrip(r.op_code)'], ['docs.js', 'forTrip(o.code)'], ['notify.js', 'forTrip(code)'], ['opsaccept.js', 'forTrip(o.code)'], ['portal.js', 'forTrip(']];
for (const [f, needle] of tripSites) ok(src(f).indexOf(needle) !== -1, f + ' بينادي ' + needle);

console.log('\n=== ٣) السلوك: توكن ساري ⇒ /t، مفيش توكن ⇒ /download (من غير توليد)');
ok(U.forTrip('') === '/download', 'كود فاضي ⇒ /download');
ok(U.forTrip('OP-NO-LINK-1') === '/download', 'نقلة مفيهاش توكن ⇒ /download');
H.ins('operations', { code: 'OP-LINK-1', status: 'في الطريق', created_at: D.now(), is_test: 0 });
D.db.prepare('INSERT INTO track_links(token,operation,created_at,created_by) VALUES(?,?,?,?)').run('TOK-ABC', 'OP-LINK-1', D.now(), 'test');
ok(U.forTrip('OP-LINK-1') === '/t/TOK-ABC', 'توكن ساري ⇒ /t/<token>', U.forTrip('OP-LINK-1'));
D.db.prepare('UPDATE track_links SET revoked=1 WHERE operation=?').run('OP-LINK-1');
ok(U.forTrip('OP-LINK-1') === '/download', 'توكن ملغي ⇒ /download');
const before = D.db.prepare('SELECT COUNT(*) c FROM track_links').get().c;
U.forTrip('OP-NO-LINK-2');
const after = D.db.prepare('SELECT COUNT(*) c FROM track_links').get().c;
ok(before === after, 'forTrip مابيولّدش توكن جديد', { before, after });

console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
process.exit(FAILS.length ? 1 : 0);
