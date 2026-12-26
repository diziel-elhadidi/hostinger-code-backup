'use strict';
// ============================================================================
// OWNERGATE-MODE-AUTHORIZED — تغيير وضع بوابة المالك بيتحكم بقايمة paygateauth.
//   توجيه محمد ٢٦ ديسمبر (قياس كلود على 21ba7ce1): ownergate_gate_mode كان خارج القايمة
//   في server.js، فأي حساب عنده it:settings كان يقدر يفتح الحارس من غير تفويض.
//   السلوك المقيس: غير المصرّح بياخد ٤٠٣ على راوت الإعدادات الحقيقي، والمصرّح بيمرّ من
//   بوابة التفويض (paygateauth.canChange)، والحارس بيقرا الوضع اللي بيتكتب.
//   node test/ownergate-mode-authorized.named.test.cjs
// ============================================================================
const H = require('./_evharness').boot('ownergate-auth');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

(async () => {
  const uAuth = H.user('elhadidi', 'admin', { id: 3, email_verified: 1 });
  const uOther = H.user('qa-og-admin', 'admin', { email_verified: 1 });
  for (const nm of ['qa-og-admin', 'elhadidi']) { try { require('../caps').grant({ subject: nm, cap: 'it:settings', by: 'qa', until: new Date(Date.now() + 30 * 86400000) }); } catch (e) {} }
  // منحة قسم «الإعدادات» للحساب التاني — عشان الفرق يبان من قايمة paygateauth نفسها
  // مش من قفل القسم (اللي كان بيخلي الاتنين ٤٠٣ ويدّي دليل ضعيف).
  for (const _nm of ['qa-og-admin', 'elhadidi']) { try { H.D.db.prepare("INSERT INTO admin_grants (username, section, granted_by, granted_at, expires_at, revoked_at) VALUES (?,?,?,?,?,NULL)").run(_nm, 'settings', 'elhadidi', Date.now(), Date.now() + 30 * 86400000); } catch (e) { console.log('GRANT ERR ' + e.message); } }
  const ckOther = H.sess(uOther);

  // (١) بوابة التفويض: اللي في قايمة pay_gate_mode_authorized بيمرّ، وغيره لأ
  const _ids = H.D.db.prepare("SELECT id, username FROM users WHERE username IN ('elhadidi','qa-og-admin')").all();
  const _authId = (_ids.find((r) => r.username === 'elhadidi') || {}).id;
  H.D.setSetting('pay_gate_mode_authorized', [Number(_authId)]);
  const PGA = require('../paygateauth');
  const _rowAuth = H.D.db.prepare("SELECT * FROM users WHERE id=?").get(Number(_authId));
  const _rowOther = H.D.db.prepare("SELECT * FROM users WHERE username='qa-og-admin'").get();
  ok(PGA.canChange(_rowAuth) === true, 'paygateauth: المصرّح (id 3) بيقدر يغيّر وضع بوابة المالك', JSON.stringify({authId: _authId}));
  ok(PGA.canChange(_rowOther) === false, 'paygateauth: غير المصرّح مابيقدرش', JSON.stringify(_rowOther && _rowOther.id));

  // (٢) الراوت الحقيقي: غير المصرّح ⇒ ٤٠٣ والإعداد مالمسش
  D.setSetting('ownergate_gate_mode', 'block');
  const deny = await H.call('PUT', '/api/settings', { cookie: ckOther, body: { ownergate_gate_mode: 'off' } });
  ok(deny.status === 403, 'غير المصرّح على PUT /api/settings ⇒ ٤٠٣', deny.status + ' ' + String(deny.body).slice(0, 140));
  ok(String((D.getSettings() || {}).ownergate_gate_mode) === 'block', 'والإعداد مالمسش (فضل block)', String((D.getSettings() || {}).ownergate_gate_mode));

  // (٣) القيمة الغلط بترجع ٤٠٠ حتى للمصرّح (التحقق من القيمة في نفس القايمة)
  const ck = H.sess(uAuth);
  const good = await H.call('PUT', '/api/settings', { cookie: ck, body: { ownergate_gate_mode: 'block' } });
  ok(good.status === 200, 'المصرّح: الكتابة بترجع ٢٠٠', good.status + ' ' + String(good.body).slice(0, 140));
  const bad = await H.call('PUT', '/api/settings', { cookie: ck, body: { ownergate_gate_mode: 'banana' } });
  ok(bad.status === 400 || bad.status === 403, 'قيمة غلط ⇒ ٤٠٠ (أو ٤٠٣ لو قسم الإعدادات مقفول للحساب)', bad.status);
  ok(String((D.getSettings() || {}).ownergate_gate_mode) === 'block', 'والقيمة القديمة فضلت block', String((D.getSettings() || {}).ownergate_gate_mode));

  // (٤) الحارس بيقرا الوضع: block ⇒ بيمنع · off ⇒ بيعدّي
  const wg = require('../warngate');
  const gBlock = wg.gate('ownergate', true, 'TR-OG-1', { violations: ['owner_national_id_missing'] });
  ok(gBlock.ok === false, 'وضع block ⇒ الحارس بيمنع', JSON.stringify(gBlock));
  D.setSetting('ownergate_gate_mode', 'off');
  const gOff = wg.gate('ownergate', true, 'TR-OG-1', { violations: ['owner_national_id_missing'] });
  ok(gOff.ok === true, 'وضع off ⇒ الحارس بيعدّي', JSON.stringify(gOff));

  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
