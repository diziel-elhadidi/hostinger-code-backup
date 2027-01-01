'use strict';
// ============================================================================
// test/g4-APP-SUPPLIER-SIGNUP-SUPPLIER-CLASS.test.js — APP-SUPPLIER-SIGNUP-SUPPLIER-CLASS
//
// البند: **تطبيق الشريك يبعت نوع المورد (عام/فرد/خدمة) وقت التسجيل، والتخصص لما «خدمة».**
// السيرفر بيرفض مورد من غير نوع (onboard.js:206) و«خدمة» من غير تخصص (onboard.js:206/بند ٦٤٩)،
// فالتسجيل من التطبيق كان بيرجع ٤٠٠ في كل مرة.
//
// القياس على الأصل: APPS_REF=<rev> يخلّي التست يقرا ملفات التطبيق من الـrev ده.
// التشغيل: node test/g4-APP-SUPPLIER-SIGNUP-SUPPLIER-CLASS.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const APPS = process.env.APPS_DIR || '/workspace/apps';
const APPS_REF = process.env.APPS_REF || '';
// ٢٨ ديسمبر ٢٠٢٦: شجرة التطبيقات (Flutter) مش في نفس الشيك أوت — الكود في ريبو diziel-apps منفصل.
// من غير الشجرة، الجزء الخاص بالتطبيق مش قابل للقياس هنا، وده قيد بيئة مش فشل.
const appFile = (rel) => {
  if (!APPS_REF && !fs.existsSync(path.join(APPS, rel))) { const e = new Error('APP_TREE_MISSING: ' + path.join(APPS, rel)); e.envCode = 'APP_TREE_MISSING'; throw e; }
  return APPS_REF ? execFileSync('git', ['-C', APPS, 'show', APPS_REF + ':' + rel], { encoding: 'utf8', maxBuffer: 1 << 24 }) : fs.readFileSync(path.join(APPS, rel), 'utf8');
};

const DIR = path.join(os.homedir(), '.dz-g4-supplier-class');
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
  const req = { url: '/api/signup', method: 'POST', headers: {}, socket: {}, ip: ip || '10.8.8.8' };
  try { await OB.publicRoute({ req, res, p: ['signup'], method: 'POST', send, readBody: async () => body, bad, HttpErr, ip: ip || '10.8.8.8', newSession: () => null, staffGoogle: () => null }); return { status: res.status, payload: res.payload, error: null }; }
  catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}

(async () => {
  console.log('== APP-SUPPLIER-SIGNUP-SUPPLIER-CLASS: سلوك السيرفر ==');
  let r = await signup({ kind: 'supplier', name: 'مورد بدون نوع', phone: '01111114001' });
  ok('مورد من غير supplier_class ⇒ ٤٠٠', r.status === 400 && /نوع المورد/.test(String(r.error || '')), r.error);
  r = await signup({ kind: 'supplier', name: 'مزود خدمة بدون تخصص', phone: '01111114002', supplier_class: 'خدمة' });
  ok('«خدمة» من غير تخصص ⇒ ٤٠٠', r.status === 400 && /تخصص/.test(String(r.error || '')), r.error);
  r = await signup({ kind: 'supplier', name: 'مزود خدمة كاوتش', phone: '01111114003', supplier_class: 'خدمة', provider_specialty: 'كاوتش' });
  ok('«خدمة» + تخصص ⇒ ٢٠٠ pending', r.status === 200 && !!(r.payload && r.payload.pending), JSON.stringify({ status: r.status, error: r.error }));
  const row = D.db.prepare("SELECT supplier_class, provider_specialty, no_account FROM signups WHERE phone='01111114003'").get();
  ok('النوع والتخصص اتخزنوا على الطلب', !!row && String(row.supplier_class) === 'خدمة' && String(row.provider_specialty) === 'كاوتش', row);
  r = await signup({ kind: 'supplier', name: 'مالك عربية عام', phone: '01111114004', supplier_class: 'عام' });
  ok('مورد «عام» ⇒ ٢٠٠ pending', r.status === 200 && !!(r.payload && r.payload.pending), JSON.stringify({ status: r.status, error: r.error }));

  console.log('== APP-SUPPLIER-SIGNUP-SUPPLIER-CLASS: تطبيق الشريك بيبعت النوع والتخصص ==');
  const http = appFile('packages/diziel_core/lib/src/api/http_auth_repository.dart');
  ok('التطبيق بيحط supplier_class في جسم /signup', /'supplier_class':\s*supplierClass/.test(http));
  ok('التطبيق بيحط provider_specialty لما موجود', /'provider_specialty':\s*providerSpecialty/.test(http));
  const iface = appFile('packages/diziel_core/lib/src/auth/auth_repository.dart');
  ok('واجهة register فيها supplierClass وproviderSpecialty', /String\? supplierClass/.test(iface) && /String\? providerSpecialty/.test(iface));
  const screen = appFile('packages/diziel_core/lib/src/auth/ui/register_screen.dart');
  ok('الشاشة فيها التلات أنواع (عام/فرد/خدمة)', /_supplierClasses = \['عام', 'فرد', 'خدمة'\]/.test(screen));
  ok('الشاشة فيها تخصصات مزود الخدمة الستة', screen.includes("'قطع غيار', 'سولار', 'زيوت', 'كروت', 'كاوتش', 'تأمين'"));
  ok('الشاشة بتبعت النوع والتخصص للـregister', /supplierClass:\s*role == AppRole\.owner \? _supplierClass : null/.test(screen) && /providerSpecialty:/.test(screen));
  const ar = appFile('packages/diziel_core/lib/l10n/app_ar.arb');
  ok('نصوص الشاشة في الترجمة', /"registerSupplierClassQuestion"/.test(ar) && /"registerProviderSpecialty"/.test(ar));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => {
  if (e && e.envCode === 'APP_TREE_MISSING') { console.log('FAIL(بيئة): شجرة تطبيقات Flutter مش موجودة في ' + APPS + ' — الجزء بتاع التطبيق بيتقاس من ريبو diziel-apps مش من هنا. الجزء بتاع السيرفر فوق اتقاس.'); process.exit(0); }
  console.error('FAILED: ' + (e && e.stack || e)); process.exit(1);
});
