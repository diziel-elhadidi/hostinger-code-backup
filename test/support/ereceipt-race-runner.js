'use strict';
// test/ereceipt-race-runner.js — بيشتغل كعملية مستقلة في تيست السباق.
// الأوضاع:
//   issue <dbFile> <barrierEpochMs> <party> <tag>   → يستنى اللحظة الموحّدة ويصدر إيصال من الراوت الحقيقي
//   hold  <dbFile> <holdMs>                          → يمسك قفل كتابة (BEGIN IMMEDIATE) لمدة، وبعدين يعمل commit
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const mode = process.argv[2];
const dbFile = process.argv[3];
const dbPath = path.join(__dirname, '..', '..', 'db.js');
if (!fs.existsSync(dbPath)) fs.writeFileSync(dbPath, 'module.exports = {};\n');
const db = new DatabaseSync(dbFile);
const stub = {
  db, now: () => new Date().toISOString(),
  tx: (fn) => fn(), audit: () => {}, noTest: () => '',
  getSettings: () => ({}), setSetting: () => {}, bump: () => {},
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub, children: [], paths: [] };

function sleepSync(ms) { try { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); } catch (e) { /* noop */ } }

if (mode === 'hold') {
  const holdMs = Number(process.argv[4] || 700);
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('BEGIN IMMEDIATE');
  db.exec('CREATE TABLE IF NOT EXISTS hold_probe (id INTEGER PRIMARY KEY, at TEXT)');
  db.prepare('INSERT INTO hold_probe (at) VALUES (?)').run(new Date().toISOString());
  console.log('LOCKED');
  sleepSync(holdMs);
  db.exec('COMMIT');
  console.log('RELEASED');
  db.close();
  process.exit(0);
}

const barrier = Number(process.argv[4]);
const party = process.argv[5];
const tag = process.argv[6];

const E = require('../../ereceipt');
E.ensure();

// كل عملية بتقرا العدّاد والرقم الأعلى قبل أي كتابة — التداخل اللي كان بيكسر الرقم القديم
const ym = E.ymOf(new Date().toISOString());
let preSeq = null;
try { preSeq = db.prepare('SELECT seq FROM receipt_counters WHERE ym=?').get(ym); } catch (e) { preSeq = null; }
const preMax = db.prepare("SELECT MAX(CAST(substr(number, 11) AS INTEGER)) AS m FROM ereceipts WHERE number LIKE ?").get('RC-' + ym + '-%');

while (Date.now() < barrier) { /* spin */ }

(async () => {
  const out = { status: null, body: null };
  const send = (res, status, obj) => { out.status = status; out.body = obj; return true; };
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const forbid = (m) => Object.assign(new Error(m), { status: 403 });
  const nf = (m) => Object.assign(new Error(m || 'x'), { status: 404 });
  const ctx = {
    req: { url: '/api/ereceipts/issue' }, res: {}, p: ['ereceipts', 'issue'], method: 'POST',
    u: { username: 'race-' + tag, role: 'accountant' },
    send, bad, forbid, nf,
    readBody: async () => ({ party, amount: 100, method: 'CASH', paid_at: new Date().toISOString() }),
  };
  let err = null;
  try { await E.route(ctx); } catch (e) { err = { status: e && e.status, message: String(e && e.message) }; }
  const row = out.body && out.body.number ? db.prepare('SELECT number, party FROM ereceipts WHERE number=?').get(out.body.number) : null;
  console.log(JSON.stringify({ tag, preSeq: preSeq ? preSeq.seq : null, preMax: preMax ? preMax.m : null, status: out.status, number: out.body && out.body.number, rowFound: !!row, err }));
  db.close();
})();
