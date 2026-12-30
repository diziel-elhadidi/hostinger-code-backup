'use strict';
// test/geofence-db-1229.test.js — GEOFENCE-ENTRY-EXIT-ALERT على قاعدة حقيقية عبر الراوت (٣٠ ديسمبر ٢٠٢٦)
// اللي بيتقاس: المنطقة بتتكتب في الجدول · النقاط المحقونة في track_points بتتحول لأحداث في geofence_events ·
// إعادة المسح ما بتكررش · التنبيه بيتبعت مرة واحدة · الصلاحيات · النقلة اللي ملهاش نقاط.
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(':memory:');
const dbPath = path.join(__dirname, '..', 'db.js');
const madeDbStub = !fs.existsSync(dbPath);
if (madeDbStub) fs.writeFileSync(dbPath, 'module.exports = {};\n');

const sent = [];
const notifyPath = path.join(__dirname, '..', 'notify.js');
const madeNotifyStub = !fs.existsSync(notifyPath);
if (madeNotifyStub) fs.writeFileSync(notifyPath, 'module.exports = {};\n');
require.cache[notifyPath] = {
  id: notifyPath, filename: notifyPath, loaded: true, children: [], paths: [],
  exports: {
    safe: (fn) => { try { return fn(); } catch (e) { return null; } },
    notify: (ids, n) => { sent.push({ ids, n }); return { ok: true }; },
    staff: (roles) => roles.map((r) => 'u:' + r),
  },
};

