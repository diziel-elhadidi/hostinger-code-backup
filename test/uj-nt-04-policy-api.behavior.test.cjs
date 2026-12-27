'use strict';
// UJ-NT-04 — سياسة الإشعارات من الـAPI (سلوك، من الراوت اللي الشاشة بتنادي عليه)
//
// العيب: مفاتيح notif_priority · notif_quiet · notif_whatsapp مكانتش في KNOWN، فكل
// PUT /api/settings كان بيرجع 400 «مفتاح إعداد غير معروف» — الميزة كلها مش قابلة للتفعيل.
// الإصلاح: 0eabf39. التيست ده بيقيس الرد والحفظ الفعلي والتدقيق، مش نص الكود.
//   node test/uj-nt-04-policy-api.behavior.test.cjs
const H = require('./_evharness').boot('nt04api');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

(async () => {
  const own = H.sess(H.user('exe_nt04', 'executive'));

  // ١) حفظ أولوية صحيحة → ٢٠٠ + القيمة اتحفظت + صف تدقيق باسم المفتاح
  const r1 = await H.call('PUT', '/api/settings', { cookie: own, body: { notif_priority: { pod: 'urgent', payment: 'low' } } });
  ok(r1.status === 200, 'UJ-NT-04: حفظ سياسة أولوية الإشعار = 200', { status: r1.status, body: String(r1.body || '').slice(0, 200) });
  let saved = null;
  try { saved = H.db.prepare("SELECT v FROM settings WHERE k='notif_priority'").get(); } catch (e) { saved = null; }
  ok(!!saved && /urgent/.test(String(saved.v)), 'UJ-NT-04: الأولوية اتحفظت فعلًا في الإعدادات', saved && saved.v);
  let aud = 0;
  try { aud = H.db.prepare("SELECT count(*) c FROM audit WHERE action='settings_notif_priority'").get().c; } catch (e) { aud = 0; }
  ok(aud >= 1, 'UJ-NT-04: التغيير اتسجل في التدقيق باسم المفتاح', aud);

  // ٢) قيمة غلط → ٤٠٠ + مفيش تغيير (مش حفظ صامت)
  const r2 = await H.call('PUT', '/api/settings', { cookie: own, body: { notif_priority: { pod: 'super-urgent' } } });
  ok(r2.status === 400, 'UJ-NT-04: أولوية غير معروفة = ٤٠٠ مش حفظ صامت', { status: r2.status, body: String(r2.body || '').slice(0, 160) });
  let after2 = null;
  try { after2 = H.db.prepare("SELECT v FROM settings WHERE k='notif_priority'").get(); } catch (e) { after2 = null; }
  ok(!!after2 && /urgent/.test(String(after2.v)) && !/super-urgent/.test(String(after2.v)), 'UJ-NT-04: القيمة القديمة فضلت زي ما هي بعد الرفض', after2 && after2.v);

  // ٣) مواعيد صمت بصيغة غلط → ٤٠٠، وبصيغة صح → ٢٠٠ والقيمة اتحفظت
  const r3 = await H.call('PUT', '/api/settings', { cookie: own, body: { notif_quiet: { from: '25:00', to: '06:00' } } });
  ok(r3.status === 400, 'UJ-NT-04: مواعيد صمت بصيغة غلط = ٤٠٠', { status: r3.status, body: String(r3.body || '').slice(0, 160) });
  const r4 = await H.call('PUT', '/api/settings', { cookie: own, body: { notif_quiet: { from: '23:00', to: '06:00', tz: 'Africa/Cairo' } } });
  ok(r4.status === 200, 'UJ-NT-04: مواعيد صمت صح = ٢٠٠', { status: r4.status, body: String(r4.body || '').slice(0, 160) });
  let quiet = null;
  try { quiet = H.db.prepare("SELECT v FROM settings WHERE k='notif_quiet'").get(); } catch (e) { quiet = null; }
  ok(!!quiet && /23:00/.test(String(quiet.v)), 'UJ-NT-04: مواعيد الصمت اتحفظت فعلًا', quiet && quiet.v);

  try { H.server.close(); } catch (e) { }
  console.log('\n' + (fail ? '✗' : '✓') + ' UJ-NT-04: ' + pass + ' ناجح، ' + fail + ' فاشل');
  process.exit(fail ? 1 : 0);
})();
