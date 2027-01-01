'use strict';
// ============================================================================
// UJ-NT-SCREENS — شاشات الإشعارات: مواعيد الصمت · الأولويات · واتساب · طابور الوكلاء
//   node test/uj-nt-screens.test.js
//
// العيب اللي بيتقفل: notify.js بيقرا settings.notif_quiet / notif_priority / notif_whatsapp
// ومفيش أي ذكر ليهم في public/app.js (صفر شاشة)، وطابور واتساب الوكلاء (agentwa.js) مالهوش شاشة خالص.
// التيست بيثبت: البانل موجود وبيبعت الشكل اللي notify.js متوقعه، والشاشة الجديدة مربوطة ومحمية.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const { loadAllowed } = require('./_navgate');

const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const notify = fs.readFileSync(path.join(ROOT, 'notify.js'), 'utf8');
const g = loadAllowed(ROOT);

t('بانل الإشعارات موجود في شاشة الإعدادات', () => {
  ok(app.includes('function notifPanel('), 'الدالة مش موجودة');
  ok(/main\.appendChild\(notifPanel\(s\)\)/.test(app), 'البانل مش متوصّل بشاشة الإعدادات');
});
t('مواعيد الصمت بتتحفظ بالشكل اللي notify.js بيقراه', () => {
  ok(/notif_quiet: qOn\.checked \? \{ from: qFrom\.value, to: qTo\.value, tz: 'Africa\/Cairo' \}/.test(app), 'شكل notif_quiet مش مطابق');
  ok(/notif_quiet/.test(notify), 'notify.js مش بيقرا notif_quiet');
});
t('أولويات الإشعار بتتحفظ من مفاتيح حقيقية', () => {
  ok(/api\('notify\/keys'\)/.test(app), 'الشاشة مش بتقرا /api/notify/keys');
  ok(/notif_priority: Object\.fromEntries/.test(app), 'notif_priority مش بيتبعت');
  ok(/without_priority/.test(notify), 'السيرفر مش بيرجّع without_priority');
});
t('إشعارات واتساب بتتحفظ بالشكل اللي notify.js بيقراه', () => {
  ok(/notif_whatsapp: \{ enabled: waOn\.checked, provider: waProv\.value\.trim\(\), endpoint: waEnd\.value\.trim\(\), sender: waSender\.value\.trim\(\) \}/.test(app), 'شكل notif_whatsapp مش مطابق');
  ok(/notif_whatsapp/.test(notify), 'notify.js مش بيقرا notif_whatsapp');
});
t('التوكن مش بيتكتب في الشاشة بعد الحفظ', () => {
  ok(/waToken\.value = '';/.test(app), 'التوكن بيفضل في الخانة');
  ok(/type: 'password'/.test(app), 'خانة التوكن مش مخفية');
});
t('شاشة طابور واتساب الوكلاء موجودة ومربوطة', () => {
  ok(app.includes('async function pageAgentWa('), 'الدالة مش موجودة');
  ok(/k === 'agentwa'\) await pageAgentWa\(main\)/.test(app), 'الراوت مش موصّل');
  ok(/api\('agent-wa'\)/.test(app) && /api\('agent-wa\/log/.test(app), 'الشاشة مش بتنادي agent-wa');
  ok(/agent-wa/.test(fs.readFileSync(path.join(ROOT, 'agentwa.js'), 'utf8')), 'السيرفر مش فيه مسار agent-wa');
});
t('الشاشة في القايمة ومحمية بالأدوار الصح', () => {
  ok(app.includes("['agentwa', 'طابور واتساب الوكلاء']"), 'مش في القايمة');
  ok(g.allowed({ role: 'operations' })('agentwa'), 'التشغيل مش شايفها');
  ok(g.allowed({ role: 'admin' })('agentwa'), 'الأدمن مش شايفها');
  ok(!g.allowed({ role: 'driver' })('agentwa'), 'السواق شايفها');
  ok(!g.allowed({ role: 'client' })('agentwa'), 'العميل شايفها');
});

console.log('\nuj-nt-screens: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
