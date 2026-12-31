'use strict';
// ============================================================================
// 2663 CLIENT-TENDERS-TAB — المناقصات في تطبيق العميل تحت «طلب جديد»
//
//   - تاب المناقصات موجود في رد الرئيسية (علامة) — تحت «طلب جديد».
//   - القايمة فيها **مناقصات العميل هو بس** (جهة الإصدار = طرفه).
//   - التفاصيل للقراءة: الحالة · الموعد · المتبقي · البنود (خط السير/العربية/الطن/عدد النقلات).
//   - مناقصة عميل تاني ⇒ **نفس رد غير الموجود** (مش ٤٠٣ يكشف إنها موجودة).
//   - **مفيش فلوس داخلية:** مفيش تكلفة ولا هامش ولا سعر مورد ولا قيمة تقديرية في أي رد.
//
// التشغيل: node test/client-tenders-tab-2663.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-tenders2663');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PO = require('../portal');
const CT = require('../clienttenders');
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
const A = { id: 801, username: 'tnd-a', role: 'portal', party: 'PT-TND-A' };
const B = { id: 802, username: 'tnd-b', role: 'portal', party: 'PT-TND-B' };

(async () => {
  const t = D.now();
  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  for (const [code, name, id] of [['PT-TND-A', 'عميل مناقصات', 801], ['PT-TND-B', 'عميل تاني', 802]]) {
    D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run(code, name, 'عميل مباشر', 'نشط', 'فرد', t);
    D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run(id, code === 'PT-TND-A' ? 'tnd-a' : 'tnd-b', 'portal', code, 1, t);
  }
  const mk = (code, party, status, deadline, price, cost, margin) => D.db.prepare('INSERT INTO tenders(code,ref_no,title,issuer,issuer_party,status,deadline,scope_desc,price_total,cost_total,margin_value,estimated_value,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, 'REF-' + code, 'مناقصة ' + code, 'جهة', party, status, deadline, 'نقل حديد', price, cost, margin, 999999, t);
  mk('TN-A1', 'PT-TND-A', 'قيد التسعير', day(10), 100000, 60000, 40000);   // مفتوحة (حالة من meta)
  mk('TN-A2', 'PT-TND-A', 'فايزة', day(-5), 200000, 150000, 50000);   // مقفولة بفوز
  mk('TN-B1', 'PT-TND-B', 'قيد التسعير', day(3), 70000, 50000, 20000);      // عميل تاني
  D.db.prepare('INSERT INTO tender_items(tender,seq,from_place,to_place,truck_type,cargo,tons,trips,unit_price,cost_price,awarded,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('TN-A1', 1, 'القاهرة', 'أسيوط', 'تريلا', 'حديد', 30, 5, 20000, 12000, 0, t);
  D.bump();

  console.log('== ١) التاب في الرئيسية ==');
  const h = await call(['portal', 'home'], 'GET', A);
  ok('الرئيسية ٢٠٠', h.status === 200, JSON.stringify({ s: h.status, e: h.error }));
  const tab = h.payload && h.payload.tenders;
  ok('علامة تاب المناقصات موجودة', !!(tab && tab.available === true), JSON.stringify(tab));
  ok('عدد المناقصات المفتوحة = ١', !!(tab && tab.open_count === 1), JSON.stringify(tab));

  console.log('== ٢) القايمة: مناقصاته هو بس ==');
  const l = await call(['portal', 'tenders'], 'GET', A);
  ok('القايمة ٢٠٠', l.status === 200, JSON.stringify({ s: l.status, e: l.error }));
  const items = (l.payload && l.payload.items) || [];
  ok('مناقصتين بس (مش مناقصة العميل التاني)', items.length === 2 && !items.some((x) => x.code === 'TN-B1'), JSON.stringify(items.map((x) => x.code)));
  ok('الإجمالي والمفتوح معروضين', !!(l.payload && l.payload.total === 2 && l.payload.open_count === 1), JSON.stringify({ t: l.payload && l.payload.total, o: l.payload && l.payload.open_count }));

  console.log('== ٣) تفاصيل للقراءة ==');
  const c1 = await call(['portal', 'tenders', 'TN-A1'], 'GET', A);
  ok('تفاصيل مناقصته ٢٠٠', c1.status === 200, JSON.stringify({ s: c1.status, e: c1.error }));
  ok('الحالة والموعد والمتبقي', !!(c1.payload && c1.payload.status === 'قيد التسعير' && !!c1.payload.deadline && c1.payload.days_left != null), JSON.stringify({ st: c1.payload && c1.payload.status, dl: c1.payload && c1.payload.deadline }));
  ok('البنود: خط السير والعربية والطن والنقلات', !!(c1.payload && c1.payload.lanes && c1.payload.lanes.length === 1 && c1.payload.lanes[0].from === 'القاهرة' && c1.payload.lanes[0].to === 'أسيوط' && c1.payload.lanes[0].tons === 30 && c1.payload.lanes[0].trips === 5), JSON.stringify(c1.payload && c1.payload.lanes));
  ok('عدد البنود معروض', !!(c1.payload && c1.payload.lanes_count === 1), c1.payload && c1.payload.lanes_count);

  console.log('== ٤) مناقصة عميل تاني ⇒ غير موجودة ==');
  const c2 = await call(['portal', 'tenders', 'TN-B1'], 'GET', A);
  ok('مناقصة عميل تاني ⇒ ٤٠٤ (مش ٤٠٣)', c2.status === 404, JSON.stringify({ s: c2.status, e: c2.error }));
  ok('ونفس رد غير الموجود', !!(c2.error && /غير موجود/.test(c2.error)), c2.error);

  console.log('== ٥) مفيش فلوس داخلية ==');
  const blob = JSON.stringify([l.payload, c1.payload]);
  ok('مفيش تكلفة', !/cost_total|cost_price|"cost"/.test(blob), blob.slice(0, 160));
  ok('مفيش هامش', !/margin_value|margin/i.test(blob), blob.slice(0, 160));
  ok('مفيش قيمة تقديرية داخلية', !/estimated_value/.test(blob), blob.slice(0, 160));
  ok('مفيش سعر مورد', !/supplier_price|s_rate|s_cost/.test(blob), blob.slice(0, 160));
  // ٢٩ ديسمبر ٢٠٢٦ (OWN-SCOPE-MONEY): صاحب حساب العميل بيشوف بياناته هو بالملكية — وقيمة مناقصته
  // اللي هو نفسه جهة إصدارها بتظهرله. اللي ممنوع هو فلوس داخلية (تكلفة/هامش/سعر مورد) — فوق.
  ok('قيمة مناقصته هو بتظهر لصاحب الحساب (مش فلوس داخلية)', /price_total/.test(blob), blob.slice(0, 160));
  ok('وبطاقة التفاصيل من غير أي أرقام فلوس', !/price_total|cost_total|margin/.test(JSON.stringify(c1.payload || {})), JSON.stringify(c1.payload).slice(0, 160));

  console.log('== ٦) عميل بلا مناقصات ==');
  D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run('PT-TND-C', 'عميل بلا مناقصات', 'عميل مباشر', 'نشط', 'فرد', t);
  D.bump();
  const l3 = await call(['portal', 'tenders'], 'GET', { id: 803, username: 'tnd-c', role: 'portal', party: 'PT-TND-C' });
  ok('تاب فاضي بس موجود (مش خطأ)', !!(l3.status === 200 && l3.payload && l3.payload.available === true && l3.payload.items.length === 0), JSON.stringify({ s: l3.status, i: l3.payload && l3.payload.items && l3.payload.items.length }));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