const stub = {
  db, now: () => new Date().toISOString(),
  tx: (fn) => { db.exec('BEGIN'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  audit: () => {}, noTest: () => '', getSettings: () => ({}), setSetting: () => {}, bump: () => {},
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub, children: [], paths: [] };
const G = require('../geofence');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

async function call(segments, method, body, user, query) {
  const out = { status: null, body: null };
  const send = (res, status, obj) => { out.status = status; out.body = obj; return true; };
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const forbid = (m) => Object.assign(new Error(m), { status: 403 });
  const nf = (m) => Object.assign(new Error(m || 'x'), { status: 404 });
  const ctx = {
    req: { url: '/api/' + segments.join('/') + (query ? '?' + query : '') }, res: {}, p: segments, method,
    u: user || { username: 'ops1', role: 'operations' }, send, bad, forbid, nf,
    readBody: async () => body,
  };
  try { const handled = await G.route(ctx); return { handled, ...out }; }
  catch (e) { return { handled: true, threw: true, status: e.status, message: e.message }; }
}

(async () => {
  G.ensure();
  ok('جدول geofence_zones اتعمل', db.prepare('PRAGMA table_info(geofence_zones)').all().length > 0, null);
  ok('جدول geofence_events اتعمل', db.prepare('PRAGMA table_info(geofence_events)').all().length > 0, null);
  db.exec('CREATE TABLE track_points (id INTEGER PRIMARY KEY AUTOINCREMENT, operation TEXT NOT NULL, lat REAL NOT NULL, lng REAL NOT NULL, acc REAL, speed REAL, ts INTEGER NOT NULL, unverified INTEGER DEFAULT 0)');

  // ---------- الصلاحيات ----------
  const driver = await call(['geofence', 'zones'], 'GET', null, { username: 'd1', role: 'driver' });
  ok('السواق ممنوع يشوف المناطق', driver.threw && driver.status === 403, driver);
  const opsAdd = await call(['geofence', 'zones'], 'POST', { code: 'X', lat: 30, lng: 31 }, { username: 'ops1', role: 'operations' });
  ok('التشغيل ممنوع يضيف منطقة', opsAdd.threw && opsAdd.status === 403, opsAdd);

  // ---------- إضافة منطقة من الراوت ----------
  const add = await call(['geofence', 'zones'], 'POST', { code: 'wh1', name_ar: 'مخزن العاشر', name_en: 'Tenth warehouse', kind: 'warehouse', lat: 30.0, lng: 31.0, radius_m: 200 }, { username: 'admin', role: 'admin' });
  ok('إضافة المنطقة رجعت 200', add.status === 200, add);
  const zRow = db.prepare("SELECT * FROM geofence_zones WHERE code='WH1'").get();
  ok('المنطقة اتكتبت في الجدول بالعربي والإنجليزي', zRow && zRow.name_ar === 'مخزن العاشر' && zRow.name_en === 'Tenth warehouse', zRow);
  ok('الكود اتكبر والنوع اتظبط', zRow && zRow.code === 'WH1' && zRow.kind === 'WAREHOUSE', zRow && { code: zRow.code, kind: zRow.kind });
  ok('نصف القطر محفوظ', zRow && Number(zRow.radius_m) === 200, zRow && zRow.radius_m);
  const badCoords = await call(['geofence', 'zones'], 'POST', { code: 'BAD', lat: 999, lng: 31 }, { username: 'admin', role: 'admin' });
  ok('إحداثيات غلط = 400', badCoords.threw && badCoords.status === 400, badCoords);
  ok('المنطقة الغلط ما اتكتبتش', !db.prepare("SELECT 1 x FROM geofence_zones WHERE code='BAD'").get(), null);

  // ---------- نقلة بلا نقاط ----------
  const noPts = await call(['geofence', 'scan'], 'POST', { operation: 'OP-EMPTY' }, { username: 'ops1', role: 'operations' });
  ok('نقلة ملهاش نقاط = 400', noPts.threw && noPts.status === 400, noPts);

  // ---------- نقاط محقونة → أحداث ----------
  const ins = db.prepare('INSERT INTO track_points (operation, lat, lng, ts) VALUES (?,?,?,?)');
  const mPerDegLat = 111320;
  const p = (m, ts) => ins.run('OP-1', 30.0 + m / mPerDegLat, 31.0, ts);
  p(900, 1000); p(150, 1100); p(50, 1200); p(600, 1300); p(900, 1400);
  ok('النقاط المحقونة في الجدول', db.prepare("SELECT COUNT(*) c FROM track_points WHERE operation='OP-1'").get().c === 5, null);

  const scan = await call(['geofence', 'scan'], 'POST', { operation: 'op-1' }, { username: 'ops1', role: 'operations' });
  ok('المسح رجع 200', scan.status === 200, scan);
  ok('حدثين اتحفظوا', scan.body && scan.body.saved === 2, scan.body && scan.body.saved);
  const ev = db.prepare("SELECT * FROM geofence_events WHERE operation='OP-1' ORDER BY ts").all();
  ok('صفين في جدول الأحداث', ev.length === 2, ev.length);
  ok('الأول دخول والتاني خروج', ev[0] && ev[0].kind === 'ENTRY' && ev[1] && ev[1].kind === 'EXIT', ev.map((e) => e.kind));
  ok('الحدث مربوط بالمنطقة الصح', ev[0] && ev[0].zone === 'WH1', ev[0] && ev[0].zone);
  ok('وقت الحدث من النقطة', ev[0] && Number(ev[0].ts) === 1100, ev[0] && ev[0].ts);
  ok('الإحداثيات والمسافة متسجلين', ev[0] && ev[0].lat > 30 && ev[0].distance_m > 140 && ev[0].distance_m < 160, ev[0] && { lat: ev[0].lat, d: ev[0].distance_m });
  ok('التنبيه اتبعت مرة واحدة', sent.length === 1, sent.length);
  ok('التنبيه على أدوار التشغيل والإدارة', sent[0] && sent[0].ids.join(',') === 'u:operations,u:admin,u:executive', sent[0] && sent[0].ids);
  ok('التنبيه فيه كود النقلة والمنطقة', sent[0] && /OP-1/.test(sent[0].n.body) && /مخزن العاشر/.test(sent[0].n.body), sent[0] && sent[0].n.body);
  ok('الأحداث متعلّمة إنها اتبلّغت', db.prepare("SELECT COUNT(*) c FROM geofence_events WHERE operation='OP-1' AND alerted=1").get().c === 2, null);

  // ---------- إعادة المسح ما بتكررش ----------
  const again = await call(['geofence', 'scan'], 'POST', { operation: 'OP-1' }, { username: 'ops1', role: 'operations' });
  ok('إعادة المسح رجعت 200', again.status === 200, again);
  ok('إعادة المسح ما حفظتش حاجة جديدة', again.body && again.body.saved === 0, again.body && again.body.saved);
  ok('لسه حدثين بس في الجدول', db.prepare("SELECT COUNT(*) c FROM geofence_events WHERE operation='OP-1'").get().c === 2, null);
  ok('مفيش تنبيه تاني', sent.length === 1, sent.length);

  // ---------- قراءة الأحداث من الراوت ----------
  const list = await call(['geofence', 'events', 'op-1'], 'GET', null, { username: 'ops1', role: 'operations' });
  ok('قايمة الأحداث من القاعدة', list.status === 200 && list.body.count === 2, list.body && list.body.count);

  // ---------- فين النقطة دي ----------
  const where = await call(['geofence', 'where'], 'GET', null, { username: 'ops1', role: 'operations' }, 'lat=30.0005&lng=31');
  ok('where بترجع المنطقة', where.status === 200 && where.body.zone && where.body.zone.code === 'WH1', where.body && where.body.zone);
  const whereOut = await call(['geofence', 'where'], 'GET', null, { username: 'ops1', role: 'operations' }, 'lat=29&lng=30');
  ok('نقطة بره = null', whereOut.status === 200 && whereOut.body.zone === null, whereOut.body);

  // ---------- منطقة تانية ونقلة تانية ----------
  await call(['geofence', 'zones'], 'POST', { code: 'PT2', name_ar: 'ميناء', lat: 31.2, lng: 29.9, radius_m: 500, kind: 'port' }, { username: 'exec', role: 'executive' });
  const p2 = (m, ts) => db.prepare('INSERT INTO track_points (operation, lat, lng, ts) VALUES (?,?,?,?)').run('OP-2', 31.2 + m / mPerDegLat, 29.9, ts);
  p2(900, 2000); p2(100, 2100);
  const scan2 = await call(['geofence', 'scan'], 'POST', { operation: 'OP-2' }, { username: 'ops1', role: 'operations' });
  ok('نقلة تانية: دخول واحد بس', scan2.body && scan2.body.counts.entry === 1 && scan2.body.counts.exit === 0, scan2.body && scan2.body.counts);
  ok('الحدث على المنطقة التانية', db.prepare("SELECT COUNT(*) c FROM geofence_events WHERE operation='OP-2' AND zone='PT2'").get().c === 1, null);
  ok('التنبيه التاني اتبعت', sent.length === 2, sent.length);

  if (fails.length) console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n'));
  console.log('GEOFENCE (قاعدة حقيقية) — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
  try { if (madeDbStub) fs.unlinkSync(dbPath); } catch (e) { /* noop */ }
  try { if (madeNotifyStub) fs.unlinkSync(notifyPath); } catch (e) { /* noop */ }
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('CRASH ' + (e && e.stack || e)); process.exit(1); });
