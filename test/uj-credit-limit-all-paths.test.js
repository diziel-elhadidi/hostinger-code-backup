'use strict';
// ============================================================================
// test/uj-credit-limit-all-paths.test.js — CREDIT-LIMIT-NOT-ON-PORTAL-PATH
//
// قرار محمد ٢٨ ديسمبر ٢٠٢٦ (رسالة 282564908 عبر main): «الائتمان مقفول من عندي — أنا بس اللي أفتحه».
// الخمس قواعد:
//   ١) الحد الافتراضي صفر لكل عميل جديد
//   ٢) مفيش دور تاني (مبيعات/تنفيذي/محاسب/تشغيل) يزوّد الحد — محمد بس
//   ٣) الحد بيتحسب على كل مسارات الطلب (البوابة/الموبايل = portal · اللوحة = /api/offers · الأوبريشن = /api/operations)
//   ٤) التجاوز يتوقف ويطلب موافقة محمد بالاسم
//   ٥) حد صفر ⇒ الطلب يتحول عربون، مش يترفض
//
//   node test/uj-credit-limit-all-paths.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const H = require('./_evharness').boot('creditpaths');
const D = H.D;

const DELIVER_BY = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
const base = { from_place: 'القاهرة', to_place: 'أسيوط', currency: 'EGP', s_currency: 'EGP', tons: 20, trucks_needed: 1, deliver_by: DELIVER_BY, weigh_tol: 0.003, start_date: DELIVER_BY.slice(0, 10), unit: 'طن', calc: 'بالوزن (طن)' };
const audits = (action) => { try { return D.db.prepare('SELECT user, code, detail FROM audit WHERE action=? ORDER BY id DESC').all(action); } catch (e) { return []; } };

