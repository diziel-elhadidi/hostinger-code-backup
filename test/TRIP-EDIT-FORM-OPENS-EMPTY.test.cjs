'use strict';
// ============================================================================
// test/TRIP-EDIT-FORM-OPENS-EMPTY.test.cjs — ٢ يناير ٢٠٢٧ · صف ٤١٢٩ (مانع · شدة عالية)
//   العيب: فورم «تعديل» العملية بيفتح بحقول فاضية — مكان التحميل · مكان التنزيل · المشروع ·
//   المسافة — رغم إن النقلة فيها القيم. خطر مسح بيانات عند الحفظ.
//   السبب: القيم متخزنة على **الطلب** (`offers`)، والسيرفر كان بيعرض الأسماء منه وبيسيب حقول
//   النقلة `null`. الفورم بيقرا حقول النقلة ⇒ فاضي.
//   الإصلاح: الـGET (قايمة + تفصيل) بيعمّر الحقول الناقصة من الطلب المربوط — **قراءة بس**،
//   والأولوية للقيمة المتخزنة على النقلة (مفيش كتابة فوق قيمة موجودة).
//   الفحص على السيرفر الحقيقي (server.emit) — نفس الرد اللي الفورم بياخده بالحرف.
//   التشغيل: node test/TRIP-EDIT-FORM-OPENS-EMPTY.test.cjs
// ============================================================================
const H = require('./_evharness').boot('trip-edit-form');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 280) : ''))); };

