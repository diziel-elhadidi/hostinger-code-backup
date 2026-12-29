'use strict';
// test/UJ-AGENT-TRACKING-1230.test.js — GET /api/agent/tracking (٣٠ ديسمبر ٢٠٢٦، بند ج)
//   node test/UJ-AGENT-TRACKING-1230.test.js
const _os = require('node:os'), _fs = require('node:fs'), _p = require('node:path');
const _dir = _p.join(_os.tmpdir(), 'dz-test-agenttrack-' + process.pid);
_fs.mkdirSync(_dir, { recursive: true }); _fs.writeFileSync(_p.join(_dir, '.drill'), '');
process.env.DATA_DIR = _dir;

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (a, b, n) => ok(a === b, n, a);

let A;
try { A = require('../appapi'); } catch (e) { console.log('✗ تحميل appapi.js فشل: ' + (e && e.message)); process.exit(1); }
if (typeof A.trackingView !== 'function') { console.log('✗ trackingView مش مصدَّرة'); process.exit(1); }

const TR = require('../track');
const ACTIVE = TR.ACTIVE;
const c = { maps: { trk: new Map([['TR-1', { head_plate: 'أ ب ج 123' }]]) }, R: { operations: [
  { code: 'OP-1', truck: 'TR-1', driver: 'DR-1', status: ACTIVE[0] },
  { code: 'OP-2', truck: 'TR-1', driver: 'DR-2', status: 'مسلّمة' },
  { code: 'OP-3', truck: 'TR-2', driver: 'DR-3', status: ACTIVE[0] },
] } };

const v = A.trackingView(c, ['TR-1']);
eq(v.total, 1, 'عربية الوكيل الجارية بس — المسلّمة وعربية برّه الأسطول مستثنيين');
eq(v.items[0].op_code, 'OP-1', 'كود الرحلة');
eq(v.items[0].plate, 'أ ب ج 123', 'لوحة العربية من نفس مصدر البوابة');
eq(v.items[0].state, 'no_signal', 'من غير نقاط موقع = no_signal مش live');
eq(v.counts.no_signal, 1, 'counts.no_signal');
eq(v.counts.live, 0, 'counts.live');
ok(!!v.items[0].state_label && !!v.items[0].state_label.ar, 'التسمية عربي/إنجليزي');

const v2 = A.trackingView(c, []);
eq(v2.total, 0, 'أسطول فاضي = مفيش صفوف');
eq(A.trackingView(null, ['TR-1']).total, 0, 'مدخلات ناقصة بترجع صفر مش بترمي');

console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ' + pass + ' ✓ / ' + fail + ' ✗ — UJ-AGENT-TRACKING-1230');
process.exit(fail ? 1 : 0);