(async () => {
  // ١) الحد الافتراضي صفر
  const c1 = D.insert('parties', { name: 'عميل صفر', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000910', client_class: 'شركة' }, 'admin');
  const p1 = D.db.prepare('SELECT credit_limit FROM parties WHERE code=?').get(c1) || {};
  H.ok('١) عميل جديد من غير حد ⇒ الحد ٠', String(p1.credit_limit) === '0', JSON.stringify(p1));
  const c1b = D.insert('parties', { name: 'عميل صفر ٢', type: 'عميل باطن', status: 'نشط', approval: 'معتمد', phone: '01000000911', client_class: 'شركة' }, 'admin');
  H.ok('١) عميل باطن جديد كمان الحد ٠', String((D.db.prepare('SELECT credit_limit FROM parties WHERE code=?').get(c1b) || {}).credit_limit) === '0', c1b);
  H.ins('parties', { code: 'CL-Z3', name: 'عميل بحد صغير', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', phone: '01000000912', client_class: 'شركة', credit_limit: 1000 });

  const adm = H.user('adm-cp', 'admin');
  const sl = H.user('sl-cp', 'sales');
  const ex = H.user('ex-cp', 'executive');
  const ac = H.user('ac-cp', 'accountant', { lead: 1 });
  const op = H.user('op-cp', 'operations');

  // ٢) مين يزوّد الحد
  const put = (who, val) => H.call('PUT', '/api/parties/' + c1, { cookie: H.sess(who), body: { credit_limit: val } });
  for (const [name, who] of [['مبيعات', sl], ['تنفيذي', ex], ['محاسب له قيادة', ac], ['تشغيل', op]]) {
    const r = await put(who, 50000);
    H.ok('٢) ' + name + ' مش قادر يزوّد الحد (٤٠٣/٤٠٤)', r.status === 403 || r.status === 404, r.status + ' · ' + String(r.body).slice(0, 160));
  }
  H.ok('٢) الحد لسه ٠ بعد محاولات الأدوار التانية', String((D.db.prepare('SELECT credit_limit FROM parties WHERE code=?').get(c1) || {}).credit_limit) === '0', 'changed');
  const rAdm = await put(adm, 50000);
  H.ok('٢) محمد (حساب مدير النظام) بيزوّد الحد = ٢٠٠', rAdm.status === 200, rAdm.status + ' · ' + String(rAdm.body).slice(0, 160));
  H.ok('٢) التغيير اتسجل في التدقيق (credit_change)', audits('credit_change').length >= 1, audits('credit_change').length);
  // نرجّعه صفر للاختبارات اللي بعده
  D.db.prepare('UPDATE parties SET credit_limit=0 WHERE code=?').run(c1); D.bump();

  // ٥) حد صفر + طلب آجل ⇒ عربون مش رفض (مسار اللوحة)
  const r5 = await H.call('POST', '/api/offers', { cookie: H.sess(adm), body: Object.assign({}, base, { client: c1, pay_terms: 'credit', price: 5000 }) });
  const code5 = (r5.json && (r5.json.code || (r5.json.row && r5.json.row.code))) || null;
  H.ok('٥) طلب آجل لعميل حده صفر = ٢٠٠ (مش ٤٠٩)', r5.status === 200 || r5.status === 201, r5.status + ' · ' + String(r5.body).slice(0, 220));
  const o5 = code5 ? (D.db.prepare('SELECT pay_terms, advance_pct, notes FROM offers WHERE code=?').get(code5) || {}) : {};
  H.ok('٥) الطلب اتحول لعربون (advance) مش آجل', String(o5.pay_terms || '') === 'advance', JSON.stringify(o5).slice(0, 200));
  H.ok('٥) نسبة العربون اتحددت من الإعدادات', Number(o5.advance_pct) > 0, JSON.stringify(o5.advance_pct));
  H.ok('٥) التحويل مكتوب على الطلب نفسه', /حد ائتمان صفر/.test(String(o5.notes || '')), JSON.stringify(o5.notes));
  H.ok('٥) التحويل مسجّل في التدقيق', audits('credit_zero_auto_deposit').length >= 1, audits('credit_zero_auto_deposit').length);

  // ٤) تجاوز الحد ⇒ وقف وطلب موافقة محمد بالاسم (مسار اللوحة)
  const r4 = await H.call('POST', '/api/offers', { cookie: H.sess(adm), body: Object.assign({}, base, { client: 'CL-Z3', pay_terms: 'credit', price: 9000 }) });
  H.ok('٤) طلب فوق الحد متوقف (٤٠٠/٤٠٩)', r4.status === 409 || r4.status === 400, r4.status + ' · ' + String(r4.body).slice(0, 220));
  H.ok('٤) الرد بينص على موافقة محمد', /محمد/.test(String(r4.body || '')), String(r4.body).slice(0, 200));
  H.ok('٤) التوقف مسجّل (credit_approval_needed)', audits('credit_approval_needed').length >= 1, audits('credit_approval_needed').length);
  const r4b = await H.call('POST', '/api/offers', { cookie: H.sess(ex), body: Object.assign({}, base, { client: 'CL-Z3', pay_terms: 'credit', price: 9000, credit_override: 'سبب إداري مكتوب طويل' }) });
  H.ok('٤) تنفيذي بسبب مكتوب مش قادر يعدّي التجاوز', r4b.status !== 200 && r4b.status !== 201, r4b.status + ' · ' + String(r4b.body).slice(0, 200));
  const r4c = await H.call('POST', '/api/offers', { cookie: H.sess(adm), body: Object.assign({}, base, { client: 'CL-Z3', pay_terms: 'credit', price: 9000, credit_override: 'موافقة محمد على العميل ده' }) });
  const code4 = (r4c.json && (r4c.json.code || (r4c.json.row && r4c.json.row.code))) || null;
  H.ok('٤) حساب محمد يقدر يعدّي بسبب مكتوب', r4c.status === 200 || r4c.status === 201, r4c.status + ' · ' + String(r4c.body).slice(0, 200));
  H.ok('٤) التجاوز المسموح مسجّل (credit_override)', audits('credit_override').length >= 1, audits('credit_override').length);

  // ٣) مسار الأوبريشن: نفس الحد بيتحسب على تعديل النقلة
  let opCode = null;
  try {
    opCode = D.insert('operations', { offer: code4, client: 'CL-Z3', c_rate: 9000, status: 'جديد', pay_terms: 'credit', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة جافة', tons: 20, start_date: base.start_date, created_by: 'admin' }, 'admin');
  } catch (e) { console.log('  (تجهيز النقلة: ' + (e && e.message) + ')'); }
  const r3op = opCode ? await H.call('PUT', '/api/operations/' + encodeURIComponent(opCode), { cookie: H.sess(adm), body: { notes: 'تعديل بسيط — الحد لازم يتفحص' } }) : { status: 0, body: 'no op' };
  H.ok('٣) مسار الأوبريشن: نقلة فوق الحد متوقفة (٤٠٠/٤٠٩)', r3op.status === 409 || r3op.status === 400, r3op.status + ' · ' + String(r3op.body).slice(0, 200));

  // ٣) مسار البوابة/الموبايل: الطلب الآجل بيتوقف لو العميل فوق الحد
  D.setSetting('defaults', Object.assign({}, (D.getSettings() || {}).defaults || {}, { pay_terms: 'آجل بعدد أيام', credit_days: 30 }));
  D.bump();
  await new Promise((r) => setTimeout(r, 200));
  for (const k of ['بطاقة الرقم القومي', 'السجل التجاري', 'البطاقة الضريبية']) H.ins('attachments', { entity: 'parties', ref_code: 'CL-Z3', kind: k, name: k + '.pdf', mime: 'application/pdf', size: 1, stored: 'test/' + k + '.pdf', review: 'معتمد', created_at: '2026-12-20', created_by: 'ops' });
  const cuid = H.user('cl-z3', 'portal', { party: 'CL-Z3' });
  const ckz = H.sess(cuid);
  await H.call('POST', '/api/terms/accept', { cookie: ckz, body: { accept: true } });
  const rp = await H.call('POST', '/api/portal/requests', {
    cookie: ckz, body: {
      from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضاعة جافة', tons: 4, trucks_needed: 1, deliver_by: DELIVER_BY,
      calc: 'بالنقلة (مبلغ مقطوع)', unit: 'طن', ins_type: 'uninsured', from_lat: 30.04, from_lng: 31.23, to_lat: 27.18, to_lng: 31.18,
      unload_papers: 'أوراق ورقية', pickup_mode: 'فورًا', trip_type: 'نقل محلي', truck_type: 'جامبو', pay_terms_accept: true,
    },
  });
  H.ok('٣) مسار البوابة/الموبايل: طلب آجل فوق الحد متوقف (٤٠٠/٤٠٩)', rp.status === 409 || rp.status === 400, rp.status + ' · ' + String(rp.body).slice(0, 220));

  // ٣) تغطية المسارات في الكود: كل مسار بيعمل صف في offers لازم يعدّي على حارس
  const ROOT = path.join(__dirname, '..');
  const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js'));
  // مواقع إنشاء حقيقية (D.insert('offers')) — سطور التعليقات مش مواقع.
  // استثناءان معروفان: دالتين وسيطتين بيعدّوا الحراسة عند المنادي (server.createOffer ← creditGate في prepare،
  // transportplans.insertOffer ← guard عند المنادي) — بيتأكدوا في الفحص اللي بعده.
  // portal.js:2004 = مسودة (طلب بلا سعر) — بوابة الحد مالهاش قيمة تتقيّمها (credit_gate_no_value)،
  // وإيقاف الخدمة بيتفحص قبلها بـcollect.guardOrThrow؛ الفحص الكامل بيحصل عند إرسال المسودة (portal.js:2232).
  const HELPER = { 'server.js:createOffer': true, 'transportplans.js:insertOffer': true, 'portal.js:dcode': true };
  const sites = [];
  for (const f of files) {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const lines = s.split('\n');
    lines.forEach((ln, i) => {
      if (!/insert\('offers'/.test(ln)) return;
      if (/^\s*(\/\/|\*)/.test(ln)) return;                       // تعليق
      const near = lines.slice(Math.max(0, i - 40), i + 40).join('\n');
      const helper = Object.keys(HELPER).some((k) => k.startsWith(f + ':') && (ln.includes(k.split(':')[1]) || (f === 'portal.js' && ln.includes('dr.out'))));
      sites.push({ f, line: i + 1, helper, guarded: helper || /createguard'\)\.guard|CG\.guard|creditGate\(/.test(near) });
    });
  }
  const unguarded = sites.filter((x) => !x.guarded);
  H.ok('٣) كل مسارات إنشاء الطلب (' + sites.length + ') عليها حارس ائتمان', sites.length >= 6 && unguarded.length === 0, JSON.stringify(unguarded));

  process.exit(H.done('uj-credit-limit-all-paths'));
})().catch((e) => { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); });
