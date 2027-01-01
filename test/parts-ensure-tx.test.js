'use strict';
// test/parts-ensure-tx.test.js — شاشة قطع الغيار: ensure() بتمشي على قاعدة تدريب.
//   2026-12-21: parts.js كان بيستخدم D.db.transaction (مش موجودة في db.js) فكل طلب بيمر على ensure()
//   كان بيرمي TypeError و/API كله بيرجع 500 على برود. الاختبار ده يمنع رجوعها.
require('./_harness').prepare('partsens');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const SRC = fs.readFileSync(path.join(ROOT, 'parts.js'), 'utf8');
ok(!/D\.db\.transaction\s*\(/.test(SRC), 'parts.js مفيهوش D.db.transaction (مش موجودة في db.js)');
ok(/D\.tx\s*\(/.test(SRC), 'parts.js بيستخدم D.tx');

const P = require('../parts');
let r = null, err = null;
try { r = P.ensure(); } catch (e) { err = e; }
ok(!err, 'ensure() مابترميش استثناء', err && err.message);

const D = require('../db');
let tbl = [];
try { tbl = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('part_items','part_warehouses')").all().map((x) => x.name); } catch (e) { tbl = []; }
ok(tbl.includes('part_items') && tbl.includes('part_warehouses'), 'جداول قطع الغيار اتعملت', tbl);

console.log(fails ? '\nFAILED parts-ensure-tx — ' + fails + '/' + checks : '\nOK parts-ensure-tx — ' + checks + '/' + checks + ' فحص: ensure() بتشتغل على قاعدة التدريب ومفيش D.db.transaction');
process.exit(fails ? 1 : 0);
