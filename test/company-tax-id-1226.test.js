// ITEM: company_tax_id
// قرار محمد ٢٧ ديسمبر ٢٠٢٦ (عبر Main): الرقم الضريبي company_tax_id — المالك وحده + stepup،
// وبوابة الضريبة تعيد التحقق: أي تغيير للرقم بعد التفعيل يوقف الضريبة فورًا (vatOn=false) ويسجّل حادثة.
// بيفشل على الكود القديم: أي admin/executive كان بيكتب company_tax_id، والباقي بيقرا الرقم من غير مقارنة بسجل التفعيل.
const H = require('./_evharness').boot('taxid1226');
const D = H.D;
const db = D.db;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 300) : '')); } };

const VG = require('../vatgate');
const ownId = H.user('own1226', 'admin');
H.ins('owner_accounts', { username: 'own1226', decision_txt: 'owner', set_by: 'test', at: '2026-12-27' });
const admId = H.user('adm1226', 'admin');
const accId = H.user('accmgr1226', 'acc_mgr');
const cOwn = H.sess(ownId), cAdm = H.sess(admId), cAcc = H.sess(accId);

const put = (cookie, body) => H.call('PUT', '/api/settings', { cookie, body });

(async () => {
  // خط أساس: رقم مسجل + تفعيل ضريبة سليم
  D.setSetting('company_tax_id', '762692901');
  D.setSetting('tax_no_confirmed', true);
  let act = null;
  try { act = VG.activate({ user: { username: 'own1226', role: 'admin' }, confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-14' }); } catch (e) { act = { error: (e && e.code) || (e && e.message) }; }
  ok(!!act && act.ok === true, 'تفعيل الضريبة على الرقم المسجل نجح', act);
  ok(require('../vatguard').vatOn() === true, 'vatOn=true بعد التفعيل');

  // ١) admin مش مالك مرفوض
  const r1 = await put(cAdm, { company_tax_id: '111222333', account_password: 'pw-adm1226' });
  ok(r1.status === 403, 'admin مش مالك مرفوض على الرقم الضريبي (403)', { status: r1.status, body: String(r1.body).slice(0, 160) });
  ok(String(D.getSettings().company_tax_id) === '762692901', 'الرقم ما اتغيّرش بعد محاولة admin', D.getSettings().company_tax_id);

  // ٢) acc_mgr مرفوض كمان (الرقم مش من شغله)
  const r2 = await put(cAcc, { company_tax_id: '111222333', account_password: 'pw-accmgr1226' });
  ok(r2.status === 403, 'acc_mgr مرفوض على الرقم الضريبي (403)', r2.status);

  // ٣) المالك بيكتب (مع stepup)
  const r3 = await put(cOwn, { company_tax_id: '762692901', account_password: 'pw-own1226' });
  ok(r3.status === 200, 'المالك يقدر يكتب الرقم (200)', { status: r3.status, body: String(r3.body).slice(0, 160) });

  // ٤) تغيير الرقم بعد التفعيل ⇒ الضريبة توقف + حادثة في التدقيق
  const r4 = await put(cOwn, { company_tax_id: '999888777', account_password: 'pw-own1226' });
  ok(r4.status === 200, 'المالك غيّر الرقم (200)', { status: r4.status, body: String(r4.body).slice(0, 160) });
  const vatAfter = require('../vatguard').vatOn();
  ok(vatAfter === false, 'الضريبة وقفت فورًا بعد تغيير الرقم (vatOn=false)', String(vatAfter));
  ok(VG.status().active === true, 'المفتاح نفسه لسه مفتوح — الإيقاف من إعادة التحقق مش بمسح السجل');
  let inc = [];
  try { inc = db.prepare("SELECT action,detail FROM audit WHERE action='vat_tax_number_changed' ORDER BY id DESC LIMIT 3").all(); } catch (e) { inc = []; }
  ok(inc.length >= 1, 'حادثة تغيير الرقم مسجّلة في التدقيق', inc.map((x) => x.action));

  // ٥) رجوع الرقم المسجل ⇒ الضريبة ترجع شغالة
  const r5 = await put(cOwn, { company_tax_id: '762692901', account_password: 'pw-own1226' });
  ok(r5.status === 200, 'المالك رجّع الرقم المسجل (200)', r5.status);
  ok(require('../vatguard').vatOn() === true, 'الضريبة رجعت شغالة بعد رجوع الرقم', String(require('../vatguard').vatOn()));

  // ٦) رقم مش ٩ أرقام مرفوض
  const r6 = await put(cOwn, { company_tax_id: '12345', account_password: 'pw-own1226' });
  ok(r6.status === 400, 'رقم مش ٩ أرقام مرفوض (400)', { status: r6.status, body: String(r6.body).slice(0, 160) });

  // ٧) صفر صفوف اتغيّرت في المحاولات المرفوضة (admin/acc_mgr/رقم غلط)
  ok(String(D.getSettings().company_tax_id) === '762692901', 'الرقم النهائي هو المسجل', D.getSettings().company_tax_id);


  // ٨) تنبيه ظاهر في alerts (مش سطر تدقيق مدفون)
  let al = [];
  try { al = db.prepare("SELECT kind,summary FROM alerts WHERE kind='vat_tax_number_changed'").all(); } catch (e) { al = []; }
  ok(al.length >= 1, 'التنبيه اتسجل في alerts (جرس الإشعارات)', al.map((x) => x.kind));

  // ٩) المسار القديم /api/settings مابيكتبش admin_fee_pct خالص
  const r9 = await put(cOwn, { admin_fee_pct: 0.07, account_password: 'pw-own1226' });
  ok(r9.status === 400, 'المسار القديم بيرفض admin_fee_pct (400)', { status: r9.status, body: String(r9.body).slice(0, 160) });
  ok(String((D.getSettings() || {}).admin_fee_pct || '') !== '0.07', 'القيمة ماتغيّرتش من المسار القديم', D.getSettings().admin_fee_pct);

  // ١٠) مسار تقسيم النقلة مابيغيّرش النسبة
  let r10 = null;
  try { require('../tripsplit').saveCfg({ admin_fee_pct: 0.09, diesel_margin_pct: 0.2, agent_commission_pct: 0.02 }); r10 = 'NO_THROW'; } catch (e) { r10 = (e && e.code) || (e && e.message); }
  ok(r10 === 'ADMIN_FEE_SINGLE_PATH', 'tripsplit.saveCfg بيرفض تغيير النسبة', String(r10));

  console.log('TOTAL ok=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
