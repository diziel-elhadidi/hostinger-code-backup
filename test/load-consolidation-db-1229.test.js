'use strict';
// test/load-consolidation-db-1229.test.js — LOAD-CONSOLIDATION على قاعدة حقيقية عبر الراوت (٣٠ ديسمبر ٢٠٢٦)
// اللي بيتقاس: المرشحات من offers · خطة التجميع بتتحفظ في load_groups وload_group_items · إعادة التخطيط بتستبدل
// · بدون save مفيش كتابة · قايمة المجموعات من القاعدة · الصلاحيات.
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(':memory:');
const dbPath = path.join(__dirname, '..', 'db.js');
const madeStub = !fs.existsSync(dbPath);
if (madeStub) fs.writeFileSync(dbPath, 'module.exports = {};\n');
const stub = {
  db, now: () => new Date().toISOString(),
  tx: (fn) => { db.exec('BEGIN'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  audit: () => {}, noTest: () => '', getSettings: () => ({}), setSetting: () => {}, bump: () => {},
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub, children: [], paths: [] };
const L = require('../loadconsolidation');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

async function call(segments, method, body, user, query) {
  const out = { status: null, body: null };
  const send = (res, status, obj) => { out.status = status; out.body = obj; return true; };
  const ctx = {
    req: { url: '/api/' + segments.join('/') + (query ? '?' + query : '') }, res: {}, p: segments, method,
    u: user || { username: 'ops1', role: 'operations' }, send,
    bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'x'), { status: 404 }),
    readBody: async () => body,
  };
  try { const handled = await L.route(ctx); return { handled, ...out }; }
  catch (e) { return { handled: true, threw: true, status: e.status, message: e.message }; }
}

