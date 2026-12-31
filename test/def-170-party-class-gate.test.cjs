// DEF-170 (UJ-PARTY-CLASS-GATE) — بوابة تصنيف الطرف في مسارات الفلوس.
// القواعد المنشورة (قرار محمد ٢٨ ديسمبر، عبر main):
//   ١) التصنيف إجباري على أي حساب حقيقي عند الإنشاء (عميل/مورد/مالك/شريك/مكتب) — والعميل المحتمل مستثنى.
//   ٢) التصنيف الفاضي الموجود بيتبلّم unknown ويمنع عمليات الفلوس عليه في طبقة الموديول (moneyBlock).
//   ٣) التسجيل الجديد بس هو اللي بيتقفل — العميل القديم بيتسجل تحذير (party_class_warn) والنظام بيكمل.
const H = require('./_evharness').boot('def170');
const D = H.D;
const PC = require('../partyclass');
const INV = require('../invoices');

(async () => {
  let pass = 0, fail = 0;
  const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };

  // ١) moneyBlock: تصنيف unknown ⇒ ممنوع بكوده
  const unk = PC.moneyBlock({ code: 'CD-U170', name: 'طرف بلا تصنيف', type: 'عميل مباشر', client_class: '' });
  ok('moneyBlock: تصنيف فاضي ⇒ ممنوع', unk && unk.ok === false, unk);
  ok('moneyBlock: الكود PARTY_CLASS_UNKNOWN', unk && unk.reason === 'PARTY_CLASS_UNKNOWN', unk && unk.reason);
  ok('moneyBlock: رسالة عربية بتشرح المطلوب', unk && /تصنيف الطرف/.test(String(unk.message || '')), unk && String(unk.message).slice(0, 120));

  // ٢) تصنيف معروف ⇒ مسموح · عميل محتمل (مش حساب) ⇒ مسموح
  ok('moneyBlock: تصنيف معروف ⇒ مسموح', PC.moneyBlock({ type: 'عميل مباشر', client_class: 'شركة' }).ok === true);
  ok('moneyBlock: عميل محتمل ⇒ مسموح (مش حساب)', PC.moneyBlock({ type: 'عميل محتمل' }).ok === true);

  // ٣) بوابة الإنشاء
  let ccErr = null;
  try { PC.checkCreate({ type: 'عميل مباشر' }); } catch (e) { ccErr = e; }
  ok('checkCreate: حساب حقيقي بلا تصنيف ⇒ مرفوض (رمي)', !!ccErr, ccErr && String(ccErr.message).slice(0, 120));
  ok('checkCreate: العميل المحتمل بيعدي', PC.checkCreate({ type: 'عميل محتمل' }).ok === true);
  ok('checkCreate: تصنيف من القايمة ⇒ مسموح', PC.checkCreate({ type: 'عميل مباشر', client_class: 'فرد' }).ok === true);

  // ٤) على المسار الحقيقي: إنشاء طرف بلا تصنيف ⇒ ٤٠٠ بالكود، مش ٢٠٠
  const adm = H.user('adm_170', 'admin');
  const ck = H.sess(adm);
  try { D.db.prepare("INSERT OR REPLACE INTO employees(code,name,role,status,created_at) VALUES('EM-002','سيلز واحد','سيلز','نشط',?)").run(new Date().toISOString()); } catch (e) {}
  const noClass = await H.call('POST', '/api/parties', { cookie: ck, body: { name: 'طرف 170', type: 'عميل مباشر', owner_id: 'EM-002', sales_emp: 'EM-002', tax_no: '123456789', national_id: '29001011234567' } });
  let nb = {}; try { nb = JSON.parse(noClass.body); } catch (e) {}
  ok('POST /api/parties بلا تصنيف ⇒ ٤٠٠', noClass.status === 400, { status: noClass.status, body: String(noClass.body).slice(0, 140) });
  ok('الرد بالكود PARTY_CLASS_REQUIRED', nb.code === 'PARTY_CLASS_REQUIRED', nb.code);

  // ٥) طرف قديم تصنيفه مش معروف: مسار الفلوس بيسجل تحذير ويكمّل (قرار ٢٨ ديسمبر — مش بيقفل)
  H.ins('parties', { code: 'CD-OLD170', name: 'طرف قديم', type: 'عميل مباشر', client_class: '', is_test: 0 });
  let threw = null;
  try { INV.assertMoneyAllowed('CD-OLD170'); } catch (e) { threw = e; }
  ok('طرف قديم بلا تصنيف: مسار الفلوس مايقفلش (مفيش رمي)', threw === null, threw && String(threw.message).slice(0, 120));
  const warn = D.db.prepare("SELECT * FROM audit WHERE action='party_class_warn' AND code='CD-OLD170' ORDER BY at DESC").get();
  ok('واتسجل تحذير party_class_warn على الطرف', !!warn, warn && { action: warn.action, entity: warn.entity });

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass, fail });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
