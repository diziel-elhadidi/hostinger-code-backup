'use strict';
// ============================================================================
// CLIENT-ADDON-ON-ACTIVE-ORDER (بند 2665)
//
// العميل اللي عنده طلب شغال يدخل عليه ويطلب أي حاجة إضافية من ديزل —
// **الطلب يتربط بالطلب الأصلي مش طلب جديد**.
//   - الإضافة بتتكتب بـ`parent_offer` = كود الطلب الأصلي.
//   - مش بتتحسب في عدّاد الطلبات المفتوحة (`requests_active`).
//   - طلب أصلي ملغي/مقفول أو مش شغال ⇒ مرفوض.
//   - مفيش أي سعر في الإضافة — التشغيل بيسعّرها زي أي طلب.
//
// التشغيل: node test/client-addon-on-active-order-2665.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-addon2665');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PO = require('../portal');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function call(p, method, u, body) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
  try {
    const prepare = (e, input) => ({ out: Object.assign({}, input) });
    const handled = await PO.route({ req, res, url: new URL('http://x/api/' + p.join('/')), p, method, u, send, prepare, readBody: async () => body || {}, bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { handled, status: res.status, payload: res.payload, error: null };
  } catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message }; }
}
const CLIENT = { username: 'client1', role: 'portal', name: 'عميل', party: 'PT-A', id: 91 };

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-A', 'عميل إضافات', 'عميل مباشر', 'نشط', t);
  const mkOffer = (code, status) => D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,price,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(code, t.slice(0, 10), 'PT-A', 'القاهرة', 'أسيوط', status, 5000, t);
  mkOffer('OF-ACT', 'تم الاتفاق');
  mkOffer('OF-CAN', 'ملغي');
  D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,calc,c_cur,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run('OP-ACT', 'OF-ACT', 'في الطريق', t.slice(0, 10), 5000, 'بالنقلة (مبلغ مقطوع)', 'جنيه', t);
  D.bump();

  console.log('== 2665: إضافة على طلب شغال ==');
  let r = await call(['portal', 'requests', 'OF-ACT', 'addon'], 'POST', CLIENT, { reason: 'عايز عربية تانية على نفس الشحنة' });
  ok('2665 إضافة على طلب شغال ⇒ ٢٠٠', r.status === 200 && !!(r.payload && r.payload.ok), JSON.stringify({ status: r.status, error: r.error, payload: r.payload }));
  const row = D.db.prepare("SELECT code, client, parent_offer, status, notes FROM offers WHERE parent_offer='OF-ACT'").get();
  ok('2665 الصف الجديد مربوط بالطلب الأصلي', !!row && row.parent_offer === 'OF-ACT', row);
  ok('2665 الإضافة على نفس العميل', !!row && row.client === 'PT-A', row && row.client);
  ok('2665 المطلوب الإضافي متسجل', !!row && /عربية تانية/.test(String(row.notes || '')), row && row.notes);
  ok('2665 مفيش سعر على الإضافة (التشغيل بيسعّرها)', !!row && (D.db.prepare('SELECT price FROM offers WHERE code=?').get(row.code).price == null));

  console.log('== 2665: مفيش إضافة على طلب مقفول ==');
  r = await call(['portal', 'requests', 'OF-CAN', 'addon'], 'POST', CLIENT, { reason: 'إضافة متأخرة' });
  ok('2665 طلب أصلي ملغي ⇒ مرفوض ٤٠٠', r.status === 400, JSON.stringify({ status: r.status, error: r.error }));

  console.log('== 2665: من غير وصف مرفوض ==');
  r = await call(['portal', 'requests', 'OF-ACT', 'addon'], 'POST', CLIENT, {});
  ok('2665 إضافة من غير وصف ⇒ ٤٠٠', r.status === 400, JSON.stringify({ status: r.status, error: r.error }));

  console.log('== 2665: الإضافة مش طلب جديد ==');
  const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  ok('2665 عرض الطلب بيحمّل parent_offer وis_addon', /parent_offer: f\.parent_offer \|\| null, is_addon: !!f\.parent_offer/.test(PORTAL));
  ok('2665 عدّاد الطلبات المفتوحة بيستثني الإضافات', /!r\.is_addon &&/.test(PORTAL));
  ok('2665 عمود parent_offer بيتضاف في الترقية', /ADD COLUMN parent_offer/.test(fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8')));
  ok('2665 الراوت بيسجّل تدقيق باسم الطلب الأصلي', /client_addon_request/.test(PORTAL));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
