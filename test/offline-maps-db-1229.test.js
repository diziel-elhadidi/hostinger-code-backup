'use strict';
// test/offline-maps-db-1229.test.js — UJ-NEW-23 على قاعدة حقيقية عبر الراوت (٣٠ ديسمبر ٢٠٢٦)
// اللي بيتقاس: الحزمة بتتبني من operations وplaces · البلاطات من إعدادات الخريطة · البصمة ثابتة وبتتغير
// لما المسار يتغير · السواق يشوف نقلته بس · صفر كتابة على أي جدول.
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(':memory:');
const dbPath = path.join(__dirname, '..', 'db.js');
const madeStub = !fs.existsSync(dbPath);
if (madeStub) fs.writeFileSync(dbPath, 'module.exports = {};\n');
let SETTINGS = { tile_url: 'https://tiles.example.com/{z}/{x}/{y}.png', tile_attribution: '© Example Maps', tile_max_zoom: 18 };
const stub = {
  db, now: () => new Date().toISOString(), tx: (fn) => fn(), audit: () => {}, noTest: () => '',
  getSettings: () => SETTINGS, setSetting: () => {}, bump: () => {},
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub, children: [], paths: [] };
const O = require('../offlinemaps');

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
  try { const handled = await O.route(ctx); return { handled, ...out }; }
  catch (e) { return { handled: true, threw: true, status: e.status, message: e.message }; }
}
const counts = () => ({ ops: db.prepare('SELECT COUNT(*) c FROM operations').get().c, places: db.prepare('SELECT COUNT(*) c FROM places').get().c });

