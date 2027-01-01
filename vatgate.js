'use strict';
// ============================================================================
// vatgate.js — بوابة تفعيل ضريبة القيمة المضافة (قرار محمد ٢٦ ديسمبر ٢٠٢٦ عبر Main)
//
// القاعدة: تفعيل الضريبة قرار واعي، مش مفتاح بيتحط بالصدفة.
// التفعيل بيعدّي من هنا بس، وبشرط تلاتة مع بعض:
//   ١) الفاعل مالك (perms.isOwner: أدمن موجود + صف في owner_accounts)
//   ٢) تأكيد مكتوب بنص مطابق حرفيًا (CONFIRM_PHRASE)
//   ٣) تاريخ التسجيل الضريبي + الرقم الضريبي (٩ أرقام) — بيتسجلوا في نفس السجل مع مين فعّل وامتى
// أي محاولة ناقصة بترجع سبب واضح (code) — مش رفض صامت.
// طبقة db.js نفسها بترفض أي كتابة مباشرة على vat_registered/vat_registration من برّه البوابة.
// ============================================================================
const D = require('./db');

const CONFIRM_PHRASE = 'أوافق على تفعيل ضريبة القيمة المضافة';
const FLAG_KEY = 'vat_registered';
const REC_KEY = 'vat_registration';

function err(status, code, message) { const e = new Error(message); e.status = status; e.code = code; return e; }

function isOwnerUser(u) {
  try { if (require('./perms').isOwner(u)) return true; } catch (e) { /* نكمل للفحص التاني */ }
  try { return require('./backupx').isOwner(u); } catch (e) { return false; }
}

// الأدوار المسموحة للتفعيل (قرار محمد 268643274): المالك + الدور المالي الأعلى بس.
// القايمة قابلة للضبط من settings.vat_activate_roles — أي إجابة على اسم الدور المالي بتتطبق بسطر واحد.
const DEFAULT_ACTIVATE_ROLES = ['acc_mgr'];
function allowedRoles() {
  const r = settingsRow('vat_activate_roles');
  const list = Array.isArray(r) ? r.map((x) => String(x).trim()).filter(Boolean) : DEFAULT_ACTIVATE_ROLES.slice();
  return list.length ? list : DEFAULT_ACTIVATE_ROLES.slice();
}
function canActivate(u) {
  if (!u) return { ok: false, code: 'VAT_NO_ACTOR' };
  if (isOwnerUser(u)) return { ok: true, as: 'owner' };
  const role = String(u.role == null ? '' : u.role).trim();
  if (role && allowedRoles().includes(role)) return { ok: true, as: role };
  return { ok: false, code: 'VAT_ROLE_NOT_ALLOWED', role };
}

const HISTORY_KEY = 'vat_status_history';
function historyList() { const h = settingsRow(HISTORY_KEY); return Array.isArray(h) ? h.slice() : []; }
// فواتير مفتوحة اتصدرت بضريبة — بتتسجل مع أي تغيير في وضع الضريبة عشان الفترة تبان في السجل.
// الفواتير المخزنة مابتتغيّرش خالص: الضريبة بتتحسب وقت الإصدار وبتتخزن على الفاتورة، فأي تغيير بيسري على اللي جاي.
function openInvoicesWithVat() {
  try {
    const r = D.db.prepare("SELECT COUNT(*) c, COALESCE(SUM(vat_amount),0) v FROM invoices WHERE COALESCE(is_test,0)=0 AND COALESCE(vat_amount,0)>0 AND status IN ('صادرة','مسودة')").get() || {};
    const nos = D.db.prepare("SELECT invoice_no FROM invoices WHERE COALESCE(is_test,0)=0 AND COALESCE(vat_amount,0)>0 AND status IN ('صادرة','مسودة') ORDER BY id DESC LIMIT 10").all().map((x) => x.invoice_no);
    return { count: Number(r.c) || 0, vat_sum: Number(r.v) || 0, invoice_nos: nos };
  } catch (e) { return { count: 0, vat_sum: 0, invoice_nos: [], error: String((e && e.message) || e) }; }
}
function pushHistory(entry) {
  const h = historyList(); h.push(entry);
  while (h.length > 50) h.shift();
  D.setSetting(HISTORY_KEY, h, entry.by || 'system');
  return h;
}

function settingsRow(k) { try { const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(k); if (!r) return null; try { return JSON.parse(r.v); } catch (e) { return r.v; } } catch (e) { return null; } }

// حالة التفعيل كما هي في القاعدة (مش من كاش الإعدادات)
function status() {
  const flag = settingsRow(FLAG_KEY);
  const rec = settingsRow(REC_KEY) || null;
  const on = flag === true || flag === 1 || String(flag).toLowerCase() === 'true' || String(flag) === '1';
  return { active: !!on, registration: rec };
}

