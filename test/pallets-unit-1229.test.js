'use strict';
// test/pallets-unit-1229.test.js — UJ-NEW-29 على قاعدة بيانات حقيقية (٣٠ ديسمبر ٢٠٢٦)
// ده بيمشي على راوت pallets الحقيقي ويكتب ويقرا من الجدول — مش دوال صافية.
// وبيتأكد إن اللي كان موجود (balance القديم) لسه شغال زي ما هو.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(':memory:');
const dbPath = path.join(__dirname, '..', 'db.js');
const stub = {
  db,
  now: () => new Date().toISOString(),
  tx: (fn) => { db.exec('BEGIN'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  audit: () => {},
  noTest: () => '',
  getSettings: () => ({}),
  setSetting: () => {},
  bump: () => {},
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub, children: [], paths: [] };
const P = require('../pallets');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

function makeEnv(body, user, query) {
  const out = { status: null, body: null, sent: false };
  const send = (res, status, obj) => { out.status = status; out.body = obj; out.sent = true; return true; };
  const forbid = (m) => Object.assign(new Error(m), { status: 403 });
  const nf = (m) => Object.assign(new Error(m || 'not found'), { status: 404 });
  return { out, ctx: { req: { url: (query ? '?' + query : '') }, res: {}, method: 'POST', u: user || { username: 'ops1', role: 'operations' }, send, forbid, nf, readBody: async () => body } };
}
async function call(segments, method, body, user, query) {
  const env = makeEnv(body, user, query);
  env.ctx.p = segments; env.ctx.method = method;
  const handled = await P.route(env.ctx);
  return { handled, status: env.out.status, body: env.out.body };
}
async function expectError(segments, method, body, user) {
  const env = makeEnv(body, user);
  env.ctx.p = segments; env.ctx.method = method;
  try { await P.route(env.ctx); return { threw: false }; } catch (e) { return { threw: true, status: e.status, message: e.message }; }
}

(async () => {
  P.ensure();
  const cols = db.prepare('PRAGMA table_info(pallet_unit_moves)').all().map((c) => c.name);
  ok('جدول pallet_unit_moves اتعمل', cols.length > 0, cols);
  ok('فيه party/unit/qty/created_at/created_by', ['party', 'unit', 'qty', 'created_at', 'created_by'].every((c) => cols.includes(c)), cols);
  ok('pallet_moves القديم ما اتغيّرش', db.prepare('PRAGMA table_info(pallet_moves)').all().map((c) => c.name).join(',') === 'id,pallet,kind,at,by,client,operation,note', db.prepare('PRAGMA table_info(pallet_moves)').all().map((c) => c.name));

  db.exec('CREATE TABLE parties (code TEXT PRIMARY KEY, name TEXT)');
  db.prepare('INSERT INTO parties (code,name) VALUES (?,?)').run('CL-1', 'عميل ١');
  db.prepare('INSERT INTO parties (code,name) VALUES (?,?)').run('CL-2', 'عميل ٢');

  const out1 = await call(['pallets', 'unit', 'move'], 'POST', { party: 'CL-1', unit: 'بالتة', kind: 'OUT', qty: 100, operation: 'op-1' });
  ok('الخروج اترجع 200', out1.status === 200, out1);
  const rows = db.prepare('SELECT * FROM pallet_unit_moves').all();
  ok('الصف اتكتب فعلًا بالقيم الصح', rows.length === 1 && rows[0].party === 'CL-1' && rows[0].unit === 'بالتة' && rows[0].qty === 100 && rows[0].kind === 'OUT', rows);
  ok('الرصيد في الرد = ١٠٠', out1.body.balance.outstanding === 100, out1.body.balance);

  const in1 = await call(['pallets', 'unit', 'move'], 'POST', { party: 'CL-1', unit: 'بالتة', kind: 'IN', qty: 40 });
  ok('الرجوع اتسجل (صفين)', in1.status === 200 && db.prepare('SELECT COUNT(*) c FROM pallet_unit_moves').get().c === 2, in1.status);
  const bal = await call(['pallets', 'unit', 'balance'], 'GET', null, null, 'party=CL-1');
  ok('الرصيد المقروء من القاعدة = ٦٠', bal.body.rows[0].outstanding === 60, bal.body.rows);

  const over = await expectError(['pallets', 'unit', 'move'], 'POST', { party: 'CL-1', unit: 'بالتة', kind: 'IN', qty: 999 });
  ok('رجوع أكبر من المفتوح = 400', over.threw && over.status === 400, over);
  ok('وما اتكتبش صف', db.prepare('SELECT COUNT(*) c FROM pallet_unit_moves').get().c === 2, null);

  const noUnit = await expectError(['pallets', 'unit', 'move'], 'POST', { party: 'CL-1', kind: 'OUT', qty: 5 });
  ok('وحدة فاضية = 400 (مش افتراضي)', noUnit.threw && noUnit.status === 400, noUnit);
  const ghost = await expectError(['pallets', 'unit', 'move'], 'POST', { party: 'GHOST', unit: 'بالتة', kind: 'OUT', qty: 5 });
  ok('طرف مش مسجّل = 400', ghost.threw && ghost.status === 400, ghost);

  const sess = await call(['pallets', 'unit', 'move'], 'POST', { party: 'CL-2', unit: 'صندوق', kind: 'OUT', qty: 10 }, { username: 'ops1', role: 'operations', party: 'CL-1' });
  ok('طرف الجلسة بيقدّم على البودي', sess.status === 200 && sess.body.party === 'CL-1', sess.body);
  ok('مفيش صف اتكتب على CL-2', db.prepare("SELECT COUNT(*) c FROM pallet_unit_moves WHERE party='CL-2'").get().c === 0, null);

  db.prepare("UPDATE pallet_unit_moves SET at='2026-10-01T00:00:00Z' WHERE party='CL-1' AND unit='بالتة'").run();
  const od = await call(['pallets', 'unit', 'overdue'], 'GET', null, null, 'grace_days=30&now=2026-12-30T00:00:00Z');
  ok('المتأخر بيطلع من صفوف القاعدة', od.body.rows.some((r) => r.party === 'CL-1' && r.unit === 'بالتة'), od.body.rows);
  ok('أيام التأخير = ٦٠', od.body.rows[0].days_late === 60, od.body.rows[0]);

  // ما كسرناش القديم: رصيد البالتات القديم لسه بيرد 200
  const oldBal = await call(['pallets', 'balance'], 'GET', null, null, '');
  ok('GET /api/pallets/balance القديم لسه شغال', oldBal.handled === true && oldBal.status === 200, oldBal.status);
  const oldList = await call(['pallets'], 'GET', null, null, '');
  ok('GET /api/pallets القديم لسه شغال', oldList.handled === true && oldList.status === 200, oldList.status);

  if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
  console.log('UJ-NEW-29 (pallets + قاعدة حقيقية) — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('CRASH ' + (e && e.stack || e)); process.exit(1); });
