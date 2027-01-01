'use strict';
// ============================================================================
// test/instalments-per-entity-lock.test.js — INSTALMENTS-PER-ENTITY-FLAG (بند الشيت ٢٦٤١ · ٢٩ ديسمبر ٢٠٢٦)
//   المطلوب في البند: (١) مفتاح التقسيط لكل كيان يظهر في /api/meta
//                    (٢) تبويب «إدارة المدفوعات» في بوابة العميل مقفول افتراضيًا
//                        (كان /api/portal/instalments بيرجّع available:true على طول)
//   المفتاح نفسه (installments.cfg().perEntity) مقفول افتراضيًا ومش بيغيّر أي قيمة محسوبة —
//   الفحص ده بيثبت الحالتين (مقفول/مفتوح) والقفل الافتراضي.
//   node test/instalments-per-entity-lock.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('instperent');
const D = H.D;

(async () => {
  const uid = H.user('adm-ip', 'admin');
  const cookie = H.sess(uid);
  // عميل ببوابة: طرف + حساب بوابة مربوط بيه
  H.ins('parties', { code: 'CL-IP', name: 'عميل الأقساط', type: 'عميل مباشر', tax_class: 'شركة', status: 'نشط' });
  const cuid = H.user('cl-ip', 'portal', { party: 'CL-IP' });
  const ccookie = H.sess(cuid);
  const INST = require('../installments');

  // ---------- ١) الافتراضي: مقفول ----------
  const meta0 = await H.call('GET', '/api/meta', { cookie });
  H.ok('١) /api/meta بيعلن المفتاح (مش غايب)', meta0.json && meta0.json.settings && typeof meta0.json.settings.installments_per_entity === 'boolean', JSON.stringify(meta0.json && meta0.json.settings && meta0.json.settings.installments_per_entity));
  H.ok('١) الافتراضي مقفول في meta', meta0.json.settings.installments_per_entity === false);
  H.ok('١) الافتراضي مقفول في الموديول', INST.cfg().perEntity === false, JSON.stringify(INST.cfg().perEntity));

  // ---------- ٢) البوابة: التبويب مقفول افتراضيًا ----------
  const p0 = await H.call('GET', '/api/portal/instalments', { cookie: ccookie });
  H.ok('٢) البوابة بترد ٢٠٠', p0.status === 200, p0.status + ' · ' + String(p0.body).slice(0, 200));
  H.ok('٢) available=false افتراضيًا (مش true زي الأول)', p0.json && p0.json.available === false, JSON.stringify(p0.json && p0.json.available));
  H.ok('٢) الرد بيقول إن القفل بسبب مفتاح «لكل كيان»', p0.json && p0.json.locked === 'per_entity_off', JSON.stringify(p0.json && p0.json.locked));
  H.ok('٢) الرد فيه رسالة للمستخدم مش صمت', !!(p0.json && /مقفول/.test(String(p0.json.message_ar || ''))), JSON.stringify(p0.json && p0.json.message_ar));
  const home0 = await H.call('GET', '/api/portal/home', { cookie: ccookie });
  H.ok('٢) صفحة العميل الرئيسية بتعلن القفل للواجهة (installments_per_entity=false)', home0.status === 200 && home0.json && home0.json.installments_per_entity === false, home0.status + ' · ' + JSON.stringify(home0.json && home0.json.installments_per_entity));

  // ---------- ٣) فتح المفتاح من الإعدادات ----------
  D.setSetting('installments_per_entity', true);
  D.bump();
  const meta1 = await H.call('GET', '/api/meta', { cookie });
  H.ok('٣) meta بقى true بعد فتح المفتاح', meta1.json.settings.installments_per_entity === true, JSON.stringify(meta1.json.settings.installments_per_entity));
  H.ok('٣) الموديول بقى true', INST.cfg().perEntity === true);
  const p1 = await H.call('GET', '/api/portal/instalments', { cookie: ccookie });
  H.ok('٣) البوابة بقت متاحة بعد الفتح', p1.json && p1.json.available === true, JSON.stringify(p1.json && { available: p1.json.available, source: p1.json.source }));
  const home1 = await H.call('GET', '/api/portal/home', { cookie: ccookie });
  H.ok('٣) الواجهة بقت بتعلن الفتح', home1.json && home1.json.installments_per_entity === true);

  // ---------- ٤) الواجهة: التبويب بيظهر بالمفتاح بس ----------
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  H.ok('٤) تبويب «إدارة المدفوعات» مربوط بالمفتاح', /\.\.\.\(hm\.installments_per_entity \? \[sub\('admin', 'إدارة المدفوعات'\)\] : \[\]\)/.test(app));

  // ---------- ٥) المفتاح مش بيغيّر أي رقم محسوب (شرط البند) ----------
  D.setSetting('installments_per_entity', false); D.bump();
  const offCfg = INST.cfg();
  D.setSetting('installments_per_entity', true); D.bump();
  const onCfg = INST.cfg();
  H.ok('٥) المفتاح بيغيّر perEntity بس ومش أي إعداد تاني', offCfg.perEntity === false && onCfg.perEntity === true && JSON.stringify(Object.assign({}, offCfg, { perEntity: null })) === JSON.stringify(Object.assign({}, onCfg, { perEntity: null })), JSON.stringify({ off: offCfg, on: onCfg }));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
