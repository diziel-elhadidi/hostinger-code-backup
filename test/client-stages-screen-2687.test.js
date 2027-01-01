'use strict';
// ============================================================================
// 2687 CLIENT-STAGES-SCREEN-READ — شاشة مراحل العميل (قراءة)
//
//   عهدة بقيمتها (**تظهر له بس لو هو دافعها**) · استلام بضاعة (تأمين + وزن/كمية/حالة) ·
//   تسليم · تقرير تسليم الشحنة.
//
//   قيود محمد: مفيش سعر عربية ولا مبلغ تأمين ولا تليفون سواق في أي رد للعميل.
//   وقيمة العهدة: الدافع بس — مش العميل ⇒ المفتاح نفسه مايتصدّرش.
//
// التشغيل: node test/client-stages-screen-2687.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-stages2687');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PO = require('../portal');
const PR = require('../podreport');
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
async function podCall(code, u) {
  const ctx = { req: { url: '/api/pod-reports/' + code, method: 'GET', headers: {}, socket: {} }, res: {}, p: ['pod-reports', code], method: 'GET', u,
    send: (r, s, o) => { ctx.status = s; ctx.payload = o; return true; }, readBody: async () => ({}), bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') };
  try { await PR.route(ctx); return { status: ctx.status || 200, payload: ctx.payload, error: null }; } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}
const A = { id: 401, username: 'stg-a', role: 'portal', party: 'PT-STG-A' };
const B = { id: 402, username: 'stg-b', role: 'portal', party: 'PT-STG-B' };

(async () => {
  const t = D.now();
  for (const [code, name] of [['PT-STG-A', 'عميل مراحل أ'], ['PT-STG-B', 'عميل مراحل ب']]) {
    D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run(code, name, 'عميل مباشر', 'نشط', 'فرد', t);
    D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run(code === 'PT-STG-A' ? 401 : 402, code === 'PT-STG-A' ? 'stg-a' : 'stg-b', 'portal', code, 1, t);
  }
  D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,price,ins_type,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run('OF-STG-A', t.slice(0, 10), 'PT-STG-A', 'القاهرة', 'أسيوط', 'تم الاتفاق', 5000, 'تأمين شامل', t);
  D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,c_cur,approval,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run('OP-STG-A', 'OF-STG-A', 'تم التسليم', t.slice(0, 10), 5000, 'جنيه', 'معتمد', t);
  // العهدة سجلات في جدول custody — العميل دافع ٣٠٠٠ (side = «العميل فقط»)
  D.db.prepare("INSERT INTO custody(code,date,operation,side,amount,review,created_at) VALUES(?,?,?,?,?,?,?)")
    .run('CU-STG-1', t.slice(0, 10), 'OP-STG-A', 'العميل فقط', 3000, 'معتمد', t);
  D.db.prepare('INSERT INTO weigh_tickets(operation,client,load_weight,unload_weight,weight_diff,scale_ticket_no,load_at,unload_at,state,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)')
    .run('OP-STG-A', 'PT-STG-A', 30000, 29850, 150, 'WT-77', t, t, 'مقبول', t);
  D.bump();
  // تقرير تسليم الشحنة للنقلة
  // تقرير تسليم الشحنة: صف جاهز (التست ده بيقيس القراءة مش الإصدار)
  D.db.prepare("INSERT INTO pod_reports(code,operation,verify_code,version,status,snapshot,issued_at,issued_by) VALUES(?,?,?,?,?,?,?,?)")
    .run('POD-STG-1', 'OP-STG-A', 'VSTG1', 1, 'issued', '{}', t, 'ops1');
  D.bump();
  const rep = { code: 'POD-STG-1' };

  const r = await call(['portal', 'shipment', 'OP-STG-A'], 'GET', A);
  ok('رد النقلة ٢٠٠', r.status === 200, JSON.stringify({ s: r.status, e: r.error }));
  const kid = r.payload || null;
  ok('رد النقلة فيه كوده', !!(kid && kid.code === 'OP-STG-A'), JSON.stringify(kid && kid.code));

  // العهدة: العميل دافع (c_custody = 3000)
  const sr = kid && kid.stages_read;
  ok('شاشة المراحل موجودة في الرد', !!sr, JSON.stringify(Object.keys(kid || {}).slice(0, 20)));
  ok('١) العهدة ظاهرة والقيمة موجودة للدافع', !!(sr && sr.custody && sr.custody.has && sr.custody.payer === 'client' && sr.custody.amount === 3000), JSON.stringify(sr && sr.custody));
  ok('١) عملة العهدة معاها', !!(sr && sr.custody && sr.custody.currency), JSON.stringify(sr && sr.custody));
  // استلام البضاعة
  ok('٢) استلام بضاعة: الوزن من تذكرة الميزان', !!(sr && sr.receipt && sr.receipt.weight_kg === 30000), JSON.stringify(sr && sr.receipt));
  ok('٢) استلام بضاعة: رقم التذكرة', !!(sr && sr.receipt && sr.receipt.ticket_no === 'WT-77'), JSON.stringify(sr && sr.receipt));
  ok('٢) استلام بضاعة: نوع التأمين ظاهر', !!(sr && sr.receipt && sr.receipt.insurance_type === 'تأمين شامل'), JSON.stringify(sr && sr.receipt));
  // تسليم
  ok('٣) تسليم: الوزن والفرق', !!(sr && sr.delivery && sr.delivery.weight_kg === 29850 && sr.delivery.diff_kg === 150), JSON.stringify(sr && sr.delivery));
  // تقرير التسليم
  ok('٤) تقرير تسليم الشحنة متاح بكوده', !!(sr && sr.report && sr.report.available === true && !!sr.report.code), JSON.stringify(sr && sr.report));
  ok('٤) التقرير ليه رابط صفحته', !!(sr && sr.report && /^\/client\/#\/report\//.test(String(sr.report.url))), sr && sr.report && sr.report.url);

  console.log('== قيود الفلوس: مفيش تأمين بفلوس ولا سعر ولا تليفون ==');
  const blob = JSON.stringify(sr || {});
  ok('مفيش أي مبلغ تأمين', !/ins_amount|ins_price|insurance_amount|ins_cost/i.test(blob), blob.slice(0, 200));
  ok('مفيش سعر عربية ولا سعر مورد', !/supplier_price|s_rate|c_rate|truck_price/i.test(blob), blob.slice(0, 200));
  ok('مفيش تليفون سواق', !/driver_phone|driver_mobile/i.test(blob), blob.slice(0, 200));

  console.log('== العهدة مش للدافع: القيمة مايتصدّرش ==');
  D.db.prepare('INSERT INTO operations(code,offer,status,start_date,c_rate,c_cur,approval,created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run('OP-STG-NOCU', 'OF-STG-A', 'جاري التنفيذ', t.slice(0, 10), 5000, 'جنيه', 'معتمد', t);
  D.bump();
  const r2 = await call(['portal', 'shipment', 'OP-STG-NOCU'], 'GET', A);
  const kid2 = r2.payload || null;
  const sr2 = kid2 && kid2.stages_read;
  ok('عميل مش دافع ⇒ مفيش مفتاح amount خالص', !!(sr2 && sr2.custody && !('amount' in sr2.custody)), JSON.stringify(sr2 && sr2.custody));
  ok('عميل مش دافع ⇒ has=false وpayer=null', !!(sr2 && sr2.custody && sr2.custody.has === false && sr2.custody.payer === null), JSON.stringify(sr2 && sr2.custody));

  console.log('== تقرير التسليم: العميل يقرا نقلته هو بس ==');
  if (rep && rep.code) {
    const own = await podCall(rep.code, A);
    ok('العميل بيقرا تقرير نقلته (٢٠٠)', own.status === 200, JSON.stringify({ s: own.status, e: own.error }));
    ok('التقرير راجع بكوده', !!(own.payload && own.payload.code === rep.code), JSON.stringify(own.payload && own.payload.code));
    const other = await podCall(rep.code, B);
    ok('عميل تاني ⇒ مرفوض (مش ٢٠٠)', other.status !== 200, JSON.stringify({ s: other.status, e: other.error }));
  } else {
    ok('التقرير اتصدر للتست', false, 'PR.issue رجّع null');
  }

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
