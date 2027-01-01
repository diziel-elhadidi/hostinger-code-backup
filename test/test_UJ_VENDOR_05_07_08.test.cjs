'use strict';
// test_UJ_VENDOR_05_07_08 — سلسلة مزود الخدمة: التسجيل → الاعتماد → المستندات
// UJ-VENDOR-05 تسجيل مزود الخدمة · UJ-VENDOR-07 اعتماد مزود الخدمة · UJ-VENDOR-08 مستنداته
// العيب اللي اتصلح: (أ) الاعتماد كان بيرفض «اختر تخصص مزود الخدمة» لو الأدمن ماعدّاش التخصص في جسم الطلب
//   رغم إن المتقدّم اختاره وقت التسجيل وحفظناه على الطلب (signups.provider_specialty).
//   (ب) الطرف اللي بيتعمل وقت التسجيل كان بيتسجل type='مورد' من غير supplier_class/provider_specialty،
//   فأي بوابة بتقرا تصنيف المورد من الطرف كانت بتعامله ناقل عادي.
const H = require('./_evharness').boot('vendor507');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

(async () => {
  // ٥) تسجيل مزود خدمة من نفس مسار الإنتاج
  const r = await H.call('POST', '/api/signup', { body: { kind: 'supplier', name: 'مزود قطع غيار', phone: '01066600011', email: 'v5@ex.com', password: 'pass123456', supplier_class: 'خدمة', provider_specialty: 'قطع غيار', contact: 'القاهرة', address: 'المنطقة الصناعية', accept_terms: true } });
  ok(r.status === 200, '٥) تسجيل مزود خدمة بيرجع ٢٠٠', { s: r.status, j: r.json });
  const u = H.db.prepare('SELECT * FROM users WHERE phone=?').get('01066600011');
  const s = u ? H.db.prepare('SELECT * FROM signups WHERE user_id=?').get(u.id) : null;
  ok(s && s.supplier_class === 'خدمة' && s.provider_specialty === 'قطع غيار', '٥) التصنيف والتخصص محفوظين على الطلب', s && { c: s.supplier_class, p: s.provider_specialty });

  // ٨) مستنداته: سجل تجاري + بطاقة ضريبية بس (مش مستندات الأسطول)
  const docs = s ? H.db.prepare('SELECT title, optional FROM signup_docs WHERE signup_id=?').all(s.id) : [];
  const titles = docs.map((d) => String(d.title));
  ok(titles.includes('السجل التجاري') && titles.includes('البطاقة الضريبية'), '٨) خانات السجل التجاري والبطاقة الضريبية موجودة', { titles });
  ok(!titles.includes('رخصة عربية') && !titles.includes('التأمين') && !titles.includes('صورة وش السواق'), '٨) مفيش مستندات نقل (رخصة/تأمين/صورة سواق) لمزود خدمة', { titles });

  // الطرف وقت التسجيل بيحمل تصنيفه
  const p0 = u && u.party ? H.db.prepare('SELECT * FROM parties WHERE code=?').get(u.party) : null;
  ok(p0 && p0.supplier_class === 'خدمة' && p0.provider_specialty === 'قطع غيار', '٥) الطرف وقت التسجيل بيحمل تصنيف «خدمة» وتخصصه', p0 && { c: p0.supplier_class, p: p0.provider_specialty });

  // ٧) الاعتماد من غير ما الأدمن يعيد كتابة التخصص (القيمة موجودة على الطلب)
  const aid = H.user('adm-v5', 'admin'); const ck = H.sess(aid);
  const ap = await H.call('POST', '/api/signups/' + s.id + '/approve', { cookie: ck, body: { type: 'مورد' } });
  ok(ap.status === 200, '٧) الاعتماد بيمشي من غير إعادة كتابة التخصص', { s: ap.status, j: ap.json });
  const p1 = H.db.prepare('SELECT * FROM parties WHERE code=?').get(u.party);
  ok(p1 && p1.supplier_class === 'خدمة' && p1.provider_specialty === 'قطع غيار', '٧) الطرف بعد الاعتماد محتفظ بالتصنيف والتخصص', p1 && { c: p1.supplier_class, p: p1.provider_specialty });
  ok(p1 && p1.status === 'نشط' && p1.approval === 'معتمد', '٧) الطرف نشط ومعتمد', p1 && { st: p1.status, ap: p1.approval });
  const sAfter = H.db.prepare('SELECT status FROM signups WHERE id=?').get(s.id);
  ok(sAfter && sAfter.status === 'معتمد', '٧) الطلب اتقفل «معتمد»', sAfter);

  // ٨) بوابة المستندات للشركة: سجل + ضريبي (نفس اللي اتزرع)
  const IV = require('../idverify');
  const need = IV.status('supplier', 'خدمة', IV.docsFromSignup(s.id)).required;
  ok(need.includes('السجل التجاري') && need.includes('البطاقة الضريبية') && !need.includes('رخصة عربية'), '٨) idverify لمزود الخدمة = سجل + ضريبي بس', { need });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
