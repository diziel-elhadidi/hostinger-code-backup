'use strict';
// ============================================================================
// test/paylink-wallet-gate-409.test.js (٢٨ ديسمبر ٢٠٢٦ — بند فلوس ١٧)
//   «PAYLINK-WALLET-GATE-409» — أمر محمد 272520933 «نفذ»: محفظة السواق والدفع الفوري
//   محتاجة شريك دفع وترخيص، فالميزة مقفولة بمفتاحها وبترد **٤٠٩** بسبب واضح،
//   ومابتسجّلش أي حاجة مالية وهي مقفولة.
//
//   البند حالته «محتاج إثبات» — الفحص هنا على المسار الحقيقي:
//     POST /api/pay/link  ⇒ ٤٠٩ + FEATURE_NOT_AVAILABLE + مفيش رابط دفع اتخلق
//     بعد فتح المفتاح ⇒ مفيش ٤٠٩ (المفتاح هو اللي بيحكم، مش شرط مخفي في الكود)
//   node test/paylink-wallet-gate-409.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('paylink-gate');
const D = require('../db');
const EXT = require('../extgates');

let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

(async () => {
  const today = H.D.now().slice(0, 10);
  H.ins('parties', { code: 'CL-PL', name: 'عميل دفع', type: 'عميل شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TRK-PL', head_plate: 'ص ل ن 4', type: 'نقل', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-PL', client: 'CL-PL', status: 'تم الاتفاق', approval: 'معتمد', date: today, from_place: 'القاهرة', to_place: 'أسيوط', trucks_needed: 1 });
  H.ins('operations', { code: 'OP-PL', offer: 'OF-PL', client: 'CL-PL', status: 'تم التسليم', truck: 'TRK-PL', driver: 'DR-PL', start_date: today, approval: 'معتمد', delivery_date: today, c_rate: 4000, c_cur: 'EGP' });
  H.D.bump();
  const ckFin = H.sess(H.user('pl_fin', 'accountant', {}));

  // ١) المفتاح مقفول افتراضيًا، والحالة بتقول السبب
  const st0 = EXT.state('WALLET_PAYOUT');
  ok(st0 && st0.available === false, '١) محفظة السواق مقفولة افتراضيًا', JSON.stringify(st0 && st0.available));
  ok(st0 && String(st0.need_ar || '').length > 0, '١) والحالة بتقول المطلوب (شريك دفع/ترخيص)', st0 && st0.need_ar);

  // ٢) الطلب بيرد ٤٠٩ بسبب واضح — مش ٥٠٠ ولا ٤٠٤
  const linksBefore = D.db.prepare('SELECT COUNT(*) c FROM bol_pay_links').get().c;
  const r1 = await H.call('POST', '/api/pay/link', { cookie: ckFin, body: { bol: 'BOL-PL-1', milestone: 'advance', amount: 1000 } });
  ok(r1.status === 409, '٢) البوابة المقفولة بترد ٤٠٩', r1.status + ' ' + String(r1.body).slice(0, 160));
  const j1 = r1.json || {};
  ok(j1.code === 'FEATURE_NOT_AVAILABLE', '٢) والكود FEATURE_NOT_AVAILABLE', j1.code);
  ok(j1.feature === 'WALLET_PAYOUT', '٢) والميزة WALLET_PAYOUT', j1.feature);
  ok(String(j1.error || '').length > 0 && String(j1.error_en || '').length > 0, '٢) والرسالة عربي وإنجليزي', JSON.stringify([String(j1.error).slice(0, 40), String(j1.error_en).slice(0, 40)]));
  ok(D.db.prepare('SELECT COUNT(*) c FROM bol_pay_links').get().c === linksBefore, '٢) ومفيش أي رابط دفع اتخلق وهي مقفولة', 'rows');

  // ٣) بعد فتح المفتاح: مفيش ٤٠٩ (الرفض جاي من المفتاح مش من شرط مخفي)
  D.setSetting('wallet_payout_enabled', true, { username: 'test' }); D.bump();
  ok(EXT.enabled('WALLET_PAYOUT') === true, '٣) المفتاح اتفتح', EXT.enabled('WALLET_PAYOUT'));
  const r2 = await H.call('POST', '/api/pay/link', { cookie: ckFin, body: { bol: 'BOL-PL-1', milestone: 'advance', amount: 1000 } });
  ok(r2.status !== 409, '٣) وبعد الفتح مفيش ٤٠٩ (المسار كمّل لحالة تانية)', r2.status + ' ' + String(r2.body).slice(0, 160));

  // ٤) **بنيوي**: الفحص قبل أي إنشاء، والمفتاح من extgates مش نص في الكود
  const SRC = fs.readFileSync(path.join(__dirname, '..', 'paylink.js'), 'utf8');
  const iGate = SRC.indexOf("EXT.enabled('WALLET_PAYOUT')");
  const iCreate = SRC.indexOf('const out = await create(');
  ok(iGate > -1 && iCreate > iGate, '٤) بنيوي: فحص المفتاح قبل إنشاء رابط الدفع', JSON.stringify([iGate, iCreate]));
  ok(/send\(res, 409, EXT\.notAvailable\('WALLET_PAYOUT'\)\)/.test(SRC), '٤) بنيوي: الرد ٤٠٩ جاي من extgates.notAvailable', 'notAvailable');
  ok(SRC.indexOf("require('./finpermit').check(u, 'paylink')") > iGate, '٤) بنيوي: تصريح المالية بيتفحص بعد البوابة (مفيش شغل قبل الفتح)', 'finpermit');

  console.log((fails ? 'FAILED ' : 'OK ') + (checks - fails) + '/' + checks);
  H.done(null, { pass: checks - fails, fail: fails });
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.stack || e)); console.log('FAILED 1'); process.exit(1); });
