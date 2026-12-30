'use strict';
// test/route-plan-db-1229.test.js — UJ-NEW-20 على قاعدة حقيقية عبر الراوت (٣٠ ديسمبر ٢٠٢٦)
// اللي بيتقاس: النقلة والوقفات بتتقرا من الجداول · النقاط الفعلية من track_points · المسار المخطط بالترتيب ·
// الوصول والانحراف محسوبين · صفر كتابة على أي جدول · السواق يشوف نقلته بس.
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(':memory:');
const dbPath = path.join(__dirname, '..', 'db.js');
const madeStub = !fs.existsSync(dbPath);
if (madeStub) fs.writeFileSync(dbPath, 'module.exports = {};\n');
const stub = {
  db, now: () => new Date().toISOString(), tx: (fn) => fn(), audit: () => {}, noTest: () => '',
  getSettings: () => ({}), setSetting: () => {}, bump: () => {},
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub, children: [], paths: [] };
const R = require('../routeplan');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

async function call(segments, method, user, query) {
  const out = { status: null, body: null };
  const send = (res, status, obj) => { out.status = status; out.body = obj; return true; };
  const ctx = {
    req: { url: '/api/' + segments.join('/') + (query ? '?' + query : '') }, res: {}, p: segments, method,
    u: user || { username: 'ops1', role: 'operations' }, send,
    bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'x'), { status: 404 }),
    readBody: async () => ({}),
  };
  try { const handled = await R.route(ctx); return { handled, ...out }; }
  catch (e) { return { handled: true, threw: true, status: e.status, message: e.message }; }
}
const counts = () => ({
  operations: db.prepare('SELECT COUNT(*) c FROM operations').get().c,
  places: db.prepare('SELECT COUNT(*) c FROM places').get().c,
  track_points: db.prepare('SELECT COUNT(*) c FROM track_points').get().c,
});

