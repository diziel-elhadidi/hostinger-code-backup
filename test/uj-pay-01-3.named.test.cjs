'use strict';
// ============================================================================
// UJ-PAY-01-3 — إيقاف الخدمة عند التأخر: القرار من محمد، والافتراضي منع
//   (أ) موظف مالية مش مصرّح له (مش في pay_gate_mode_authorized) مايغيّرش وضع إيقاف الخدمة:
//       403 + سطر تدقيق — على الأب كان بيعدّي ويكتب الإعداد.
//   (ب) المصرّح له (محمد) بيغيّر عادي.
//   الأب: 62d0947c^ · الإصلاح: 62d0947c
// ============================================================================
const H = require('./_evharness').boot('uj-pay-01-3');
const CODE = 'UJ-PAY-01-3';
let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};

(async () => {
  const D = require('../db');
  const acct = H.user('pay3_acct', 'executive');
  const owner = H.user('pay3_owner', 'admin');
  const cookieAcct = H.sess(acct);
  const cookieOwner = H.sess(owner);
  try { D.setSetting('pay_gate_mode_authorized', [owner], 'test'); } catch (e) {}

  const a = await H.call('POST', '/api/collect/settings', { cookie: cookieAcct, body: { service_stop_mode: 'off' } });
  ok(a.status === 403, 'موظف مالية مش مصرّح: تغيير وضع الإيقاف = 403', a.status + ' ' + String(a.body).slice(0, 160));
  const aud = D.db.prepare("SELECT action, code FROM audit ORDER BY id DESC LIMIT 5").all();
  const logged = aud.some((r) => /pay_gate/.test(String(r.action || '')));
  ok(logged, 'الرفض متسجل في التدقيق', JSON.stringify(aud));

  const st = D.db.prepare("SELECT v FROM settings WHERE k='collect'").get();
  const mode = st ? (() => { try { return JSON.parse(st.v).service_stop_mode; } catch (e) { return null; } })() : null;
  ok(mode !== 'off', 'الإعداد ماتغيّرش للوضع off', mode);

  const b = await H.call('POST', '/api/collect/settings', { cookie: cookieOwner, body: { service_stop_mode: 'off' } });
  ok(b.status === 200, 'المصرّح له (محمد) بيغيّر الوضع عادي', b.status + ' ' + String(b.body).slice(0, 160));

  H.done(null, { pass, fail });
})();
