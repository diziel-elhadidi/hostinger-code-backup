'use strict';
// ============================================================================
// test/g4-TRACK-PUBLIC-LINK-DECISION.test.js — TRACK-PUBLIC-LINK-DECISION
//
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ (رسالة 285597417): «يفضل» — **رابط التتبع العام يفضل
// من غير تسجيل دخول**. ومعه نفس قايمة الحقول المحظورة اللي على النقلة والخط الزمني:
//   مفيش سعر عربية/مورد · مفيش تأمين (قسط/تكلفة/هامش) · مفيش تليفون سواق ·
//   مفيش هامش · مفيش عمولة — ولا رقم سواق في أي نص.
// واللوحة مستخبية لحد «تم الاتفاق» (قرار محمد 282016341).
//
// التشغيل: node test/g4-TRACK-PUBLIC-LINK-DECISION.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-publink');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const TR = require('../track');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function callTrack(p, method) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
  try {
    const handled = await TR.publicRoute({ req, res, p, method, send, readBody: async () => ({}), ip: '10.1.1.1' });
    return { handled, status: res.status, payload: res.payload, error: null };
  } catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message }; }
}
const FORBIDDEN = ['s_rate', 'supplier_price', 'c_rate', 'client_price', 'ins_price', 'ins_cost', 'ins_margin', 'margin', 'commission', 'commission_amt', 'driver_phone', 'driver_mobile', 'phone'];
const leaks = (o) => { const s = JSON.stringify(o || {}); return FORBIDDEN.filter((k) => s.indexOf('"' + k + '"') >= 0); };

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-1', 'عميل', 'عميل مباشر', 'نشط', t);
  D.db.prepare('INSERT INTO drivers(code,name,status,created_at) VALUES(?,?,?,?)').run('DR-1', 'سواق تجريبي', 'نشط', t);
  D.db.prepare('INSERT INTO trucks(code,head_plate,status,created_at) VALUES(?,?,?,?)').run('TR-1', '١٢٣ تجريبي', 'في عملية', t);
  try { D.db.prepare('INSERT INTO offers(code,date,client,status,created_at) VALUES(?,?,?,?,?)').run('OF-1', D.now().slice(0, 10), 'PT-1', 'جديد', t); } catch (e) { }
  const cols = { code: 'OP-1', status: 'في الطريق', offer: 'OF-1', driver: 'DR-1', truck: 'TR-1', start_date: D.now().slice(0, 10), c_rate: 1000, qty_plan: 10, s_rate: 800, c_cur: 'جنيه', s_cur: 'جنيه', created_at: t, approval: 'معتمد' };
  const keys = Object.keys(cols);
  D.db.prepare('INSERT INTO operations(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => cols[k]));
  try { D.db.prepare("UPDATE drivers SET phone='01000000000' WHERE code='DR-1'").run(); } catch (e) { }
  try { D.db.prepare("INSERT INTO track_links(token,operation,created_at,created_by,revoked) VALUES(?,?,?,?,0)").run('TOK1234567890ABCDEFGH1234567890AB', 'OP-1', t, 'ops1'); } catch (e) { console.log('   [setup] track_links: ' + e.message); }
  D.bump();

  console.log('== TRACK-PUBLIC-LINK-DECISION: اللينك العام بيفضل من غير دخول ==');
  let r = await callTrack(['track', 'TOK1234567890ABCDEFGH1234567890AB'], 'GET');
  ok('لينك عام من غير أي جلسة ⇒ ٢٠٠', r.status === 200 && !!r.payload, JSON.stringify({ status: r.status, error: r.error }));
  ok('الرد فيه بيانات النقلة الأساسية', !!r.payload && !!r.payload.trip && String(r.payload.trip.code) === 'OP-1', r.payload && r.payload.trip);

  console.log('== TRACK-PUBLIC-LINK-DECISION: نفس قايمة الحقول المحظورة ==');
  const l = leaks(r.payload);
  ok('مفيش سعر عربية/مورد ولا تأمين ولا هامش ولا عمولة في الرد', l.length === 0, l.join(', '));
  ok('مفيش رقم سواق في الرد (لا حقل ولا قيمة)', JSON.stringify(r.payload || {}).indexOf('01000000000') < 0 && !/"driver_phone"/.test(JSON.stringify(r.payload || {})));
  ok('اسم السواق مش موجود في الرد العام (PUBLIC-TRACK-NO-LOCATION)', !JSON.stringify(r.payload || {}).includes('سواق تجريبي') && !Object.prototype.hasOwnProperty.call((r.payload || {}).trip || {}, 'driver_name'), (r.payload || {}).trip);

  console.log('== TRACK-PUBLIC-LINK-DECISION: اللوحة بعد «تم الاتفاق» بس ==');
  ok('قبل الاتفاق: مفيش لوحة في اللينك العام', !Object.prototype.hasOwnProperty.call((r.payload || {}).trip || {}, 'plate'), (r.payload || {}).trip);
  D.db.prepare("UPDATE offers SET status='تم الاتفاق' WHERE code='OF-1'").run();
  D.bump();
  r = await callTrack(['track', 'TOK1234567890ABCDEFGH1234567890AB'], 'GET');
  ok('بعد «تم الاتفاق»: اللوحة لسه مش بتظهر (PUBLIC-TRACK-NO-LOCATION ألغى الاستثناء)', !Object.prototype.hasOwnProperty.call((r.payload || {}).trip || {}, 'plate'), (r.payload || {}).trip);

  console.log('== TRACK-PUBLIC-LINK-DECISION: القرار مكتوب في الكود ==');
  const src = fs.readFileSync(path.join(__dirname, '..', 'track.js'), 'utf8');
  ok('قرار محمد مكتوب فوق الكود بمصدره', /TRACK-PUBLIC-LINK-DECISION \(قرار محمد 285597417/.test(src));
  ok('اللوحة مالهاش طريق للرد العام خلاص', !/_pubTrip\.plate/.test(src));
  ok('الرد العام فيه موقع (live) ومسار (path) — PUBLIC-TRACK-NO-LOCATION', ((r.payload || {}).trip || {}).live !== undefined && Array.isArray(((r.payload || {}).trip || {}).path));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
