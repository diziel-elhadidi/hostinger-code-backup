'use strict';
// ============================================================================
// test/DRIVER-STAGE-GATE-REASON.test.js — ٢ يناير ٢٠٢٧
//   قاعدة محمد: «كل شرط منع يظهر **قبل** الضغط كسبب مقفول، مش رفض بعد الضغط».
//   على شاشة السواق: الزرار «تم التحميل» كان شغال عادي وبعد الضغط والتأكيد يطلع رفض «سعر العميل مش محسوب».
//   الحارس ده بيسأل السيرفر عن شروط كل مرحلة **قبل** أي ضغطة: مقفولة بسبابها، والمتاحة مفتوحة، والمسجلة مسجلة.
//   التشغيل: node test/DRIVER-STAGE-GATE-REASON.test.js
// ============================================================================
const H = require('./_evharness').boot('drvgate');
H.ins('users', { id: 951, username: 'qa.gate', name: 'سواق', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'DRV-G1' });
H.ins('drivers', { code: 'DRV-G1', name: 'سواق', user_id: 951, status: 'نشط', approval: 'معتمد' });
H.ins('operations', { code: 'OP-GATE-1', driver: 'DRV-G1', status: 'جاري التنفيذ', start_date: '2027-01-02', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', stage_events_on: 1, approval: 'معتمد' });
const c = H.sess(951);
const SG = require('../stages');

(async () => {
  const r = await H.call('GET', '/api/driver/stages/gates', { cookie: c });
  H.ok('١) الوصف بيرجع ٢٠٠ وقايمة مراحل', r.status === 200 && Array.isArray((r.json || {}).stages) && r.json.stages.length >= 6, 'status ' + r.status + ' n=' + ((r.json || {}).stages || []).length);
  const st = Object.fromEntries(((r.json || {}).stages || []).map((x) => [x.stage, x]));
  H.ok('٢) كل مرحلة ليها اسم عربي على الشاشة', Object.values(st).every((x) => String(x.label || '').trim().length > 2), Object.values(st).map((x) => x.label));
  H.ok('٣) «في الطريق للتحميل» (٦) و«في الطريق للتسليم» (١١) موجودين', !!st[6] && !!st[11], Object.keys(st));
  H.ok('٤) كل مرحلة مقفولة ليها سبب مكتوب (مش زرار ساكت)', st[8] && st[8].ok === false && String(st[8].why || '').length > 5, st[8]);
  H.ok('٦) مفيش مرحلة مقفولة بلا سبب — كل ok=false معاه why', Object.values(st).filter((x) => !x.done && x.ok === false).every((x) => String(x.why || '').trim().length > 3), Object.values(st).filter((x) => !x.done && !x.ok).map((x) => [x.stage, x.why]));
  H.ok('٧) المراحل اللي بعدها (١٠/١٢) مقفولة بسبب الترتيب', st[10] && st[10].ok === false && /الأول|بعد/.test(String(st[10].why || '')), st[10]);

  // مسجّل مرحلة ⇒ بتظهر «مسجلة» مش زرار
  SG.rec('OP-GATE-1', 7, { user: 'qa.gate', role: 'driver' });
  const r2 = await H.call('GET', '/api/driver/stages/gates', { cookie: c });
  const st2 = Object.fromEntries(((r2.json || {}).stages || []).map((x) => [x.stage, x]));
  H.ok('٨) المرحلة المسجلة بترجع done=true (الشاشة تعرضها ✓ مش زرار)', st2[7] && st2[7].done === true, st2[7]);
  H.ok('٩أ) وبعد تسجيل «وصول للتحميل»: «تم التحميل» بقى مقفول بسبب **سعر العميل**', st2[8] && st2[8].ok === false && /سعر العميل/.test(String(st2[8].why || '')), st2[8]);

  // نقدّم النقلة لـ«في الطريق» ونسجّل ١٠ و١٢ ⇒ «تم التسليم» مقفول بسبب إقرار المستلم
  H.db.prepare("UPDATE operations SET status='في الطريق' WHERE code='OP-GATE-1'").run();
  SG.rec('OP-GATE-1', 10, { user: 'qa.gate', role: 'driver' });
  SG.rec('OP-GATE-1', 12, { user: 'qa.gate', role: 'driver' });
  const r4 = await H.call('GET', '/api/driver/stages/gates', { cookie: c });
  const st4 = Object.fromEntries(((r4.json || {}).stages || []).map((x) => [x.stage, x]));
  // سبب إقرار المستلم نفسه مغطّى في TRIP-13-RECEIVER-ACK (هناك البوابة بتتنفذ فعلًا)؛ هنا المطلوب
  //   إن الزرار مقفول **بسبب مكتوب** مش ساكت — والسبب الأسبق في الترتيب بيظهر الأول.
  H.ok('٩ب) «تم التسليم» (١٣) مقفول بسبب مكتوب (ترتيب/إقرار)', st4[13] && st4[13].ok === false && String(st4[13].why || '').length > 5, st4[13]);

  // عميل على نفس المسار ⇒ ممنوع
  H.ins('users', { id: 952, username: 'qa.gate.client', name: 'عميل', role: 'client', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1 });
  const cc = H.sess(952);
  const r3 = await H.call('GET', '/api/driver/stages/gates', { cookie: cc });
  H.ok('٩) حساب مش سواق ⇒ ممنوع (مش بيرجّع شروط)', r3.status === 403, 'status ' + r3.status);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