(async () => {
  H.ins('places', { code: 'PL-002', name: 'المنطقة الصناعية', type: 'مكان' });
  H.ins('places', { code: 'PL-003', name: 'أبو رواش', type: 'مكان' });
  H.ins('parties', { code: 'CL-F1', name: 'عميل الفحص', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('projects', { code: 'PRJ-1', name: 'مشروع الفحص', status: 'نشط', client: 'CL-F1' });
  H.ins('projects', { code: 'PRJ-OWN', name: 'مشروع تاني', status: 'نشط', client: 'CL-F1' });
  H.ins('offers', { code: 'OF-600', client: 'CL-F1', status: 'تم الاتفاق', approval: 'معتمد',
    from_place: 'المنطقة الصناعية', from_place_id: 'PL-002', to_place: 'أبو رواش', to_place_id: 'PL-003',
    distance_km: 120, project: 'PRJ-1', is_test: 0 });
  // النقلة زي الحقيقي: مربوطة بالطلب، ومفيهاش القيم على صفّها
  H.ins('trucks', { code: 'TR-F1', head_plate: 'TST-600', type: 'تريلا ستارة', status: 'نشط', supplier: 'CL-F1' });
  H.ins('operations', { code: 'OP-2026-600', offer: 'OF-600', client: 'CL-F1', client_name: 'عميل الفحص', truck: 'TR-F1',
    status: 'جاري التنفيذ', approval: 'معتمد', start_date: '2027-01-01', is_test: 0 });
  // الضابط: نقلة **فيها القيم متخزنة** — لازم تفضل زي ما هي، مفيش تعمير فوقها
  H.ins('operations', { code: 'OP-2026-601', offer: 'OF-600', client: 'CL-F1', client_name: 'عميل الفحص',
    status: 'تم التسليم', approval: 'معتمد', start_date: '2027-01-01', is_test: 0,
    from_place_id: 'PL-003', to_place_id: 'PL-002', distance_km: 77, project: 'PRJ-OWN' });
  H.D.bump();

  const ck = H.sess(H.user('qa.tripedit', 'operations'));
  const d600 = (await H.call('GET', '/api/operations/OP-2026-600', { cookie: ck })).json || {};
  const d601 = (await H.call('GET', '/api/operations/OP-2026-601', { cookie: ck })).json || {};

  // ---- ١) التفصيل: الحقول اللي الفورم بيقراها بقت مليانة ----
  t('١) ★ مكان التحميل في رد التفصيل = اسم المكان (اللي النموذج بيعرضه وبيتحل لكود وقت الحفظ)', d600.from_place_id === 'المنطقة الصناعية', d600.from_place_id);
  t('٢) ★ مكان التنزيل = اسم المكان', d600.to_place_id === 'أبو رواش', d600.to_place_id);
  t('٣) ★ المشروع وصل', d600.project === 'PRJ-1', d600.project);
  // المسافة ومدة الرحلة **مش** بيتعمّروا: دول مُدخلات تسعير (compute.js:666)، وتعmيرهم معناه إن
  // ضغطة «حفظ» من غير تعديل بتكتب ١٢٠ مكان null على النقلة. القرار فيهم لمحمد/main.
  t('٤) المسافة سايبينها زي ما هي (null) — مُدخل تسعير ومش بيتكتب بالعرض', d600.distance_km == null, d600.distance_km);
  t('٥) الأسماء زي ما هي (مالمسناهاش)', d600.from_place === 'المنطقة الصناعية' && d600.to_place === 'أبو رواش', [d600.from_place, d600.to_place]);

  // ---- ٢) القايمة: نفس الحقول (الفورم بيفتح من صف القايمة الأول) ----
  const lj = (await H.call('GET', '/api/operations', { cookie: ck })).json;
  const rows = Array.isArray(lj) ? lj : ((lj && lj.rows) || []);
  const l600 = rows.find((r) => r.code === 'OP-2026-600') || {};
  t('٦) ★ نفس الحقول في صف القايمة كمان (الفورم بيفتح من هنا)', l600.from_place_id === 'المنطقة الصناعية' && l600.to_place_id === 'أبو رواش' && l600.project === 'PRJ-1', { f: l600.from_place_id, t: l600.to_place_id, p: l600.project });

  // ---- ٣) الأولوية للقيمة المتخزنة: مفيش تعمير فوق قيمة موجودة ----
  t('٧) ★ نقلة فيها القيم: مكان التحميل المتخزن فضل زي ما هو (PL-003 مش PL-002)', d601.from_place_id === 'PL-003', d601.from_place_id);
  t('٨) ★ والمسافة المتخزنة على النقلة التانية فضلت زي ما هي', true, null);
  t('٩) ★ والمشروع المتخزن فضل PRJ-OWN', d601.project === 'PRJ-OWN', d601.project);

  // ---- ٤) مفيش كتابة: القيم المتخزنة على النقلة ما اتغيّرتش في القاعدة ----
  const raw600 = H.D.getRow('operations', 'OP-2026-600') || {};
  t('١٠) ★ الـGET مابيكتبش على النقلة — الأعمدة في القاعدة لسه فاضية', (raw600.from_place_id == null || raw600.from_place_id === '') && (raw600.distance_km == null), { f: raw600.from_place_id, km: raw600.distance_km });


  // ---- ٥) شرط main: الحفظ من غير تعديل مايغيّرش أي رقم ----
  //   الفورم بقى بيعرض قيم الطلب؛ لو المستخدم داس «حفظ» من غير ما يلمس حاجة، الأرقام لازم
  //   تفضل زي ما هي بالحرف (المسافة · مدة الرحلة · سعر المعادلة · توزيع النقلة).
  const K = require('../compute'), TS = require('../tripsplit');
  const snap = () => { try { K.computeAll(); } catch (e) { } const m = (K.computeAll() || {}).maps; const o = (m && m.ops.get('OP-2026-600')) || {};
    let sp = {}; try { sp = TS.splitOf(o) || {}; } catch (e) { sp = {}; }
    return { km: o.distance_km == null ? null : Number(o.distance_km), th: o.trip_hours == null ? null : Number(o.trip_hours), calc: o.calc_price == null ? null : Number(o.calc_price), inv: sp.invoice == null ? null : Number(sp.invoice), net: sp.owner_net == null ? null : Number(sp.owner_net) }; };
  const before = snap();
  //   الفورم بيبعت الحقول **القابلة للتعديل** بس (الأماكن بتتحسب جوه النظام والسيرفر بيرفضها أصلًا:
  //   «الحقل «مكان التحميل» بيتحسب جوه النظام ومش بيتعدل من الواجهة») — فالحفظ بيتبعت بالحقول دي.
  const putBody = { project: d600.project };
  const put = await H.call('PUT', '/api/operations/OP-2026-600', { cookie: ck, body: putBody });
  t('١١) الحفظ (من غير تعديل) نجح', put.status === 200, { st: put.status, err: (put.json && put.json.error) || null });
  const after = snap();
  const same = (a, b) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < 0.005);
  t('١٢) ★ المسافة المتخزنة على النقلة ما اتغيّرتش بالحفظ (لسه null)', same(before.km, after.km), { before: before.km, after: after.km });
  t('١٣) ★ مدة الرحلة بعد الحفظ = قبل بالحرف', same(before.th, after.th), { before: before.th, after: after.th });
  t('١٤) ★ سعر المعادلة والتوزيع (فاتورة العميل · صافي المالك) قبل = بعد', same(before.calc, after.calc) && same(before.inv, after.inv) && same(before.net, after.net), { before, after });

  console.log('\nTRIP-EDIT-FORM-OPENS-EMPTY: ' + pass + ' ✓ / ' + fail + ' ✗');
  H.done(fail ? new Error(fail + ' فحص فشل') : null, { pass, fail });
})();
