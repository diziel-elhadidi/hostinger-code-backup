'use strict';
// ============================================================================
// test/g4-TRIP-AGREE-CARD.test.js — TRIP-AGREE-CARD
// (أمر main ٢٨ ديسمبر ٢٠٢٦: «بطاقة الاتفاق تعرض سطور linesFor نفسها + الإجمالي =
//  subtotal، من غير أي حقل اسمه المصروفات على العميل، ومن غير أي رقم محسوب في الواجهة».)
//
// الحارس: مجموع سطور البطاقة = `subtotal` اللي الفاتورة بتصدره على نفس النقلة —
// تلات حالات: نقلة عادية · فيها بياتات · فيها عطلة. + التأكيد بالبصمة، والرفض لو
// الأرقام اتغيرت بعد العرض. التشغيل: node test/g4-TRIP-AGREE-CARD.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const throws = (fn, re, label) => { try { const r = fn(); ok(label, false, 'ما رفضش: ' + JSON.stringify(r).slice(0, 200)); } catch (e) { ok(label, re ? re.test(String(e.message)) : true, e.message); } };

const DIR = path.join(os.homedir(), '.dz-test-tripagree');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
let TA; try { TA = require('../tripagree'); } catch (e) { console.log('x TRIP-AGREE-CARD: الموديول مش موجود على النسخة دي (' + e.message + ')'); console.log('\nالنتيجة: 0 ✓ / 1 ✗'); process.exit(1); }
const INV = require('../invoices');
const K = require('../compute');

const CLIENT = { username: 'client1', role: 'portal', name: 'أحمد', party: 'PT-1' };
const OTHER = { username: 'client2', role: 'portal', name: 'تاني', party: 'PT-9' };
const OPS = { username: 'ops1', role: 'operations', name: 'تشغيل' };

