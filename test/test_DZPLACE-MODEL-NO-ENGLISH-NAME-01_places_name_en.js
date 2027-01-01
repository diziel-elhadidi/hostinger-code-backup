'use strict';
// ============================================================================
// DZPLACE-MODEL-NO-ENGLISH-NAME-01 — الأماكن كانت عربي بس.
//
//   السيرفر مكانش بيرجّع أي اسم إنجليزي للمكان: جدول `places` مكنش فيه عمود،
//   و`geo_places` كان فيه `name_en` ومش بيتبعت في /api/geo.
//
//   اللي بيثبته التيست (سلوكي، على سيرفر حقيقي وقاعدة فاضية):
//     ١) `places` بقى فيه `name_en` nullable — القيمة العربي `name` مابتتغيّرش.
//     ٢) التلات endpoints اللي بتقرا `SELECT *` (/api/places · /api/places/:code · /api/places/hub)
//        بيرجّعوا `name` + `name_en` من غير أي تعديل فيهم.
//     ٣) المكان اللي مالوش اسم إنجليزي بيرجع `name_en` فاضي — مفيش اختراع.
//     ٤) /api/search (list.js) بيرجّع name_ar + name_en.
//     ٥) /api/geo/search بيرجّع name_en من geo_places (وكان موجود ومش بيتبعت).
//   node test/test_DZPLACE-MODEL-NO-ENGLISH-NAME-01_places_name_en.js
// ============================================================================
const path = require('path');
const ROOT = path.join(__dirname, '..');
const drill = require('./_drill');
const DIR = drill.mk('placeen');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); } };

const D = require(path.join(ROOT, 'db.js'));
const { server } = require(path.join(ROOT, 'server.js'));
server.listen = (p, h, cb) => { setImmediate(cb); return server; };
const call = require('./_inproc')(server);
const PW = 'Abc12345';

