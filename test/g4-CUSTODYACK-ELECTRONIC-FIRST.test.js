'use strict';
// ============================================================================
// test/g4-CUSTODYACK-ELECTRONIC-FIRST.test.js — CUSTODYACK-ELECTRONIC-FIRST
// (قرار محمد ٢٨ ديسمبر ٢٠٢٦ عبر main: «إلكتروني في التطبيق هو الأساس، والورقي متاح
//  بس لما العميل يطلبه».)
//
// القاعدة اللي بنقيسها في السيرفر (مش في الشاشة):
//   • إقرار العميل الإلكتروني مابقاش بيتقفل بأي إعداد — الورقي مش شرط.
//   • الإقرار الورقي مابقاش بديل دائم: لازم طلب ورقي مسجّل من العميل الأول.
//   • البوابة (custodyflow.gate) بترفض الورقي من غير طلب مسجّل، حتى لو الإقرار اتحفظ.
//   • القرار (٧) مابقاش «معلّق» ولا المسار «مؤقت» في العرض.
// التشغيل: node test/g4-CUSTODYACK-ELECTRONIC-FIRST.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const throws = (fn, re, label) => { try { const r = fn(); ok(label, false, 'ما رفضش: ' + JSON.stringify(r)); } catch (e) { ok(label, re ? re.test(String(e.message)) : true, e.message); } };

const DIR = path.join(os.homedir(), '.dz-test-custack');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const CF = require('../custodyflow');
try { require('../driver-stage-events').ensureSchema(D.db); } catch (e) { }

const has = (f) => typeof f === 'function';
// على 21fcb1c5 الدوال دي مش موجودة خالص — بنلفّها عشان الفشل يتحسب فشل، مش يوقّع التست.
const preqOf = (code) => (has(CF.paperRequest) ? CF.paperRequest(code) : { missing: 'paperRequest مش منفذة على النسخة دي' });
const reqPaper = (code, o) => { if (!has(CF.requestPaper)) { const e = new Error('requestPaper مش منفذة على النسخة دي'); e.status = 501; throw e; } return CF.requestPaper(code, o); };
const set = (k, v) => { if (D.setSetting) return D.setSetting(k, v); D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)); };
const del = (k) => { D.db.prepare('DELETE FROM settings WHERE k=?').run(k); };
const resetCfg = () => ['custody_client_ack_mode', 'custody_client_ack_signer', 'custody_client_ack_gate', 'custody_client_ack_decided'].forEach(del);

const CLIENT = { username: 'client1', role: 'portal', name: 'أحمد — المشتريات', id: 15, party: 'PT-1' };
const OTHER_CLIENT = { username: 'client2', role: 'portal', name: 'عميل تاني', id: 16, party: 'PT-9' };
const OPS = { username: 'ops1', role: 'operations', name: 'موظف تشغيل', id: 11 };

