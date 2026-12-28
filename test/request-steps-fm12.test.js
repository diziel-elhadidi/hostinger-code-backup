'use strict';
// ============================================================================
// 1718 FM-12 — طلب النقل الأونلاين في ٣ خطوات
//   ١) بيانات الشحنة  ٢) بيانات التواصل  ٣) إقرار التأمين
//
//   قاعدة محمد: التأمين **إفصاح إجباري، مش شراء إجباري** —
//   مؤمَّن من العميل/الناقل + رقم الوثيقة، أو «بدون تأمين» بإقرار مسؤولية.
//   ومفيش سعر تأمين ولا قسط في أي رد للعميل.
//
// التشغيل: node test/request-steps-fm12.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-fm12');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PO = require('../portal');
const RS = require('../reqsteps');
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
const CL = { id: 901, username: 'fm12-a', role: 'portal', party: 'PT-FM12' };

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run('PT-FM12', 'عميل خطوات', 'عميل مباشر', 'نشط', 'فرد', t);
  D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run(901, 'fm12-a', 'portal', 'PT-FM12', 1, t);
  D.bump();

  console.log('== ١) الحالة: تلات خطوات بالترتيب ==');
  const st0 = await call(['portal', 'request', 'steps'], 'GET', CL);
  ok('الحالة ٢٠٠', st0.status === 200, JSON.stringify({ s: st0.status, e: st0.error }));
  ok('التلات خطوات بالترتيب', !!(st0.payload && JSON.stringify(st0.payload.steps.map((s) => s.key)) === JSON.stringify(['shipment', 'contact', 'insurance'])), JSON.stringify(st0.payload && st0.payload.steps));
  ok('البداية من بيانات الشحنة', !!(st0.payload && st0.payload.next_step === 'shipment' && st0.payload.ready === false), JSON.stringify(st0.payload && st0.payload.next_step));

  console.log('== ٢) خطوة الشحنة ==');
  let r = await call(['portal', 'request', 'steps', 'shipment'], 'POST', CL, { from_place: 'القاهرة' });
  ok('شحنة ناقصة ⇒ ٤٠٠ بالسبب', r.status === 400 && /مكان التسليم/.test(String(r.payload && r.payload.message)), JSON.stringify({ s: r.status, m: r.payload && r.payload.message }));
  r = await call(['portal', 'request', 'steps', 'shipment'], 'POST', CL, { from_place: 'القاهرة', to_place: 'أسيوط', tons: 30 });
  ok('شحنة سليمة ⇒ ٢٠٠ والخطوة اتسجلت', r.status === 200 && r.payload.done.shipment === true, JSON.stringify(r.payload && r.payload.done));
  ok('الخطوة اللي بعدها التواصل', !!(r.payload && r.payload.next_step === 'contact'), r.payload && r.payload.next_step);

  console.log('== ٣) خطوة التواصل ==');
  r = await call(['portal', 'request', 'steps', 'contact'], 'POST', CL, { contact_name: 'م. سامي' });
  ok('تواصل ناقص تليفون ⇒ ٤٠٠', r.status === 400 && /تليفون/.test(String(r.payload && r.payload.message)), JSON.stringify(r.payload && r.payload.message));
  r = await call(['portal', 'request', 'steps', 'contact'], 'POST', CL, { contact_name: 'م. سامي', contact_phone: '01001234567' });
  ok('تواصل سليم ⇒ ٢٠٠', r.status === 200 && r.payload.done.contact === true, JSON.stringify(r.payload && r.payload.done));

  console.log('== ٤) إقرار التأمين: إفصاح إجباري مش شراء ==');
  r = await call(['portal', 'request', 'steps', 'insurance'], 'POST', CL, {});
  ok('من غير إفصاح ⇒ ٤٠٠', r.status === 400 && /إقرار التأمين إجباري/.test(String(r.payload && r.payload.message)), JSON.stringify({ s: r.status, m: r.payload && r.payload.message }));
  r = await call(['portal', 'request', 'steps', 'insurance'], 'POST', CL, { by: 'none' });
  ok('«بدون تأمين» من غير إقرار مسؤولية ⇒ ٤٠٠', r.status === 400 && /إقرار مسؤولية/.test(String(r.payload && r.payload.message)), JSON.stringify(r.payload && r.payload.message));
  r = await call(['portal', 'request', 'steps', 'insurance'], 'POST', CL, { by: 'carrier' });
  ok('مؤمَّن من الناقل بلا رقم وثيقة ⇒ ٤٠٠', r.status === 400 && /رقم الوثيقة/.test(String(r.payload && r.payload.message)), JSON.stringify(r.payload && r.payload.message));
  r = await call(['portal', 'request', 'steps', 'insurance'], 'POST', CL, { by: 'carrier', policy_no: 'POL-9911' });
  ok('مؤمَّن من الناقل برقم وثيقة ⇒ ٢٠٠', r.status === 200 && r.payload.done.insurance === true, JSON.stringify(r.payload && r.payload.done));
  ok('كل الخطوات خلصت ⇒ ready', !!(r.payload && r.payload.ready === true && r.payload.next_step === null), JSON.stringify({ rd: r.payload && r.payload.ready }));

  console.log('== ٥) التسليم: الحمولة جاهزة لنفس مسار إنشاء الطلب ==');
  const sub = await call(['portal', 'request', 'steps', 'submit'], 'POST', CL, {});
  ok('التسليم ٢٠٠', sub.status === 200, JSON.stringify({ s: sub.status, e: sub.error }));
  ok('الحمولة فيها الشحنة والتواصل', !!(sub.payload && sub.payload.shipment && sub.payload.shipment.from_place === 'القاهرة' && sub.payload.contact && sub.payload.contact.phone === '01001234567'), JSON.stringify(sub.payload && { s: sub.payload.shipment, c: sub.payload.contact }));
  ok('إقرار التأمين مرفق', !!(sub.payload && sub.payload.ins_declaration && sub.payload.ins_declaration.by === 'carrier' && sub.payload.ins_declaration.policy_no === 'POL-9911'), JSON.stringify(sub.payload && sub.payload.ins_declaration));
  ok('مفيش مسار إنشاء تاني — بيشاور على الموجود', !!(sub.payload && sub.payload.next && sub.payload.next.path === '/api/portal/requests'), JSON.stringify(sub.payload && sub.payload.next));
  ok('مفيش سعر تأمين في أي رد', !/ins_price|ins_cost|premium|قسط/i.test(JSON.stringify(sub.payload)), 'money');

  console.log('== ٦) الإفصاح بيتسجل على الطلب نفسه ==');
  const v = RS.persistOnOffer('OF-FM12', { by: 'none', ack: true });
  ok('«بدون تأمين» بإقرار ⇒ بيتسجل', v.ok === true && v.by === 'none' && v.ack === true, JSON.stringify(v));
  ok('الطلب مكتوب عليه الإقرار', (() => { D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,created_at) VALUES(?,?,?,?,?,?,?)').run('OF-FM12', t.slice(0, 10), 'PT-FM12', 'القاهرة', 'أسيوط', 'جديد', t); const rr = RS.persistOnOffer('OF-FM12', { by: 'none', ack: true }); const row = D.db.prepare('SELECT ins_declared_by, ins_no_insurance_ack FROM offers WHERE code=?').get('OF-FM12'); return rr.ok && row.ins_declared_by === 'none' && Number(row.ins_no_insurance_ack) === 1; })(), 'row');
  ok('إفصاح ناقص مايتسجلش', RS.persistOnOffer('OF-FM12', { by: 'client' }).ok === false, 'no policy');

  console.log('== ٧) خطوة غلط ==');
  const bad1 = await call(['portal', 'request', 'steps', 'nonsense'], 'POST', CL, {});
  ok('خطوة مش معروفة ⇒ ٤٠٠ بقايمة الخطوات', bad1.status === 400 && /شحنة|shipment/.test(String(bad1.payload && bad1.payload.message)), JSON.stringify(bad1.payload && bad1.payload.message));

  console.log('== ٨) البند بكوده: مكان واحد يخففه لو محمد طلب ==');
  ok('كود البند موجود في الموديول', RS.RULE_CODE === 'INSURANCE-DECLARATION-REQUIRED-FM12', RS.RULE_CODE);
  ok('الإفصاح إجباري افتراضيًا', RS.disclosureRequired() === true, RS.disclosureRequired());
  ok('الرفض بيحمل كود البند', (() => { const v = RS.validateInsurance({}); return v.ok === false && v.rule === RS.RULE_CODE; })(), JSON.stringify(RS.validateInsurance({})));
  ok('المفتاح في meta.DEFAULT_SETTINGS', require('../meta').DEFAULT_SETTINGS.req_insurance_required === true, 'flag');
  // التخفيف: مفتاح واحد false ⇒ الطلب يعدّي من غير إفصاح (ومفيش كود تاني يتلمس)
  const D0 = require('../db');
  const orig = D0.getSettings;
  D0.getSettings = () => ({ req_insurance_required: false });
  try {
    ok('بالمفتاح false: مفيش إفصاح ⇒ بيعدّي', RS.validateInsurance({}).ok === true, JSON.stringify(RS.validateInsurance({})));
    const sv = RS.save('PT-FM12', 'insurance', null);
    ok('وبنسجل الخطوة «متخطية» عشان ما تعلقش الطلب', sv.ok === true, JSON.stringify({ ok: sv.ok }));
    const sb = RS.submit('PT-FM12');
    ok('والتسليم بيعدّي', sb.ok === true, JSON.stringify({ ok: sb.ok, m: sb.message }));
  } finally { D0.getSettings = orig; }

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
