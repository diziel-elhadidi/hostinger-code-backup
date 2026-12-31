'use strict';
// BOL-DECLARED-VALUE-NO-WRITER (٣٠/١٢/٢٠٢٦): القيمة المعلنة للبضاعة لازم تبقى حقل على النقلة وليه كاتب.
const path = require('node:path');
const DIR = require('./_drill').mk('boldeclared-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('boldeclared');
const M = require('../meta');
const D = require('../db');
const K = require('../compute');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + x : '')); } else console.log('✓ ' + m); };

try {
  const def = M.entities.operations;
  const f = (def.fields || []).find((x) => x.k === 'declared_value');
  ok(!!f, '١) declared_value معرّف في meta على النقلة');
  ok(!!f && !f.computed && !f.noform, '٢) حقل حقيقي بيتكتب (مش محسوب ولا مخفي عن الفورم)');
  ok(!!f && Array.isArray(f.edit) && f.edit.includes('operations'), '٣) التشغيل يقدر يكتبه', f && f.edit);
  ok(!!f && Array.isArray(f.edit) && f.edit.includes('sales'), '٤) السيلز يقدر يكتبه', f && f.edit);

  const cols = new Set(D.db.prepare('PRAGMA table_info(operations)').all().map((x) => x.name));
  ok(cols.has('declared_value'), '٥) العمود موجود في جدول operations');

  H.ins('operations', { code: 'OP-D1', status: 'جديد', start_date: '2026-12-30' });
  D.db.prepare('UPDATE operations SET declared_value=? WHERE code=?').run(50000, 'OP-D1');
  const o = (K.computeAll().R.operations || []).find((x) => x.code === 'OP-D1') || {};
  ok(Number(o.declared_value) === 50000, '٦) القيمة المعلنة بتوصل للحساب/البوليصة', o.declared_value);
} catch (e) { bad++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
