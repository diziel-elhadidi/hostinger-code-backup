'use strict';
// PAYGATE-ROUTE-AUTH (٢٥ ديسمبر ٢٠٢٦): قايمة المصرّح لهم في paygateauth.js كانت ديكور —
// الراوت الحقيقي (PUT /api/settings) كان بيسمح لأي admin/owner يغيّر وضع بوابة الفلوس.
// الفحص بيسأل الراوت نفسه بحسابين: واحد في الليستة (id 3) وواحد برّاها (id 4 = melhadidi93).
// المتوقع: ٣ ⇒ ٢٠٠ على الشجرتين · ٤ ⇒ ٤٠٣ على الفرع و٢٠٠ على faf21856.
const H = require('./_evharness').boot('pgroute');
// paygateauth.js ملف جديد على الفرع — على faf21856 مش موجود، فالفحص لازم يشتغل من غيره
let PA = null; try { PA = require('../paygateauth'); } catch (e) { PA = null; }

(async () => {
  const allow = PA ? PA.allowedIds() : [];
  H.ok('PAYGATE-ROUTE-AUTH · الليستة فيها [3,159]', Array.isArray(allow) && allow.includes(3) && allow.includes(159), JSON.stringify(allow));

  H.ins('users', { id: 3, username: 'dz-owner-3', name: 'مصرّح', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'u3@example.test', email_verified: 1, perms: '{}' });
  H.ins('users', { id: 4, username: 'melhadidi93', name: 'محمد', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'u4@example.test', email_verified: 1, perms: '{}' });
  // منحة قسم الإعدادات من المالك (30 يوم) — نفس اللي بيعمله المالك من شاشة صلاحيات IT
  for (const un of ['dz-owner-3', 'melhadidi93']) {
    H.ins('admin_grants', { username: un, section: 'settings', granted_by: 'owner', granted_at: Date.now(), expires_at: Date.now() + 30 * 86400000, revoked_at: null });
  }
  const c3 = H.sess(3), c4 = H.sess(4);

  const r3 = await H.call('PUT', '/api/settings', { cookie: c3, body: { credit_gate_mode: 'warn' } });
  H.ok('PAYGATE-ROUTE-AUTH · المصرّح له (id 3) بيعدّي', r3.status === 200, 'status ' + r3.status + ' ' + String(r3.body).slice(0, 200));

  const r4 = await H.call('PUT', '/api/settings', { cookie: c4, body: { credit_gate_mode: 'block' } });
  H.ok('PAYGATE-ROUTE-AUTH · حساب ٤ (melhadidi93) بياخد ٤٠٣ على راوت تغيير وضع البوابة', r4.status === 403, 'status ' + r4.status + ' ' + String(r4.body).slice(0, 200));
  H.ok('PAYGATE-ROUTE-AUTH · الرفض برسالة مفهومة', /pay_gate_mode_authorized|المصرّح له/.test(String((r4.json && r4.json.error) || r4.body)), String((r4.json && r4.json.error) || r4.body).slice(0, 160));

  const set = H.db.prepare("SELECT v FROM settings WHERE k='credit_gate_mode'").get();
  H.ok('PAYGATE-ROUTE-AUTH · الإعداد ماتغيرش من حساب ٤', !set || !/block/.test(String(set.v)), set && set.v);

  const aud = H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='pay_gate_mode_denied'").get();
  H.ok('PAYGATE-ROUTE-AUTH · الرفض متسجل في التدقيق (pay_gate_mode_denied)', aud && aud.c >= 1, aud);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
