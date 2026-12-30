'use strict';
// test/18-ui-offlinemaps-screen.test.js — UJ-NEW-23 SCREEN (٣٠ ديسمبر ٢٠٢٦)
// شاشة «حزم الخرائط أوفلاين»: فحص حزمة النقلة قبل التحرك (نقاط · إطار · بلاطات · حجم · إصدار).
// التيست: (١) الشاشة موجودة ومربوطة وكل نص عربي له مفتاح وترجمة.
// (٢) الراوت على قاعدة حقيقية: الحزمة بتتحسب من خطة النقلة، ونقص مفتاح البلاطات بيرفض صريح، والسواق بيشوف نقلته بس.
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const CAT = JSON.parse(fs.readFileSync(path.join(ROOT, 'i18n', 'catalog.json'), 'utf8'));
const ENJS = fs.readFileSync(path.join(ROOT, 'public', 'i18n-en.js'), 'utf8');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const AR = Object.values(CAT.entries).map((v) => v.ar);
const i = SRC.indexOf('async function pageOfflineMaps(');
const FN = i > 0 ? SRC.slice(i, SRC.indexOf('\n}\n', i) + 2) : '';
ok('دالة الشاشة موجودة', !!FN);
ok('الشاشة بتقرا حزمة النقلة', /api\('offlinemaps\/' \+ encodeURIComponent\(code\)\)/.test(FN));
ok('الشاشة بتعرض البلاطات', /'\/tiles'/.test(FN));
ok('نقص مفتاح البلاطات بيظهر كخطأ', /tile_error/.test(FN));
ok('النقاط من غير إحداثيات بتظهر', /missing_coords/.test(FN));
const LITS = (FN.match(/'[^'\n]*'/g) || []).map((x) => x.slice(1, -1)).filter((x) => /[\u0600-\u06FF]/.test(x));
ok('كل نص عربي له مفتاح', LITS.filter((x) => AR.indexOf(x) === -1).length === 0, LITS.filter((x) => AR.indexOf(x) === -1));
ok('كل نص عربي له ترجمة', LITS.filter((x) => ENJS.indexOf('"' + x + '"') === -1).length === 0, LITS.filter((x) => ENJS.indexOf('"' + x + '"') === -1));
ok('مفيش نداء كتابة على حسابات', !/api\('(ledger|invoices|payments)/.test(FN));
ok('التاب في القايمة', /NAV\.push\(\['offlinemaps', 'حزم الخرائط أوفلاين'\]\)/.test(SRC));
ok('التاب في مجموعة التشغيل', /'routeplan', 'offlinemaps', 'route-index'/.test(SRC));
ok('الراوتر بيرسمها', /k === 'offlinemaps'\) await pageOfflineMaps\(main\)/.test(SRC));
ok('الصلاحية = نفس السيرفر', /k === 'offlinemaps' \? \['admin', 'executive', 'ops_mgr', 'operations', 'followup', 'data', 'driver'\]\.includes\(m\.user\.role\)/.test(SRC));

const mem = new DatabaseSync(':memory:');
const stub = (m, ex) => { const p = require.resolve(path.join(ROOT, m)); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };
let SETTINGS = {};
stub('db', { db: mem, audit: () => {}, tx: (f) => f(), noTest: () => '', getSettings: () => SETTINGS, setSetting: () => {}, DATA_DIR: '/tmp' });
const OM = require('../offlinemaps');
let SENT = []; const last = () => SENT[SENT.length - 1];
const R = (o) => Object.assign({ req: { url: '/' }, res: {}, method: 'GET', u: { role: 'operations', username: 'ops1' }, send: (res, code, body) => { SENT.push({ code, body }); return true; }, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { kind: 'bad' }), forbid: (m) => Object.assign(new Error(m), { kind: 'forbid' }), nf: (m) => Object.assign(new Error(m), { kind: 'nf' }) }, o || {});
(async () => {
  mem.exec('CREATE TABLE places (code TEXT PRIMARY KEY, name TEXT, name_en TEXT, lat REAL, lng REAL, addr_desc TEXT)');
  mem.exec("INSERT INTO places VALUES ('P-A','القاهرة','Cairo',30.0,31.2,''),('P-B','أسيوط','Asyut',27.18,31.18,'')");
  mem.exec('CREATE TABLE operations (code TEXT PRIMARY KEY, from_place_id TEXT, to_place_id TEXT, stops TEXT, driver TEXT, truck TEXT, status TEXT, distance_km REAL)');
  mem.exec("INSERT INTO operations VALUES ('OP-1','P-A','P-B','[]','DR-1',NULL,'قيد التنفيذ',400)");

  let e = null; SETTINGS = { tile_url: 'ftp://bad/{z}/{x}/{y}.png' };
  try { await OM.route(R({ p: ['offlinemaps', 'OP-1'], method: 'GET' })); } catch (x) { e = x; }
  ok('رابط بلاطات غلط = رفض صريح', e && e.kind === 'bad' && /بلاط|tile/i.test(e.message), e && e.message);

  SETTINGS = { tile_url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', tile_max_zoom: 19 };
  const pk = await OM.route(R({ p: ['offlinemaps', 'op-1'], method: 'GET' }));
  ok('الحزمة بتتحسب من خطة النقلة (نقطتين)', (last().body.waypoints || []).length === 2, (last().body.waypoints || []).length);
  ok('الحزمة فيها إطار وبلاطات وإصدار', !!last().body.bbox && !!last().body.plan && !!last().body.version, { bbox: last().body.bbox, plan: last().body.plan, v: last().body.version });
  ok('الحزمة بتتحسب جاهزة لما البلاطات موجودة', last().body.offline_ready === true, last().body.offline_ready);
  const tl = await OM.route(R({ p: ['offlinemaps', 'OP-1', 'tiles'], method: 'GET' }));
  ok('راوت البلاطات بيرجّع المصدر والخطة', !!(last().body.tile || {}).url && !!last().body.plan, last().body.tile);
  e = null; try { await OM.route(R({ p: ['offlinemaps', 'OP-404'], method: 'GET' })); } catch (x) { e = x; }
  ok('نقلة مش موجودة = nf', e && e.kind === 'nf', e && e.message);
  e = null; try { await OM.route(R({ p: ['offlinemaps', 'manifest'], method: 'GET' })); } catch (x) { e = x; }
  ok('من غير كود نقلة = bad', e && e.kind === 'bad', e && e.message);
  e = null; try { await OM.route(R({ p: ['offlinemaps', 'OP-1'], method: 'GET', u: { role: 'driver', driver: 'DR-9' } })); } catch (x) { e = x; }
  ok('السواق ممنوع ياخد حزمة نقلة مش بتاعته', e && e.kind === 'forbid', e && e.message);
  await OM.route(R({ p: ['offlinemaps', 'OP-1'], method: 'GET', u: { role: 'driver', driver: 'DR-1' } }));
  ok('السواق بياخد حزمة نقلته', last().body.operation === 'OP-1', last().body.operation);
  e = null; try { await OM.route(R({ p: ['offlinemaps', 'OP-1'], method: 'GET', u: { role: 'accountant', username: 'a1' } })); } catch (x) { e = x; }
  ok('المحاسب ممنوع من حزم الخرائط', e && e.kind === 'forbid', e && e.message);

  console.log('\n18-ui-offlinemaps-screen: ' + pass + ' passed, ' + fails.length + ' failed');
  if (fails.length) { for (const f of fails) console.log('x ' + f); process.exit(1); }
})();