// التفعيل المعتبر: مفتاح مفتوح + سجل تسجيل كامل. أي كتابة على المفتاح من برّه البوابة
// بتتعامل كأنها «مش مفعّل» وبتتسجل في التدقيق (مرة كل دقيقة كحد أقصى — الدالة بتتنادى كتير).
let _untrustedAt = 0;
function trustedOn() {
  const flag = settingsRow(FLAG_KEY);
  const on = flag === true || flag === 1 || String(flag).toLowerCase() === 'true' || String(flag) === '1';
  if (!on) return false;
  const rec = settingsRow(REC_KEY);
  const okRec = !!rec && typeof rec === 'object'
    && /^\d{4}-\d{2}-\d{2}$/.test(String(rec.registered_at || ''))
    && /^\d{9}$/.test(String(rec.tax_no || ''))
    && !!String(rec.by || '')
    && String(rec.confirm || '') === CONFIRM_PHRASE;
  if (okRec) {
    // 2026-12-27 (قرار محمد): الرقم الضريبي المسجل اتغيّر بعد التفعيل ⇒ سجل التفعيل مابقاش مطابق للمسجل،
    // فالضريبة تتوقف فورًا (vatOn=false) والحادثة تتسجل باسم واضح. مش بنلمس السجل ولا المفتاح — التفعيل مابقاش معتبر.
    const cur = String(settingsRow('company_tax_id') == null ? '' : settingsRow('company_tax_id')).replace(/\D/g, '');
    if (!cur || cur !== String(rec.tax_no || '')) {
      const nowM = Date.now();
      if (nowM - _untrustedAt > 60000) {
        _untrustedAt = nowM;
        try { D.audit('system', 'vat_tax_number_changed', 'settings', FLAG_KEY, { registered_tax_no: String(rec.tax_no || ''), current_tax_no: cur || null, effect: 'vatOn=false — التفعيل مابقاش مطابق للرقم المسجل' }); } catch (e) { /* لا */ }
      }
      return false;
    }
    return true;
  }
  const nowMs = Date.now();
  if (nowMs - _untrustedAt > 60000) {
    _untrustedAt = nowMs;
    try { D.audit('system', 'vat_activation_untrusted', 'settings', FLAG_KEY, { flag: String(flag), record_present: !!rec, note: 'vat_registered مكتوب من برّه بوابة التفعيل — النظام بيتعامل معاه كأنه مقفول' }); } catch (e) { /* لا */ }
  }
  return false;
}

