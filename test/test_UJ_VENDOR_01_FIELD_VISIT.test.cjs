'use strict';
// test_UJ_VENDOR_01_FIELD_VISIT — UJ-VENDOR-01 «الزيارة الميدانية» لمزود الخدمة
// البند: مزود الخدمة كيان تجاري بيتعامل معاه من بعيد، فالزيارة الميدانية هي إثبات إن المكان/النشاط حقيقي.
// المطلوب: تسجيل زيارة (مين · إمتى · النتيجة · ملاحظة) على الطرف، وقراءتها، وبوابة اختيارية تمنع
//   اعتماد مزود خدمة من غير زيارة (settings.vendor_visit_required — مقفولة افتراضيًا).
const H = require('./_evharness').boot('vendor01');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

(async () => {
  const aid = H.user('adm-v1', 'admin'); const ck = H.sess(aid);
  const r = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'مزود زيوت للزيارة', type: 'مورد', phone: '01066600041', supplier_class: 'خدمة', provider_specialty: 'زيوت', status: 'نشط' } });
  ok(r.status === 200, '٠) مزود خدمة اتفتح', { s: r.status, j: r.json });
  const code = (r.json || {}).code || 'SP-001';

  // ١) مفيش زيارات قبل التسجيل
  let g = await H.call('GET', '/api/parties/' + code + '/visits', { cookie: ck });
  ok(g.status === 200 && Array.isArray(g.json.visits) && g.json.visits.length === 0, '١) قايمة الزيارات فاضية في الأول', { s: g.status, j: g.json });
  ok(g.json && g.json.required === false, '١) البوابة مقفولة افتراضيًا', g.json && { required: g.json.required });

  // ٢) تسجيل زيارة ميدانية
  const v = await H.call('POST', '/api/parties/' + code + '/visits', { cookie: ck, body: { result: 'تمت — مطابق', note: 'المخزن والورشة موجودين', lat: '30.0444', lng: '31.2357' } });
  ok(v.status === 200 && v.json && v.json.ok === true, '٢) تسجيل الزيارة بيرجع ٢٠٠', { s: v.status, j: v.json });
  ok(v.json && v.json.by && v.json.at, '٢) الزيارة مسجّلة باسم اللي سجّلها وبتاريخ', v.json && { by: v.json.by, at: v.json.at });

  // ٣) بترجع في القايمة بالتفاصيل
  g = await H.call('GET', '/api/parties/' + code + '/visits', { cookie: ck });
  const one = (g.json.visits || [])[0] || {};
  ok(g.json.visits.length === 1 && one.result === 'تمت — مطابق' && one.note === 'المخزن والورشة موجودين' && one.lat === '30.0444', '٣) الزيارة ظاهرة بنتيجتها وملاحظتها وإحداثياتها', one);

  // ٤) نتيجة غير مسموحة بتترفض
  const badv = await H.call('POST', '/api/parties/' + code + '/visits', { cookie: ck, body: { result: 'حاجة كده' } });
  ok(badv.status === 400, '٤) نتيجة زيارة غير معروفة بتترفض ٤٠٠', { s: badv.status, j: badv.json });

  // ٥) حساب غير إداري مايسجّلش زيارة
  const sid = H.user('sales-v1', 'sales'); const sck = H.sess(sid);
  const forb = await H.call('POST', '/api/parties/' + code + '/visits', { cookie: sck, body: { result: 'تمت — مطابق' } });
  ok(forb.status === 403, '٥) تسجيل الزيارة للإدارة بس (٤٠٣ لغير الإدارة)', { s: forb.status });

  // ٦) البوابة: لما تتفتح، مزود خدمة من غير زيارة مايتعتمدش
  const VV = require('../vendorvisits');
  ok(VV.hasVisit(code) === true, '٦) hasVisit بيشوف الزيارة المسجّلة', {});
  const other = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'مزود بلا زيارة', type: 'مورد', phone: '01066600042', supplier_class: 'خدمة', provider_specialty: 'كاوتش', status: 'نشط' } });
  ok(VV.hasVisit((other.json || {}).code || 'SP-002') === false, '٦) طرف تاني لسه من غير زيارة', {});

  // ٧) البوابة لما تتفتح: اعتماد مزود خدمة من غير زيارة ميدانية بيترفض
  const sr = await H.call('POST', '/api/signup', { body: { kind: 'supplier', name: 'مزود بلا زيارة', phone: '01066600061', email: 'vv@ex.com', password: 'pass123456', supplier_class: 'خدمة', provider_specialty: 'قطع غيار', contact: 'القاهرة', address: 'المنطقة', accept_terms: true } });
  ok(sr.status === 200, '٧) تسجيل مزود خدمة للاعتماد', { s: sr.status });
  const su = H.db.prepare('SELECT * FROM users WHERE phone=?').get('01066600061');
  const ss = H.db.prepare('SELECT * FROM signups WHERE user_id=?').get(su.id);
  // اعتماد مستنداته الأول (البوابة بتطلب المستندات قبل الزيارة)
  for (const d of H.db.prepare('SELECT id FROM signup_docs WHERE signup_id=?').all(ss.id)) H.db.prepare("UPDATE signup_docs SET status='معتمد' WHERE id=?").run(d.id);
  const S = H.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='settings'").get();
  ok(!!S, '٧) جدول الإعدادات موجود', S);
  H.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('vendor_visit_required','true')").run();   // settings(k,v) — القيم JSON
  try { H.D.bump(); } catch (e) { }   // كاش الإعدادات بيتبني على رقم الإصدار — لازم يتبمب بعد الكتابة المباشرة
  const ap1 = await H.call('POST', '/api/signups/' + ss.id + '/approve', { cookie: ck, body: { type: 'مورد' } });
  ok(ap1.status === 400 && /زيارة ميدانية/.test(String((ap1.json || {}).error || '')), '٧) الاعتماد مرفوض من غير زيارة ميدانية', { s: ap1.status, j: ap1.json });
  const vp = (H.db.prepare('SELECT party FROM users WHERE id=?').get(su.id) || {}).party;
  await H.call('POST', '/api/parties/' + vp + '/visits', { cookie: ck, body: { result: 'تمت — مطابق', note: 'زيارة قبل الاعتماد' } });
  const ap2 = await H.call('POST', '/api/signups/' + ss.id + '/approve', { cookie: ck, body: { type: 'مورد' } });
  ok(ap2.status === 200, '٧) بعد تسجيل الزيارة الاعتماد بيمشي', { s: ap2.status, j: ap2.json });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