(async () => {
  db.exec('CREATE TABLE operations (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, driver TEXT, truck TEXT, status TEXT, from_place_id TEXT, to_place_id TEXT, stops TEXT)');
  db.exec('CREATE TABLE places (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, name_en TEXT, lat REAL, lng REAL, addr_desc TEXT)');
  const pl = db.prepare('INSERT INTO places (code, name, name_en, lat, lng, addr_desc) VALUES (?,?,?,?,?,?)');
  pl.run('CAI', 'مخزن القاهرة', 'Cairo warehouse', 30.0, 31.0, 'طريق العاشر');
  pl.run('SUEZ', 'سوق السويس', 'Suez market', 30.03, 31.01, '');
  pl.run('ALX', 'ميناء الإسكندرية', 'Alex port', 30.06, 31.02, '');
  pl.run('NOCRD', 'مكان من غير إحداثيات', 'No coords place', null, null, '');
  db.prepare('INSERT INTO operations (code, driver, truck, status, from_place_id, to_place_id, stops) VALUES (?,?,?,?,?,?,?)')
    .run('OP-1', 'D-7', 'TR-9', 'moving', 'cai', 'alx', '["Suez"]');
  db.prepare('INSERT INTO operations (code, from_place_id, to_place_id) VALUES (?,?,?)').run('OP-2', 'CAI', 'NOCRD');
  const before = counts();

  // ---------- الحزمة ----------
  const pack = await call(['offlinemaps', 'OP-1'], 'GET');
  ok('الراوت رجع 200', pack.status === 200, pack);
  ok('٣ نقاط في الحزمة', pack.body && pack.body.waypoints.length === 3, pack.body && pack.body.waypoints.length);
  ok('الترتيب تحميل · وقفة · تنزيل', pack.body && pack.body.waypoints.map((w) => w.kind).join(',') === 'FROM,STOP,TO', pack.body && pack.body.waypoints.map((w) => w.kind));
  ok('الأسماء والعناوين من places', pack.body && pack.body.waypoints[0].name === 'مخزن القاهرة' && pack.body.waypoints[0].addr === 'طريق العاشر', pack.body && pack.body.waypoints[0]);
  ok('مربع التغطية موجود', pack.body && pack.body.bbox && pack.body.bbox.max_lat > pack.body.bbox.min_lat, pack.body && pack.body.bbox);
  ok('مزود الخريطة من الإعدادات', pack.body && pack.body.tile.url === SETTINGS.tile_url && pack.body.tile.attribution === SETTINGS.tile_attribution, pack.body && pack.body.tile);
  ok('خطة البلاطات فيها بلاطات', pack.body && pack.body.plan && pack.body.plan.count > 0, pack.body && pack.body.plan && pack.body.plan.count);
  ok('الحزمة جاهزة أوفلاين', pack.body && pack.body.offline_ready === true, pack.body && pack.body.offline_ready);
  ok('البصمة ١٦ حرف', pack.body && /^[0-9a-f]{16}$/.test(pack.body.version), pack.body && pack.body.version);
  ok('السواق والشاحنة في الحزمة', pack.body && pack.body.driver === 'D-7' && pack.body.truck === 'TR-9', pack.body && { d: pack.body.driver, t: pack.body.truck });

  // ---------- البصمة ثابتة وبتتغير ----------
  const pack2 = await call(['offlinemaps', 'OP-1'], 'GET');
  ok('نفس الحزمة = نفس البصمة', pack2.body.version === pack.body.version, [pack.body.version, pack2.body.version]);
  db.prepare('UPDATE places SET lat=30.09 WHERE code=?').run('ALX');
  const pack3 = await call(['offlinemaps', 'OP-1'], 'GET');
  ok('مكان اتحرك = البصمة اتغيرت', pack3.body.version !== pack.body.version, [pack.body.version, pack3.body.version]);
  db.prepare('UPDATE places SET lat=30.06 WHERE code=?').run('ALX');

  // ---------- البلاطات لوحدها ----------
  const tiles = await call(['offlinemaps', 'OP-1', 'tiles'], 'GET');
  ok('راوت البلاطات رجع 200', tiles.status === 200, tiles);
  ok('فيه قايمة بلاطات z/x/y', tiles.body && tiles.body.plan.tiles.length === tiles.body.plan.count && tiles.body.plan.tiles[0].z >= 10, tiles.body && tiles.body.plan.tiles[0]);
  ok('قالب الرابط فيه {z}/{x}/{y}', tiles.body && /\{z\}\/\{x\}\/\{y\}/.test(tiles.body.tile.url), tiles.body && tiles.body.tile.url);

  // ---------- مستويات التكبير ----------
  const zoom = await call(['offlinemaps', 'OP-1'], 'GET', null, 'min_zoom=9&max_zoom=12');
  ok('مستويات التكبير من الطلب', zoom.body && zoom.body.plan.min_zoom === 9 && zoom.body.plan.max_zoom === 12, zoom.body && [zoom.body.plan.min_zoom, zoom.body.plan.max_zoom]);
  const badZoom = await call(['offlinemaps', 'OP-1'], 'GET', null, 'min_zoom=15&max_zoom=10');
  ok('تكبير مقلوب = 400', badZoom.threw && badZoom.status === 400, badZoom);
  const capped = await call(['offlinemaps', 'OP-1'], 'GET', null, 'cap=5');
  ok('السقف بيقصّ ويقول', capped.body && capped.body.plan.capped === true && capped.body.plan.count <= 5, capped.body && { capped: capped.body.plan.capped, n: capped.body.plan.count });

  // ---------- مكان من غير إحداثيات ----------
  const partial = await call(['offlinemaps', 'OP-2'], 'GET');
  ok('مكان من غير إحداثيات بيتقال', partial.status === 200 && partial.body.missing_coords.join(',') === 'NOCRD', partial.body && partial.body.missing_coords);
  ok('لسه فيه بلاطات من الباقي', partial.body && partial.body.plan.count > 0, partial.body && partial.body.plan.count);

  // ---------- مزود الخرائط: ناقص أو مسموم = رفض ----------
  const keep = SETTINGS;
  SETTINGS = { tile_attribution: '© X' };
  const noProvider = await call(['offlinemaps', 'OP-1'], 'GET');
  ok('من غير tile_url: بياخد الافتراضي بتاع النظام (OSM) و200', noProvider.status === 200 && /openstreetmap/.test(noProvider.body.tile.url) && noProvider.body.tile.source === 'system_default', noProvider.body && noProvider.body.tile);
  SETTINGS = { tile_url: 'javascript:alert(1)//{z}/{x}/{y}' };
  const jsUrl = await call(['offlinemaps', 'OP-1'], 'GET');
  ok('javascript: مرفوض على الراوت', jsUrl.threw && jsUrl.status === 400, jsUrl.message);
  SETTINGS = { tile_url: 'data:text/html,{z}{x}{y}' };
  const dataUrl = await call(['offlinemaps', 'OP-1'], 'GET');
  ok('data: مرفوض على الراوت', dataUrl.threw && dataUrl.status === 400, dataUrl.message);
  SETTINGS = keep;

  // ---------- صلاحيات وأخطاء ----------
  const missing = await call(['offlinemaps', 'OP-NONE'], 'GET');
  ok('نقلة مش موجودة = 404', missing.threw && missing.status === 404, missing);
  const driverOther = await call(['offlinemaps', 'OP-1'], 'GET', { username: 'd9', role: 'driver', driver: 'D-9' });
  ok('السواق ممنوع على نقلة غيره', driverOther.threw && driverOther.status === 403, driverOther);
  const driverMine = await call(['offlinemaps', 'OP-1'], 'GET', { username: 'd7', role: 'driver', driver: 'D-7' });
  ok('السواق يشوف حزمة نقلته', driverMine.status === 200 && driverMine.body.offline_ready === true, driverMine.status);
  const client = await call(['offlinemaps', 'OP-1'], 'GET', { username: 'c1', role: 'client' });
  ok('العميل ممنوع', client.threw && client.status === 403, client);
  const noCode = await call(['offlinemaps', 'manifest'], 'GET');
  ok('بدون كود نقلة = 400', noCode.threw && noCode.status === 400, noCode);

  // ---------- صفر كتابة ----------
  const after = counts();
  ok('مفيش صف اتكتب أو اتغير في الجداول', JSON.stringify(before) === JSON.stringify(after), { before, after });

  if (fails.length) console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n'));
  console.log('UJ-NEW-23 (قاعدة حقيقية) — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
  try { if (madeStub) fs.unlinkSync(dbPath); } catch (e) { /* noop */ }
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('CRASH ' + (e && e.stack || e)); process.exit(1); });
