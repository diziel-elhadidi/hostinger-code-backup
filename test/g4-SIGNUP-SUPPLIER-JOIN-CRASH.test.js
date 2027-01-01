'use strict';
// ============================================================================
// test/g4-SIGNUP-SUPPLIER-JOIN-CRASH.test.js — SIGNUP-SUPPLIER-JOIN-CRASH
//
// عيب منفصل اتلقى وأنا بقيس APP-CLIENT-SIGNUP-CLIENT-CLASS:
// `POST /api/signup` لمورد (طلب انضمام من غير باسورد) كان بيرمي ٥٠٠ من عند قاعدة البيانات
// «18 values for 17 columns» — الـINSERT في signups فيه ١٨ علامة استفهام لـ١٧ عمود (onboard.js:221).
// يعني كل طلب انضمام مورد كان بيفشل قبل ما يتسجل.
//
// التشغيل: node test/g4-SIGNUP-SUPPLIER-JOIN-CRASH.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-supplier-join');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const OB = require('../onboard');
async function signup(body, ip) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const HttpErr = class HttpErr extends Error { constructor(code, m) { super(m); this.status = code; } };
  const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
  const req = { url: '/api/signup', method: 'POST', headers: {}, socket: {}, ip: ip || '10.9.9.9' };
  try {
    await OB.publicRoute({ req, res, p: ['signup'], method: 'POST', send, readBody: async () => body, bad, HttpErr, ip: ip || '10.9.9.9', newSession: () => null, staffGoogle: () => null });
    return { status: res.status, payload: res.payload, error: null };
  } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}

(async () => {
  console.log('== SIGNUP-SUPPLIER-JOIN-CRASH: طلب انضمام مورد ==');
  // 2027-01-01 (أمر main): الإيميل بقى **إجباري في التسجيل** بقرار محمد ٣١ ديسمبر ٢٠٢٦
  //   (onboard.js:268 — «الإيميل إجباري في التسجيل»). التيست ده كان بيسجّل من غير إيميل وبيتوقع ٢٠٠،
  //   والمسار بيرد ٤٠٠ «الإيميل مطلوب» — السلوك الجديد صح والتيست بيوصف السلوك القديم.
  //   التحديث: إيميل لكل طلب. الفحوص نفسها ما اتغيّرتش.
  let r = await signup({ kind: 'supplier', name: 'مورد عام للاختبار', phone: '01111113001', supplier_class: 'عام', email: 'sup1@example.com' });
  ok('مورد نوع «عام» من غير باسورد ⇒ ٢٠٠ pending (مش ٥٠٠)', r.status === 200 && !!(r.payload && r.payload.pending), JSON.stringify({ status: r.status, error: r.error, payload: r.payload }));
  const row = D.db.prepare("SELECT kind,name,phone,supplier_class,status,no_account FROM signups WHERE phone='01111113001'").get();
  ok('الصف اتسجل في signups بحالة الانتظار', !!row && String(row.status).length > 0, row);
  ok('supplier_class اتخزن على الصف', !!row && String(row.supplier_class) === 'عام', row && row.supplier_class);
  ok('الطلب مسجل كـ«من غير حساب» (no_account=1)', !!row && Number(row.no_account) === 1, row && row.no_account);

  r = await signup({ kind: 'supplier', name: 'مزود خدمة للاختبار', phone: '01111113002', supplier_class: 'خدمة', provider_specialty: 'قطع غيار', email: 'sup2@example.com' });
  ok('مورد نوع «خدمة» بتخصص ⇒ ٢٠٠ pending', r.status === 200 && !!(r.payload && r.payload.pending), JSON.stringify({ status: r.status, error: r.error }));

  r = await signup({ kind: 'supplier', name: 'مورد بدون نوع', phone: '01111113003', email: 'sup3@example.com' });
  ok('مورد من غير نوع ⇒ ٤٠٠ برسالة واضحة', r.status === 400 && /نوع المورد/.test(String(r.error || '')), r.error);

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
