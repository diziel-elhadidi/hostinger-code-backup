'use strict';
// ============================================================================
// test/DRIVER-CARGO-CONDITION-IDOR.test.js — ٢ يناير ٢٠٢٧
//   ثغرة من الفحص الأمني: `/api/driver/ops/:code/cargo-condition` كان مسجّل **قبل** بوابة السواق،
//   والفحص جوّاه `if (_dc && ...)` — حساب مش سواق (أو سواق من غير صف مربوط) بيطلع `_dc` فاضية
//   فالشرط بيتخطّى، وcargocond مالوش فلتر تاني ⇒ أي حساب يقرا ويكتب بضاعة أي نقلة بكودها.
//   الحارس ده بيسأل الراوت الحقيقي بثلاث حسابات: عميل · سواق على نقلة مش بتاعته · سواق على نقلته.
//   التشغيل: node test/DRIVER-CARGO-CONDITION-IDOR.test.js
// ============================================================================
const H = require('./_evharness').boot('cargoidor');

H.ins('users', { id: 501, username: 'qa.client', name: 'عميل', role: 'client', salt: 's', hash: 'h', active: 1, must_change: 0, party: 'CL-1' });
H.ins('users', { id: 502, username: 'qa.driver1', name: 'سواق ١', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'DRV-1' });
H.ins('users', { id: 503, username: 'qa.driver2', name: 'سواق ٢', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'DRV-2' });
// سواق من غير صف في drivers ومن غير party — الحالة اللي كانت بتفتح الباب
H.ins('users', { id: 504, username: 'qa.driver_unlinked', name: 'سواق مش مربوط', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1 });
H.ins('drivers', { code: 'DRV-1', name: 'سواق ١', user_id: 502, status: 'نشط', approval: 'معتمد' });
H.ins('drivers', { code: 'DRV-2', name: 'سواق ٢', user_id: 503, status: 'نشط', approval: 'معتمد' });
H.ins('operations', { code: 'OP-IDOR-1', driver: 'DRV-1', status: 'جاري التنفيذ', start_date: '2027-01-02' });

const URL1 = '/api/driver/ops/OP-IDOR-1/cargo-condition';
const cClient = H.sess(501), cD1 = H.sess(502), cD2 = H.sess(503), cUnlinked = H.sess(504);

(async () => {
  // ١) عميل على نفس المسار ⇒ ٤٠٣ (على الكود القديم: ٢٠٠ + بيانات النقلة)
  const rc = await H.call('GET', URL1, { cookie: cClient });
  H.ok('IDOR · حساب عميل (qa.client) على مسار بضاعة نقلة ⇒ ٤٠٣', rc.status === 403, 'status ' + rc.status + ' ' + String(rc.body).slice(0, 160));
  H.ok('IDOR · الرفض برسالة مفهومة مش ٥٠٠', /لحسابات السائقين|ليست على حسابك/.test(String((rc.json && rc.json.error) || rc.body)), String((rc.json && rc.json.error) || rc.body).slice(0, 160));

  // ٢) عميل بيحاول **يكتب** ⇒ ٤٠٣ والكتابة ماتحصلش
  const wc = await H.call('POST', URL1, { cookie: cClient, body: { phase: 'load', condition: 'سليمة', note: 'IDOR' } });
  H.ok('IDOR · عميل مايقدرش يسجّل حالة بضاعة (٤٠٣)', wc.status === 403, 'status ' + wc.status + ' ' + String(wc.body).slice(0, 160));
  const wrote = H.db.prepare("SELECT cargo_condition_loading, cargo_condition_loading_note FROM operations WHERE code=?").get('OP-IDOR-1') || {};
  H.ok('IDOR · مفيش حالة بضاعة اتسجلت من حساب العميل', !wrote.cargo_condition_loading && !/IDOR/.test(String(wrote.cargo_condition_loading_note || '')), wrote);

  // ٣) سواق من غير صف مربوط ⇒ ٤٠٣ (كان بيمرّ)
  const ru = await H.call('GET', URL1, { cookie: cUnlinked });
  H.ok('IDOR · سواق من غير صف في drivers ⇒ ٤٠٣ (fail-closed)', ru.status === 403, 'status ' + ru.status + ' ' + String(ru.body).slice(0, 160));

  // ٤) سواق تاني على نفس النقلة ⇒ ٤٠٣ (الضابط القديم اللي كان شغال)
  const r2 = await H.call('GET', URL1, { cookie: cD2 });
  H.ok('IDOR · سواق على نقلة مش بتاعته ⇒ ٤٠٣', r2.status === 403, 'status ' + r2.status + ' ' + String(r2.body).slice(0, 160));

  // ٥) الضابط الموجب: السواق صاحب النقلة ⇒ ٢٠٠
  const r1 = await H.call('GET', URL1, { cookie: cD1 });
  H.ok('IDOR · السواق صاحب النقلة ⇒ ٢٠٠', r1.status === 200, 'status ' + r1.status + ' ' + String(r1.body).slice(0, 160));

  // ٦) والكتابة من صاحب النقلة بتعدّي
  const w1 = await H.call('POST', URL1, { cookie: cD1, body: { phase: 'load', condition: 'سليمة', note: 'من السواق' } });
  H.ok('IDOR · صاحب النقلة بيسجّل حالة البضاعة (٢٠٠)', w1.status === 200, 'status ' + w1.status + ' ' + String(w1.body).slice(0, 160));

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