(async () => {
  const mLat = 111320;
  db.exec(`CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, driver TEXT, truck TEXT, status TEXT,
    from_place_id TEXT, to_place_id TEXT, stops TEXT, distance_km REAL)`);
  db.exec('CREATE TABLE places (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, name_en TEXT, lat REAL, lng REAL)');
  db.exec('CREATE TABLE track_points (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, acc REAL, speed REAL, ts INTEGER NOT NULL, unverified INTEGER DEFAULT 0)');

  const pl = db.prepare('INSERT INTO places (code, name, name_en, lat, lng) VALUES (?,?,?,?,?)');
  pl.run('CAI', 'مخزن القاهرة', 'Cairo warehouse', 30.0, 31.0);
  pl.run('Suez', 'سوق السويس', 'Suez market', 30.0 + 1000 / mLat, 31.0);
  pl.run('ALX', 'ميناء الإسكندرية', 'Alex port', 30.0 + 2000 / mLat, 31.0);
  db.prepare('INSERT INTO operations (code, driver, truck, status, from_place_id, to_place_id, stops, distance_km) VALUES (?,?,?,?,?,?,?,?)')
    .run('OP-1', 'D-7', 'TR-9', 'moving', 'cai', 'alx', '["Suez"]', 2.5);

  const tp = db.prepare('INSERT INTO track_points (operation, lat, lng, ts) VALUES (?,?,?,?)');
  tp.run('OP-1', 30.0, 31.0, 1000);
  tp.run('OP-1', 30.0 + 1000 / mLat, 31.0, 2000);
  tp.run('OP-1', 30.0 + 2000 / mLat, 31.0, 3000);

  const before = counts();

  // ---------- المسار الكامل ----------
  const full = await call(['routeplan', 'OP-1'], 'GET');
  ok('الراوت رجع 200', full.status === 200, full);
  ok('٣ نقاط في المخطط: تحميل · وقفة · تنزيل', full.body && full.body.planned.length === 3, full.body && full.body.planned.length);
  ok('المخطط بالترتيب الصح', full.body && full.body.planned.map((w) => w.kind).join(',') === 'FROM,STOP,TO', full.body && full.body.planned.map((w) => w.kind));
  ok('الأسماء من جدول places', full.body && full.body.planned[1].name === 'سوق السويس' && full.body.planned[1].name_en === 'Suez market', full.body && full.body.planned[1]);
  ok('كود التحميل اتكبر من الجدول', full.body && full.body.planned[0].code === 'CAI', full.body && full.body.planned[0].code);
  ok('المسافة الفعلية ٢ كم', full.body && Math.abs(full.body.compare.actual_km - 2) < 0.05, full.body && full.body.compare.actual_km);
  ok('الوقفات كلها متغطية', full.body && full.body.compare.hit === 3 && full.body.compare.missed === 0, full.body && { hit: full.body.compare.hit, missed: full.body.compare.missed });
  ok('وقت الوصول للوقفة = وقت النقطة', full.body && full.body.compare.waypoints[1].arrived_ts === 2000, full.body && full.body.compare.waypoints[1].arrived_ts);
  ok('الحكم: على المخطط', full.body && full.body.compare.verdict === 'ON_PLAN', full.body && full.body.compare.verdict);
  ok('المعلن من النقلة (٢٫٥ كم) ظاهر', full.body && full.body.compare.declared_km === 2.5, full.body && full.body.compare.declared_km);
  ok('السواق والشاحنة ظاهرين', full.body && full.body.driver === 'D-7' && full.body.truck === 'TR-9', full.body && { driver: full.body.driver, truck: full.body.truck });

  // ---------- الوقفات بس ----------
  const wps = await call(['routeplan', 'OP-1', 'waypoints'], 'GET');
  ok('راوت الوقفات رجع 200', wps.status === 200, wps);
  ok('عدد الوقفات ٣', wps.body && wps.body.count === 3, wps.body && wps.body.count);
  ok('حالة الوقفة الوسطى HIT', wps.body && wps.body.waypoints[1].state === 'HIT', wps.body && wps.body.waypoints[1]);

  // ---------- صفر كتابة ----------
  const after = counts();
  ok('مفيش أي صف اتكتب أو اتغير', JSON.stringify(before) === JSON.stringify(after), { before, after });

  // ---------- حالات الخطأ ----------
  const missing = await call(['routeplan', 'OP-NONE'], 'GET');
  ok('نقلة مش موجودة = 404', missing.threw && missing.status === 404, missing);
  const driverOther = await call(['routeplan', 'OP-1'], 'GET', { username: 'd9', role: 'driver', driver: 'D-9' });
  ok('السواق ممنوع يشوف نقلة غيره', driverOther.threw && driverOther.status === 403, driverOther);
  const driverMine = await call(['routeplan', 'OP-1'], 'GET', { username: 'd7', role: 'driver', driver: 'D-7' });
  ok('السواق يشوف نقلته', driverMine.status === 200, driverMine);
  const clientRole = await call(['routeplan', 'OP-1'], 'GET', { username: 'c1', role: 'client' });
  ok('العميل ممنوع', clientRole.threw && clientRole.status === 403, clientRole);
  const noPlan = await call(['routeplan', 'OP-2'], 'GET');
  ok('نقلة مالهاش مسار = 404', noPlan.threw && noPlan.status === 404, noPlan);

  // ---------- نقلة بلا نقاط ----------
  db.prepare('INSERT INTO operations (code, from_place_id, to_place_id, stops) VALUES (?,?,?,?)').run('OP-3', 'CAI', 'ALX', null);
  const noPts = await call(['routeplan', 'OP-3'], 'GET');
  ok('نقلة بلا نقاط: 200 وحكم NO_POINTS', noPts.status === 200 && noPts.body.compare.verdict === 'NO_POINTS', noPts.body && noPts.body.compare && noPts.body.compare.verdict);
  ok('نقلة بلا نقاط: التغطية صفر', noPts.body && noPts.body.compare.coverage_pct === 0, noPts.body && noPts.body.compare.coverage_pct);

  // ---------- وقفة بعيدة → MISSED ----------
  db.prepare('UPDATE places SET lat=30.1 WHERE code=?').run('ALX');
  const missed = await call(['routeplan', 'OP-1'], 'GET');
  ok('وقفة بعيدة = MISSED', missed.body && missed.body.compare.waypoints[2].state === 'MISSED', missed.body && missed.body.compare.waypoints[2]);
  ok('الحكم اتغير لوقفة فاتت', missed.body && missed.body.compare.verdict === 'WAYPOINT_MISSED', missed.body && missed.body.compare.verdict);
  ok('التغطية ٦٧٪ (٢ من ٣)', missed.body && missed.body.compare.coverage_pct === 66.67, missed.body && missed.body.compare.coverage_pct);

  if (fails.length) console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n'));
  console.log('UJ-NEW-20 (قاعدة حقيقية) — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
  try { if (madeStub) fs.unlinkSync(dbPath); } catch (e) { /* noop */ }
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('CRASH ' + (e && e.stack || e)); process.exit(1); });
