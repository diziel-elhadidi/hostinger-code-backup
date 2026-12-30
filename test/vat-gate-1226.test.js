// قرار محمد ٢٦ ديسمبر ٢٠٢٦ (عبر Main): تفعيل ضريبة القيمة المضافة قرار مالك واعي، مش مفتاح بيتحط.
// البوابة: مالك + تأكيد مكتوب بنص مطابق + تاريخ تسجيل ضريبي + رقم ضريبي (٩ أرقام)، والتلاتة في سجل واحد.
// بيفشل على الكود القديم: مفيش vatgate، و setSetting('vat_registered', true) كانت بتعدّي بلا أي شرط.
const H = require('./_evharness').boot('vatgate1226');
const D = H.D;
const db = D.db;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x ? ' :: ' + x : '')); } };
const codeOf = (fn) => { try { fn(); return 'NO_THROW'; } catch (e) { return (e && e.code) || ('ERR:' + (e && e.message)); } };

// ---- مالك حقيقي: أدمن موجود + صف owner_accounts (نفس تعريف backupx.isOwner) ----
try { db.prepare("INSERT INTO users(username,name,role,active) VALUES('own1226','own1226','admin',1)").run(); } catch (e) { console.log('WARN users: ' + e.message); }
try { db.prepare("INSERT INTO owner_accounts(username,decision_txt,set_by,at) VALUES('own1226','owner','test','2026-12-26')").run(); } catch (e) { console.log('WARN owner_accounts: ' + e.message); }
const OWNER = { username: 'own1226', role: 'admin' };
const OTHER = { username: 'acc1226', role: 'accountant' };

// ---- ٠) الرقم الضريبي المسجل في النظام (ده اللي البوابة بتربط بيه) ----
try { D.setSetting('company_tax_id', '762692901'); D.setSetting('tax_no_confirmed', true); } catch (e) { console.log('WARN seed tax: ' + e.message); }

// ---- ١) الوحدة موجودة ----
let VG = null;
try { VG = require('../vatgate'); } catch (e) { VG = null; }
ok(!!VG && typeof VG.activate === 'function', 'وحدة بوابة التفعيل vatgate موجودة');
ok(!!D.allowVatActivation, 'طبقة db بتعرض allowVatActivation (السماح مرة واحدة للبوابة)');

