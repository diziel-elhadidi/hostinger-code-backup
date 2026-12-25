'use strict';
// test/docscore-sweep-never-called.test.js — DOCSCORE-SWEEP-NEVER-CALLED
//
// البند: «docscore.sweep صفر نداءات — نوع إشعار sweep ظاهر في الشاشة وعمره ما هيتبعت».
// الإصلاح: نداء يومي من nightly.tick عبر nightly.docScoreDaily()، بحارس يوم واحد.
//
// بيفشل على الكود القديم (مفيش docScoreDaily أصلًا) وبينجح بعد النداء.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('dssweep');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

let calls = 0;
const dsPath = require.resolve(path.join(ROOT, 'docscore.js'));
require.cache[dsPath] = { id: dsPath, filename: dsPath, loaded: true, exports: { sweep: () => { calls++; return { expired: [{ code: 'T1' }], expiring: [], fresh: 1, notified: 1 }; } } };

const N = require('../nightly');
ok(typeof N.docScoreDaily === 'function', '١) فيه نداء يومي لـdocscore.sweep (nightly.docScoreDaily)');

const r1 = N.docScoreDaily('2026-12-25');
ok(calls === 1, '٢) أول نداء في اليوم شغّل sweep', 'calls=' + calls);
ok(r1 && r1.fresh === 1, '٣) نتيجة sweep بترجع للنداء', JSON.stringify(r1).slice(0, 100));
N.docScoreDaily('2026-12-25');
ok(calls === 1, '٤) نفس اليوم مابيكررش النداء', 'calls=' + calls);
N.docScoreDaily('2026-12-26');
ok(calls === 2, '٥) يوم جديد = نداء جديد', 'calls=' + calls);

const src = fs.readFileSync(path.join(ROOT, 'nightly.js'), 'utf8');
ok(/docScoreDaily\(cairo\(\)\.day\)/.test(src), '٦) tick بينادي docScoreDaily يوميًا');
ok(/docscore_sweep_error/.test(src), '٧) فشل النداء بيتسجل في التدقيق');

const aud = H.db.prepare("SELECT count(*) n FROM audit WHERE action='docscore_sweep'").get() || { n: 0 };
ok(Number(aud.n) > 0, '٨) النداء بيسيب أثر في سجل التدقيق', aud.n);

H.done();
