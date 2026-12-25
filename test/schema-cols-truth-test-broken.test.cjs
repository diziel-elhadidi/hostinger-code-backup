'use strict';
// ============================================================================
// test/schema-cols-truth-test-broken.test.cjs — SCHEMA-COLS-TRUTH-TEST-BROKEN
//   البند: بوت التيست كان بيعمل قاعدة من تعريفات الكيانات بس (schemaboot بـschema:false)، فالجداول اللي
//   في schema.sql بس (load_posts · campaigns · client_addresses …) مش موجودة، وأول INSERT بيموت قبل أي تأكيد.
//   نوع الإقفال: **بدليل وجود** — الكوميت 1e9baee بيصلّح التيست بس (بيستخدم applyOn)؛ السلوك موجود في الأب
//   3665496d (`git show 1e9baee^:schemaboot.js` فيه applyOn).
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

let SB = null, err = null;
try { SB = require('../schemaboot'); } catch (e) { err = e; }
ok(!!SB, 'SCHEMA-COLS-TRUTH: موديول schemaboot بيتحمّل', err && err.message);
ok(SB && typeof SB.applyOn === 'function', 'SCHEMA-COLS-TRUTH: applyOn موجودة (المخطط الكامل مش الأعمدة بس)', SB && Object.keys(SB));

const db = new DatabaseSync(':memory:');
let e2 = null;
try { SB.applyOn(db); } catch (e) { e2 = e; }
ok(!e2, 'SCHEMA-COLS-TRUTH: applyOn بتنفّذ المخطط الكامل على قاعدة فاضية', e2 && String(e2.message).slice(0, 140));
const has = (t) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t);
for (const t of ['load_posts', 'campaigns', 'client_addresses']) ok(has(t), 'SCHEMA-COLS-TRUTH: قاعدة البوت فيها ' + t, null);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
