'use strict';
// test_BULK_TRUCK_TYPE_GUARD — TRUCK-TYPE-BULK-GUARD (١ يناير ٢٠٢٧)
// العيب: الاستيراد بالجملة بينادي D.insert('offers') مباشرة (bulkorders.js:200)، فبيسقط حارس نوع الشاحنة
//   اللي على مسار الموظف (server.js:670). كان بيمسك الستة الممنوعة على العميل بس (hiddenIn)،
//   فأي نص مش نوع معروف كان بيتخزن على الطلب. الإصلاح: trucktype.check في validateRow (سطر ~150)
//   + trucktype.assert على مسار الحفظ نفسه (سطر ~200) — وallowHidden يخص المخفي مش الغلط.
// قاعدة بيانات نضيفة خاصة بالتيست ده (boot بتاج مختلف = مجلد دريل جديد).
const H = require('./_evharness').boot('bulktt');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 400) : '')); } else { pass++; console.log('ok ' + l); } };
const BAD = 'تريلة';   // نص مش نوع معروف (typecode مابيعرفوش). ملاحظة: «تريلاا» بتتطبّع لـ«تريلا» فمش حالة رفض.

(async () => {
  const aid = H.user('adm-tt', 'admin'); const ck = H.sess(aid);
  H.ins('parties', { code: 'CD-TT', name: 'عميل استيراد', type: 'عميل مباشر', client_class: 'شركة', phone: '01110001401', status: 'نشط', approval: 'معتمد' });
  H.ins('places', { code: 'PL-TTA', name: 'القاهرة' });
  H.ins('places', { code: 'PL-TTB', name: 'الإسكندرية' });
  const row = (tt) => ({ client: 'CD-TT', from_place: 'PL-TTA', to_place: 'PL-TTB', truck_type: tt, tons: 20 });

  // ١) المعاينة: الصف الغلط يترفض برسالة فيها القيمة
  const pv = await H.call('POST', '/api/bulk-orders/preview', { cookie: ck, body: { rows: [row(BAD)] } });
  ok(pv.status === 200, '١) المعاينة بترجع ٢٠٠', { s: pv.status, timeout: pv.timeout });
  const badRow = ((pv.json && pv.json.rows) || []).find((r) => !r.ok);
  ok(!!badRow && badRow.errors.some((e) => String(e.ar || '').includes(BAD)), '١) الصف الغلط اتكشف والرسالة فيها القيمة', pv.json && pv.json.rows);

  // ٢) الحفظ: مفيش طلب بيتعمل بالنوع الغلط
  const cm = await H.call('POST', '/api/bulk-orders/commit', { cookie: ck, body: { rows: [row(BAD)] } });
  ok(cm.status === 400 || (cm.json && cm.json.created_count === 0), '٢) الحفظ بيرفض الصف (مفيش طلب غلط)', { s: cm.status, j: cm.json });
  const badOffers = H.db.prepare("SELECT code,truck_type FROM offers WHERE truck_type=?").all(BAD);
  ok(badOffers.length === 0, '٢) مفيش طلب اتخزن بنوع غلط', badOffers);

  // ٣) النوع الصالح لسه بيعدي وبيتحفظ
  const good = await H.call('POST', '/api/bulk-orders/commit', { cookie: ck, body: { rows: [row('تريلا')] } });
  ok(good.status === 200 && good.json && good.json.created_count >= 1, '٣) النوع الصالح بيتحفظ عادي', { s: good.status, j: good.json });
  const goodOffers = H.db.prepare("SELECT code,truck_type FROM offers WHERE truck_type='تريلا'").all();
  ok(goodOffers.length >= 1, '٣) الطلب اتكتب فعلًا بالقيمة الصحيحة', goodOffers);

  // ٤) allowHidden مايعديش نوع غلط (يخص المخفي مش الغلط)
  const hid = await H.call('POST', '/api/bulk-orders/preview', { cookie: ck, body: { allowHidden: true, rows: [row(BAD)] } });
  ok(hid.status === 200 && hid.json && hid.json.bad_count === 1, '٤) allowHidden مش بيسمح بنوع غلط', { s: hid.status, j: hid.json });

  // ٥) allowHidden لسه بيعدّي النوع المخفي (السلوك القديم ما اتكسرش)
  const CT = require('../clienttrucktypes');
  const hiddenType = (CT.HIDDEN_FOR_CLIENT || CT.HIDDEN || [])[0];
  if (hiddenType) {
    const a = await H.call('POST', '/api/bulk-orders/preview', { cookie: ck, body: { rows: [row(hiddenType)] } });
    ok(a.status === 200 && a.json && a.json.bad_count === 1, '٥) النوع المخفي بيترفض بدون allowHidden', { t: hiddenType, j: a.json });
    const b = await H.call('POST', '/api/bulk-orders/preview', { cookie: ck, body: { allowHidden: true, rows: [row(hiddenType)] } });
    ok(b.status === 200 && b.json && b.json.bad_count === 0, '٥) النوع المخفي بيعدي مع allowHidden', { t: hiddenType, j: b.json });
  } else { console.log('skip ٥) مفيش قايمة مخفي معروفة في clienttrucktypes'); }

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