function seed() {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-1', 'عميل تجريبي', 'عميل مباشر', 'نشط', t);
  D.db.prepare('INSERT INTO drivers(code,name,status,created_at) VALUES(?,?,?,?)').run('DR-1', 'سائق تجريبي', 'نشط', t);
  D.db.prepare('INSERT INTO trucks(code,head_plate,status,created_at) VALUES(?,?,?,?)').run('TR-1', '١٢٣ تجريبي', 'في عملية', t);
  D.db.prepare('INSERT INTO places(code,name,kind,lat,lng,created_at) VALUES(?,?,?,?,?,?)').run('PL-1', 'مخزن العبور', 'مخزن', 30.21, 31.51, t);
  // العرض هو مصدر عميل النقلة (compute: o.client = offer.client) — لازم عشان ملكية العميل على المسار
  try { D.db.prepare('INSERT INTO offers(code,date,client,created_at) VALUES(?,?,?,?)').run('OF-1', D.now().slice(0, 10), 'PT-1', t); } catch (e) { }
  const mkOp = (code, offer) => D.db.prepare('INSERT INTO operations(code,status,driver,truck,start_date,has_custody,from_place_id,offer,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
    .run(code, 'تم التحميل', 'DR-1', 'TR-1', D.now().slice(0, 10), 'نعم', 'PL-1', offer || null, t);
  mkOp('OP-1', 'OF-1');   // النقلة اللي عليها مسار الورقي
  mkOp('OP-2', null);     // النقلة اللي عليها الإلكتروني بس
  for (const op of ['OP-1', 'OP-2']) {
    D.db.prepare('INSERT INTO driver_stage_events(client_event_id,trip_code,stage,kind,action,captured_at,received_at,actor) VALUES(?,?,?,?,?,?,?,?)')
      .run('ev-' + op, op, 'arrive_load', 'stage', 'tap', '2026-12-20T06:15:00.000Z', D.now(), 'driver1');
    D.db.prepare('INSERT INTO op_stage_events(op,stage,event_at,recorded_at,by_user,by_role,lat,lng) VALUES(?,?,?,?,?,?,?,?)')
      .run(op, 7, '2026-12-20T06:15:00.000Z', D.now(), 'driver1', 'driver', 30.2, 31.5);
    D.db.prepare('INSERT INTO custody(code,date,operation,side,amount,created_at) VALUES(?,?,?,?,?,?)')
      .run('CU-' + op, D.now().slice(0, 10), op, 'العميل والمورد', 5000, t);
  }
}

function cond(g, key) { return (g.conditions || []).find((x) => x.key === key) || {}; }
const mkErr = (code, dflt) => (m) => { const e = new Error(m || dflt); e.status = code; throw e; };
async function callRoute(p, method, u, body) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
  try { const handled = await CF.route({ req, res, p, method, u, send, readBody: async () => body || {}, bad: mkErr(400, 'bad'), nf: mkErr(404, 'nf'), forbid: mkErr(403, 'forbid') }); return { handled, status: res.status, payload: res.payload, error: null }; }
  catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message }; }
}

