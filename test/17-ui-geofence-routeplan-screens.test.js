'use strict';
// test/17-ui-geofence-routeplan-screens.test.js — GEOFENCE + UJ-NEW-20 SCREENS (٣٠ ديسمبر ٢٠٢٦)
// الشاشتين كانوا على السيرفر بس (geofence.js · routeplan.js) ومفيش شاشة.
// التيست: (١) الشاشتين موجودين ومربوطين وكل نص عربي له مفتاح وترجمة.
// (٢) الراوتات على قاعدة حقيقية: منطقة بنصف قطر، وكشف دخول/خروج من نقاط التتبع، والمسار المخطط مقابل الفعلي.
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const ENJS = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const AR = Object.values(CAT.entries).map((v) => v.ar);

for (const [fn, pre] of [['pageGeofence', 'geofence'], ['pageRoutePlan', 'routeplan']]) {
  const i = SRC.indexOf('async function ' + fn + '(');
  const body = i > 0 ? SRC.slice(i, SRC.indexOf('\n}\n', i) + 2) : '';
  ok('دالة الشاشة موجودة: ' + fn, !!body);
  ok('الشاشة بتقرا من راوتها (' + pre + ')', body.indexOf("api('" + pre) >= 0);
  const LITS = (body.match(/'[^'\n]*'/g) || []).map((x) => x.slice(1, -1)).filter((x) => /[\u0600-\u06FF]/.test(x));
  ok('كل نص عربي له مفتاح (' + pre + ')', LITS.filter((x) => AR.indexOf(x) === -1).length === 0, LITS.filter((x) => AR.indexOf(x) === -1));
  ok('كل نص عربي له ترجمة (' + pre + ')', LITS.filter((x) => ENJS.indexOf('"' + x + '"') === -1).length === 0, LITS.filter((x) => ENJS.indexOf('"' + x + '"') === -1));
  ok('مفيش نداء كتابة على حسابات (' + pre + ')', !/api\('(ledger|invoices|payments)/.test(body));
}
ok('إضافة المنطقة من الشاشة بتحترم can_edit', /r\.can_edit \?/.test(SRC));
ok('التابين في القايمة', /NAV\.push\(\['geofence', 'مناطق التنبيه'\], \['routeplan', 'المسار المخطط والفعلي'\]\)/.test(SRC));
ok('التابين في مجموعة التشغيل', /'vip', 'geofence', 'routeplan', 'route-index'/.test(SRC));
ok('الراوتر بيرسم الاتنين', /k === 'geofence'\) await pageGeofence\(main\)/.test(SRC) && /k === 'routeplan'\) await pageRoutePlan\(main\)/.test(SRC));
ok('صلاحية المناطق = نفس السيرفر', /k === 'geofence' \? \['admin', 'executive', 'ops_mgr', 'operations', 'followup', 'data'\]\.includes\(m\.user\.role\)/.test(SRC));
ok('صلاحية المسار = نفس السيرفر', /k === 'routeplan' \? \['admin', 'executive', 'ops_mgr', 'operations', 'followup', 'data', 'sales', 'driver'\]\.includes\(m\.user\.role\)/.test(SRC));

// ---------- الراوتات على قاعدة حقيقية ----------
const mem = new DatabaseSync(':memory:');
let AUDITS = [];
const stub = (m, ex) => { const p = require.resolve(path.join(ROOT, m)); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
stub('db', { db: mem, audit: (u, a, e, c, d) => AUDITS.push({ u, a, e, c, d }), tx: (f) => f(), noTest: () => '', getSettings: () => ({}), setSetting: () => {}, DATA_DIR: '/tmp' });
const GF = require('../geofence'), RP = require('../routeplan');
let SENT = []; const last = () => SENT[SENT.length - 1];
const R = (o) => Object.assign({ req: { url: '/' }, res: {}, method: 'GET', u: { role: 'operations', username: 'ops1' }, send: (res, code, body) => { SENT.push({ code, body }); return true; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { kind: 'bad' }), forbid: (m) => Object.assign(new Error(m), { kind: 'forbid' }), nf: (m) => Object.assign(new Error(m), { kind: 'nf' }) }, o || {});
(async () => {
  // ---- المناطق ----
  const z = await GF.route(R({ p: ['geofence', 'zones'], method: 'POST', u: { role: 'ops_mgr', username: 'm1' }, readBody: async () => ({ code: 'Z1', name_ar: 'مخزن القاهرة', lat: 30.05, lng: 31.25, radius_m: 200, kind: 'WAREHOUSE' }) }));
  ok('إضافة منطقة للمخوّل', last().body.ok === true && last().body.code === 'Z1', last().body);
  ok('إضافة المنطقة بتتسجل في التدقيق', AUDITS.some((a) => a.a === 'geofence_zone_save'), AUDITS.map((a) => a.a));
  let e = null; try { await GF.route(R({ p: ['geofence', 'zones'], method: 'POST', u: { role: 'operations', username: 'o1' }, readBody: async () => ({ lat: 30, lng: 31 }) })); } catch (x) { e = x; }
  ok('التشغيل مش مسموح له يضيف منطقة', e && e.kind === 'forbid', e && e.message);
  e = null; try { await GF.route(R({ p: ['geofence', 'zones'], method: 'POST', u: { role: 'admin', username: 'a1' }, readBody: async () => ({ lat: 999, lng: 31 }) })); } catch (x) { e = x; }
  ok('إحداثيات غلط = bad', e && e.kind === 'bad', e && e.message);
  const zl = await GF.route(R({ p: ['geofence', 'zones'], method: 'GET' }));
  ok('قايمة المناطق بترجع can_edit والأنواع', last().body.can_edit === false && last().body.zones.length === 1 && last().body.kinds.length > 0, { can_edit: last().body.can_edit, n: last().body.zones.length });

  // ---- كشف الدخول/الخروج ----
  mem.exec('CREATE TABLE track_points (operation TEXT, lat REAL, lng REAL, ts INTEGER)');
  const near = (t) => mem.prepare('INSERT INTO track_points VALUES (?,?,?,?)').run('OP-1', 30.0501, 31.2501, t);
  const far = (t) => mem.prepare('INSERT INTO track_points VALUES (?,?,?,?)').run('OP-1', 31.0, 32.0, t);
  far(1000); near(2000); near(3000); far(4000);
  const sc = await GF.route(R({ p: ['geofence', 'scan'], method: 'POST', readBody: async () => ({ operation: 'OP-1' }) }));
  const kinds = (last().body.events || []).map((x) => x.kind);
  ok('الفحص بيكشف دخول وخروج للمنطقة', kinds.indexOf('ENTRY') >= 0 && kinds.indexOf('EXIT') >= 0, kinds);
  ok('الأحداث بتتسجل مرة واحدة (saved)', last().body.saved >= 2, last().body.saved);
  const sc2 = await GF.route(R({ p: ['geofence', 'scan'], method: 'POST', readBody: async () => ({ operation: 'OP-1' }) }));
  ok('إعادة الفحص مش بتكرر الأحداث المسجلة', last().body.saved === 0, last().body.saved);
  const ev = await GF.route(R({ p: ['geofence', 'events', 'op-1'], method: 'GET' }));
  ok('سجل الأحداث بيرجعهم', last().body.count >= 2, last().body.count);
  const wh = await GF.route(R({ p: ['geofence', 'where'], method: 'GET', req: { url: '/?lat=30.05&lng=31.25' } }));
  ok('«فين النقطة دي» بيرجّع المنطقة', last().body.zone && last().body.zone.code === 'Z1', last().body.zone);
  e = null; try { await GF.route(R({ p: ['geofence', 'scan'], method: 'POST', readBody: async () => ({}) })); } catch (x) { e = x; }
  ok('فحص من غير كود نقلة = bad', e && e.kind === 'bad', e && e.message);
  e = null; try { await GF.route(R({ p: ['geofence', 'zones'], method: 'GET', u: { role: 'driver', username: 'd1' } })); } catch (x) { e = x; }
  ok('السواق ممنوع من المناطق', e && e.kind === 'forbid', e && e.message);

  // ---- المسار المخطط والفعلي ----
  mem.exec('CREATE TABLE places (code TEXT PRIMARY KEY, name TEXT, name_en TEXT, lat REAL, lng REAL)');
  mem.exec("INSERT INTO places VALUES ('P-A','القاهرة','Cairo',30.0,31.2),('P-B','أسيوط','Asyut',27.18,31.18)");
  mem.exec('CREATE TABLE operations (code TEXT PRIMARY KEY, from_place_id TEXT, to_place_id TEXT, stops TEXT, driver TEXT, truck TEXT, status TEXT, distance_km REAL)');
  mem.exec("INSERT INTO operations VALUES ('OP-1','P-A','P-B','[]',NULL,NULL,'قيد التنفيذ',400)");
  mem.exec('DELETE FROM track_points');
  mem.prepare('INSERT INTO track_points VALUES (?,?,?,?)').run('OP-1', 30.0, 31.2, 1000);
  mem.prepare('INSERT INTO track_points VALUES (?,?,?,?)').run('OP-1', 27.18, 31.18, 9000);
  const rp = await RP.route(R({ p: ['routeplan', 'op-1'], method: 'GET' }));
  const c = last().body.compare || {};
  ok('المسار بيرجّع النقاط المخططة', (last().body.planned || []).length === 2, (last().body.planned || []).length);
  ok('المقارنة بترجّع الكيلومترات والفرق والالتزام', c.planned_km > 0 && c.actual_km >= 0 && c.coverage_pct === 100, { planned: c.planned_km, actual: c.actual_km, cov: c.coverage_pct });
  ok('الوقفات عدّت (HIT) والحكم على الخطة', c.verdict === 'ON_PLAN' && (c.waypoints || []).every((w) => w.state === 'HIT'), { verdict: c.verdict, wps: (c.waypoints || []).map((w) => w.state) });
  const wp = await RP.route(R({ p: ['routeplan', 'op-1', 'waypoints'], method: 'GET' }));
  ok('راوت الوقفات بيرجّعها', last().body.count === 2, last().body.count);
  e = null; try { await RP.route(R({ p: ['routeplan', 'OP-404'], method: 'GET' })); } catch (x) { e = x; }
  ok('نقلة مش موجودة = nf', e && e.kind === 'nf', e && e.message);
  mem.exec("UPDATE operations SET driver='DR-1' WHERE code='OP-1'");
  e = null; try { await RP.route(R({ p: ['routeplan', 'OP-1'], method: 'GET', u: { role: 'driver', driver: 'DR-9' } })); } catch (x) { e = x; }
  ok('السواق ممنوع يفتح نقلة مش بتاعته', e && e.kind === 'forbid', e && e.message);
  const okd = await RP.route(R({ p: ['routeplan', 'OP-1'], method: 'GET', u: { role: 'driver', driver: 'DR-1' } }));
  ok('السواق بيفتح نقلته', last().body.operation === 'OP-1', last().body.operation);

  console.log('\n17-ui-geofence-routeplan-screens: ' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { for (const f of fails) console.log('x ' + f); process.exit(1); }
})();
