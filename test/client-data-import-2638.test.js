'use strict';
// ============================================================================
// 2638 CLIENT-DATA-IMPORT — استيراد بيانات العميل
//
// قاعدة القرار (محمد ٢٨ ديسمبر عبر main): **استيراد مرجعية بس** —
// مفيش أوامر ولا نقلات ولا قيود ولا نقاط سابقة.
//
//   - الأنواع المسموحة: أماكني · أنواع بضاعتي · جهات الاتصال.
//   - أنواع الحركات (offers/operations/ledger/…) ⇒ مرفوضة برسالة القاعدة، ومفيش كتابة.
//   - الصف الغلط بيترفض لوحده بسطر وسببه (الملف كله ما بيترماش).
//   - معاينة قبل الحفظ، والملف المرفوض بيتنزّل فيه نفس الأسباب.
//   - كل صف بيتكتب على عميل الجلسة — مش على اسم مبعوت في الملف.
//
// التشغيل: node test/client-data-import-2638.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-import2638');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PO = require('../portal');
const CI = require('../clientimport');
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
const CL = { id: 701, username: 'imp-a', role: 'portal', party: 'PT-IMP' };

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,created_at) VALUES(?,?,?,?,?,?)').run('PT-IMP', 'عميل استيراد', 'عميل مباشر', 'نشط', 'فرد', t);
  D.db.prepare('INSERT INTO users(id,username,role,party,active,created_at) VALUES(?,?,?,?,?,?)').run(701, 'imp-a', 'portal', 'PT-IMP', 1, t);
  D.bump();

  console.log('== ١) الأنواع: مرجعية بس ==');
  const k = await call(['portal', 'import'], 'GET', CL);
  ok('قايمة الأنواع بترد ٢٠٠', k.status === 200, JSON.stringify({ s: k.status, e: k.error }));
  const kinds = (k.payload && k.payload.kinds || []).map((x) => x.kind);
  ok('الأنواع المسموحة: أماكن · بضاعة · جهات اتصال', JSON.stringify(kinds.sort()) === JSON.stringify(['cargo_types', 'contacts', 'places']), JSON.stringify(kinds));
  for (const bad of ['offers', 'operations', 'ledger', 'track_points', 'invoices', 'custody']) {
    const r = await call(['portal', 'import', 'preview'], 'POST', CL, { kind: bad, csv: 'x,y\n1,2' });
    ok('نوع حركة «' + bad + '» ⇒ مرفوض ٤٠٠', r.status === 400, JSON.stringify({ s: r.status }));
    ok('رسالة القاعدة واضحة («' + bad + '»)', !!(r.payload && /استيراد مرجعية بس/.test(String(r.payload.message))), r.payload && r.payload.message);
  }
  ok('مفيش أي صف اتكتب من الأنواع المرفوضة', D.db.prepare('SELECT COUNT(*) c FROM offers').get().c === 0, D.db.prepare('SELECT COUNT(*) c FROM offers').get().c);

  console.log('== ٢) المعاينة: صف بسطر وسبب ==');
  const csv = 'الاسم,العنوان,المدينة\nمخزن أ,مدينة نصر,القاهرة\n,عنوان بلا اسم,الجيزة\nمخزن ج,,الإسكندرية\n';
  const pv = await call(['portal', 'import', 'preview'], 'POST', CL, { kind: 'places', csv });
  ok('المعاينة بترد ٢٠٠', pv.status === 200, JSON.stringify({ s: pv.status, e: pv.error }));
  ok('الصفوف السليمة اتعدّت', !!(pv.payload && pv.payload.valid.length === 2), JSON.stringify(pv.payload && pv.payload.valid.length));
  ok('الصف الغلط اترفض لوحده بسبب', !!(pv.payload && pv.payload.rejected.length === 1 && /الاسم/.test(pv.payload.rejected[0].reason)), JSON.stringify(pv.payload && pv.payload.rejected));
  ok('سطر الرفض مظبوط', !!(pv.payload && pv.payload.rejected[0].line === 3), JSON.stringify(pv.payload && pv.payload.rejected[0] && pv.payload.rejected[0].line));
  ok('المعاينة ما كتبتش حاجة', D.db.prepare('SELECT COUNT(*) c FROM client_places WHERE party_code=?').get('PT-IMP').c === 0, 'places count');

  console.log('== ٣) الحفظ ==');
  const cm = await call(['portal', 'import', 'commit'], 'POST', CL, { kind: 'places', csv });
  ok('الحفظ بترد ٢٠٠', cm.status === 200, JSON.stringify({ s: cm.status, e: cm.error }));
  ok('اتكتب ٢ صف', !!(cm.payload && cm.payload.written === 2), JSON.stringify(cm.payload && { w: cm.payload.written, s: cm.payload.skipped }));
  const rows = D.db.prepare('SELECT label, addr, city FROM client_places WHERE party_code=? ORDER BY id').all('PT-IMP');
  ok('الصفوف على عميل الجلسة', rows.length === 2, rows.length);
  ok('العنوان والمدينة اتحفظوا', !!(rows[0] && rows[0].addr === 'مدينة نصر' && rows[0].city === 'القاهرة'), JSON.stringify(rows[0]));
  ok('الملف المرفوض بيتنزّل بنفس الأسباب', !!(cm.payload && typeof cm.payload.rejected_csv === 'string' && /سبب الرفض/.test(cm.payload.rejected_csv) && /الاسم/.test(cm.payload.rejected_csv)), String(cm.payload && cm.payload.rejected_csv).slice(0, 120));

  console.log('== ٤) نفس الملف تاني: مفيش تكرار ==');
  const cm2 = await call(['portal', 'import', 'commit'], 'POST', CL, { kind: 'places', csv });
  ok('الصفوف المتكررة بتتخطى', !!(cm2.payload && cm2.payload.written === 0 && cm2.payload.skipped === 2), JSON.stringify(cm2.payload && { w: cm2.payload.written, s: cm2.payload.skipped }));
  ok('العدد في القاعدة ما زادش', D.db.prepare('SELECT COUNT(*) c FROM client_places WHERE party_code=?').get('PT-IMP').c === 2, 'count');

  console.log('== ٥) أنواع بضاعة وجهات اتصال ==');
  const cc = await call(['portal', 'import', 'commit'], 'POST', CL, { kind: 'cargo_types', csv: 'النوع\nحديد\nأسمنت\n' });
  ok('أنواع البضاعة اتكتبت', !!(cc.payload && cc.payload.written === 2), JSON.stringify(cc.payload && cc.payload.written));
  const ca = await call(['portal', 'import', 'commit'], 'POST', CL, { kind: 'contacts', csv: 'الاسم,العنوان,المدينة\nم. أحمد,١٢ شارع الجيش,طنطا\n' });
  ok('جهات الاتصال اتكتبت', !!(ca.payload && ca.payload.written === 1), JSON.stringify(ca.payload && ca.payload.written));

  console.log('== ٦) ملف بعمود ناقص ==');
  const mc = await call(['portal', 'import', 'preview'], 'POST', CL, { kind: 'places', csv: 'العنوان,المدينة\nشارع,جيزة\n' });
  ok('عمود مطلوب ناقص ⇒ ٤٠٠ برسالة', !!(mc.status === 400 && /ناقص عمود/.test(String(mc.payload && mc.payload.message))), JSON.stringify({ s: mc.status, m: mc.payload && mc.payload.message }));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
