'use strict';
// ============================================================================
// test/late-penalty-settings.test.js — بند LATE-PENALTY-SETTINGS
//
// العيب القديم: غرامة التأخير (٠٫٥٪/يوم · سقف ١٠٪ · سماح ٤ ساعات) كانت بتتعرض في الشاشة قراءة بس.
// late_delivery كان موجود كإعداد والسيرفر بيقراه، بس مفيش طريقة لتعديله من الشاشة ولا تدقيق على التغيير.
// الإصلاح: التلاتة في شاشة الإعدادات (lateRulesCard) + تحقق على السيرفر + صف تدقيق قبل/بعد.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('latepen');
const { db } = H;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 300) : '')); } };

const uid = H.user('adm-lp', 'admin');
const ck = H.sess(uid);
try { require('../itperms').grant('owner-lp', 'adm-lp', 'settings', 30); } catch (e) { console.log('grant: ' + e.message); }   // قسم الإعدادات محمي بمنحة IT
const LP = require('../latepenalty');

(async () => {
  const d0 = LP.cfg();
  ok(d0.pct_per_day === 0.5 && d0.cap_pct === 10 && d0.grace_hours === 4, 'LATE-PENALTY-SETTINGS: الافتراضي ٠٫٥٪ لكل يوم · سقف ١٠٪ · سماح ٤ ساعات', d0);

  const r = await H.call('PUT', '/api/settings', { cookie: ck, body: { late_delivery: { pct_per_day: 1, cap_pct: 5, grace_hours: 0 } } });
  ok(r.status === 200, 'LATE-PENALTY-SETTINGS: حفظ التلاتة من الإعدادات ٢٠٠', r.status + ' ' + String(r.body || '').slice(0, 160));

  const d1 = LP.cfg();
  ok(d1.pct_per_day === 1 && d1.cap_pct === 5 && d1.grace_hours === 0, 'LATE-PENALTY-SETTINGS: الإعدادات السارية بقت اللي اتحفظ', d1);

  const row = db.prepare("SELECT * FROM audit WHERE action='settings_late_delivery' ORDER BY id DESC LIMIT 1").get();
  ok(!!row, 'LATE-PENALTY-SETTINGS: التعديل اتسجل في التدقيق');
  let det = {}; try { det = JSON.parse((row && row.detail) || '{}'); } catch (e) { det = {}; }
  ok(det && det.before && det.after && det.after.pct_per_day === 1, 'LATE-PENALTY-SETTINGS: التدقيق فيه قبل/بعد', det);
  ok(!!row && String(row.user) === 'adm-lp', 'LATE-PENALTY-SETTINGS: التدقيق فيه مين عدّل', row && row.user);

  // الحساب بيتبع الإعداد: يومين تأخير × ١٪ من ١٠٠٠٠ = ٢٠٠ (والسقف ٥٪ = ٥٠٠)
  const c = LP.calc({ promised: '2026-12-01', actual: '2026-12-03', freight: 10000 });
  ok(c.amount === 200 && c.pct === 2, 'LATE-PENALTY-SETTINGS: الغرامة اتحسبت بالإعداد الجديد', c);

  const bad = await H.call('PUT', '/api/settings', { cookie: ck, body: { late_delivery: { pct_per_day: -1, cap_pct: 5, grace_hours: 0 } } });
  ok(bad.status === 400, 'LATE-PENALTY-SETTINGS: قيمة غير صالحة مرفوضة ٤٠٠', bad.status);
  ok(LP.cfg().pct_per_day === 1, 'LATE-PENALTY-SETTINGS: القيمة المرفوضة ما غيّرتش حاجة');

  // قرار main (٢٥ ديسمبر): النسبتين دول بيحركوا فلوس — نفس درجة vat_rate: خطوة كلمة سر (stepup)
  process.env.DIZIEL_TEST_STEPUP = '1';
  const noPw = await H.call('PUT', '/api/settings', { cookie: ck, body: { late_delivery: { pct_per_day: 2, cap_pct: 5, grace_hours: 0 } } });
  ok(noPw.status === 400, 'LATE-PENALTY-SETTINGS: تعديل النسبة من غير كلمة سر مرفوض (stepup)', noPw.status);
  const withPw = await H.call('PUT', '/api/settings', { cookie: ck, body: { late_delivery: { pct_per_day: 2, cap_pct: 5, grace_hours: 0 }, account_password: 'pw-adm-lp' } });
  ok(withPw.status === 200, 'LATE-PENALTY-SETTINGS: وبكلمة سر حسابك بيعدي', withPw.status + ' ' + String(withPw.body || '').slice(0, 120));
  ok(LP.cfg().pct_per_day === 2, 'LATE-PENALTY-SETTINGS: القيمة اتحفظت بعد التأكيد');
  process.env.DIZIEL_TEST_STEPUP = '';

  const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  ok(/function lateRulesCard\(s\)/.test(APP) && /نسبة الغرامة لكل يوم/.test(APP) && /سقف الغرامة/.test(APP) && /فترة السماح/.test(APP), 'LATE-PENALTY-SETTINGS: التلاتة في شاشة الإعدادات');
  ok(/lateRulesCard\(s\)\)/.test(APP), 'LATE-PENALTY-SETTINGS: الكارت مركّب في صفحة الإعدادات');

  console.log('\n' + (fail ? '✗' : '✓') + ' LATE-PENALTY-SETTINGS: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
