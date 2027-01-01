'use strict';
// ============================================================================
// test/g4-TRIP-AGREE-ROUTE.test.js — TRIP-AGREE-ROUTE
// نداء الـAPI الحقيقي (POST /api/driver/stage) من غير تأكيد ⇒ مرفوض،
// وبعد تأكيد العميل ⇒ بيعدّي. (قرار محمد ٢٨٤٩٦٩٠٩٧ — «مفيش نقلة تبدأ قبل التأكيد».)
// التشغيل: node test/g4-TRIP-AGREE-ROUTE.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-tripagree-route');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
let TA; try { TA = require('../tripagree'); } catch (e) { console.log('x TRIP-AGREE-ROUTE: الموديول مش موجود (' + e.message + ')'); console.log('\nالنتيجة: 0 ✓ / 1 ✗'); process.exit(1); }
const STG = require('../stages');

const DRV = { username: 'drv1', role: 'driver', name: 'سواق', party: 'DR-1', id: 21 };
const CLIENT = { username: 'client1', role: 'portal', name: 'أحمد', party: 'PT-1', id: 15 };
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };

async function callStage(stage) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/driver/stage', method: 'POST', headers: {}, socket: {} };
  try {
    const handled = await STG.route({ req, res, p: ['driver', 'stage'], method: 'POST', u: DRV, send, readBody: async () => ({ stage }), bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { handled, status: res.status, payload: res.payload, error: null };
  } catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message, extra: e.extra }; }
}

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-1', 'عميل تجريبي', 'عميل مباشر', 'نشط', t);
  try { D.db.prepare('INSERT INTO offers(code,date,client,created_at) VALUES(?,?,?,?)').run('OF-1', D.now().slice(0, 10), 'PT-1', t); } catch (e) { }
  D.db.prepare('INSERT INTO drivers(code,name,status,created_at) VALUES(?,?,?,?)').run('DR-1', 'سواق تجريبي', 'نشط', t);
  D.db.prepare('INSERT INTO trucks(code,head_plate,status,created_at) VALUES(?,?,?,?)').run('TR-1', '١٢٣', 'في عملية', t);
  const cols = { code: 'OP-R', status: 'جاري التنفيذ', offer: 'OF-1', driver: 'DR-1', truck: 'TR-1', start_date: D.now().slice(0, 10), c_rate: 1000, qty_plan: 10, c_cur: 'جنيه', driver_ok: 'نعم', price_mode: 'سعر ثابت', client_ok: 'موافق', created_at: t };
  const keys = Object.keys(cols);
  D.db.prepare('INSERT INTO operations(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => cols[k]));
  if (D.setSetting) { D.setSetting('bol_driver_joint_sig_gate', false); } else { D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run('bol_driver_joint_sig_gate', JSON.stringify(false)); }
  for (const st of [1, 3, 5, 6, 7]) { try { STG.rec('OP-R', st, { user: 'system', role: 'system', approx: 1 }); } catch (e) { } }
  D.bump();

  console.log('== TRIP-AGREE-ROUTE: نداء الـAPI مباشرة من غير تأكيد ==');
  let r = await callStage(8);
  ok('POST /api/driver/stage (٨) من غير تأكيد ⇒ مرفوض', r.status === 400 && /مابتبدأش/.test(String(r.error || '')), { status: r.status, error: r.error });
  ok('الرفض جاي من بوابة الاتفاق نفسها (رسالة startGate بالحرف)', /مابتبدأش قبل ما العميل يأكد اتفاق الأرقام/.test(String(r.error || '')) && TA.startGate('OP-R').ok === false, r.error);
  ok('ومفيش مرحلة اتسجلت بالرفض', STG.has('OP-R', 8) === false);

  console.log('== TRIP-AGREE-ROUTE: بعد تأكيد العميل ==');
  TA.confirm({ code: 'OP-R', user: CLIENT, hash: TA.card('OP-R').hash, device: 'iPhone' });
  r = await callStage(8);
  ok('نفس النداء بعد التأكيد ⇒ بيعدّي بوابة الاتفاق', !/مابتبدأش قبل ما العميل يأكد/.test(String(r.error || '')) && TA.startGate('OP-R').ok === true, { status: r.status, error: r.error });

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
