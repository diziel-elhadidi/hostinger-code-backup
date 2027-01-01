'use strict';
// ============================================================================
// test/g4-RADAR-CLIENT-SCREEN.test.js — RADAR-CLIENT-SCREEN · RADAR-FOOTER-FOLLOWS-SOURCE
//                                        · RADAR-PLATE-HIDDEN-UNTIL-AGREED
// (قرار محمد ٢٨ ديسمبر: شاشة الرادار للعميل — دوائر المسافة · متاحة الآن · أقرب شاحنة ·
//  آخر تحديث؛ الفوتر يقول مصدر المسافة؛ ولوحة العربية مستخبية لحد «تم الاتفاق».)
// التشغيل: node test/g4-RADAR-CLIENT-SCREEN.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-radar-screen');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PO = require('../portal');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function call(p, method, u, body, query) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const qs = new URLSearchParams(query || {});
  const url = new URL('http://x/api/' + p.join('/') + (qs.toString() ? '?' + qs.toString() : ''));
  const req = { url: url.pathname + url.search, method, headers: {}, socket: {} };
  try {
    const prepare = (e, input) => ({ out: Object.assign({}, input) });
    const handled = await PO.route({ req, res, url, p, method, u, send, prepare, readBody: async () => body || {}, bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { handled, status: res.status, payload: res.payload, error: null };
  } catch (e) { return { handled: true, status: e.status || 400, payload: null, error: e.message }; }
}
const CLIENT = { username: 'client1', role: 'portal', name: 'عميل', party: 'PT-1', id: 95 };

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-1', 'عميل', 'عميل مباشر', 'نشط', t);
  D.db.prepare('INSERT INTO drivers(code,name,status,created_at) VALUES(?,?,?,?)').run('DR-1', 'سواق', 'نشط', t);
  D.db.prepare('INSERT INTO trucks(code,head_plate,status,created_at) VALUES(?,?,?,?)').run('TR-1', '١٢٣ تجريبي', 'في عملية', t);
  try { D.db.prepare('INSERT INTO offers(code,date,client,status,created_at) VALUES(?,?,?,?,?)').run('OF-1', D.now().slice(0, 10), 'PT-1', 'جديد', t); } catch (e) { }
  D.db.prepare('INSERT INTO users(username,name,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run('drv1', 'سواق', 'driver', 'DR-1', 1, t);
  const uid = D.db.prepare("SELECT id FROM users WHERE username='drv1'").get().id;
  try { D.db.prepare('UPDATE drivers SET user_id=? WHERE code=?').run(uid, 'DR-1'); } catch (e) { }
  try { D.db.prepare("INSERT INTO driver_links(truck,driver,status,created_at) VALUES(?,?,?,?)").run('TR-1', 'DR-1', 'active', t); } catch (e) { }
  try { D.db.prepare('INSERT INTO device_locs(user_id,lat,lng,ts) VALUES(?,?,?,?)').run(uid, 30.25, 31.55, new Date().toISOString()); } catch (e) { }
  D.bump();

  console.log('== RADAR-CLIENT-SCREEN: البيانات اللي الشاشة محتاجاها ==');
  let r = await call(['portal', 'trucks', 'nearby'], 'GET', CLIENT, null, { lat: '30.2', lng: '31.5' });
  ok('الرادار بيرد ٢٠٠ جوه طلب مفتوح', r.status === 200 && !!r.payload, JSON.stringify({ status: r.status, error: r.error }));
  const p = r.payload || {};
  ok('«متاحة الآن» موجود كرقم (available_now)', typeof p.available_now === 'number', p.available_now);
  ok('«أقرب شاحنة» متسقة مع النقط (فاضي لما مفيش نقط، مسافة + تحديث لما فيه)', (p.available_now === 0 && p.nearest === null) || (!!p.nearest && typeof p.nearest.distance_km === 'number' && typeof p.nearest.minutes_ago === 'number'), { available_now: p.available_now, nearest: p.nearest });
  ok('آخر تحديث للنقطة موجود (minutes_ago) للدوائر', Array.isArray(p.points) && p.points.every((x) => typeof x.minutes_ago === 'number'), p.points && p.points[0]);

  console.log('== RADAR-FOOTER-FOLLOWS-SOURCE: الفوتر بيقول مصدر المسافة ==');
  ok('الرد فيه distance_source نصّي', typeof p.distance_source === 'string' && p.distance_source.length > 0, p.distance_source);
  ok('والمصدر مطابق للحساب الفعلي (خط مستقيم)', /خط مستقيم/.test(String(p.distance_source || '')), p.distance_source);

  console.log('== RADAR-PLATE-HIDDEN-UNTIL-AGREED ==');
  ok('الرد بيقول اللوحة مستخبية (plate_visible=false)', p.plate_visible === false, p.plate_visible);
  ok('ومفيش أي لوحة أو كود عربية في النقاط', !JSON.stringify(p.points || []).includes('١٢٣') && !/"(plate|code|tons|rating)"/.test(JSON.stringify(p.points || [])), p.points);
  const s1 = await call(['portal', 'shipment', 'OP-1'], 'GET', CLIENT);
  // النقلة مش موجودة أصلاً (مفيش صف) — بنقيس على نقلة حقيقية
  const cols = { code: 'OP-1', status: 'جاري التنفيذ', offer: 'OF-1', driver: 'DR-1', truck: 'TR-1', start_date: D.now().slice(0, 10), c_rate: 1000, qty_plan: 10, c_cur: 'جنيه', s_cur: 'جنيه', created_at: t, approval: 'معتمد' };
  const keys = Object.keys(cols);
  D.db.prepare('INSERT INTO operations(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => cols[k]));
  D.bump();
  let sh = await call(['portal', 'shipment', 'OP-1'], 'GET', CLIENT);
  ok('قبل الاتفاق: رد النقلة مفيهوش لوحة', sh.status === 200 && !Object.prototype.hasOwnProperty.call(sh.payload || {}, 'plate'), JSON.stringify({ status: sh.status, plate: (sh.payload || {}).plate }));
  D.db.prepare("UPDATE offers SET status='تم الاتفاق' WHERE code='OF-1'").run();
  D.bump();
  sh = await call(['portal', 'shipment', 'OP-1'], 'GET', CLIENT);
  ok('بعد «تم الاتفاق»: اللوحة بتظهر للعميل', sh.status === 200 && String((sh.payload || {}).plate || '').length > 0, JSON.stringify({ status: sh.status, plate: (sh.payload || {}).plate }));

  console.log('== RADAR-PLATE-HIDDEN-UNTIL-AGREED: خريطة الطلب كمان ==');
  D.db.prepare("UPDATE offers SET status='جديد' WHERE code='OF-1'").run(); D.bump();
  let ov = await call(['portal', 'order', 'OF-1'], 'GET', CLIENT);
  ok('خريطة الطلب قبل الاتفاق مفيهاش لوحة', ov.status === 200 && !JSON.stringify(ov.payload || {}).includes('١٢٣'), JSON.stringify({ status: ov.status, has: JSON.stringify(ov.payload || {}).includes('١٢٣') }));
  D.db.prepare("UPDATE offers SET status='تم الاتفاق' WHERE code='OF-1'").run(); D.bump();
  ov = await call(['portal', 'order', 'OF-1'], 'GET', CLIENT);
  ok('خريطة الطلب بعد الاتفاق فيها اللوحة', ov.status === 200 && JSON.stringify(ov.payload || {}).includes('١٢٣'), JSON.stringify({ status: ov.status }));

  console.log('== الربط في الكود ==');
  const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  ok('available_now + nearest + distance_source في رد الرادار', /available_now: out\.length/.test(src) && /nearest: _nearest/.test(src) && /distance_source:/.test(src));
  ok('اللوحة مشروطة بـ«تم الاتفاق»', /_agreed/.test(src) && /تم الاتفاق/.test(src));

  // RADAR-CLIENT-SCREEN (قرار محمد ٢٩ ديسمبر ٢٠٢٦): الشاشة كانت مبنية (radar-client.js) ومش متحمّلة في أي صفحة
  // ولا ليها راوت ولا مدخل في القايمة — البند مايتقفلش غير لما تبقى متوصّلة وتتشاف بعينها.
  console.log('== RADAR-CLIENT-SCREEN: الشاشة متحمّلة ومتوصّلة ==');
  const idx = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
  ok('public/index.html بيحمّل /radar-client.js', /<script src="\/radar-client\.js/.test(idx));
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok('راوت #/radar موجود في بوابة العميل', /k === 'radar' && hm\.kind === 'client'/.test(app));
  ok('ومدخل «رادار العربيات» في قايمة العميل', /items\.push\(\['radar', 'رادار العربيات'/.test(app));
  ok('الصفحة بترسم بـ RadarClient.render وبتظبّط الحركة بـ mount', /RadarClient\.render\(/.test(app) && /RadarClient\.mount\(/.test(app));
  ok('وبتقرا من /api/portal/trucks/nearby', /portal\/trucks\/nearby/.test(app));
  const en = fs.readFileSync(path.join(__dirname, '..', 'public', 'i18n-en.js'), 'utf8');
  ok('الشاشة ليها ترجمة إنجليزي (شاشة واحدة بلغة واحدة)', /"رادار العربيات":"Trucks radar"/.test(en));
  const RC = require(path.join(__dirname, '..', 'public', 'radar-client.js'));
  const html = RC.render({ available_now: 0, nearest: null, points: [], distance_source: 'خط مستقيم (تقريبي)' });
  ok('بترسم حالة «مفيش عربيات» من غير بيانات', typeof html === 'string' && html.length > 50 && /rdr/.test(html));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
