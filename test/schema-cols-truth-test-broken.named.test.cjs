'use strict';
// SCHEMA-COLS-TRUTH-TEST-BROKEN: تيست حقيقة الأعمدة نفسه بيشتغل (قاعدته فيها جداول schema.sql كلها).
const N = require('./_named')('SCHEMA-COLS-TRUTH-TEST-BROKEN');
const p = require('node:child_process').spawnSync(process.execPath, [N.path.join(N.ROOT, 'test', 'schema-cols-truth.test.js')], { cwd: N.ROOT, encoding: 'utf8', timeout: 90000, env: Object.assign({}, process.env, { DATA_DIR: '' }) });
const out = p.stdout + p.stderr;
N.ok(p.status === 0, 'test/schema-cols-truth.test.js بيعدّي', (out.split('\n').find((l) => /✗|Error/.test(l)) || out.slice(-200)));
N.done();
