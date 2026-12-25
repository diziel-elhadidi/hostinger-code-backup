'use strict';
// ============================================================================
// إعداد بوابة العهدة: كل صيغة بتتقري صح (أمر main ٢٠٢٦-١٢-٢٣)
// قبل: `!!S.custody_client_ack_gate` ⇒ 'false' و'0' يتقروا true — اللي بيطفي
// البوابة من قيمة محفوظة كنص فاكرها مطفية وهي شغالة.
//   node test/custody-gate-bool.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

let settings = {};
const dbP = require.resolve('../db');
require.cache[dbP] = { id: dbP, filename: dbP, loaded: true, exports: {
  db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} },
  getSettings: () => settings, now: () => '2026-12-23T05:00:00Z', audit: () => {}, bump: () => {}, update: () => {}, tx: (f) => f(), insert: () => null, noTest: () => '',
} };
const alP = require.resolve('../actionlog');
require.cache[alP] = { id: alP, filename: alP, loaded: true, exports: { log: () => {} } };
const CF = require('../custodyflow');

settings = {}; ok(CF.cfg().gate === CF.DEFAULTS.custody_client_ack_gate, 'فاضي ⇒ الافتراضي');
settings = { custody_client_ack_gate: true }; ok(CF.cfg().gate === true, 'true ⇒ شغالة');
settings = { custody_client_ack_gate: 'true' }; ok(CF.cfg().gate === true, "'true' ⇒ شغالة");
settings = { custody_client_ack_gate: 1 }; ok(CF.cfg().gate === true, '1 ⇒ شغالة');
settings = { custody_client_ack_gate: 'نعم' }; ok(CF.cfg().gate === true, "'نعم' ⇒ شغالة");
settings = { custody_client_ack_gate: false }; ok(CF.cfg().gate === false, 'false ⇒ مطفية');
settings = { custody_client_ack_gate: 'false' }; ok(CF.cfg().gate === false, "'false' ⇒ مطفية (كانت بتتقري شغالة)");
settings = { custody_client_ack_gate: '0' }; ok(CF.cfg().gate === false, "'0' ⇒ مطفية (كانت بتتقري شغالة)");
settings = { custody_client_ack_gate: 0 }; ok(CF.cfg().gate === false, '0 ⇒ مطفية');
settings = { custody_client_ack_decided: 'false' }; ok(CF.cfg().decided === false, "'false' على «تم القرار» ⇒ false كمان");
settings = { custody_client_ack_gate: 'maybe' };
const bad = CF.cfg();
ok(bad.gate === CF.DEFAULTS.custody_client_ack_gate && (bad.invalid || []).some((x) => x.key === 'custody_client_ack_gate'), 'قيمة مش مفهومة ⇒ الافتراضي + مسجّلة في invalid');
console.log('\n' + (fails ? ('✗ ' + fails + ' فشل من ' + checks) : ('✓ كل الـ' + checks + ' فحص عدّوا')));
process.exit(fails ? 1 : 0);