(async () => {
  seed();
  resetCfg();

  console.log('== CUSTODYACK-ELECTRONIC-FIRST: القرار (٧) مابقاش معلّق ==');
  let c = CF.cfg();
  ok('الافتراضي: القرار متقرر (decided) ومش «مؤقت»', c.decided === true && c.temporary === false, { decided: c.decided, temporary: c.temporary });
  ok('مفيش سؤال معلّق في العرض', c.pending_decision === null, c.pending_decision);
  ok('القرار نفسه متسجل في العرض (إلكتروني أساس + ورقي بطلب العميل)', !!c.decision && /إلكتروني/.test(c.decision.text) && /يطلبه/.test(c.decision.text), c.decision);
  ok('العلم إن الإلكتروني دايماً مسموح والورقي بطلب', c.electronic_always === true && c.paper_on_request === true, { e: c.electronic_always, p: c.paper_on_request });

  console.log('== CUSTODYACK-ELECTRONIC-FIRST: الورقي مش شرط — الإلكتروني بيشتغل على أي إعداد ==');
  set('custody_client_ack_mode', 'paper');   // أقصى حالة: الإعداد نفسه بيقول «ورقي»
  let el = null, elErr = null;
  try { el = CF.recordClientAck('OP-2', { mode: 'electronic', signer_kind: 'client', signer_name: 'أحمد — المشتريات', by_user: 'client1', ip: '10.0.0.5' }); } catch (e) { elErr = e.message; }
  ok('الإقرار الإلكتروني اتسجل رغم إن إعداد المسار «ورقي»', !!el && el.mode === 'electronic', elErr || el);
  CF.recordDriverAck('OP-2', { stage: 'قبل التحرك', by_user: 'driver1', at: '2026-12-20T06:40:00.000Z' });
  let g2 = CF.gate('OP-2');
  ok('بوابة التحرك اتفتحت بالإلكتروني بس (مفيش طلب ورقي خالص)', g2.ok === true && cond(g2, 'client_ack').ok === true, g2.blocked.join(' · '));
  ok('العرض بيقول الإلكتروني متاح دايماً والورقي مش متاح', (() => { const s = CF.summary('OP-2'); return s.can.client_ack_electronic === true && s.can.client_ack_paper === false; })(), CF.summary('OP-2').can);
  resetCfg();

  console.log('== CUSTODYACK-ELECTRONIC-FIRST: الورقي مش بديل — لازم طلب مسجّل من العميل ==');
  CF.recordDriverAck('OP-1', { stage: 'قبل التحرك', by_user: 'driver1', at: '2026-12-20T06:40:00.000Z' });
  set('custody_client_ack_mode', 'both');   // أوسع إعداد: كان بيخلي الورقي بديل جاهز
  ok('قبل أي طلب: مفيش طلب ورقي على النقلة', preqOf('OP-1') === null, preqOf('OP-1'));
  ok('قبل أي طلب: الورقي مش متاح في العرض', CF.summary('OP-1').can.client_ack_paper === false, CF.summary('OP-1').can);
  throws(() => CF.recordClientAck('OP-1', { mode: 'paper', signer_kind: 'client', signer_name: 'أحمد', signer_role: 'مدير', doc_no: 'PAP-2026-77', by_user: 'ops1' }), /يطلبه/, 'إقرار ورقي بمستند كامل ومن غير طلب عميل = مرفوض');
  throws(() => CF.recordClientAck('OP-1', { mode: 'paper', signer_kind: 'client', signer_name: 'أحمد', by_user: 'ops1' }), /يطلبه|مستند/, 'إقرار ورقي من غير مستند ومن غير طلب = مرفوض');
  ok('مفيش إقرار ورقي اتسجل بالغلط', CF.ackOf('OP-1', 'client') === null, CF.ackOf('OP-1', 'client'));
  throws(() => reqPaper('OP-1', { user: 'ops1', source: 'staff' }), /اسم العميل/, 'الستاف مايسجّلش طلب ورقي من غير ما يسمّي مين طلبه');

  console.log('== CUSTODYACK-ELECTRONIC-FIRST: طلب العميل من التطبيق ==');
  let r = await callRoute(['custody', 'OP-1', 'paper-request'], 'POST', OTHER_CLIENT, {});
  ok('عميل تاني (مش صاحب النقلة) مايطلبش ورقي (403)', r.status === 403, r);
  r = await callRoute(['custody', 'OP-1', 'paper-request'], 'POST', CLIENT, { note: 'محتاج إقرار ورقي موقّع للبنك' });
  ok('العميل صاحب النقلة بيطلب الورقي من التطبيق (200)', r.status === 200 && r.payload && r.payload.ok === true, r.error || r.payload);
  const preq = preqOf('OP-1');
  ok('الطلب اتسجل باسم العميل ومصدره التطبيق', !!preq && preq.requested_by === CLIENT.name && preq.source === 'client-app', preq);
  ok('بعد الطلب: الورقي بقى متاح في العرض', CF.summary('OP-1').can.client_ack_paper === true, CF.summary('OP-1').can);

  console.log('== CUSTODYACK-ELECTRONIC-FIRST: الإقرار الورقي بعد الطلب ==');
  const pack = CF.recordClientAck('OP-1', { mode: 'paper', signer_kind: 'client', signer_name: 'أحمد', signer_role: 'مدير', doc_no: 'PAP-2026-77', by_user: 'ops1' });
  ok('الورقي بمستند + طلب مسجّل اتسجل', pack.mode === 'paper' && pack.doc_no === 'PAP-2026-77', pack);
  let g1 = CF.gate('OP-1');
  ok('البوابة مفتوحة على الإقرار الورقي المطلوب', g1.ok === true && cond(g1, 'client_ack').ok === true, g1.blocked.join(' · '));

  console.log('== CUSTODYACK-ELECTRONIC-FIRST: الرفض على السيرفر مش في الشاشة ==');
  try { D.db.prepare("UPDATE custody_paper_requests SET void=1 WHERE operation='OP-1'").run(); } catch (e) { /* النسخة القديمة ماعندهاش الجدول — الفشل هيبان في الفحوص اللي بعده */ }
  g1 = CF.gate('OP-1');
  ok('لو الطلب اتلغى: البوابة تقفل على الورقي', g1.ok === false && cond(g1, 'client_ack').ok === false, g1.blocked.join(' · '));
  ok('السبب مكتوب: من غير طلب مسجّل من العميل', /طلب/.test(String(cond(g1, 'client_ack').reason || '')), cond(g1, 'client_ack'));
  // ٣١ ديسمبر ٢٠٢٦: `custodyflow.writeAck` بيرفض استبدال إقرار **ساري وموقّع** بإقرار تاني
  // («الإقرار الموقّع مايتغيّرش») — حماية سجل، مش رفض للعميل. الإقرار الإلكتروني نفسه متغطي في أول الفحص
  // على نقلة من غير إقرار. هنا بنتأكد إن الحماية شغالة والباب مش مفتوح لإعادة الكتابة.
  let _dup = null;
  try { CF.recordClientAck('OP-1', { mode: 'electronic', signer_kind: 'client', signer_name: 'أحمد', by_user: 'client1' }); }
  catch (e) { _dup = e; }
  ok('إقرار ساري موجود مايتستبدلش بالسكوت (حماية السجل)', !!_dup && /مايتغيّرش|بالفعل/.test(String(_dup.message)), _dup && _dup.message);
  g1 = CF.gate('OP-1');
  ok('والبوابة مقفولة بسبب الطلب الملغي (مش بسبب الإقرار)', g1.ok === false && /طلب/.test(String(cond(g1, 'client_ack').reason || '')), g1.blocked.join(' · '));

  console.log('== CUSTODYACK-ELECTRONIC-FIRST: طلب الستاف (العميل طلب بالتليفون) ==');
  const cnt = () => { try { return D.db.prepare("SELECT COUNT(*) c FROM custody_paper_requests WHERE operation='OP-1'").get().c; } catch (e) { return -1; } };
  const before = cnt();
  r = await callRoute(['custody', 'OP-1', 'paper-request'], 'POST', OPS, {});
  ok('الستاف من غير اسم العميل = 400', r.status === 400, r);
  r = await callRoute(['custody', 'OP-1', 'paper-request'], 'POST', OPS, { requested_by: 'أحمد — المشتريات', note: 'طلب بالتليفون' });
  ok('الستاف بيسجّل الطلب باسم العميل (200)', r.status === 200 && r.payload && r.payload.paper_request, r.error || r.payload);
  ok('الطلب واحد لكل نقلة (مفيش تكرار)', cnt() === before + 1, { before, after: cnt() });

  // ---- تغطية كانت بتقع في custody-wp13.test.cjs بعد سطر ١١٧ (الملف ده بقى بيقف عند القرار ٧ القديم) ----
  console.log('== CUSTODYACK-ELECTRONIC-FIRST: التفويض والإلغاء والصلاحيات (تغطية محوّلة من custody-wp13) ==');
  // ٣١ ديسمبر ٢٠٢٦: OP-2 عليه إقرار عميل ساري من فوق (سطر ٩٠)، و`writeAck` بيرفض استبدال إقرار ساري.
  // بنلغي القديم الأول (نفس اللي الفحص بيعمله بعدين) عشان نجرّب إقرار المفوَّض على نظافة.
  CF.voidAck('OP-2', 'client', { reason: 'تجربة إقرار المفوَّض', by_user: 'admin1' });
  resetCfg(); set('custody_client_ack_signer', 'delegate');
  throws(() => CF.recordClientAck('OP-2', { mode: 'electronic', signer_kind: 'client', signer_name: 'أحمد', by_user: 'client1' }), /المفوَّض/, 'إعداد «المفوَّض بس» بيرفض إقرار العميل نفسه');
  const dack = CF.recordClientAck('OP-2', { mode: 'electronic', signer_kind: 'delegate', signer_name: 'منى', signer_role: 'محاسبة العميل', by_user: 'client1' });
  ok('إقرار المفوَّض اتسجل (إلكتروني)', dack.signer_kind === 'delegate', dack);
  ok('من غير تفويض مكتوب: الشرط الرابع ✗', cond(CF.gate('OP-2'), 'delegation').ok === false, cond(CF.gate('OP-2'), 'delegation'));
  const dg = CF.recordDelegation('OP-2', { name: 'منى', role: 'محاسبة العميل', at: '2026-12-19T09:00:00.000Z', doc: 'POA-2026-5', by_user: 'ops1' });
  ok('التفويض اتسجل بالاسم والصفة والوقت', dg.name === 'منى' && !!dg.at, dg);
  ok('بعد التفويض البوابة اتفتحت', CF.gate('OP-2').ok === true, CF.gate('OP-2').blocked.join(' · '));
  resetCfg();
  CF.voidAck('OP-2', 'client', { reason: 'توقيع غلط على مستند تاني', by_user: 'admin1' });
  ok('بعد إلغاء إقرار العميل البوابة قفلت', CF.gate('OP-2').ok === false && /إقرار العميل/.test(CF.gate('OP-2').blocked.join(' ')), CF.gate('OP-2').blocked.join(' · '));
  ok('الإقرار القديم فضل في الجدول كسجل (مفيش حذف)', D.db.prepare("SELECT COUNT(*) c FROM custody_acks WHERE operation='OP-2' AND party='client'").get().c >= 2);
  const SALES = { username: 'sales1', role: 'sales', name: 'مبيعات' };
  r = await callRoute(['custody', 'OP-2', 'client-ack'], 'POST', SALES, { signer_name: 'حد', doc_no: 'X-1' });
  ok('المبيعات ميعملهاش إقرار عهدة (403)', r.status === 403, r);
  r = await callRoute(['operations', 'OP-2', 'custody-state'], 'GET', OPS);
  ok('حالة العهدة بتترجع للستاف (200)', r.status === 200 && r.payload && r.payload.gate && r.payload.gate.required === true, r.status);
  r = await callRoute(['operations', 'OP-2', 'custody-state'], 'GET', { username: 'd1', role: 'driver' });
  ok('السواق ميشوفش مسار الستاف (403)', r.status === 403, r.status);
  r = await callRoute(['custody', 'OP-2', 'client-ack'], 'DELETE', OPS, { reason: 'سبب تجريبي' });
  ok('إلغاء الإقرار للإدارة فقط (403 للأوبريشن)', r.status === 403, r.status);
  r = await callRoute(['custody', 'OP-1', 'client-ack'], 'DELETE', { username: 'admin1', role: 'admin' }, { reason: 'سبب تجريبي للإلغاء' });
  ok('الأدمن بيلغي الإقرار (200)', r.status === 200 && r.payload && r.payload.ok === true, r.error || r.payload);

  console.log('== CUSTODYACK-ELECTRONIC-FIRST: الربط في الكود (ملف:سطر) ==');
  const src = fs.readFileSync(path.join(__dirname, '..', 'custodyflow.js'), 'utf8');
  ok('مفيش رفض للإقرار الإلكتروني بسبب الإعداد', !/المسار الإلكتروني مقفول/.test(src));
  ok('recordClientAck بيشترط طلب ورقي مسجّل قبل الورقي', /mode === 'paper' && !preq/.test(src));
  ok('البوابة بتقرا طلب الورقي (paperReqOk)', /paperReqOk/.test(src) && /paperRequest\(code\)/.test(src));
  ok('جدول طلبات الورقي موجود في القاعدة', (() => { try { return D.db.prepare('PRAGMA table_info("custody_paper_requests")').all().length > 0; } catch (e) { return false; } })());
  ok('القرار متصدّر من الموديول (DECISION)', !!CF.DECISION && CF.DECISION.at === '2026-12-28', CF.DECISION);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
