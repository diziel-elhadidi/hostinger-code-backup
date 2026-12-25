'use strict';
// ============================================================================
// EASYCASH-FEE-NOT-ON-CLIENT — نسبة رسم إيزي كاش إعداد مالي حقيقي في الشاشة.
//   قرار محمد ٢٥ ديسمبر (عبر main): النسبة إعداد يغيّره المالك من الإعدادات المالية،
//   حدود ٠..٢٠، الافتراضي صفر (مفيش رسم)، ومفيش قيمة محطوطة من عندنا.
//   كمان: إضافة حساب بنكي من الشاشة، والحساب الموقوف/الاختبار مش بيظهر للعميل.
//   node test/easykash-fee-setting.test.js
// ============================================================================
const H = require('./_evharness').boot('ekfeeset');
const D = H.D, ins = H.ins, now = D.now();
const PL = require('../paylink');

// المالك: أدمن معلَّم في owner_accounts (زي ما بيعلّمه من النظام)
const ownerId = H.user('own-ekfee', 'admin', {});
ins('owner_accounts', { username: 'own-ekfee', decision_txt: 'اختبار — المالك', set_by: 'test', at: now });
const ownerCk = H.sess(ownerId);
// أدمن عادي (مش مالك) — لازم يترفض على الأرقام المالية
const admId = H.user('adm-ekfee', 'admin', {});
const admCk = H.sess(admId);
try { require('../itperms').grant('own-ekfee', 'adm-ekfee', 'settings', 30); } catch (e) { }
try { require('../itperms').grant('own-ekfee', 'own-ekfee', 'settings', 30); } catch (e) { }

const put = (ck, body) => H.call('PUT', '/api/settings', { cookie: ck, body });
const stored = () => (D.getSettings() || {}).easykash_fee_pct;

(async () => {
  H.ok(PL.feePct() === 0, 'EASYCASH-FEE: من غير ما حد يظبط النسبة، الرسم صفر (مفيش قيمة محطوطة من عندنا)', PL.feePct());

  let r = await put(ownerCk, { easykash_fee_pct: 1 });
  H.ok(r.status === 200, 'EASYCASH-FEE: المالك بيحفظ نسبة ١٪ من شاشة الإعدادات', r.status + ' ' + String(r.body).slice(0, 160));
  H.ok(Number(stored()) === 1, 'EASYCASH-FEE: النسبة اتخزنت فعلًا في الإعدادات = ١', String(stored()));
  H.ok(PL.feePct() === 1 && PL.feeFor(1000) === 10, 'EASYCASH-FEE: الحساب بقى شغال بالنسبة المحفوظة (١٠٠٠ + ١٪ = ١٠ رسم)', JSON.stringify({ pct: PL.feePct(), fee: PL.feeFor(1000) }));

  const meta = await H.call('GET', '/api/meta', { cookie: ownerCk });
  const mset = (meta.json && meta.json.settings) || {};
  H.ok(Number(mset.easykash_fee_pct) === 1, 'EASYCASH-FEE: الشاشة بتقرا القيمة المحفوظة من الميتا (مش الافتراضي)', JSON.stringify(mset.easykash_fee_pct));

  r = await put(ownerCk, { easykash_fee_pct: 25 });
  H.ok(r.status === 400, 'EASYCASH-FEE: نسبة ٢٥٪ مرفوضة (الحد ٢٠)', r.status + ' ' + String(r.body).slice(0, 140));
  H.ok(Number(stored()) === 1, 'EASYCASH-FEE: القيمة القديمة ما اتغيّرتش بعد الرفض', String(stored()));

  r = await put(ownerCk, { easykash_fee_pct: -1 });
  H.ok(r.status === 400, 'EASYCASH-FEE: نسبة سالبة مرفوضة', r.status + ' ' + String(r.body).slice(0, 140));

  r = await put(ownerCk, { easykash_fee_pct: '' });
  H.ok(r.status === 400, 'EASYCASH-FEE: خانة فاضية مرفوضة (مفيش صفر ضمني)', r.status + ' ' + String(r.body).slice(0, 140));

  r = await put(ownerCk, { easykash_fee_pct: 20 });
  H.ok(r.status === 200 && Number(stored()) === 20, 'EASYCASH-FEE: الحد الأقصى ٢٠٪ مقبول', r.status + ' ' + String(stored()));

  r = await put(ownerCk, { easykash_fee_pct: 0 });
  H.ok(r.status === 200 && Number(stored()) === 0 && PL.feePct() === 0, 'EASYCASH-FEE: صفر = مفيش رسم (الافتراضي)', r.status + ' ' + String(stored()));

  r = await put(admCk, { easykash_fee_pct: 3 });
  H.ok(r.status === 403, 'EASYCASH-FEE: أدمن مش مالك ما يقدرش يغيّر النسبة (الأرقام المالية للمالك)', r.status + ' ' + String(r.body).slice(0, 140));
  H.ok(Number(stored()) === 0, 'EASYCASH-FEE: ومحاولته ما غيّرتش القيمة', String(stored()));

  // إضافة حساب بنكي من الشاشة (POST /api/bank/accounts) + الحساب الموقوف/الاختبار مش بيظهر للعميل
  const bankUser = H.user('fin-ekfee', 'accountant', {});
  const bankCk = H.sess(bankUser);
  const mk = (code, active, isTest) => H.call('POST', '/api/bank/accounts', { cookie: bankCk, body: { code, label: 'حساب ' + code, bank: 'بنك مصر', account_no: '12345' + code.slice(-1), iban: 'EG38001900050000000026318000' + code.slice(-1), active, is_test: isTest } });
  const b1 = await mk('BANK-EK1', 1, 0);
  H.ok(b1.status === 200 && b1.json && b1.json.code === 'BANK-EK1' && b1.json.iban, 'EASYCASH-FEE: إضافة حساب بنكي من الشاشة بتشتغل (اسم · بنك · رقم حساب · IBAN)', b1.status + ' ' + String(b1.body).slice(0, 160));
  const b2 = await mk('BANK-EK2', 0, 0);
  H.ok(b2.status === 200, 'EASYCASH-FEE: حساب موقوف بيتسجل', b2.status + ' ' + String(b2.body).slice(0, 120));
  const b3 = await mk('BANK-EK3', 1, 1);
  H.ok(b3.status === 200, 'EASYCASH-FEE: حساب اختبار بيتسجل', b3.status + ' ' + String(b3.body).slice(0, 120));

  const list = await H.call('GET', '/api/bank/accounts', { cookie: bankCk });
  const codes = ((list.json && list.json.accounts) || []).map((a) => a.code);
  H.ok(codes.includes('BANK-EK1') && codes.includes('BANK-EK2') && !codes.includes('BANK-EK3'), 'EASYCASH-FEE: حساب الاختبار مش في قايمة الحسابات العادية', JSON.stringify(codes));

  H.done('نسبة إيزي كاش إعداد مالي للمالك (٠..٢٠، الافتراضي صفر) + إضافة حساب بنكي من الشاشة');
})().catch((e) => { console.error(e); process.exit(1); });
