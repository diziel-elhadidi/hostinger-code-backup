'use strict';
// ============================================================================
// 2651 CLIENT-NOTIF-ONLY-FOR-GAPS
// «النواقص والمستنيات تظهر إشعار في الجرس بس — مفيش كارت ولا تاب مخصص ليها».
//
//   - مستند ناقص على حساب العميل ⇒ إشعار في الجرس (kind=doc_missing + ref_code).
//   - طلب واقف على «ناقص بيانات» ⇒ إشعار في الجرس (kind=data_missing + ref_code = كود الطلب).
//   - مفيش تكرار: نفس النقص مايتنبّهش عنه مرتين وهو لسه غير مقروء.
//   - **مفيش كارت ولا تاب**: رد الرئيسية مفيهوش أي مفتاح نواقص/كارت، ولا تاب باسمها.
//
// التشغيل: node test/client-notif-only-for-gaps-2651.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-gaps2651');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const NB = require('../notifbell');
const PO = require('../portal');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function call(p, method, u, body) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
  try { const prepare = (e, input) => ({ out: Object.assign({}, input) });
    await PO.route({ req, res, url: new URL('http://x/api/' + p.join('/')), p, method, u, send, prepare, readBody: async () => body || {}, bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { status: res.status, payload: res.payload, error: null };
  } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}

(async () => {
  const t = D.now();
  const PARTY = 'PT-GAP', USER = 'gapclient', UID = 311;
  D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run(PARTY, 'عميل نواقص', 'عميل مباشر', 'نشط', 'فرد', t);
  D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run(UID, USER, 'portal', PARTY, 1, t);
  D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,created_at) VALUES(?,?,?,?,?,?,?)')
    .run('OF-GAP-1', t.slice(0, 10), PARTY, 'القاهرة', 'أسيوط', require('../terms').T.OP_INCOMPLETE, t);
  D.bump();
  const U = { id: UID, username: USER, role: 'portal', party: PARTY };

  console.log('== النواقص بتتحسب من مصادرها ==');
  const g = NB.gaps(PARTY);
  ok('مستند ناقص + طلب ناقص بيانات = نقصين', g.length >= 2, JSON.stringify(g.map((x) => x.type)));
  ok('نقص المستندات نوعه docs', g.some((x) => x.type === 'docs' && x.ref_code === PARTY), JSON.stringify(g.map((x) => x.type)));
  ok('نقص بيانات الطلب نوعه data وبكود الطلب', g.some((x) => x.type === 'data' && x.ref_code === 'OF-GAP-1'), JSON.stringify(g.map((x) => x.ref_code)));

  console.log('== الإشعار في الجرس ==');
  let r = NB.sweep(PARTY);
  ok('أول مرة: إشعار لكل نقص', r.emitted >= 2 && r.skipped === 0, JSON.stringify(r));
  const items = NB.items(UID, 50);
  const docN = items.find((i) => i.kind === 'doc_missing');
  const dataN = items.find((i) => i.kind === 'data_missing');
  ok('إشعار المستند الناقص وصل الجرس بكوده', !!docN && docN.ref_code === PARTY, JSON.stringify(docN));
  ok('إشعار الطلب الناقص وصل الجرس بكود الطلب', !!dataN && dataN.ref_code === 'OF-GAP-1', JSON.stringify(dataN));
  ok('كل إشعار ليه رابط صفحته', !!(docN && /^\/client\/#\//.test(String(docN.url))) && !!(dataN && /OF-GAP-1/.test(String(dataN.url))), JSON.stringify([docN && docN.url, dataN && dataN.url]));
  r = NB.sweep(PARTY);
  ok('تاني مرة: مفيش تكرار وهو لسه غير مقروء', r.emitted === 0 && r.skipped >= 2, JSON.stringify(r));

  console.log('== مفيش كارت ولا تاب مخصص للنواقص ==');
  const h = await call(['portal', 'home'], 'GET', U);
  ok('الرئيسية بترد ٢٠٠', h.status === 200, JSON.stringify({ s: h.status, e: h.error }));
  const keys = Object.keys(h.payload || {});
  ok('رد الرئيسية مفيهوش مفتاح نواقص/كارت نواقص', !keys.some((k) => /gap|gaps|نواقص|pending_card/i.test(k)), JSON.stringify(keys.filter((k) => /gap|card|نواقص/i.test(k))));
  ok('مفيش تاب باسم النواقص في أي قايمة تابات', !/["']?(tab|tabs)["']?\s*:\s*\[[^\]]*نواقص/.test(JSON.stringify(h.payload || {})), 'tabs');
  ok('فتح الرئيسية بيسوّي الجرس من غير تكرار', NB.sweep(PARTY).emitted === 0, JSON.stringify(NB.sweep(PARTY)));

  console.log('== الحساب حي: لما النقص يتقفل، الإشعار مايتكررش ==');
  D.db.prepare('UPDATE offers SET status=? WHERE code=?').run('جديد', 'OF-GAP-1');
  D.bump();
  ok('بعد ما الطلب اتحرك: مفيش نقص بيانات ليه', !NB.gaps(PARTY).some((x) => x.type === 'data' && x.ref_code === 'OF-GAP-1'), JSON.stringify(NB.gaps(PARTY).map((x) => x.type + ':' + x.ref_code)));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
