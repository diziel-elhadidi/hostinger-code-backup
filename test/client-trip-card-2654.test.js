'use strict';
// ============================================================================
// 2654 CLIENT-TRIP-CARD-METRICS — كارت النقلة الجارية للعميل
//
//   الوزن الإجمالي · المسافة المقطوعة من الإجمالي · خطة المراحل والمرحلة الحالية.
//
//   قواعد: المسافة من **العدّاد** (مقطوعة فعلًا) مش مسافة التسعير · مفيش أي حقل فلوس
//   (لا سعر عربية ولا تأمين ولا تليفون سواق) · الوزن من تذكرة الميزان وإلا من الخطة.
//
// التشغيل: node test/client-trip-card-2654.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-card2654');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PO = require('../portal');
const TR = require('../track');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function call(p, method, u) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
  try { const prepare = (e, input) => ({ out: Object.assign({}, input) });
    await PO.route({ req, res, url: new URL('http://x/api/' + p.join('/')), p, method, u, send, prepare, readBody: async () => ({}), bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { status: res.status, payload: res.payload, error: null };
  } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}
const CL = { id: 501, username: 'card-a', role: 'portal', party: 'PT-CARD' };
const PRICING_KM = 200;

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run('PT-CARD', 'عميل كارت', 'عميل مباشر', 'نشط', 'فرد', t);
  D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run(501, 'card-a', 'portal', 'PT-CARD', 1, t);
  D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,price,distance_km,load_gross_ton,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run('OF-CARD', t.slice(0, 10), 'PT-CARD', 'القاهرة', 'أسيوط', 'تم الاتفاق', 9000, PRICING_KM, 30, t);
  D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,c_cur,approval,distance_km,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run('OP-CARD', 'OF-CARD', 'في الطريق', t.slice(0, 10), 9000, 'جنيه', 'معتمد', PRICING_KM, t);
  D.db.prepare('INSERT INTO weigh_tickets(operation,client,load_weight,unload_weight,weight_diff,state,created_at) VALUES(?,?,?,?,?,?,?)')
    .run('OP-CARD', 'PT-CARD', 30500, null, null, 'مقبول', t);
  // عدّاد: ٥٠ كم مقطوعة من ٢٠٠
  const step = 50 / 111.2, now = Date.now();
  D.db.prepare('INSERT INTO track_points(operation,lat,lng,ts) VALUES(?,?,?,?)').run('OP-CARD', 30.0, 31.0, now - 7200000);
  D.db.prepare('INSERT INTO track_points(operation,lat,lng,ts) VALUES(?,?,?,?)').run('OP-CARD', 30.0 + step, 31.0, now - 600000);
  D.bump();

  const r = await call(['portal', 'shipment', 'OP-CARD'], 'GET', CL);
  ok('رد النقلة ٢٠٠', r.status === 200, JSON.stringify({ s: r.status, e: r.error }));
  const card = r.payload && r.payload.card;
  ok('الكارت موجود في رد العميل', !!card, JSON.stringify(Object.keys(r.payload || {}).slice(0, 24)));

  console.log('== ١) الوزن الإجمالي ==');
  ok('الوزن الإجمالي من تذكرة الميزان (كجم)', !!(card && card.weight && card.weight.total_kg === 30500), JSON.stringify(card && card.weight));
  ok('مصدر الوزن مكتوب', !!(card && card.weight && card.weight.source === 'weigh_ticket'), JSON.stringify(card && card.weight));

  console.log('== ٢) المسافة: المقطوع من الإجمالي (العدّاد) ==');
  const odo = TR.odometerOf('OP-CARD');
  ok('المقطوع في الكارت = العدّاد', !!(card && card.distance && Math.abs(card.distance.done_km - odo.done_km) < 0.01), JSON.stringify({ card: card && card.distance, odo: odo && odo.done_km }));
  ok('الإجمالي = المسافة المتفق عليها', !!(card && card.distance && card.distance.total_km === PRICING_KM), JSON.stringify(card && card.distance));
  ok('النسبة محسوبة', !!(card && card.distance && card.distance.pct === Math.round((odo.done_km / PRICING_KM) * 100)), JSON.stringify(card && card.distance));
  ok('الاسم بيقول إنها مقطوعة فعلاً', !!(card && card.distance && /مقطوعة/.test(String(card.distance.label))), card && card.distance && card.distance.label);
  ok('مسافة التسعير ما اتغيّرتش في قاعدة البيانات', D.db.prepare('SELECT distance_km FROM offers WHERE code=?').get('OF-CARD').distance_km === PRICING_KM, 'offer.distance_km');

  console.log('== ٣) خطة المراحل والمرحلة الحالية ==');
  ok('خطة المراحل موجودة', !!(card && Array.isArray(card.plan) && card.plan.length >= 4), JSON.stringify(card && card.plan && card.plan.length));
  ok('مرحلة حالية واحدة بس', !!(card && card.plan && card.plan.filter((x) => x.current).length === 1), JSON.stringify(card && card.plan && card.plan.filter((x) => x.current)));
  ok('اللي قبلها متعلم عليها خلصت', !!(card && card.plan && card.plan.filter((x) => x.done).every((x) => !x.current)), JSON.stringify(card && card.plan));
  ok('اسم المرحلة الحالية موجود', !!(card && card.current_stage && card.current_stage.name), JSON.stringify(card && card.current_stage));

  console.log('== مفيش فلوس على الكارت ==');
  const blob = JSON.stringify(card || {});
  ok('مفيش سعر/تأمين/عمولة/تليفون', !/price|ins_|insurance|commission|margin|driver_phone|supplier/i.test(blob), blob.slice(0, 200));

  console.log('== نقلة ملغاة: مفيش مرحلة حالية كاذبة ==');
  D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,c_cur,approval,distance_km,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run('OP-CARD-CAN', 'OF-CARD', 'ملغاة', t.slice(0, 10), 9000, 'جنيه', 'معتمد', PRICING_KM, t);
  D.bump();
  const r2 = await call(['portal', 'shipment', 'OP-CARD-CAN'], 'GET', CL);
  const c2 = r2.payload && r2.payload.card;
  ok('الملغاة: مفيش مرحلة حالية', !!(c2 && c2.current_stage && c2.current_stage.name === 'ملغاة' && !c2.plan.some((x) => x.current)), JSON.stringify(c2 && c2.current_stage));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
