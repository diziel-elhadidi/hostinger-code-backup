'use strict';
// ============================================================================
// OFFER-NOTIFY-KEYED-ON-CODE (١ يناير ٢٠٢٧) — الفشل الصامت في إشعارات العميل.
// db.js كان بيقارن نص الحالة بالحرف: patch.approval === 'معتمد' · patch.status === 'تم الاتفاق'
//   · 'مرفوض' · 'ملغي' · و'جديد' عند الإنشاء. أي صيغة تانية لنفس المعنى (موافق · تم الاتفّاق ·
//   مرفوضة · ملغى · جديدة) = **الإشعار ما بيتبعتش خالص**: الطلب بيتغيّر والعميل مش بيعرف.
// القاعدة: المقارنة على مفتاح الحالة (statuskeys) مش على رسم الحروف. القيمة المخزّنة زي ما هي.
// التيست ده بيمشي على مسار المنتج: D.update / D.insert (نفس اللي كل الشاشات بتعدي عليه).
// ============================================================================
const H = require('./_evharness').boot('offernotify');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

const D = H.D;
const cliId = H.user('cli-notify', 'portal', { party: 'CL-N1' });
H.ins('parties', { code: 'CL-N1', type: 'عميل', name: 'عميل الإشعارات', status: 'نشط', approval: 'معتمد' });
const notifCount = () => Number((H.db.prepare('SELECT COUNT(*) c FROM notifications WHERE user_id=?').get(cliId) || {}).c || 0);

let seq = 0;
function freshOffer(status) {
  const code = 'OF-N' + (++seq);
  H.ins('offers', { code, client: 'CL-N1', status: status || 'جديد', created_by: 'ops1', from_place: 'القاهرة', to_place: 'أسوان', price: 1000 });
  H.db.prepare('DELETE FROM notifications WHERE user_id=?').run(cliId);   // نبدأ نضيف
  return code;
}

// ---------- ١) اعتماد الطلب بصيغة «موافق» (مش «معتمد») ----------
{
  const c = freshOffer();
  D.update('offers', c, { approval: 'موافق' }, 'admin');
  ok(notifCount() > 0, 'اعتماد بصيغة «موافق» → العميل اتبعتله إشعار', notifCount());
}
// ---------- ٢) انتقال لـ«تم الاتفّاق» بشدّة على التاء ----------
{
  const c = freshOffer();
  D.update('offers', c, { status: 'تم الاتفّاق' }, 'admin');
  ok(notifCount() > 0, '«تم الاتفّاق» بشدّة → إشعار «بندور على شاحنة»', notifCount());
}
// ---------- ٣) رفض بصيغة «مرفوضة» ----------
{
  const c = freshOffer();
  D.update('offers', c, { status: 'مرفوضة' }, 'admin');
  ok(notifCount() > 0, 'رفض بصيغة «مرفوضة» → إشعار الرفض', notifCount());
}
// ---------- ٤) إلغاء بصيغة «ملغى» (بدون ي) ----------
{
  const c = freshOffer();
  D.update('offers', c, { status: 'ملغى' }, 'admin');
  ok(notifCount() > 0, 'إلغاء بصيغة «ملغى» → إشعار الإلغاء', notifCount());
}
// ---------- ٥) طلب جديد بحالة «جَديد» (تشكيل) → مهمة لغرفة العمليات ----------
// مهمة «طلب جديد» بتحتاج موظف أوبريشن (notify.opsEmployee) — بنزرعه بمسار المنتج
H.ins('employees', { code: 'EM-OPS1', name: 'مدير عمليات', role: 'أوبريشن', status: 'نشط' });
{
  const code = 'OF-N9';
  // مسار المنتج الحقيقي (D.insert) — هو اللي بينده الإشعار، مش SQL خام
  D.insert('offers', { code, client: 'CL-N1', status: 'جَديد', created_by: 'ops1', from_place: 'الجيزة', to_place: 'الإسكندرية' }, 'ops1');
  const t = H.db.prepare("SELECT COUNT(*) c FROM tasks WHERE related=? AND title LIKE 'طلب جديد%'").get(code);
  ok(Number(t.c) > 0, 'طلب بحالة «جَديد» (تشكيل) → اتفتحت مهمة «طلب جديد»', Number(t.c));
}
// ---------- ٦) التحكم السلبي: «بانتظار الموافقة» مش اعتماد ----------
{
  const c = freshOffer();
  D.update('offers', c, { approval: 'بانتظار الموافقة' }, 'admin');
  ok(notifCount() === 0, '«بانتظار الموافقة» → مفيش إشعار اعتماد (مفيش توسيع زيادة)', notifCount());
}
// ---------- ٧) المصدر: مفيش مقارنة على النص في المسارات دي ----------
{
  const fs = require('node:fs'), path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'db.js'), 'utf8');
  const bad = [
    /patch\.approval === 'معتمد'/, /patch\.status === 'مرفوض'/,
    /patch\.status === 'ملغي'/, /String\(obj\.status \|\| 'جديد'\) === 'جديد'/,
  ].filter((r) => r.test(src));
  ok(bad.length === 0, 'db.js: مقارنات الإشعارات بقت على المفتاح مش على النص', bad.map(String));
  // بوابة اعتماد السعر (db.js:1103) لسه بالنص — **مقصودة**: بتلمس فلوس ومستنية أرقام برود
  const priceGate = (src.match(/patch\.status === 'تم الاتفاق' && _prevStatus !== 'تم الاتفاق'/g) || []).length;
  ok(priceGate === 1, 'بوابة اعتماد السعر لسه بالنص (بند مفتوح بانتظار أرقام) — عدد المواضع', priceGate);
  const notifGates = (src.match(/SK\.keyOf\(patch\.status\) === 'approved'/g) || []).length;
  ok(notifGates >= 1, 'db.js: إشعار «تم الاتفاق» بقى على المفتاح', notifGates);
}

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
if (fail) process.exitCode = 1;
H.done(null, { pass: pass, fail: fail });