function activate(input) {
  const b = input || {};
  const u = b.user || b.actor || null;

  { const _c = canActivate(u);
    if (!_c.ok) {
      if (_c.code === 'VAT_NO_ACTOR') throw err(403, 'VAT_NO_ACTOR', 'مفيش فاعل محدد — التفعيل بيتطلب حساب مالك أو مدير مالي.');
      throw err(403, 'VAT_ROLE_NOT_ALLOWED', 'تفعيل ضريبة القيمة المضافة للمالك أو المدير المالي فقط — الدور «' + (_c.role || 'بدون دور') + '» مش مسموح. الأدوار المسموحة: ' + allowedRoles().join(' · '));
    } }

  const confirm = String(b.confirm == null ? '' : b.confirm).trim();
  if (confirm !== CONFIRM_PHRASE) throw err(400, 'VAT_CONFIRM_REQUIRED', 'لازم تأكيد مكتوب بنص مطابق: «' + CONFIRM_PHRASE + '» — مفيش تفعيل بالضغط على مفتاح.');

  // الرقم الضريبي مصدره النظام نفسه (company_tax_id) مش اللي بينادي التفعيل.
  // التسجيل تم فعلًا (762692901 · مؤكد)، والمؤجل التطبيق — فالتفعيل بيربط نفسه بالرقم المسجل.
  const regTaxNo = String(settingsRow('company_tax_id') == null ? '' : settingsRow('company_tax_id')).replace(/\D/g, '');
  const confirmed = settingsRow('tax_no_confirmed');
  const confirmedOn = confirmed === true || String(confirmed).toLowerCase() === 'true' || String(confirmed) === '1';
  if (!/^\d{9}$/.test(regTaxNo) || !confirmedOn) throw err(400, 'VAT_TAX_NO_NOT_REGISTERED', 'مفيش رقم تسجيل ضريبي مؤكد في النظام (company_tax_id + tax_no_confirmed) — ممنوع تفعيل ضريبة من غير تسجيل مسجل.');
  const given = String(b.tax_no == null ? '' : b.tax_no).replace(/\D/g, '');
  if (given && given !== regTaxNo) throw err(400, 'VAT_TAX_NO_MISMATCH', 'الرقم الضريبي اللي في الطلب (' + given + ') مختلف عن المسجل في النظام (' + regTaxNo + ') — التفعيل بيربط بالمسجل.');
  const taxNo = regTaxNo;

  const regAt = String(b.registered_at == null ? '' : b.registered_at).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(regAt)) throw err(400, 'VAT_REG_DATE_REQUIRED', 'تاريخ التسجيل الضريبي مطلوب بصيغة YYYY-MM-DD.');
  let today = '';
  try { today = String(D.today()).slice(0, 10); } catch (e) { today = ''; }
  if (today && regAt > today) throw err(400, 'VAT_REG_DATE_FUTURE', 'تاريخ التسجيل في المستقبل (' + regAt + ') — التسجيل بيتم قبل التفعيل مش بعده.');

  const rec = { registered_at: regAt, tax_no: taxNo, by: String((u && u.username) || ''), by_role: (() => { try { return canActivate(u).as || String((u && u.role) || ''); } catch (e) { return String((u && u.role) || ''); } })(), at: (() => { try { return D.now(); } catch (e) { return new Date().toISOString(); } })(), confirm: CONFIRM_PHRASE, note: String(b.note == null ? '' : b.note).slice(0, 300) };

  D.tx(() => D.allowVatActivation(() => {
    D.setSetting(REC_KEY, rec, rec.by);   // السجل الأول: طبقة db بتشترط وجوده قبل ما تسمح بالمفتاح
    D.setSetting(FLAG_KEY, true, rec.by);
  }));

  const _inv = openInvoicesWithVat();
  const _hist = { action: 'activate', at: rec.at, by: rec.by, by_role: rec.by_role || '', decision: String(b.decision == null ? '' : b.decision), reason: '', tax_no: taxNo, registered_at: regAt, open_invoices_with_vat: _inv.count, open_invoices_vat_sum: _inv.vat_sum };
  try { pushHistory(_hist); } catch (e) { /* لا */ }
  try { D.audit(rec.by || 'system', 'vat_activate', 'settings', FLAG_KEY, { registered_at: regAt, tax_no: taxNo, by_role: rec.by_role || '', open_invoices_with_vat: _inv.count, open_invoices_vat_sum: _inv.vat_sum, invoice_nos: _inv.invoice_nos }); } catch (e) { /* السجل مايوقفش التفعيل */ }
  return { ok: true, active: true, registration: rec, open_invoices: _inv, history_entry: _hist };
}

// الإطفاء قرار مالك مسجّل كمان — بيتم من نفس البوابة، مش بكتابة مباشرة على الإعداد.
function deactivate(input) {
  const b = input || {};
  const u = b.user || b.actor || null;
  { const _c = canActivate(u);
    if (!_c.ok) throw err(403, _c.code === 'VAT_NO_ACTOR' ? 'VAT_NO_ACTOR' : 'VAT_ROLE_NOT_ALLOWED', 'إطفاء ضريبة القيمة المضافة للمالك أو المدير المالي فقط — الدور «' + ((_c && _c.role) || 'بدون دور') + '» مش مسموح.'); }
  const reason = String(b.reason == null ? '' : b.reason).trim();
  if (reason.length < 5) throw err(400, 'VAT_REASON_REQUIRED', 'سبب الإطفاء مطلوب (٥ حروف على الأقل) — بيتسجل في التدقيق.');
  const by = String((u && u.username) || '');
  const _inv = openInvoicesWithVat();
  D.tx(() => D.allowVatActivation(() => D.setSetting(FLAG_KEY, false, by)));
  const _hist = { action: 'deactivate', at: (() => { try { return D.now(); } catch (e) { return new Date().toISOString(); } })(), by: by, by_role: (() => { try { return canActivate(u).as || ''; } catch (e) { return ''; } })(), decision: String(b.decision == null ? '' : b.decision), reason: reason.slice(0, 300), open_invoices_with_vat: _inv.count, open_invoices_vat_sum: _inv.vat_sum };
  try { pushHistory(_hist); } catch (e) { /* لا */ }
  try { D.audit(by || 'system', 'vat_deactivate', 'settings', FLAG_KEY, { reason: reason.slice(0, 300), by_role: _hist.by_role, open_invoices_with_vat: _inv.count, open_invoices_vat_sum: _inv.vat_sum, invoice_nos: _inv.invoice_nos, note: 'الفواتير الصادرة قبل الإلغاء مابتتغيّرش — الإلغاء بيسري على اللي جاي' }); } catch (e) { /* لا */ }
  return { ok: true, active: false, open_invoices: _inv, history_entry: _hist };
}

module.exports = { CONFIRM_PHRASE, FLAG_KEY, REC_KEY, HISTORY_KEY, DEFAULT_ACTIVATE_ROLES, allowedRoles, canActivate, history: historyList, openInvoicesWithVat, status, trustedOn, activate, deactivate };
