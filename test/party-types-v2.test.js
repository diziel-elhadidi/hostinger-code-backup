'use strict';
// ============================================================================
// test/party-types-v2.test.js — PARTY-TYPES-15 (المرحلة ١) — ٣١ ديسمبر ٢٠٢٦
//   المطلوب (قرار محمد عبر main): ٨ أنواع ببادئات معتمدة CD·CS·CB·TR·OW·AG·DR·SV،
//   والقديم يفضل **مقبول في التحقق** لحد ما التحويل (٣ مراحل) يخلص.
//   الفحص بيستخدم الـAPI الحقيقي (POST /api/parties) وبيقرأ الصف من القاعدة.
//   التشغيل: node test/party-types-v2.test.js
// ============================================================================
const H = require('./_evharness').boot('partytypes');
const P = require('../partytypes');
const M = require('../meta');

const j = (r) => { try { return JSON.parse(r.body); } catch (e) { return {}; } };

(async () => {
  const admin = H.user('qa.adminpt', 'admin');
  const ck = H.sess(admin);
  // المسؤول (بند ٣٨٥) لازم يكون موظف سيلز حقيقي — بنعمله من الـAPI زي ما المستخدم بيعمل
  const re = await H.call('POST', '/api/employees', { cookie: ck, body: { name: 'موظف سيلز تجربة', role: 'سيلز', scope: 'كل الأقسام', phone: '01000003001' } });
  const je = j(re); const empCode = je.code || (je.row && je.row.code) || (je.employee && je.employee.code) || '';
  H.ok(!!empCode, '٠) موظف السيلز اتعمل (المسؤول المطلوب في بند ٣٨٥)', re.status + ' ' + String(re.body).slice(0, 120));
  let seq = 0;
  const mk = async (name, type, extra) => {
    seq++;
    const body = Object.assign({ name, type, phone: '0100000' + String(3000 + seq), national_id: ('295010112345' + String(seq).padStart(2, '0')).slice(0, 14), sales_emp: empCode }, extra || {});
    const r = await H.call('POST', '/api/parties', { cookie: ck, body });
    const b = j(r);
    return { r, b, code: b.code || (b.row && b.row.code) || (b.party && b.party.code) || '' };
  };

  const want = { 'عميل شركة': 'CD', 'عميل فرد': 'CS', 'شركة نقل': 'TR', 'مالك فرد': 'OW', 'وكيل': 'AG', 'سائق': 'DR', 'مزود خدمة': 'SV' };
  let bad = [];
  for (const k of Object.keys(want)) if (P.TYPES[k] !== want[k]) bad.push(k + '=' + P.TYPES[k]);
  H.ok(bad.length === 0 && Object.keys(P.TYPES).length === 7, '١) ٧ أنواع جديدة بالبادئات المعتمدة', bad.length ? bad.join(' ') : JSON.stringify(P.TYPES));

  H.ok(P.isType('مورد') && P.isType('بروكر') && P.isType('عميل مباشر') && P.isType('عميل باطن'), '٢) الأنواع القديمة مقبولة في التحقق (مرحلة ١)', 'مورد/بروكر/عميل مباشر/عميل باطن');

  H.ok(M.FIXED.party_types.indexOf('وكيل') < 0 && M.FIXED.party_types.indexOf('مورد') >= 0, '٣) قايمة الفورم لسه القديمة (مفيش تحويل قبل المرحلة ٢)', JSON.stringify(M.FIXED.party_types));

  const made = {};
  const order = ['عميل شركة', 'عميل فرد', 'شركة نقل', 'وكيل', 'مزود خدمة', 'مالك فرد'];
  const extraFor = (t) => (t === 'مالك فرد' ? { owner_class: 'فرد' } : null);
  for (const t of order) {
    const x = await mk('طرف ' + t, t, extraFor(t));
    made[t] = x;
    const pref = want[t];
    H.ok((x.r.status === 200 || x.r.status === 201) && x.code.indexOf(pref + '-') === 0,
      '٤) «' + t + '» اتعمل بكود ' + pref + '-', x.r.status + ' ' + (x.code || String(x.r.body).slice(0, 120)));
  }

  const row = made['وكيل'] && made['وكيل'].code ? H.db.prepare('SELECT code,type FROM parties WHERE code=?').get(made['وكيل'].code) : null;
  H.ok(!!row && row.type === 'وكيل', '٥) الصف محفوظ بنوع «وكيل» في parties', row ? JSON.stringify(row) : 'مفيش صف');

  const oldSup = await mk('مورد قديم', 'مورد', { supplier_class: 'عام' });
  H.ok((oldSup.r.status === 200 || oldSup.r.status === 201) && oldSup.code.indexOf('SP-') === 0, '٦) «مورد» القديم لسه بيتعمل بكود SP-', oldSup.r.status + ' ' + oldSup.code);
  const oldBr = await mk('بروكر قديم', 'بروكر', { supplier_class: 'عام' });
  H.ok((oldBr.r.status === 200 || oldBr.r.status === 201) && oldBr.code.indexOf('BR-') === 0, '٧) «بروكر» القديم لسه بيتعمل بكود BR-', oldBr.r.status + ' ' + oldBr.code);

  const junk = await mk('نوع غلط', 'كيان فضائي');
  H.ok(junk.r.status === 400 && /(نوع الطرف غير صحيح|ليست من القائمة)/.test(String(junk.r.body)), '٨) نوع مش معروف لسه مرفوض ٤٠٠', junk.r.status + ' ' + String(junk.r.body).slice(0, 80));

  const cs = made['عميل شركة'] && made['عميل شركة'].code ? H.db.prepare('SELECT client_class FROM parties WHERE code=?').get(made['عميل شركة'].code) : null;
  H.ok(!!cs && cs.client_class === 'شركة', '٩) «عميل شركة» اتعبّى تصنيفه تلقائيًا (شركة) — مفيش سؤال مكرر', cs ? JSON.stringify(cs) : 'مفيش صف');

  H.ok(P.canon('بروكر') === 'وكيل' && P.canon('عميل مباشر') === 'عميل شركة' && P.canon('عميل باطن') === 'عميل شركة' && P.canon('وكيل') === 'وكيل', '١٠) خريطة التحويل جاهزة للمرحلة ٢ (باطن→عميل شركة بسلسلة)', JSON.stringify(P.ALIAS));

  H.done('PARTY-TYPES-15 المرحلة ١');
})().catch((e) => { console.error(e); process.exit(1); });
