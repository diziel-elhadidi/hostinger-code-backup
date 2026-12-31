'use strict';
// ============================================================================
// test/paper-bol-fee.test.js — PAPER-BOL-FEE (بند الشيت ٢٩ ديسمبر ٢٠٢٦)
//   البند اتسجل «مفتوح» بنص: «بناء شاشة إعدادات رسم البوليصة على برود (القيمة 250 في /api/meta بس)».
//   الفحص ده بيثبت إن الشاشة والإعداد موجودين فعلًا على الكود: الحقل في شاشة الإعدادات،
//   السيرفر بيحفظه للمالك بتدقيق، و/meta بيرجّع المحفوظ، والحساب الفعلي (bolfee) بياخد نفس الرقم.
//   لو الفحص نجح ⇒ البند «مبني» مش «مفتوح».
//   node test/paper-bol-fee.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const H = require('./_evharness').boot('paperbolfee');
const D = H.D;

(async () => {
  const uid = H.user('adm-bol', 'admin');
  const cookie = H.sess(uid);
  H.ins('admin_grants', { username: 'adm-bol', section: 'settings', granted_by: 'owner-test', granted_at: new Date().toISOString(), expires_at: Date.now() + 30 * 86400000 });
  H.ins('owner_accounts', { username: 'adm-bol' });   // الأرقام المالية للمالك فقط (itperms.isOwner) — الفيكستشر مالك
  const BF = require('../bolfee');
  const M = require('../meta');

  // ---------- ١) الشاشة فيها الحقل ----------
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  H.ok('١) شاشة الإعدادات فيها حقل «رسم البوليصة الورقية»', /رسم البوليصة الورقية \(ج للنسخة\)/.test(app));
  H.ok('١) الحقل مربوط بـ paper_bol_fee في الحفظ', /paper_bol_fee: parseFloat\(arDigits\(qBol\.value\)\) \|\| 0/.test(app));

  // ---------- ٢) الافتراضي رقم واحد في مكان واحد ----------
  H.ok('٢) الافتراضي ٢٥٠ من meta.DEFAULT_SETTINGS', Number(M.DEFAULT_SETTINGS.paper_bol_fee) === 250, M.DEFAULT_SETTINGS.paper_bol_fee);
  H.ok('٢) من غير إعداد محفوظ: الحساب بياخد الافتراضي ٢٥٠', BF.defaultFee() === 250, BF.defaultFee());
  const f0 = BF.feeFor('OP-TEST');
  H.ok('٢) مصدر الرقم «settings» والقيمة ٢٥٠', f0.fee === 250 && f0.source === 'settings', JSON.stringify(f0));

  // ---------- ٣) الحفظ من الشاشة (نفس الـAPI) ----------
  const put = await H.call('PUT', '/api/settings', { cookie, body: { paper_bol_fee: 300 } });
  H.ok('٣) المالك يحفظ رسم البوليصة', put.status === 200, put.status + ' · ' + String(put.body).slice(0, 160));
  const meta = await H.call('GET', '/api/meta', { cookie });
  H.ok('٣) /api/meta بيرجّع ٣٠٠ بعد الحفظ', meta.json.settings.paper_bol_fee === 300, JSON.stringify(meta.json.settings.paper_bol_fee));
  H.ok('٣) الحساب الفعلي بقى ٣٠٠ (مش ٢٥٠)', BF.feeFor('OP-TEST').fee === 300, JSON.stringify(BF.feeFor('OP-TEST')));
  H.ok('٣) التغيير متسجل في التدقيق', (() => { try { return D.db.prepare("SELECT COUNT(*) n FROM audit WHERE action='settings_paper_bol_fee'").get().n >= 1; } catch (e) { return false; } })());

  // ---------- ٤) التعديل لنقلة واحدة لسه شغال ومصدره «trip» ----------
  D.db.prepare("INSERT INTO op_bol_fee(operation,fee,reason,set_by,set_at) VALUES('OP-OVR',400,'طلب العميل ورق','adm-bol',?)").run(D.now());
  const f1 = BF.feeFor('OP-OVR');
  H.ok('٤) التعديل على نقلة واحدة بيغلب الإعداد', f1.fee === 400 && f1.source === 'trip', JSON.stringify(f1));
  H.ok('٤) التعديل بيحمل السبب ومين عدّل', f1.override && f1.override.reason === 'طلب العميل ورق' && f1.override.set_by === 'adm-bol', JSON.stringify(f1.override));

  H.done();
})().catch((e) => { console.log('✗ استثناء: ' + (e && e.message)); process.exit(1); });
