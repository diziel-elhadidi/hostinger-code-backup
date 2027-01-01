'use strict';
// ============================================================================
// test/db-insert-is-test-1228.test.js — IS-TEST-TRUTHINESS: الجذر (db.js insert)
// العلامة `is_test` بتتخزن نص «0.0»/«1.0» في الداتابيز. في جافاسكريبت `!!'0.0'` = true،
// فـ`obj.is_test ? 1 : 0` في كاتب الصفوف كان بيحوّل «0.0» (صف حقيقي) إلى ١ ⇒ الصف يختفي من كل قراءة.
// الصح: isTestVal(v) = (v === true || Number(v) === 1).
//   node test/db-insert-is-test-1228.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const DIR = require('./_drill').mk('dbistest-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), new Date().toISOString());
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.ADMIN_PASSWORD = 'Is!test1234'; process.env.FEATURE_2FA = '0';

const D = require('../db');
const raw = () => new DatabaseSync(path.join(DIR, 'app.db'), { readOnly: true });
const flagOf = (code) => { const r = raw().prepare('SELECT is_test, typeof(is_test) t FROM parties WHERE code=?').get(code); return r; };

// ---- ١) الدالة المعتمدة ----
ok(D.isTestVal('0.0') === false, 'D.isTestVal("0.0") = false — القيمة اللي بترجّعها الداتابيز للحقيقي', D.isTestVal('0.0'));
ok(D.isTestVal('1.0') === true, 'D.isTestVal("1.0") = true', D.isTestVal('1.0'));
ok(D.isTestVal(0) === false && D.isTestVal(1) === true, 'الأرقام 0/1');
ok(D.isTestVal('0') === false && D.isTestVal('1') === true, 'النصوص 0/1');
ok(D.isTestVal(true) === true && D.isTestVal(null) === false, 'true/null');

// ---- ٢) الكاتب: القيم اللي بتيجي من صف مقروء مابتقلبش ----
const cases = [
  ['P-STR0', '0.0', 0, '«0.0» (صف حقيقي) ⇒ 0'],
  ['P-STR1', '1.0', 1, '«1.0» (صف تجريبي) ⇒ 1'],
  ['P-NUM0', 0, 0, 'الرقم 0 ⇒ 0'],
  ['P-NUM1', 1, 1, 'الرقم 1 ⇒ 1'],
  ['P-TRUE', true, 1, 'true ⇒ 1'],
];
const made = {};
for (const [code, val, want, label] of cases) {
  const got = D.insert('parties', { name: 'طرف ' + code, type: 'عميل مباشر', client_class: 'شركة', status: 'نشط', is_test: val }, 'admin');
  made[code] = got;
  const r = flagOf(got);
  ok(!!r && Number(r.is_test) === want, 'D.insert بـis_test=' + JSON.stringify(val) + ': ' + label, r);
}

// ---- ٣) الصف الحقيقي ظاهر في القراءة العادية، والتجريبي مخفي ----
const allCodes = Object.values(made);
const seen = D.db.prepare('SELECT code FROM parties WHERE code IN (' + allCodes.map(() => '?').join(',') + ')').all(...allCodes).map((r) => r.code);
const wantVisible = [made['P-STR0'], made['P-NUM0']].sort();
ok(seen.sort().join(',') === wantVisible.join(','), 'الصفوف الحقيقية بس هي اللي ظاهرة في القراءة العادية', { seen, wantVisible });

// ---- ٤) حارس في الكود: مفيش حقيقة جافاسكريبتية على is_test في كاتب الصفوف ----
const SRCS = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
ok(!/obj\.is_test \? 1 : 0/.test(SRCS), 'مفيش `obj.is_test ? 1 : 0` في db.js');
ok(/isTestVal\(obj\.is_test\) \? 1 : 0/.test(SRCS), 'الكاتب بيستخدم isTestVal');

console.log(fails ? '\n✗ ' + fails + ' فشل من ' + checks : '\n✓ كل الـ' + checks + ' فحص عدّوا');
process.exit(fails ? 1 : 0);
