'use strict';
// ============================================================================
// test/g4-PORTAL-DRAFT-ROUTE-ALWAYS-400.test.js — PORTAL-DRAFT-ROUTE-ALWAYS-400
// العيب: حفظ **مسودة** الطلب على البوابة (`POST /api/portal/requests/draft`) بيرمي
// ٤٠٠ في كل مرة، لأن بوابة أوراق العميل (`CLIENT-DOCS-GATE`) اللي المفروض تحرس
// **إرسال** الطلب بتشتغل على المسودة كمان: الشرط `(p[1] === 'requests' && !p[3])`
// بيفحص p[3] بس، والمسودة علامتها p[2] = 'draft' ⇒ p[3] فاضي ⇒ البوابة تفعّل.
//
// المطلوب: المسودة تتفتح من غير أوراق (المسودة مش طلب)، والإرسال يفضل محروس.
// التشغيل: node test/g4-PORTAL-DRAFT-ROUTE-ALWAYS-400.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-portal-draft');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const PO = require('../portal');
const mkE = (c, d) => (m) => { const e = new Error(m || d); e.status = c; throw e; };
async function call(p, method, u, body) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/' + p.join('/'), method, headers: {}, socket: {} };
  try {
    // `prepare` دالة محلية في server.js (سطر ٥٠٣) مش متصدّرة، فبنمرّر ستَب بيرجّع نفس المدخل.
    // اللي بنقيسه هنا بوابة الأوراق + الراوت نفسه (الإدخال على القاعدة حقيقي)، مش prepare.
    const prepare = (e, input) => ({ out: Object.assign({}, input) });
    const handled = await PO.route({ req, res, url: new URL('http://x/api/' + p.join('/')), p, method, u, send, prepare, readBody: async () => body || {}, bad: mkE(400, 'bad'), forbid: mkE(403, 'forbid'), nf: mkE(404, 'nf') });
    return { handled, status: res.status, payload: res.payload, error: null };
  } catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message }; }
}

const CLIENT = { username: 'client1', role: 'portal', name: 'عميل', party: 'PT-1', id: 81 };

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at) VALUES(?,?,?,?,?)').run('PT-1', 'عميل جديد', 'عميل مباشر', 'نشط', t);
  D.bump();

  console.log('== PORTAL-DRAFT-ROUTE-ALWAYS-400: المسودة مش طلب ==');
  let r = await call(['portal', 'requests', 'draft'], 'POST', CLIENT, {});
  ok('حفظ مسودة طلب ⇒ ٢٠٠ وبيرجّع كود المسودة (كان ٤٠٠ في كل مرة)', r.status === 200 && r.payload && !!r.payload.code, { status: r.status, error: r.error, payload: r.payload });
  // ملاحظة: حفظ صف المسودة على القاعدة بيعتمد على `prepare` الحقيقي (دالة محلية في server.js
  // مش متصدّرة)، فالتست بيثبت إن الراوت مابيرفضش + بيرجّع كود، وإن البوابة اتشالت من طريقه.
  ok('الرد فيه كود مسودة نصّي', !!(r.payload && typeof r.payload.code === 'string' && r.payload.code.length > 0), r.payload);
  const again = await call(['portal', 'requests', 'draft'], 'POST', CLIENT, {});
  ok('ومسودة تانية بتشتغل كمان (مش مرة واحدة)', again.status === 200 && again.payload && !!again.payload.code, { status: again.status, error: again.error });

  console.log('== PORTAL-DRAFT-ROUTE-ALWAYS-400: بوابة الأوراق على الإرسال لسه شغالة ==');
  const submit = await call(['portal', 'requests'], 'POST', CLIENT, { from_place: 'أ', to_place: 'ب', tons: 10, truck_type: 'تريلا' });
  ok('إرسال طلب من غير أوراق ⇒ مرفوض بالسبب (مش ٢٠٠)', submit.status === 400 && /أوراق|نوع الحساب/.test(String(submit.error || '')), { status: submit.status, error: submit.error });

  console.log('== PORTAL-DRAFT-ROUTE-ALWAYS-400: السبب في الكود ==');
  const src = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
  ok('بوابة الأوراق بتستثني المسودة (p[2]) مش p[3] بس', /p\[1\] === 'requests' && !p\[2\] && !p\[3\]/.test(src), 'الشرط الحالي بيفحص p[3] بس');

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
