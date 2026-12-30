'use strict';
// test/e-receipt-race-1229.test.js — UJ-NEW-15: الرقم التسلسلي تحت التزامن (٣٠ ديسمبر ٢٠٢٦)
// اللي بيتقاس:
//  ١) ٦ إصدارات في نفس اللحظة من **عمليات مختلفة** (كونكشنين) → ٦ أرقام مختلفة، كلها 200، مفيش UNIQUE violation،
//     وكلهم بيقروا العدّاد قبل أي كتابة (نفس التداخل اللي كان بيكسر الرقم القديم).
//  ٢) قفل كتابة ممسوك من عملية تانية → الإصدار **بيستنى وينجح** برقم جديد، مش 500.
//  ٣) صف بيتشال من الجدول → الرقم الجديد ما يتكررش.
//  ٤) قاعدة فيها إيصالات قديمة ومفيش عدّاد → العدّاد بيبدأ من أعلى رقم موجود.
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { execFile, spawn } = require('node:child_process');
const { DatabaseSync } = require('node:sqlite');

const dbPath = path.join(__dirname, '..', 'db.js');
const madeStub = !fs.existsSync(dbPath);
if (madeStub) fs.writeFileSync(dbPath, 'module.exports = {};\n');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ereceipt-race-'));
const file = path.join(dir, 'race.sqlite');
const runner = path.join(__dirname, 'support', 'ereceipt-race-runner.js');

function freshModule(conn) {
  const stub = {
    db: conn, now: () => new Date().toISOString(), tx: (fn) => fn(), audit: () => {}, noTest: () => '',
    getSettings: () => ({}), setSetting: () => {}, bump: () => {},
  };
  require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub, children: [], paths: [] };
  delete require.cache[require.resolve('../ereceipt')];
  return require('../ereceipt');
}
function runRace(party, tag, barrier) {
  return new Promise((resolve) => {
    execFile(process.execPath, [runner, 'issue', file, String(barrier), party, tag], { timeout: 20000 }, (err, stdout, stderr) => {
      let parsed = null;
      try { parsed = JSON.parse(String(stdout).trim().split('\n').filter(Boolean).pop()); } catch (e) { parsed = null; }
      resolve({ err: err ? String(err.message) : null, stderr: String(stderr || '').slice(-300), parsed });
    });
  });
}
function issueViaRoute(E, party, at) {
  const out = { status: null, body: null };
  const ctx = {
    req: { url: '/api/ereceipts/issue' }, res: {}, p: ['ereceipts', 'issue'], method: 'POST',
    u: { username: 'acc', role: 'accountant' },
    send: (res, s, o) => { out.status = s; out.body = o; return true; },
    bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'x'), { status: 404 }),
    readBody: async () => ({ party, amount: 55, method: 'CASH', paid_at: at }),
  };
  return E.route(ctx).then(() => out);
}

