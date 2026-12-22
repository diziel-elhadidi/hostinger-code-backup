'use strict';
// ============================================================================
// UJ-NT-01 · UJ-NT-03 · UJ-NT-04 · UJ-NT-07 — سياسة الإشعارات بقت قابلة للتفعيل من الـAPI
//   القديم: notif_priority / notif_quiet / notif_whatsapp مش في KNOWN في server.js،
//   فكل PUT /api/settings كان بيرجع 400 «مفتاح إعداد غير معروف» — الميزة كلها مقفولة.
//   الجديد: المفاتيح الثلاثة في KNOWN + تحقق كامل في notify.validatePolicyPatch.
//   node test/uj-nt-policy-settings.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-nt-policy-set-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const N = require(path.join(ROOT, 'notify'));

// ---------- ١) المفاتيح الثلاثة موجودة في KNOWN (وإلا الـAPI بيرفضها 400) ----------
const src = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const knownLine = (src.split('\n').find((l) => l.includes('const KNOWN = [')) || '');
for (const k of ['notif_priority', 'notif_quiet', 'notif_whatsapp']) ok(knownLine.includes("'" + k + "'"), 'المفتاح ' + k + ' في KNOWN', knownLine.length);
ok(/validatePolicyPatch/.test(src), 'server.js بيستخدم تحقق notify.validatePolicyPatch');

// ---------- ٢) الأولويات (UJ-NT-03) ----------
let r = N.validatePolicyPatch({ notif_priority: { trip: 'URGENT', billing: ' low ' } });
ok(r.ok && r.patch.notif_priority.trip === 'urgent' && r.patch.notif_priority.billing === 'low', 'أولويات صحيحة بتتنضف وتتحفظ', JSON.stringify(r.patch));
r = N.validatePolicyPatch({ notif_priority: { trip: 'عاجل' } });
ok(!r.ok && /urgent/.test(r.error), 'أولوية غير معروفة بترفض برسالة فيها المسموح', r.error);
r = N.validatePolicyPatch({ notif_priority: ['trip'] });
ok(!r.ok, 'أولويات بشكل غلط (مصفوفة) بترفض');

// ---------- ٣) مواعيد الصمت (UJ-NT-04) ----------
r = N.validatePolicyPatch({ notif_quiet: { from: '23:0', to: '7:00', tz: 'Africa/Cairo' } });
ok(!r.ok, 'ساعة ناقصة (23:0) بترفض', r.error);
r = N.validatePolicyPatch({ notif_quiet: { from: '23:00', to: '07:00', tz: 'Africa/Cairo' } });
ok(r.ok && r.patch.notif_quiet.from === '23:00' && r.patch.notif_quiet.to === '07:00', 'نافذة صمت صحيحة بتتقبل', JSON.stringify(r.patch));
r = N.validatePolicyPatch({ notif_quiet: { from: '23:00' } });
ok(!r.ok && /الاتنين/.test(r.error), '«من» من غير «إلى» بترفض', r.error);
r = N.validatePolicyPatch({ notif_quiet: { from: '08:00', to: '08:00' } });
ok(!r.ok, 'نفس الوقت من/إلى بترفض');
r = N.validatePolicyPatch({ notif_quiet: { from: '23:00', to: '07:00', tz: 'Mars/Olympus' } });
ok(!r.ok && /التوقيت/.test(r.error), 'توقيت غير معروف بترفض', r.error);
r = N.validatePolicyPatch({ notif_quiet: { from: '', to: '' } });
ok(r.ok && JSON.stringify(r.patch.notif_quiet) === '{}', 'تفريغ الاتنين = قفل الميزة', JSON.stringify(r.patch));

// ---------- ٤) واتساب (UJ-NT-07 / UJ-NT-01) ----------
r = N.validatePolicyPatch({ notif_whatsapp: { enabled: true } });
ok(!r.ok && /endpoint/.test(r.error), 'تفعيل واتساب بلا endpoint بترفض', r.error);
r = N.validatePolicyPatch({ notif_whatsapp: { enabled: true, endpoint: 'http://insecure.example' } });
ok(!r.ok && /https/.test(r.error), 'endpoint مش https بترفض', r.error);
r = N.validatePolicyPatch({ notif_whatsapp: { enabled: true, provider: 'twilio', endpoint: 'https://wa.example/send' } });
ok(!r.ok && /provider/.test(r.error), 'مزوّد غير مدعوم بترفض', r.error);
r = N.validatePolicyPatch({ notif_whatsapp: { enabled: true, provider: 'meta', endpoint: 'https://graph.example/v1/messages', sender: '+201000000000', token: 'TOK-123' } });
ok(r.ok && r.patch.notif_whatsapp.enabled === true && r.patch.wa_token === 'TOK-123', 'إعداد واتساب صحيح بيتقبل (والتوكن بيروح للخزنة مش للإعدادات)', JSON.stringify(r.patch));
ok(!('token' in r.patch.notif_whatsapp), 'التوكن مش متخزن جوه الإعدادات', JSON.stringify(r.patch.notif_whatsapp));

// ---------- ٥) الحفظ بيغيّر السياسة الفعلية اللي الإشعارات بتقراها ----------
D.setSetting('notif_priority', { trip: 'urgent' });
D.setSetting('notif_quiet', { from: '23:00', to: '07:00', tz: 'Africa/Cairo' });
D.setSetting('notif_whatsapp', { enabled: true, provider: 'meta', endpoint: 'https://graph.example/v1/messages', sender: null });
const pol = N.notifPolicy();
ok(pol.priorities.trip === 'urgent', 'السياسة بقت بتقرا أولوية الرحلات من الإعدادات', JSON.stringify(pol.priorities));
ok(pol.quiet.from === 23 * 60 && pol.quiet.to === 7 * 60, 'السياسة بقت بتقرا مواعيد الصمت', JSON.stringify(pol.quiet));
ok(pol.whatsapp.enabled === true && pol.whatsapp.provider === 'meta', 'السياسة بقت بتقرا إعداد واتساب', JSON.stringify(pol.whatsapp));

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
