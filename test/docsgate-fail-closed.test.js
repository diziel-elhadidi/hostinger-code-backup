'use strict';
// ============================================================================
// بوابة المستندات: فشل القراءة = مقفول، وكل صيغ «شغال» بتتقري true (أمر main ٢٠٢٦-١٢-٢٣)
// قبل: `S.docs_gate_enforce === true` و`catch → false` ⇒ أي عطل في الإعدادات كان
// **يفتح** البوابة (عربية من غير وثائق سارية تعدي)، و`1`/`'true'`/'نعم' كانوا يتقروا «مقفولة».
//   node test/docsgate-fail-closed.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };

const DIR = path.join('/tmp', 'dz-docsgate-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;

let settings = {};
const dbP = require.resolve('../db');
require.cache[dbP] = { id: dbP, filename: dbP, loaded: true, exports: { db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} }, getSettings: () => settings, now: () => '2026-12-23T05:00:00Z' } };
const DG = require('../docsgate');
const fbFile = require('../auditfail').file();

settings = { docs_gate_enforce: true }; ok(DG.enforce() === true, 'true ⇒ البوابة شغالة');
settings = { docs_gate_enforce: 1 }; ok(DG.enforce() === true, '1 ⇒ شغالة (كانت بتتقري مقفولة)');
settings = { docs_gate_enforce: 'true' }; ok(DG.enforce() === true, "'true' ⇒ شغالة");
settings = { docs_gate_enforce: 'نعم' }; ok(DG.enforce() === true, "'نعم' ⇒ شغالة");
settings = { docs_gate_enforce: false }; ok(DG.enforce() === false, 'false ⇒ مطفية (زي ما هي)');
settings = { docs_gate_enforce: 0 }; ok(DG.enforce() === false, '0 ⇒ مطفية');
settings = { docs_gate_enforce: 'false' }; ok(DG.enforce() === false, "'false' ⇒ مطفية");
settings = { docs_gate_enforce: 'maybe' };
fs.rmSync(fbFile, { force: true });
ok(DG.enforce() === true, 'قيمة مش مفهومة ⇒ مقفول (مش مفتوح)');
ok(fs.existsSync(fbFile) && fs.readFileSync(fbFile, 'utf8').includes('docs_gate_value_unknown'), 'القيمة المش مفهومة اتكتبت في audit-fallback.log');
const dbP2 = require.resolve('../db');
require.cache[dbP2].exports.getSettings = () => { throw new Error('settings read failed'); };
fs.rmSync(fbFile, { force: true });
ok(DG.enforce() === true, 'فشل قراءة الإعدادات ⇒ مقفول');
ok(fs.existsSync(fbFile) && fs.readFileSync(fbFile, 'utf8').includes('docs_gate_read_failed'), 'فشل القراءة اتكتب في audit-fallback.log — مش صمت');
fs.rmSync(DIR, { recursive: true, force: true });
console.log('\n' + (fails ? ('✗ ' + fails + ' فشل من ' + checks) : ('✓ كل الـ' + checks + ' فحص عدّوا')));
process.exit(fails ? 1 : 0);