// ---- ٢) مش مالك = رفض بسبب واضح ----
ok(codeOf(() => VG && VG.activate({ user: OTHER, confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-01' })) === 'VAT_ROLE_NOT_ALLOWED', 'دور accountant (مالي أقل) بيترفض: VAT_ROLE_NOT_ALLOWED');
ok(codeOf(() => VG && VG.activate({ user: { username: 'admin1226', role: 'admin' }, confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-01' })) === 'VAT_ROLE_NOT_ALLOWED', 'أدمن مش مالك بيترفض: VAT_ROLE_NOT_ALLOWED');
ok(codeOf(() => VG && VG.activate({ user: { username: 'ops1226', role: 'ops_mgr' }, confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-01' })) === 'VAT_ROLE_NOT_ALLOWED', 'دور تشغيلي بيترفض: VAT_ROLE_NOT_ALLOWED');
ok(codeOf(() => VG && VG.activate({ confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-01' })) === 'VAT_NO_ACTOR', 'بدون فاعل خالص: VAT_NO_ACTOR');
ok(VG && JSON.stringify(VG.allowedRoles()) === JSON.stringify(['acc_mgr']), 'القايمة الافتراضية = acc_mgr بس (غير المالك)');

// ---- ٣) ناقص التأكيد المكتوب ----
ok(codeOf(() => VG && VG.activate({ user: OWNER, tax_no: '312456789', registered_at: '2026-12-01' })) === 'VAT_CONFIRM_REQUIRED', 'بدون تأكيد مكتوب: VAT_CONFIRM_REQUIRED');
ok(codeOf(() => VG && VG.activate({ user: OWNER, confirm: 'أيوه', tax_no: '312456789', registered_at: '2026-12-01' })) === 'VAT_CONFIRM_REQUIRED', 'تأكيد بنص غلط: VAT_CONFIRM_REQUIRED');

// ---- ٤) الرقم الضريبي: مصدره company_tax_id المسجل، مش اللي في الطلب ----
ok(codeOf(() => VG && VG.activate({ user: OWNER, confirm: VG.CONFIRM_PHRASE, tax_no: '999999999', registered_at: '2026-12-01' })) === 'VAT_TAX_NO_MISMATCH', 'رقم مختلف عن المسجل: VAT_TAX_NO_MISMATCH');
ok(codeOf(() => VG && VG.activate({ user: OWNER, confirm: VG.CONFIRM_PHRASE, tax_no: '12345', registered_at: '2026-12-01' })) === 'VAT_TAX_NO_MISMATCH', 'رقم مش ٩ أرقام: VAT_TAX_NO_MISMATCH');
D.setSetting('tax_no_confirmed', false);
ok(codeOf(() => VG && VG.activate({ user: OWNER, confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-01' })) === 'VAT_TAX_NO_NOT_REGISTERED', 'tax_no_confirmed=false: VAT_TAX_NO_NOT_REGISTERED');
D.setSetting('tax_no_confirmed', true);
const _savedTax = '762692901';
D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('company_tax_id','')").run();
ok(codeOf(() => VG && VG.activate({ user: OWNER, confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-01' })) === 'VAT_TAX_NO_NOT_REGISTERED', 'بدون رقم مسجل: VAT_TAX_NO_NOT_REGISTERED');
D.setSetting('company_tax_id', _savedTax);

// ---- ٥) ناقص تاريخ التسجيل ----
const _cDate = codeOf(() => VG && VG.activate({ user: OWNER, confirm: VG.CONFIRM_PHRASE }));
ok(_cDate === 'VAT_REG_DATE_REQUIRED', 'بدون تاريخ تسجيل: VAT_REG_DATE_REQUIRED', _cDate);
const _cFut = codeOf(() => VG && VG.activate({ user: OWNER, confirm: VG.CONFIRM_PHRASE, registered_at: '2099-01-01' }));
ok(_cFut === 'VAT_REG_DATE_FUTURE', 'تاريخ في المستقبل: VAT_REG_DATE_FUTURE', _cFut);

// ---- ٦) ولا محاولة منهم فعّلت المفتاح ----
const st0 = VG ? VG.status() : { active: null };
ok(st0 && st0.active === false, 'بعد كل المحاولات الناقصة المفتاح لسه مقفول');

// ---- ٧) كتابة مباشرة على المفتاح = رفض (ده اللي كان بيعدّي على القديم) ----
ok(codeOf(() => D.setSetting('vat_registered', true)) === 'VAT_GATE_REQUIRED', 'setSetting(vat_registered,true) مباشرة: VAT_GATE_REQUIRED');
ok(codeOf(() => D.setSetting('vat_registered', '1')) === 'VAT_GATE_REQUIRED', "setSetting(vat_registered,'1') مباشرة: VAT_GATE_REQUIRED");
ok(codeOf(() => D.setSetting('vat_registration', { registered_at: '2026-12-01', tax_no: '312456789', by: 'x', confirm: 'y' })) === 'VAT_GATE_REQUIRED', 'كتابة سجل التسجيل مباشرة: VAT_GATE_REQUIRED');

// ---- ٨) التفعيل الكامل بينجح وبيسجل التلاتة في سجل واحد ----
let act = null;
try { act = VG.activate({ user: OWNER, confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-01', note: 'تطبيق التسجيل المسجل' }); } catch (e) { act = { error: (e && e.code) || (e && e.message) }; }
ok(!!act && act.ok === true, 'التفعيل الكامل (مالك + تأكيد + رقم + تاريخ) نجح', JSON.stringify(act));
const st1 = VG ? VG.status() : {};
ok(st1 && st1.active === true, 'المفتاح اتفتح بعد التفعيل');
const rec = (st1 && st1.registration) || {};
ok(rec.registered_at === '2026-12-01' && rec.tax_no === '762692901', 'السجل فيه تاريخ التسجيل والرقم الضريبي المسجل', JSON.stringify(rec));
ok(String(rec.by) === 'own1226' && !!rec.confirm, 'السجل فيه مين فعّل ونص التأكيد', JSON.stringify(rec));

// ---- ٩) الضريبة بقت بتتقرأ فعلًا من vatguard ----
let vatOn = null;
try { vatOn = require('../vatguard').vatOn(); } catch (e) { vatOn = 'ERR:' + (e && e.message); }
ok(vatOn === true, 'vatguard.vatOn() بقى true بعد التفعيل', String(vatOn));

// ---- ١٠) التدقيق فيه صف تفعيل ----
let aud = [];
try { aud = db.prepare("SELECT action,code FROM audit WHERE action='vat_activate'").all(); } catch (e) { aud = []; }
ok(aud.length >= 1, 'التفعيل مسجّل في التدقيق (vat_activate)');

// ---- ١١) الإطفاء المباشر ممنوع، وبالبوابة بسبب مسجّل ----
ok(codeOf(() => D.setSetting('vat_registered', false)) === 'VAT_GATE_REQUIRED', 'إطفاء مباشر: VAT_GATE_REQUIRED');
ok(codeOf(() => VG.deactivate({ user: OWNER })) === 'VAT_REASON_REQUIRED', 'إطفاء بدون سبب: VAT_REASON_REQUIRED');
let de = null;
try { de = VG.deactivate({ user: OWNER, reason: 'مراجعة محاسبية' }); } catch (e) { de = { error: (e && e.code) || (e && e.message) }; }
ok(!!de && de.ok === true && VG.status().active === false, 'الإطفاء بالبوابة نجح والمفتاح رجع مقفول');



// ---- ١١.٥) acc_mgr (المدير المالي) مسموح زي المالك — بعد الإطفاء اللي فوق ----
let byAcc = null;
try { byAcc = VG.activate({ user: { username: 'fin1226', role: 'acc_mgr' }, confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-14', note: 'تفعيل بالدور المالي' }); } catch (e) { byAcc = { error: (e && e.code) || (e && e.message) }; }
ok(!!byAcc && byAcc.ok === true, 'acc_mgr يقدر يفعّل (الدور المالي الأعلى)', JSON.stringify(byAcc));
ok(String((VG.status().registration || {}).by_role) === 'acc_mgr', 'السجل بيسجل الدور اللي فعّل (acc_mgr)');
D.setSetting('vat_activate_roles', ['fin_mgr']);
VG.deactivate({ user: OWNER, reason: 'إعادة ضبط للاختبار' });
ok(codeOf(() => VG.activate({ user: { username: 'fin1226', role: 'acc_mgr' }, confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-14' })) === 'VAT_ROLE_NOT_ALLOWED', 'بعد ضبط القايمة على fin_mgr: acc_mgr بقى مرفوض');
D.setSetting('vat_activate_roles', ['acc_mgr']);

// ---- ١٢) كتابة مباشرة على المفتاح من برّه البوابة: النظام يعامله كأنه مقفول + يسجل المحاولة ----
try { db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('vat_registered','true')").run(); db.prepare("DELETE FROM settings WHERE k='vat_registration'").run(); } catch (e) { console.log('WARN outside write: ' + e.message); }
let vatOnOutside = null;
try { vatOnOutside = require('../vatguard').vatOn(); } catch (e) { vatOnOutside = 'ERR:' + (e && e.message); }
ok(vatOnOutside === false, 'مفتاح مكتوب من برّه البوابة = الضريبة مش مفعّلة', String(vatOnOutside));
ok(VG && VG.trustedOn() === false, 'trustedOn() بترفض التفعيل غير الموثق');
let audUn = [];
try { audUn = db.prepare("SELECT action FROM audit WHERE action='vat_activation_untrusted'").all(); } catch (e) { audUn = []; }
ok(audUn.length >= 1, 'محاولة التفعيل من برّه البوابة اتسجلت في التدقيق');


// ---- ١٤) الزرار في الاتجاهين: تفعيل → إلغاء → إعادة تفعيل، وكل حركة بسجلها ----
try { db.prepare("DELETE FROM settings WHERE k='vat_status_history'").run(); } catch (e) {}
const h0 = VG.history().length;
let a1 = null, d1 = null, a2 = null;
try { a1 = VG.activate({ user: OWNER, confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-14', decision: '268655394' }); } catch (e) { a1 = { error: (e && e.code) || (e && e.message) }; }
try { d1 = VG.deactivate({ user: OWNER, reason: 'إيقاف مؤقت لمراجعة الفواتير', decision: '268655394' }); } catch (e) { d1 = { error: (e && e.code) || (e && e.message) }; }
try { a2 = VG.activate({ user: OWNER, confirm: VG.CONFIRM_PHRASE, registered_at: '2026-12-14', decision: '268655394' }); } catch (e) { a2 = { error: (e && e.code) || (e && e.message) }; }
ok(!!a1 && a1.ok === true && !!d1 && d1.ok === true && !!a2 && a2.ok === true, 'تفعيل → إلغاء → إعادة تفعيل كلهم نجحوا', JSON.stringify({ a1, d1, a2 }).slice(0, 200));
ok(VG.status().active === true, 'بعد إعادة التفعيل المفتاح مفتوح');
const hist = VG.history();
ok(hist.length - h0 >= 3, 'الحركات التلاتة اتسجلوا في سجل الحالة', 'hist=' + hist.length);
const last3 = hist.slice(-3);
ok(last3.map((x) => x.action).join(',') === 'activate,deactivate,activate', 'ترتيب السجل: activate,deactivate,activate', last3.map((x) => x.action).join(','));
ok(last3.every((x) => x.by && x.at), 'كل حركة فيها مين وامتى');
ok(String(last3[1].reason || '').length >= 5, 'الإلغاء متسجل بسببه', last3[1].reason);
let audD = [];
try { audD = db.prepare("SELECT action FROM audit WHERE action IN ('vat_activate','vat_deactivate')").all(); } catch (e) { audD = []; }
ok(audD.filter((x) => x.action === 'vat_deactivate').length >= 1, 'الإلغاء مسجّل في التدقيق (vat_deactivate)');
try {
  db.prepare("INSERT INTO invoices(invoice_no,issue_date,created_at,status,subtotal,vat_amount,total,is_test) VALUES('TST-VAT-LOCK',date('now'),datetime('now'),'صادرة',1000,140,1140,0)").run();
} catch (e) { console.log('WARN invoice seed: ' + e.message); }
const beforeInv = JSON.stringify(db.prepare("SELECT invoice_no,vat_amount,total FROM invoices WHERE invoice_no='TST-VAT-LOCK'").all());
VG.deactivate({ user: OWNER, reason: 'اختبار ثبات الفواتير الصادرة' });
const afterInv = JSON.stringify(db.prepare("SELECT invoice_no,vat_amount,total FROM invoices WHERE invoice_no='TST-VAT-LOCK'").all());
ok(beforeInv === afterInv, 'الإلغاء مابيغيّرش الفواتير الصادرة (ضريبتها ثابتة)', beforeInv + ' vs ' + afterInv);
ok(VG.history().slice(-1)[0].open_invoices_with_vat >= 1, 'السجل بيسجل عدد الفواتير المفتوحة بضريبة وقت الإلغاء');

console.log('TOTAL ok=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