(async () => {
  L.ensure();
  ok('جدول load_groups اتعمل', db.prepare('PRAGMA table_info(load_groups)').all().length > 0, null);
  ok('جدول load_group_items اتعمل', db.prepare('PRAGMA table_info(load_group_items)').all().length > 0, null);
  db.exec('CREATE TABLE offers (code TEXT PRIMARY KEY, status TEXT, date TEXT, from_place TEXT, to_place TEXT, cargo TEXT, tons REAL)');
  db.exec('CREATE TABLE operations (code TEXT PRIMARY KEY, offer TEXT)');
  const o = db.prepare('INSERT INTO offers (code, status, date, from_place, to_place, cargo, tons) VALUES (?,?,?,?,?,?,?)');
  o.run('S1', 'تم الاتفاق', '2026-12-30', 'CAI', 'ALX', 'حديد', 12);
  o.run('S2', 'تم الاتفاق', '2026-12-30', 'CAI', 'ALX', 'حديد', 10);
  o.run('S3', 'تم الاتفاق', '2026-12-30', 'CAI', 'ALX', 'أسمنت', 8);
  o.run('S4', 'مرفوض', '2026-12-30', 'CAI', 'ALX', 'حديد', 9);
  o.run('S5', 'تم الاتفاق', '2026-12-31', 'CAI', 'ALX', 'حديد', 11);
  o.run('S6', 'تم الاتفاق', '2026-12-30', 'CAI', 'ALX', 'رمل', 7);
  db.prepare('INSERT INTO operations (code, offer) VALUES (?,?)').run('OP-X', 'S6');   // اتحوّلت لنقلة → مستبعدة

  // ---------- المرشحات ----------
  const cand = await call(['loadconsolidation', 'candidates'], 'GET', null, null, 'date=2026-12-30');
  ok('المرشحات رجعت 200', cand.status === 200, cand);
  ok('٣ مرشحات (S1 S2 S3) — S4 مرفوض وS6 اتحوّل لنقلة', cand.body && cand.body.rows.map((r) => r.code).sort().join(',') === 'S1,S2,S3', cand.body && cand.body.rows.map((r) => r.code));
  ok('المرشحات بتقرا من offers بالأطنان', cand.body && cand.body.rows.find((r) => r.code === 'S1').tons === 12, cand.body && cand.body.rows);

  // ---------- تخطيط بدون حفظ ----------
  const dry = await call(['loadconsolidation', 'plan'], 'POST', { date: '2026-12-30', capacity_tons: 25 });
  ok('التخطيط بدون save رجع 200', dry.status === 200, dry);
  ok('فيه مجموعات', dry.body && dry.body.groups.length > 0, dry.body && dry.body.groups.length);
  ok('مفيش صف اتكتب بدون save', db.prepare('SELECT COUNT(*) c FROM load_groups').get().c === 0, null);

  // ---------- تخطيط مع الحفظ ----------
  const saved = await call(['loadconsolidation', 'plan'], 'POST', { date: '2026-12-30', capacity_tons: 25, save: true });
  ok('التخطيط مع save رجع 200', saved.status === 200, saved);
  const gRows = db.prepare('SELECT * FROM load_groups WHERE day=?').all('2026-12-30');
  ok('المجموعات اتكتبت في الجدول', gRows.length === saved.body.groups.length, { db: gRows.length, res: saved.body.groups.length });
  ok('كل مجموعة ليها كود وحالة', gRows.every((g) => g.code && g.status), gRows[0]);
  const items = db.prepare('SELECT * FROM load_group_items WHERE day=?').all('2026-12-30');
  ok('بنود المجموعات اتكتبت', items.length === 3, items.length);
  ok('البنود بأكواد الشحنات', items.map((i) => i.shipment).sort().join(',') === 'S1,S2,S3', items.map((i) => i.shipment));
  ok('مين حفظها متسجل', gRows.every((g) => g.by === 'ops1'), gRows.map((g) => g.by));

  // ---------- إعادة التخطيط بتستبدل مش بتضيف ----------
  const again = await call(['loadconsolidation', 'plan'], 'POST', { date: '2026-12-30', capacity_tons: 12, save: true });
  ok('إعادة التخطيط رجعت 200', again.status === 200, again);
  ok('مفيش تكرار: عدد البنود لسه ٣', db.prepare('SELECT COUNT(*) c FROM load_group_items WHERE day=?').get('2026-12-30').c === 3, db.prepare('SELECT COUNT(*) c FROM load_group_items WHERE day=?').get('2026-12-30').c);
  ok('عدد المجموعات = نتيجة التخطيط الجديد', db.prepare('SELECT COUNT(*) c FROM load_groups WHERE day=?').get('2026-12-30').c === again.body.groups.length, { db: db.prepare('SELECT COUNT(*) c FROM load_groups WHERE day=?').get('2026-12-30').c, res: again.body.groups.length });

  // ---------- قايمة المجموعات ----------
  const list = await call(['loadconsolidation', 'groups', '2026-12-30'], 'GET');
  ok('قايمة المجموعات من القاعدة', list.status === 200 && list.body.count === db.prepare('SELECT COUNT(*) c FROM load_groups WHERE day=?').get('2026-12-30').c, list.body && list.body.count);

  // ---------- صلاحيات وأخطاء ----------
  const driver = await call(['loadconsolidation', 'candidates'], 'GET', null, { username: 'd1', role: 'driver' });
  ok('السواق ممنوع', driver.threw && driver.status === 403, driver);
  const sales = await call(['loadconsolidation', 'candidates'], 'GET', null, { username: 's1', role: 'sales' });
  ok('المبيعات مسموح لها', sales.status === 200, sales.status);
  const badDate = await call(['loadconsolidation', 'plan'], 'POST', { date: '30-12-2026' });
  ok('تاريخ غلط = 400', badDate.threw && badDate.status === 400, badDate);
  const otherDay = await call(['loadconsolidation', 'plan'], 'POST', { date: '2026-12-31', capacity_tons: 25, save: true });
  ok('يوم تاني بيتحفظ لوحده', otherDay.status === 200 && db.prepare('SELECT COUNT(*) c FROM load_group_items WHERE day=?').get('2026-12-31').c === 1, db.prepare('SELECT COUNT(*) c FROM load_group_items WHERE day=?').get('2026-12-31').c);
  ok('يوم ٣٠ ما اتغيرش بخطة ٣١', db.prepare('SELECT COUNT(*) c FROM load_group_items WHERE day=?').get('2026-12-30').c === 3, null);

  if (fails.length) console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n'));
  console.log('LOAD-CONSOLIDATION (قاعدة حقيقية) — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
  try { if (madeStub) fs.unlinkSync(dbPath); } catch (e) { /* noop */ }
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('CRASH ' + (e && e.stack || e)); process.exit(1); });
