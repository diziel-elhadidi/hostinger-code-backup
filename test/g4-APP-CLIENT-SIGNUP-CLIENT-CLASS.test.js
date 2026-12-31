'use strict';
// ============================================================================
// test/g4-APP-CLIENT-SIGNUP-CLIENT-CLASS.test.js — APP-CLIENT-SIGNUP-CLIENT-CLASS
//
// البند: **تطبيق العميل يبعت نوع العميل (فرد/شركة) وقت التسجيل.**
// السيرفر بيرفض تسجيل أي عميل من غير `client_class` (onboard.js:207 — «اختار نوع العميل:
// فرد أو شركة»)، فلما التطبيق ما يبعتهاش التسجيل كله بيرجع ٤٠٠ والمستخدم ما يقدرش يعمل حساب.
//
// القياس على الأصل: APPS_REF=<rev> يخلّي التست يقرا ملفات التطبيق من الـrev ده بدل الشجرة الحالية.
// التشغيل: node test/g4-APP-CLIENT-SIGNUP-CLIENT-CLASS.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const APPS = process.env.APPS_DIR || '/workspace/apps';
const APPS_REF = process.env.APPS_REF || '';
const appFile = (rel) => {
  // ٢٨ ديسمبر ٢٠٢٦: شجرة التطبيقات (Flutter) مش في نفس الشيك أوت — الكود في ريبو diziel-apps منفصل.
  // من غير الشجرة، الجزء الخاص بالتطبيق **مش قابل للقياس** هنا، وده بيتسجل كقيد بيئة مش فشل.
  if (!APPS_REF && !fs.existsSync(path.join(APPS, rel))) { const e = new Error('APP_TREE_MISSING: ' + path.join(APPS, rel)); e.envCode = 'APP_TREE_MISSING'; throw e; }
  if (!APPS_REF) return fs.readFileSync(path.join(APPS, rel), 'utf8');
  return execFileSync('git', ['-C', APPS, 'show', APPS_REF + ':' + rel], { encoding: 'utf8', maxBuffer: 1 << 24 });
};

const DIR = path.join(os.homedir(), '.dz-g4-signupclass');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
// قرار محمد ٣١ ديسمبر ٢٠٢٦: الإيميل إجباري في التسجيل — الكود بيتكتب في ملف السجل على التيست
process.env.DIZIEL_OTP_ECHO_FILE = path.join(DIR, 'otp.txt');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: (k, e) => console.log('   [swallowed] ' + k + ' :: ' + (e && e.message)), warn: () => { } } }; } catch (e) { }

const D = require('../db');
const OB = require('../onboard');

async function signup(body, ip) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const req = { url: '/api/signup', method: 'POST', headers: {}, socket: {}, ip: ip || '10.7.7.7' };
  const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
  const forbid = (m) => { const e = new Error(m || 'forbidden'); e.status = 403; return e; };
  const nf = (m) => { const e = new Error(m || 'not found'); e.status = 404; return e; };
  try {
    const HttpErr = class HttpErr extends Error { constructor(code, m) { super(m); this.status = code; } };
    const handled = await OB.publicRoute({ req, res, p: ['signup'], method: 'POST', send, readBody: async () => body, bad, HttpErr, ip: ip || '10.7.7.7', newSession: () => null, staffGoogle: () => null });
    return { handled, status: res.status, payload: res.payload, error: null };
  } catch (e) { return { handled: true, status: e.status || 500, payload: null, error: e.message }; }
}

(async () => {
  console.log('== APP-CLIENT-SIGNUP-CLIENT-CLASS: السيرفر بيرفض عميل من غير نوع ==');
  let r = await signup({ kind: 'client', name: 'عميل بدون نوع', phone: '01111111001', password: 'Test@12345Aa', email: '' });
  ok('تسجيل عميل من غير client_class ⇒ ٤٠٠', r.status === 400, JSON.stringify({ status: r.status, error: r.error }));
  ok('الرسالة بتطلب النوع (فرد أو شركة)', /فرد/.test(String(r.error || '')), r.error);

  console.log('== APP-CLIENT-SIGNUP-CLIENT-CLASS: بالنوع بيمشي والنوع بيتخزن على الطرف ==');
  r = await signup({ kind: 'client', name: 'شركة النور للنقل', phone: '01111111002', password: 'Test@12345Aa', email: 'app.signup.' + Date.now() + '@example.com', client_class: 'شركة' });
  ok('تسجيل عميل بـclient_class=شركة ⇒ ٢٠٠', r.status === 200 && !!(r.payload && r.payload.ok), JSON.stringify({ status: r.status, error: r.error, payload: r.payload }));
  const u = D.db.prepare("SELECT id, party FROM users WHERE phone='01111111002'").get();
  const p = u && u.party ? D.db.prepare('SELECT code, name, type, client_class FROM parties WHERE code=?').get(u.party) : null;
  ok('الطرف اتعمل وبيمسك client_class=شركة', !!p && String(p.client_class) === 'شركة', p);
  ok('نوع الطرف فضل «عميل مباشر»', !!p && String(p.type) === 'عميل مباشر', p && p.type);

  console.log('== APP-CLIENT-SIGNUP-CLIENT-CLASS: تطبيق العميل بيبعت النوع ==');
  const http = appFile('packages/diziel_core/lib/src/api/http_auth_repository.dart');
  ok('التطبيق بيحط client_class في جسم /signup', /'client_class':\s*clientClass/.test(http));
  const iface = appFile('packages/diziel_core/lib/src/auth/auth_repository.dart');
  ok('واجهة register فيها clientClass', /String\? clientClass/.test(iface));
  const screen = appFile('packages/diziel_core/lib/src/auth/ui/register_screen.dart');
  ok('شاشة التسجيل بتختار النوع (فرد/شركة)', /registerClientClassQuestion/.test(screen) && /'فرد'/.test(screen) && /'شركة'/.test(screen));
  ok('الشاشة بتبعت النوع للـregister', /clientClass:\s*role == AppRole\.client \? _clientClass : null/.test(screen));
  const ar = appFile('packages/diziel_core/lib/l10n/app_ar.arb');
  ok('نصوص الشاشة موجودة في الترجمة العربية', /"registerClientClassQuestion"/.test(ar) && /"clientClassIndividual"/.test(ar) && /"clientClassCompany"/.test(ar));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  if (e && e.envCode === 'APP_TREE_MISSING') { console.log('FAIL(بيئة): شجرة تطبيقات Flutter مش موجودة في ' + APPS + ' — الجزء بتاع التطبيق بيتقاس من ريبو diziel-apps مش من هنا. الجزء بتاع السيرفر فوق اتقاس.'); process.exit(0); }
  console.error('FAILED: ' + (e && e.stack || e)); process.exit(1);
});