function seed() {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-1', 'عميل تجريبي', 'عميل مباشر', 'نشط', t);
  try { D.db.prepare('INSERT INTO offers(code,date,client,created_at) VALUES(?,?,?,?)').run('OF-1', D.now().slice(0, 10), 'PT-1', t); } catch (e) { }
  const mk = (code, extra) => {
    const cols = Object.assign({ code, status: 'جاري التنفيذ', offer: 'OF-1', start_date: D.now().slice(0, 10), c_rate: 1000, qty_plan: 10, c_cur: 'جنيه', created_at: t }, extra || {});
    const keys = Object.keys(cols);
    D.db.prepare('INSERT INTO operations(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => cols[k]));
  };
  mk('OP-A', {});                       // عادية
  mk('OP-B', { c_overnight: 500 });     // فيها بياتات
  mk('OP-C', { c_det_rate: 150, det_load_days: 2 });   // فيها عطلة (c_det محسوبة من c_det_rate × الأيام)
}

const opOf = (code) => K.computeAll().maps.ops.get(code);
const sum = (lines) => Math.round((lines || []).reduce((s, l) => s + Number(l.line_total || 0), 0) * 100) / 100;

(async () => {
  seed();
  const cases = [['OP-A', 'نقلة عادية'], ['OP-B', 'فيها بياتات'], ['OP-C', 'فيها عطلة']];
  for (const [code, label] of cases) {
    const card = TA.card(code);
    const inv = INV.linesFor(opOf(code));
    ok(label + ': سطور البطاقة هي سطور الفاتورة بالحرف', JSON.stringify(card.lines) === JSON.stringify(inv.lines), { card: card.lines, inv: inv.lines });
    ok(label + ': الإجمالي = subtotal اللي الفاتورة بتصدره', Number(card.subtotal) === Number(inv.subtotal), { card: card.subtotal, inv: inv.subtotal });
    ok(label + ': مجموع السطور = الإجمالي (مفيش رقم محسوب في الواجهة)', sum(card.lines) === Number(card.subtotal), { sum: sum(card.lines), subtotal: card.subtotal });
    ok(label + ': مفيش سطر أو حقل اسمه مصروفات على العميل', !Object.keys(card).some((k) => /expense|مصروف/.test(k)) && !(card.lines || []).some((l) => /مصروف/.test(String(l.description || ''))), Object.keys(card));
  }
  const base = TA.card('OP-A');
  ok('البصمة بتتغير لما الأرقام تتغير', base.hash !== TA.card('OP-B').hash);
  ok('البصمة ثابتة على نفس الأرقام', TA.card('OP-A').hash === TA.card('OP-A').hash);

  console.log('== التأكيد: بالبصمة، ومرة واحدة، والرفض لو الأرقام اتغيرت ==');
  ok('قبل التأكيد: بوابة بداية النقلة مقفولة', TA.startGate('OP-A').ok === false && /مابتبدأش/.test(TA.startGate('OP-A').reason), TA.startGate('OP-A'));
  throws(() => TA.confirm({ code: 'OP-A', user: CLIENT }), /البصمة/, 'تأكيد من غير بصمة = مرفوض');
  throws(() => TA.confirm({ code: 'OP-A', user: CLIENT, hash: 'deadbeef' }), /اتغيرت/, 'تأكيد ببصمة مش مطابقة = مرفوض');
  const done = TA.confirm({ code: 'OP-A', user: CLIENT, hash: TA.card('OP-A').hash, device: 'iPhone', ip: '10.0.0.5' });
  ok('التأكيد اتسجل بالاسم والوقت والبصمة والإجمالي', !!done.agreed.at && done.agreed.by === 'client1' && done.agreed.hash === base.hash && Number(done.agreed.total) === Number(base.subtotal) && done.agreed.device === 'iPhone', done.agreed);
  ok('بعد التأكيد: بوابة بداية النقلة اتفتحت', TA.startGate('OP-A').ok === true, TA.startGate('OP-A'));
  throws(() => TA.confirm({ code: 'OP-A', user: CLIENT, hash: TA.card('OP-A').hash }), /بالفعل/, 'تأكيد تاني على نفس النقلة = مرفوض');

  const oldHash = TA.card('OP-B').hash;
  D.db.prepare('UPDATE operations SET c_overnight=900 WHERE code=?').run('OP-B');
  D.bump();
  throws(() => TA.confirm({ code: 'OP-B', user: CLIENT, hash: oldHash }), /اتغيرت/, 'الأرقام اتغيرت بعد العرض ⇒ التأكيد مرفوض');
  ok('الرفض ماسجّلش تأكيد على النقلة', TA.startGate('OP-B').ok === false, TA.startGate('OP-B'));
  const fresh = TA.confirm({ code: 'OP-B', user: CLIENT, hash: TA.card('OP-B').hash });
  ok('بالبصمة الجديدة التأكيد بيمشي', !!fresh.agreed.at);

  console.log('== المسارات والصلاحيات ==');
  const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
  async function callRoute(p, method, u, body) {
    const res = { status: null, payload: null };
    const send = (r, code, payload) => { res.status = code; res.payload = payload; };
    const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
    try { const handled = await TA.route({ req, res, p, method, u, send, readBody: async () => body || {}, bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') }); return { handled, status: res.status, payload: res.payload, error: null }; }
    catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message }; }
  }
  let r = await callRoute(['portal', 'shipments', 'OP-C', 'agreement'], 'GET', CLIENT);
  ok('العميل صاحب النقلة بيقرا البطاقة (200)', r.status === 200 && r.payload && Array.isArray(r.payload.lines) && !!r.payload.hash, r.error || r.status);
  r = await callRoute(['portal', 'shipments', 'OP-C', 'agreement'], 'GET', OTHER);
  ok('عميل تاني مايشوفش البطاقة (403)', r.status === 403, r.status);
  r = await callRoute(['portal', 'shipments', 'OP-C', 'agree', 'confirm'], 'POST', CLIENT, { agree_hash: TA.card('OP-C').hash, device: 'Android' });
  ok('التأكيد من التطبيق بيمشي بالبصمة (200)', r.status === 200 && r.payload && r.payload.agreed && !!r.payload.agreed.at, r.error || r.status);
  r = await callRoute(['portal', 'shipments', 'OP-C', 'agree', 'confirm'], 'POST', OTHER, { agree_hash: 'x' });
  ok('عميل تاني مايأكدش (403)', r.status === 403, r.status);
  r = await callRoute(['ops', 'OP-A', 'agreement'], 'GET', OPS);
  ok('الستاف بيقرا البطاقة (200)', r.status === 200 && r.payload && r.payload.code === 'OP-A', r.error || r.status);
  r = await callRoute(['ops', 'OP-A', 'agreement'], 'GET', CLIENT);
  ok('العميل مايشوفش مسار الستاف (403)', r.status === 403, r.status);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
