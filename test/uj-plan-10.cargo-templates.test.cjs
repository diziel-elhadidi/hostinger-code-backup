'use strict';
// UJ-PLAN-10: قوالب لكل نوع بضاعة — القالب بيقترح نوع العربية، وبيتحفظ على الخطة
const { N, H, api, create } = require('./_planapi')('UJ-PLAN-10');
(async () => {
  const fix = (sql, ...a) => H.D.db.prepare(sql).get(...a);
  N.ok(fix('SELECT COUNT(*) c FROM parties WHERE code=?', 'CD-P1').c === 1, 'فيكستشر الطرف موجود بالقراءة بعد الإدخال', 'CD-P1');
  N.ok(fix("SELECT COUNT(*) c FROM users WHERE username='named_plan'").c === 1, 'فيكستشر حساب البوابة موجود بالقراءة بعد الإدخال');
  const r = await api('GET', '');
  const t = (r.json && r.json.templates) || [];
  N.ok(r.status === 200 && t.length >= 5, 'الراوت بيرجّع القوالب', 'عدد=' + t.length);
  N.ok(t.every((x) => x.cargo_type && x.fields && x.fields.truck_type), 'كل قالب له نوع بضاعة ونوع عربية مقترح', t.map((x) => x.cargo_type));

  const byType = (k) => t.filter((x) => x.cargo_type === k);
  const fridge = byType('مبردة')[0];
  const frozen = byType('مجمد')[0];
  const cont = byType('حاويات')[0];
  N.ok(fridge && fridge.fields.truck_type === 'تريلا مبردة', 'قالب المبرد بيقترح تريلا مبردة', fridge && fridge.fields);
  N.ok(frozen && frozen.fields.truck_type === 'تريلا مبردة', 'قالب المجمد بيقترح تريلا مبردة', frozen && frozen.fields);
  N.ok(cont && cont.fields.truck_type === 'تريلا حاويات', 'قالب الحاويات بيقترح تريلا حاويات', cont && cont.fields);

  const base = { from_place: 'العاشر من رمضان', to_place: 'الإسكندرية', tons: 18 };
  const made = await api('POST', '', Object.assign({}, base, { cargo_type: cont.cargo_type, truck_type: cont.fields.truck_type, template_id: cont.id }));
  N.ok(made.status === 200 && made.json && made.json.id, 'إنشاء خطة من قالب', made.status + ' ' + made.body.slice(0, 160));
  N.ok(made.json && made.json.template_id === cont.id && made.json.truck_type === 'تريلا حاويات',
    'الخطة اتحفظت بنوع عربية القالب وربطه', made.json && { template_id: made.json.template_id, truck_type: made.json.truck_type });

  N.ok(byType('كيماويات').length === 0, 'نوع بضاعة مش مزروع مفيش له قالب');
  N.done();
})();