(async () => {
  const { salt, hash } = D.hashPw(PW);
  D.db.prepare('INSERT INTO users(username,role,active,name,salt,hash,phone_verified) VALUES(?,?,1,?,?,?,1)').run('qaplaceen', 'admin', 'QA Places EN', salt, hash);
  const lg = await call('POST', '/api/login', { body: { username: 'qaplaceen', password: PW } });
  const sc = lg.headers && (lg.headers['Set-Cookie'] || lg.headers['set-cookie']);
  const ck = (Array.isArray(sc) ? sc : [sc]).map((x) => String(x).split(';')[0]).join('; ');
  ok('دخلت كأدمن', lg.status === 200, lg.status);

  // ١) العمود موجود ونوعه nullable
  const cols = D.db.prepare('PRAGMA table_info(places)').all().map((c) => c.name);
  ok('جدول places فيه عمود name_en', cols.includes('name_en'), cols.join(','));
  const colInfo = D.db.prepare('PRAGMA table_info(places)').all().find((c) => c.name === 'name_en');
  ok('العمود nullable (notnull=0)', colInfo && Number(colInfo.notnull) === 0, colInfo);

  // ٢) بيانات: مكان بالاسمين + مكان عربي بس + مقر
  const AR1 = 'مستودع العاشر', EN1 = 'Tenth of Ramadan Warehouse';
  const AR2 = 'مخزن بدون ترجمة';
  D.db.prepare('INSERT INTO places(code,name,name_en,kind,site_type,active) VALUES(?,?,?,?,?,1)').run('PL-EN-1', AR1, EN1, 'تحميل', 'موقع تحميل/تنزيل');
  D.db.prepare('INSERT INTO places(code,name,kind,site_type,active) VALUES(?,?,?,?,1)').run('PL-EN-2', AR2, 'تنزيل', 'موقع تحميل/تنزيل');
  D.db.prepare('INSERT INTO places(code,name,name_en,kind,site_type,active) VALUES(?,?,?,?,?,1)').run('PL-EN-HUB', 'المقر الرئيسي للفحص', 'QA Head Office', 'تحميل وتنزيل', 'مقر رئيسي');

  // ٣) /api/places — SELECT * بلا تعديل
  const list = await call('GET', '/api/places', { cookie: ck });
  const lj = JSON.parse(list.body);
  const r1 = (lj.rows || []).find((r) => r.code === 'PL-EN-1');
  const r2 = (lj.rows || []).find((r) => r.code === 'PL-EN-2');
  ok('/api/places بيرجّع name_en', r1 && r1.name_en === EN1, r1 && r1.name_en);
  ok('/api/places سايب name عربي زي ما هو', r1 && r1.name === AR1, r1 && r1.name);
  ok('/api/places: مكان من غير ترجمة name_en فاضي (مفيش اختراع)', r2 && (r2.name_en == null || r2.name_en === ''), r2 && r2.name_en);
  ok('/api/places: الاسم العربي للمكان من غير ترجمة زي ما هو', r2 && r2.name === AR2, r2 && r2.name);

  // ٤) /api/places/:code
  const one = await call('GET', '/api/places/PL-EN-1', { cookie: ck });
  const oj = JSON.parse(one.body);
  ok('/api/places/:code بيرجّع الاتنين', oj.name === AR1 && oj.name_en === EN1, { name: oj.name, name_en: oj.name_en });

  // ٥) /api/places/hub
  const hub = await call('GET', '/api/places/hub/PL-EN-HUB', { cookie: ck });
  const hj = JSON.parse(hub.body);
  const hp = hj.place || {};
  ok('/api/places/hub/CODE بيرجّع الاتنين', hp.name === 'المقر الرئيسي للفحص' && hp.name_en === 'QA Head Office', { name: hp.name, name_en: hp.name_en });
  // قايمة المقر/الفروع بتبني الصفوف بإيدها (مش SELECT *) — لازم name_en فيها كمان
  const hubl = await call('GET', '/api/places/hub', { cookie: ck });
  const hlj = JSON.parse(hubl.body);
  const hrow = (hlj.rows || []).find((r) => r.code === 'PL-EN-HUB');
  ok('/api/places/hub (القايمة) بيرجّع name_en', hrow && hrow.name_en === 'QA Head Office', hrow);
  ok('/api/places/hub (القايمة) سايب name عربي زي ما هو', hrow && hrow.name === 'المقر الرئيسي للفحص', hrow && hrow.name);

  // ٦) /api/search (list.js)
  const se = await call('GET', '/api/search?q=' + encodeURIComponent(AR1), { cookie: ck });
  const sj = JSON.parse(se.body);
  const g = (sj.groups || []).find((x) => x.entity === 'places');
  const row = g && (g.rows || []).find((x) => x.code === 'PL-EN-1');
  ok('/api/search بيرجّع صف المكان', !!row, g && g.rows && g.rows.length);
  ok('/api/search بيرجّع name_ar و name_en', row && row.name_ar === AR1 && row.name_en === EN1, row);

  // ٧) /api/geo/search — name_en كان في الجدول ومش بيتبعت
  D.db.prepare('INSERT INTO geo_places(name_ar,name_en,kind,lat,lng,region) VALUES(?,?,?,?,?,?)').run('مدينة الفحص', 'Qa Test Town', 'مدينة', 30.1, 31.2, 'القاهرة');
  const gs = await call('GET', '/api/geo/search?q=' + encodeURIComponent('Qa Test Town'), { cookie: ck });
  const gj = JSON.parse(gs.body);
  const hit = Array.isArray(gj) ? gj.find((x) => x && x.name_en === 'Qa Test Town') : null;
  ok('/api/geo/search بيلاقي بالاسم الإنجليزي', !!hit, gj && gj.length);
  ok('/api/geo/search بيرجّع name_ar و name_en', hit && hit.name_ar === 'مدينة الفحص' && hit.name_en === 'Qa Test Town', hit);

  console.log('\nDZPLACE-MODEL-NO-ENGLISH-NAME-01: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('ERR', e && e.stack || e); process.exit(1); });
