'use strict';
// ============================================================================
// CLIENT-BULK-ORDER-EXCEL (بند 2639) — طلب مجمع من ملف
//
// القواعد: الصف الغلط بيترفض **لوحده** بسطر وسببه (الملف ما بيترماش) · معاينة قبل الحفظ ·
// الملف المرفوض بيتنزّل فيه نفس الأسباب · كل صف سليم = طلب.
//
// التشغيل: node test/client-bulk-order-2639.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-bulk2639');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const BO = require('../bulkorder');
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
const CLIENT = { username: 'bulk1', role: 'portal', name: 'عميل مجمع', party: 'PT-K', id: 71 };
const CSV = 'من,إلى,التاريخ,الوزن,البضاعة\n' +
  'القاهرة,أسيوط,2026-12-30,20,أسمنت\n' +
  ',أسيوط,2026-12-30,20,أسمنت\n' +
  'الجيزة,بورسعيد,2026-12-31,خمسة,حديد\n' +
  'طنطا,المنصورة,2026-12-31,12,قمح\n';

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-K', 'عميل مجمع', 'عميل مباشر', 'نشط', t);
  D.bump();

  console.log('== 2639: معاينة ==');
  let r = await call(['portal', 'requests', 'bulk', 'preview'], 'POST', CLIENT, { csv: CSV });
  ok('2639 معاينة ٤ صفوف ⇒ ٢٠٠', r.status === 200, JSON.stringify({ status: r.status, error: r.error }));
  const pv = r.payload || {};
  ok('2639 اتنين سليمين واتنين مرفوضين', pv.total === 4 && pv.valid === 2 && pv.rejected === 2, JSON.stringify({ total: pv.total, valid: pv.valid, rejected: pv.rejected }));
  const bad = (pv.rows || []).filter((x) => !x.ok);
  ok('2639 كل صف مرفوض معاه رقم سطره', bad.length === 2 && bad.every((x) => x.row > 1), JSON.stringify(bad.map((x) => x.row)));
  ok('2639 سبب الرفض مكتوب («من» ناقص)', /من/.test(String(bad[0].errors.join(' '))), JSON.stringify(bad[0]));
  ok('2639 الوزن الغلط اتقال إنه مش رقم', bad.some((x) => /الوزن/.test(String(x.errors.join(' ')))), JSON.stringify(bad.map((x) => x.errors)));
  ok('2639 الملف المرفوض بيتنزّل بنفس الأسباب', /السطر,سبب الرفض/.test(String(pv.rejected_csv)) && (pv.rejected_csv.match(/"/g) || []).length >= 4, pv.rejected_csv);
  ok('2639 المعاينة مابتكتبش أي طلب', Number(D.db.prepare("SELECT COUNT(*) c FROM offers WHERE client='PT-K'").get().c) === 0);

  console.log('== 2639: التنفيذ ==');
  r = await call(['portal', 'requests', 'bulk', 'commit'], 'POST', CLIENT, { csv: CSV });
  ok('2639 تنفيذ ⇒ ٢٠٠', r.status === 200, JSON.stringify({ status: r.status, error: r.error }));
  const cm = r.payload || {};
  ok('2639 اتعمل طلبين بس', cm.created_count === 2 && (cm.created || []).length === 2, JSON.stringify(cm.created));
  ok('2639 المرفوضين اتسجلوا بأسبابهم', cm.rejected_count === 2 && (cm.rejected || []).every((x) => x.errors && x.errors.length), JSON.stringify(cm.rejected));
  const rows = D.db.prepare("SELECT code,from_place,to_place,date,cargo FROM offers WHERE client='PT-K' ORDER BY id").all();
  ok('2639 الصفوف السليمة اتكتبت ببياناتها', rows.length === 2 && rows[0].from_place === 'القاهرة' && rows[0].to_place === 'أسيوط', JSON.stringify(rows));
  ok('2639 المرفوض ما اتكتبش', !rows.some((x) => x.from_place === 'الجيزة'), JSON.stringify(rows.map((x) => x.from_place)));

  console.log('== 2639: حالات ==');
  r = await call(['portal', 'requests', 'bulk', 'preview'], 'POST', CLIENT, { csv: 'من,إلى,التاريخ,الوزن\nالقاهرة,أسيوط,2026-12-30,20\n' });
  ok('2639 ملف كله سليم ⇒ صفر مرفوض', r.payload && r.payload.valid === 1 && r.payload.rejected === 0, JSON.stringify(r.payload && { v: r.payload.valid, r: r.payload.rejected }));
  r = await call(['portal', 'requests', 'bulk', 'preview'], 'POST', CLIENT, { csv: 'من,إلى\n,,\n' });
  ok('2639 ملف كله غلط ⇒ صفر سليم والمرفوض بأسبابه', r.payload && r.payload.valid === 0 && r.payload.rejected >= 1, JSON.stringify(r.payload && { v: r.payload.valid, r: r.payload.rejected }));
  r = await call(['portal', 'requests', 'bulk', 'preview'], 'POST', CLIENT, { csv: '' });
  ok('2639 ملف فاضي ⇒ ٤٠٠ برسالة', r.status === 400, JSON.stringify({ status: r.status, error: r.error }));
  ok('2639 أعمدة إنجليزي بتشتغل', BO.review('from,to,date,weight\nCairo,Assiut,2026-12-30,20').ok === 1);
  ok('2639 المسار محمي بصلاحية الطلبات', /permsForAccount\(u, x\)\.request !== true/.test(fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8')));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
