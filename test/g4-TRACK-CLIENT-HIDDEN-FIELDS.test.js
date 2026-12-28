'use strict';
// ============================================================================
// test/g4-TRACK-CLIENT-HIDDEN-FIELDS.test.js — TRACK-CLIENT-HIDDEN-FIELDS
// ردود العميل (النقلة · التتبع · الخط الزمني · الرادار) ممنوع تشيل:
//   سعر العربية/المورد · التأمين (قسطه أو تكلفته أو هامشه) · تليفون السواق.
// (قرار محمد 282016341 للوحة · 282149726 لتليفون السواق · 282531778/282541444 للتكاليف.)
// التشغيل: node test/g4-TRACK-CLIENT-HIDDEN-FIELDS.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-track-hidden');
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
  } catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message }; }
}

const FORBIDDEN = ['s_rate', 'supplier_price', 's_overnight', 's_det', 's_road', 's_div', 's_tip', 's_custody', 's_office', 's_short', 's_payable', 'sinv', 'samt', 'srem', 'driver_phone', 'driver_mobile', 'driver_tel', 'ins_price', 'ins_cost', 'ins_margin', 'insurance_cost', 'margin', 'commission_amt', 'other_costs', 'capital', 'truck_price', 'owner_price'];
function leaks(obj) {
  const s = JSON.stringify(obj || {});
  return FORBIDDEN.filter((k) => s.indexOf('"' + k + '"') >= 0);
}

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-1', 'عميل', 'عميل مباشر', 'نشط', t);
  D.db.prepare('INSERT INTO drivers(code,name,status,created_at) VALUES(?,?,?,?)').run('DR-1', 'سواق', 'نشط', t);
  D.db.prepare('INSERT INTO trucks(code,head_plate,status,created_at) VALUES(?,?,?,?)').run('TR-1', '١٢٣ تجريبي', 'في عملية', t);
  try { D.db.prepare('INSERT INTO offers(code,date,client,created_at) VALUES(?,?,?,?)').run('OF-1', D.now().slice(0, 10), 'PT-1', t); } catch (e) { }
  const cols = { code: 'OP-1', status: 'في الطريق', offer: 'OF-1', driver: 'DR-1', truck: 'TR-1', start_date: D.now().slice(0, 10), c_rate: 1000, qty_plan: 10, s_rate: 800, c_cur: 'جنيه', s_cur: 'جنيه', created_at: t, approval: 'معتمد' };
  const keys = Object.keys(cols);
  D.db.prepare('INSERT INTO operations(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => cols[k]));
  try { D.db.prepare("UPDATE drivers SET phone='01000000000' WHERE code='DR-1'").run(); } catch (e) { }
  D.bump();

  const CLIENT = { username: 'client1', role: 'portal', name: 'عميل', party: 'PT-1', id: 91 };

  console.log('== TRACK-CLIENT-HIDDEN-FIELDS: رد النقلة ==');
  let r = await call(['portal', 'shipment', 'OP-1'], 'GET', CLIENT);
  ok('رد النقلة للعميل ⇒ ٢٠٠', r.status === 200 && !!r.payload, JSON.stringify({ status: r.status, error: r.error }));
  const sLeaks = leaks(r.payload);
  ok('مفيش سعر عربية/مورد ولا تأمين ولا هامش في رد النقلة', sLeaks.length === 0, sLeaks.join(', '));
  ok('مفيش تليفون سواق في رد النقلة', JSON.stringify(r.payload || {}).indexOf('01000000000') < 0);

  console.log('== TRACK-CLIENT-HIDDEN-FIELDS: الخط الزمني ==');
  r = await call(['portal', 'shipment', 'OP-1', 'timeline'], 'GET', CLIENT);
  if (r.status === 404 || r.status === null) {
    // لو المسار مش موجود، بنقيس نفس البيانات من رد النقلة (الخط الزمني جواه)
    const first = await call(['portal', 'shipment', 'OP-1'], 'GET', CLIENT);
    const tl = (first.payload && (first.payload.timeline || first.payload.track)) || null;
    ok('الخط الزمني في رد النقلة مفيهوش تسريب', leaks(tl).length === 0, leaks(tl).join(', '));
  } else {
    ok('رد الخط الزمني ⇒ ٢٠٠', r.status === 200, JSON.stringify({ status: r.status, error: r.error }));
    ok('الخط الزمني مفيهوش تسريب', leaks(r.payload).length === 0, leaks(r.payload).join(', '));
  }

  console.log('== TRACK-CLIENT-HIDDEN-FIELDS: الرادار ==');
  const rad = await call(['portal', 'trucks', 'nearby'], 'GET', CLIENT, null, { lat: '30.2', lng: '31.5' });
  ok('رد الرادار ⇒ ٢٠٠ أو ٤٠٣ (حسب وجود طلب مفتوح)', rad.status === 200 || rad.status === 403, JSON.stringify({ status: rad.status, error: rad.error }));
  const radLeaks = leaks(rad.payload).concat((rad.payload && Array.isArray(rad.payload.points) ? rad.payload.points : []).flatMap((x) => Object.keys(x).filter((k) => ['plate', 'code', 'tons', 'type', 'rating', 'last_seen'].includes(k))));
  ok('الرادار مفيهوش لوحة ولا كود ولا سعر ولا تليفون', radLeaks.length === 0, radLeaks.join(', '));

  console.log('== TRACK-CLIENT-HIDDEN-FIELDS: جرد الحقول في الكود ==');
  const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  const shipBlock = src.slice(src.indexOf('function shipment('), src.indexOf('function shipment(') + 9000);
  ok('بناء رد النقلة للعميل بيحرس الأسعار على side/kind', /kind === 'client'|kind === 'supplier'|kind === 'owner'/.test(shipBlock));
  ok('مفيش driver_phone متصدّر في بناء الرد', !/driver_phone\s*:/.test(shipBlock), 'لو ظهر، ده التسريب');

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
