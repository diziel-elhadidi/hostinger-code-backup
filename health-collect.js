'use strict';
// عامل قياس الصحة: يعمل في عملية منفصلة عشان أي فحص يعلّق ما يمنعش الرد.
// كل فحص بيطبع سطره لوحده، فالأب يقدر يعرف مين خلص ومين معلّق.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const DATA_DIR = process.env.DATA_DIR || path.join(process.env.HOME || __dirname, 'ops-data');
let ro = null;
try { ro = new DatabaseSync(path.join(DATA_DIR, 'app.db'), { readOnly: true }); } catch (e) { ro = null; }
const fakeD = { db: ro, DATA_DIR, noTest: () => '', getSettings: () => ({}) };
const dbPath = require.resolve('./db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeD };
const H = require('./health');
const C = H._checks || {};
const emit = (k, v) => { try { process.stdout.write(JSON.stringify({ k, v }) + '\n'); } catch (e) {} };
const steps = [
  ['db', () => C.dbCheck(fakeD)],
  ['disk', () => C.diskCheck(DATA_DIR)],
  ['quota', () => C.quotaCheck(process.env.HOME || __dirname, DATA_DIR)],
  ['memory', () => C.memCheck()],
  ['files', () => C.filesCheck(path.join(__dirname, 'public'))],
  ['backup', () => C.backupCheck(fakeD)],
  ['procs', () => C.procsCheck(__dirname)],
  ['orphans', () => C.orphansCheck(fakeD)],
  ['parties_test_tagged', () => C.partiesTestTaggedCheck(fakeD)],
  ['test_bypass_env', () => C.testBypassCheck()],
];
for (const [k, fn] of steps) {
  try { emit(k, fn()); } catch (e) { emit(k, { status: 'down', error: k + ': ' + String((e && e.message) || e).slice(0, 200) }); }
}
try { if (ro) ro.close(); } catch (e) {}