(async () => {
  const setup = new DatabaseSync(file);
  setup.exec('PRAGMA journal_mode=WAL');
  setup.exec('CREATE TABLE parties (code TEXT PRIMARY KEY, name TEXT)');
  setup.prepare('INSERT INTO parties (code,name) VALUES (?,?)').run('CL-1', 'عميل ١');
  setup.prepare('INSERT INTO parties (code,name) VALUES (?,?)').run('CL-2', 'عميل ٢');
  setup.close();

  // ---------- ١) ٦ عمليات في نفس اللحظة ----------
  const N = 6;
  const barrier = Date.now() + 1200;
  const runs = await Promise.all(Array.from({ length: N }, (_, i) => runRace(i % 2 ? 'CL-2' : 'CL-1', String(i + 1), barrier)));
  ok('كل العمليات رجعت نتيجة', runs.every((r) => !!r.parsed), runs.map((r) => r.parsed || r.err));
  ok('كل العمليات رجعت 200', runs.every((r) => r.parsed && r.parsed.status === 200), runs.map((r) => r.parsed && r.parsed.status));
  ok('مفيش UNIQUE violation ولا قفل', runs.every((r) => !(r.parsed && r.parsed.err)), runs.map((r) => r.parsed && r.parsed.err));
  ok('الاتنين قروا العدّاد قبل أي كتابة (نفس التداخل)', runs.every((r) => r.parsed && (r.parsed.preSeq === null || r.parsed.preSeq === undefined)), runs.map((r) => r.parsed && r.parsed.preSeq));
  const numbers = runs.map((r) => r.parsed && r.parsed.number);
  ok('٦ أرقام مختلفة', new Set(numbers).size === N, numbers);
  ok('كل صف موجود في القاعدة', runs.every((r) => r.parsed && r.parsed.rowFound === true), runs.map((r) => r.parsed && r.parsed.rowFound));

  const check = new DatabaseSync(file);
  const rows = check.prepare('SELECT number, party FROM ereceipts ORDER BY id').all();
  ok('عدد الصفوف = عدد الإصدارات', rows.length === N, rows.map((r) => r.number));
  ok('أرقام القاعدة هي نفس أرقام الردود', rows.map((r) => r.number).sort().join(',') === numbers.slice().sort().join(','), { rows: rows.map((r) => r.number), got: numbers });
  ok('الأرقام من ١ لـ ٦ بلا فجوة', rows.map((r) => Number(r.number.slice(-6))).sort((a, b) => a - b).join(',') === '1,2,3,4,5,6', rows.map((r) => r.number));

  // ---------- ٢) قفل ممسوك من عملية تانية ----------
  const E = freshModule(check);
  E.ensure();
  const holder = spawn(process.execPath, [runner, 'hold', file, '800'], { stdio: ['ignore', 'pipe', 'pipe'] });
  const locked = await new Promise((resolve) => {
    let seen = false;
    holder.stdout.on('data', (d) => { if (String(d).includes('LOCKED') && !seen) { seen = true; resolve(true); } });
    holder.on('exit', () => { if (!seen) resolve(false); });
    setTimeout(() => resolve(seen), 4000);
  });
  ok('العملية التانية مسكت قفل الكتابة', locked === true, null);
  const t0 = Date.now();
  const underLock = await issueViaRoute(E, 'CL-1', '2026-12-30T10:00:00Z');
  const waited = Date.now() - t0;
  await new Promise((r) => holder.on('exit', r));
  ok('الإصدار تحت القفل رجع 200 (مش 500)', underLock.status === 200, underLock);
  ok('استنى القفل بدل ما يرمي', waited > 100, waited);
  ok('الصف اتكتب فعلًا', !!check.prepare('SELECT 1 x FROM ereceipts WHERE number=?').get(underLock.body && underLock.body.number), underLock.body && underLock.body.number);
  ok('الرقم الجديد بعد القفل = ٧', underLock.body && Number(String(underLock.body.number).slice(-6)) === 7, underLock.body && underLock.body.number);

  // ---------- ٣) صف بيتشال → الرقم ما يتكررش ----------
  const del = rows[rows.length - 1].number;
  check.prepare('DELETE FROM ereceipts WHERE number=?').run(del);
  const afterDelete = await issueViaRoute(E, 'CL-1', '2026-12-30T09:00:00Z');
  ok('بعد الحذف: إصدار رجع 200', afterDelete.status === 200, afterDelete);
  ok('الرقم اللي اتشال ما رجعش تاني', afterDelete.body && afterDelete.body.number !== del, { deleted: del, got: afterDelete.body && afterDelete.body.number });
  ok('الصف الجديد موجود في القاعدة', !!check.prepare('SELECT 1 x FROM ereceipts WHERE number=?').get(afterDelete.body.number), afterDelete.body && afterDelete.body.number);

  // ---------- ٤) قاعدة قديمة فيها إيصالات ومفيش عدّاد ----------
  const legacyFile = path.join(dir, 'legacy.sqlite');
  const legacy = new DatabaseSync(legacyFile);
  const L = freshModule(legacy);
  L.ensure();
  legacy.exec('CREATE TABLE parties (code TEXT PRIMARY KEY, name TEXT)');
  legacy.prepare('INSERT INTO parties (code,name) VALUES (?,?)').run('CL-1', 'عميل ١');
  const ins = legacy.prepare("INSERT INTO ereceipts (number, party, amount, currency, method, paid_at, checksum, state, created_at, created_by) VALUES (?,?,?,?,?,?,?,?,?,?)");
  for (let i = 1; i <= 7; i++) ins.run('RC-202612-' + String(i).padStart(6, '0'), 'CL-1', 10, 'EGP', 'CASH', '2026-12-0' + ((i % 9) + 1) + 'T09:00:00Z', 'x', 'ISSUED', '2026-12-01T00:00:00Z', 'seed');
  legacy.prepare('DELETE FROM receipt_counters').run();
  ok('قاعدة قديمة: العدّاد بدأ من أعلى رقم موجود (٨)', L.nextSeq('2026-12-30T09:00:00Z') === 8, null);
  ok('واللي بعده ٩', L.nextSeq('2026-12-30T09:00:00Z') === 9, null);
  legacy.close();
  check.close();

  if (fails.length) console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n'));
  console.log('UJ-NEW-15 (سباق الأرقام) — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
  try { if (madeStub) fs.unlinkSync(dbPath); } catch (e) { /* noop */ }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { /* noop */ }
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('CRASH ' + (e && e.stack || e)); process.exit(1); });
