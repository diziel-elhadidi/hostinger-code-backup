'use strict';
// ============================================================================
// UJ-VR-04 — توثيق الموبايل بكود: السواق يطلب → التشغيل يولّد → السواق يأكد
//   node test/uj-vr-04-phone-verify-full.test.js
//
// اللي البند بيقيسه: الرقم مش بيتأكد بمجرد ما يتكتب — كود بيولّده موظف مخوّل،
// صلاحية محدودة، ٥ محاولات، استخدام واحد، والقفل على حساب السواق بيتفك بعد
// التأكيد بس. والموظف/العميل ما بياخدوش كود رقم من المسار ده.
// ============================================================================
const H = require('./_evharness').boot('vr04');
const D = H.D;
const CD = require('../codes');
const ok = H.ok;
const row = (sql, ...a) => D.db.prepare(sql).get(...a);

(async () => {
try {
  const admin = H.user('vr04admin', 'admin');
  const adminCk = H.sess(admin);
  const drv = H.user('vr04drv', 'driver', { phone: '01040000001', phone_verified: 0 });
  const drvCk = H.sess(drv);
  const old = H.user('vr04old', 'driver', { phone: '01040000002', phone_verified: 0, pv_grace: '2099-12-31' });
  const oldCk = H.sess(old);
  const portal = H.user('vr04client', 'portal', { phone: '01040000003' });
  const portalCk = H.sess(portal);

  // ---------- ١) القفل قبل التأكيد ----------
  const me1 = await H.call('GET', '/api/phone-verify/me', { cookie: drvCk });
  ok(me1.status === 200 && me1.json.status === 'none' && me1.json.verified === false, '١) السواق بيشوف حالته: مش متأكد ومفيش كود', me1.status + ' ' + JSON.stringify(me1.json || {}).slice(0, 140));
  const locked = await H.call('GET', '/api/orders', { cookie: drvCk });
  ok(locked.status === 403 && locked.json && locked.json.pv_locked === true, '٢) السواق الجديد مقفول على باقي الشاشات (403 + pv_locked)', locked.status + ' ' + JSON.stringify(locked.json || {}).slice(0, 120));
  const graceOk = await H.call('GET', '/api/orders', { cookie: oldCk });
  ok(!(graceOk.json && graceOk.json.pv_locked), '٣) سواق قديم جوه مهلته مش مقفول بقفل الرقم', graceOk.status + ' ' + JSON.stringify(graceOk.json || {}).slice(0, 100));
  const cliNo = await H.call('POST', '/api/phone-verify/request', { cookie: portalCk });
  ok(cliNo.status === 403, '٤) حساب غير السواق ماياخدش كود رقم من المسار ده (٤٠٣)', cliNo.status);

  // ---------- ٢) الطلب والتوليد ----------
  const rq = await H.call('POST', '/api/phone-verify/request', { cookie: drvCk });
  ok(rq.status === 200 && rq.json.state.status === 'requested', '٥) السواق بيطلب الكود (الحالة «مطلوب»)', rq.status + ' ' + JSON.stringify(rq.json || {}).slice(0, 140));
  const rq2 = await H.call('POST', '/api/phone-verify/request', { cookie: drvCk });
  ok(rq2.status === 200 && rq2.json.cooldown > 0, '٦) طلب تاني فورًا = كولداون بدل كود جديد', rq2.status + ' ' + JSON.stringify(rq2.json || {}).slice(0, 120));
  const q = await H.call('GET', '/api/phone-verify/queue', { cookie: adminCk });
  ok(q.status === 200 && (q.json.rows || []).some((r) => r.user_id === drv && r.status === 'requested'), '٧) التشغيل بيشوف الطلب في طابور الأرقام', q.status + ' ' + JSON.stringify((q.json || {}).rows || []).slice(0, 160));
  const genOther = await H.call('POST', '/api/phone-verify/generate', { cookie: portalCk, body: { user_id: drv } });
  ok(genOther.status === 403, '٨) غير المخوّل مايولّدش كود (٤٠٣)', genOther.status);
  const gen = await H.call('POST', '/api/phone-verify/generate', { cookie: adminCk, body: { user_id: drv } });
  ok(gen.status === 200 && /^\d{6}$/.test(String(gen.json.code || '')), '٩) التشغيل يولّد كود ٦ أرقام', gen.status + ' ' + JSON.stringify(gen.json || {}).slice(0, 140));
  const code = gen.json.code;
  ok(!!gen.json.text && gen.json.text.includes(code), '١٠) الكود معاه نص واتساب جاهز للإرسال', String(gen.json.text || '').slice(0, 80));
  const sent = await H.call('POST', '/api/phone-verify/sent', { cookie: adminCk, body: { user_id: drv } });
  ok(sent.status === 200, '١١) «علّم كمبعوت» بيتسجل', sent.status);

  // ---------- ٣) المحاولات والصلاحية ----------
  const wrong = await H.call('POST', '/api/phone-verify/confirm', { cookie: drvCk, body: { code: '000000' } });
  ok(wrong.status === 400 && /غلط/.test(wrong.json.error || ''), '١٢) كود غلط = ٤٠٠ برسالة واضحة', wrong.status + ' ' + (wrong.json && wrong.json.error));
  const st1 = row('SELECT attempts FROM phone_verify WHERE user_id=?', drv);
  ok(!!st1 && st1.attempts === 1, '١٣) المحاولة الغلط بتتحسب على الكود', st1 && st1.attempts);
  D.db.prepare('UPDATE phone_verify SET expires=? WHERE user_id=?').run(Date.now() - 1000, drv);
  const expd = await H.call('POST', '/api/phone-verify/confirm', { cookie: drvCk, body: { code } });
  ok(expd.status === 400 && /صلاحيته/.test(expd.json.error || ''), '١٤) الكود المنتهي بيترفض برسالة صلاحية', expd.status + ' ' + (expd.json && expd.json.error));
  // كود جديد وبعده ٥ محاولات غلط ⇒ القفل
  const gen2 = await H.call('POST', '/api/phone-verify/generate', { cookie: adminCk, body: { user_id: drv } });
  const code2 = gen2.json.code;
  let last = null;
  for (let i = 0; i < 5; i++) last = await H.call('POST', '/api/phone-verify/confirm', { cookie: drvCk, body: { code: '999999' }, ip: '10.5.' + (i + 1) + '.1' });
  const after5 = await H.call('POST', '/api/phone-verify/confirm', { cookie: drvCk, body: { code: code2 }, ip: '10.5.9.1' });
  ok(after5.status === 400 && /محاولات/.test(after5.json.error || ''), '١٥) بعد ٥ محاولات غلط الكود بيتقفل حتى لو الكود الصح اتكتب', after5.status + ' ' + (after5.json && after5.json.error));

  // ---------- ٤) التأكيد الصح ----------
  const gen3 = await H.call('POST', '/api/phone-verify/generate', { cookie: adminCk, body: { user_id: drv } });
  const ok3 = await H.call('POST', '/api/phone-verify/confirm', { cookie: drvCk, body: { code: gen3.json.code } });
  ok(ok3.status === 200 && ok3.json.verified === true, '١٦) الكود الصح بيأكد الرقم', ok3.status + ' ' + JSON.stringify(ok3.json || {}).slice(0, 100));
  const u2 = row('SELECT phone_verified FROM users WHERE id=?', drv);
  ok(!!u2 && u2.phone_verified === 1, '١٧) users.phone_verified = ١', u2 && u2.phone_verified);
  const afterOk = await H.call('GET', '/api/orders', { cookie: drvCk });
  ok(!(afterOk.json && afterOk.json.pv_locked), '١٨) القفل اتفك — مفيش pv_locked على الشاشات', afterOk.status + ' ' + JSON.stringify(afterOk.json || {}).slice(0, 100));
  const reuse = await H.call('POST', '/api/phone-verify/confirm', { cookie: drvCk, body: { code: gen3.json.code } });
  ok(reuse.status === 400, '١٩) نفس الكود مايتستخدمش تاني', reuse.status);
  const aud = row("SELECT * FROM audit WHERE action='phone_verify_ok' AND code=(SELECT username FROM users WHERE id=?)", drv);
  ok(!!aud, '٢٠) التأكيد متسجل في سجل التدقيق', !!aud);

  // ---------- ٥) توليد الكود للسواقين بس ----------
  const genClient = await H.call('POST', '/api/phone-verify/generate', { cookie: adminCk, body: { user_id: portal } });
  ok(genClient.status === 400 && /السائقين/.test(genClient.json.error || ''), '٢١) توليد كود لغير السواق بيترفض برسالة صريحة (نطاق البند دلوقتي = السواقين)', genClient.status + ' ' + (genClient.json && genClient.json.error));
  let pvErr = null; try { CD.pvGenerate(portal, 'vr04admin'); } catch (e) { pvErr = e.message; }
  ok(!!pvErr && /السائقين/.test(pvErr), '٢٢) طبقة الأكواد نفسها بترفض توليد كود رقم لغير السواق', pvErr);
} catch (e) {
  ok(false, 'استثناء غير متوقع', e && e.stack || e);
}
H.done();
})();
