'use strict';
// test/UJ-DOCS-ROLES-1230.test.js — «المستندات للوكيل والسواق» (٣٠ ديسمبر ٢٠٢٦، بند ب من أمر main)
//   قاعدة معزولة تحت /tmp زي باقي التيستات. node test/UJ-DOCS-ROLES-1230.test.js
process.env.DATA_DIR = require('node:os').tmpdir() + '/dz-test-docsroles-' + process.pid;

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const eq = (a, b, n) => ok(a === b, n, a);

let DOCS;
try { DOCS = require('../docs'); } catch (e) { console.log('✗ تحميل docs.js فشل: ' + (e && e.message)); process.exit(1); }

// ---- ١) قرار الدور: مين صاحب المستندات ----
const H = {
  partyWho: (u) => ({ kind: u._kind || 'client', code: 'P-' + u.role }),
  driverWho: () => ({ kind: 'driver', code: 'DR-1' }),
  agentWho: () => ({ kind: 'agent', code: 'AG-1' }),
};
const w1 = DOCS.resolveWho({ role: 'agent', party: 'AG-1', id: 9 }, true, H);
ok(!!w1, 'الوكيل بياخد مستندات على مسار البوابة (كان 403 قبل كده)', w1);
eq(w1 && w1.kind, 'agent', 'الوكيل بيترجع بنوع agent');
eq(w1 && w1.code, 'AG-1', 'الوكيل بكود سجله');

const w2 = DOCS.resolveWho({ role: 'driver', party: 'DR-1', id: 8 }, true, H);
ok(!!w2, 'السواق بياخد مستندات على مسار البوابة (كان 403 قبل كده)', w2);
eq(w2 && w2.kind, 'driver', 'السواق بيترجع بنوع driver');

const w3 = DOCS.resolveWho({ role: 'portal', party: 'CD-1', id: 7 }, true, H);
eq(w3 && w3.kind, 'client', 'البوابة زي ما كانت — من غير كسر');

const w4 = DOCS.resolveWho({ role: 'agent', party: 'AG-1', id: 9 }, false, H);
eq(w4 && w4.kind, 'agent', 'الوكيل شغال على مسار /api/driver/docs كمان');
const w5 = DOCS.resolveWho({ role: 'portal', party: 'CD-1', id: 7 }, false, H);
eq(w5 && w5.kind, 'client', 'الطرف شغال على مسار /api/driver/docs');
eq(DOCS.resolveWho(null, true, H), null, 'مفيش مستخدم = مفيش صاحب مستندات');
eq(DOCS.resolveWho({ role: 'admin', id: 1 }, true, H), null, 'دور تاني (admin) مبياخدش مستندات من المسار ده');

// ---- ٢) رحلات الوكيل ----
const c = { R: { operations: [
  { code: 'OP-1', agent: 'AG-1', status: 'مفتوحة', approval: 'معتمد' },
  { code: 'OP-2', agent: 'AG-2', status: 'مفتوحة', approval: 'معتمد' },
  { code: 'OP-3', agent: 'AG-1', status: 'ملغاة', approval: 'معتمد' },
] } };
const t1 = DOCS.tripsOf(c, { kind: 'agent', code: 'AG-1' });
eq(t1.length, 1, 'رحلات الوكيل: رحلة واحدة معتمدة ومش ملغاة');
eq(t1[0] && t1[0].code, 'OP-1', 'الرحلة الصح للوكيل');
eq(DOCS.tripsOf(c, { kind: 'driver', code: 'AG-1' }).length, 0, 'فرع السواق ما اتغيرش');
eq(DOCS.tripsOf(c, { kind: 'client', code: 'AG-1' }).length, 0, 'فرع العميل ما اتغيرش');

// ---- ٣) agentWho بيرجع null بأمان لما مفيش سجل ----
eq(DOCS.agentWho({ role: 'agent', party: 'NOPE-X', id: 99999 }), null, 'agentWho بيرجع null لما السجل مش موجود (مش بيرمي)');

console.log('\n' + (fail ? 'FAILED' : 'OK') + ' — ' + pass + ' ✓ / ' + fail + ' ✗ — UJ-DOCS-ROLES-1230');
process.exit(fail ? 1 : 0);
