'use strict';
// ============================================================================
// optruck.js — تغيير العربية أو إلغاء النقلة (UJ-TRUCK-16)
//   تغيير العربية: بتتأكد إنها موجودة ومش خارج الخدمة ومش على نقلة تانية في نفس اليوم، ولو النقلة بدأت
//                  لازم سبب مكتوب. كل تغيير بيتسجل في audit بالعربية القديمة والجديدة.
//   الإلغاء: سبب إجباري، ورسوم الإلغاء بتتحسب من الإعدادات cancel على حسب مرحلة النقلة
//            (قبل التحرك / بعد التحرك / بعد التحميل) — مفيش رقم في الكود.
//   ممنوع إلغاء نقلة اتعملت تسويتها (الفلوس اتحركت) — لازم فك التسوية الأول.
//
//   POST /api/optruck/<code>/truck   { truck, reason?, clear_driver? }
//   POST /api/optruck/<code>/cancel  { reason }
//   GET  /api/optruck/<code>         حالة النقلة + الرسوم المتوقعة للإلغاء
//   GET  /api/optruck/settings · POST { before_move, after_move, after_load, after_delivery } (مالي/أدمن)
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
const x_db = () => { const d = DB(); return d.db || d; };
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, getSettings: d.getSettings, setSetting: d.setSetting, noTest: d.noTest };
  return _x;
}
const DEFAULTS = { before_move: 0, after_move: 500, after_load: 1000, after_delivery: 1500 };
function cfg() {
  const s = (DB().getSettings() || {}).cancel || {};
  const out = Object.assign({}, DEFAULTS, s);
  for (const k of Object.keys(DEFAULTS)) { const v = +out[k]; out[k] = Number.isFinite(v) && v >= 0 ? v : DEFAULTS[k]; }
  return out;
}
function ensure() {
  const s = DB().getSettings() || {};
  if (!s.cancel || typeof s.cancel !== 'object') { try { DB().setSetting('cancel', DEFAULTS); } catch (e) { } }
}
const N = (v) => (Number.isFinite(+v) ? +v : 0);
const day = (v) => String(v || '').slice(0, 10);
const CANCELLED = 'ملغاة';
const LOADED = ['تم التحميل', 'في الطريق'];
const DELIVERED = ['تم التسليم', 'مقفلة مالياً', 'مسلّمة', 'تم التسليم للعميل'];

function opRow(code) {
  const x = DB();
  try { return x.db.prepare('SELECT * FROM operations WHERE code=?' + x.noTest('operations', 'operations')).get(code); } catch (e) { return null; }
}
function feeFor(op) {
  const c = cfg();
  const st = String((op && op.status) || '');
  // 2026-12-20 (ملاحظة Main): النقلة المسلّمة أعلى شريحة — بعد التسليم، مش بعد التحميل.
  if (DELIVERED.includes(st)) return { amount: Math.max(+c.after_delivery || 0, +c.after_load || 0), basis: 'بعد التسليم' };
  if (LOADED.includes(st)) return { amount: c.after_load, basis: 'بعد التحميل' };
  if (st === 'جاري التنفيذ') {
    const started = !!(op.assigned_at && String(op.assigned_at).slice(0, 10) < new Date().toISOString().slice(0, 10));
    return started ? { amount: c.after_move, basis: 'بعد تحرك الشاحنة' } : { amount: c.before_move, basis: 'قبل تحرك الشاحنة' };
  }
  return { amount: c.before_move, basis: 'قبل تحرك الشاحنة' };
}

function changeTruck(code, truckCode, u, input) {
  const x = DB();
  const op = opRow(code);
  if (!op) throw new Error('النقلة غير موجودة');
  if (String(op.status) === CANCELLED) throw new Error('النقلة ملغاة — مفيش تغيير عربية');
  if (op.settled === 'نعم' || op.settle_status === 'معتمد') throw new Error('النقلة اتسوّت ماليًا — اعكس التسوية الأول');
  const t = String(truckCode || '').trim();
  if (!t) throw new Error('اختار العربية');
  let truck = null;
  try { truck = x.db.prepare('SELECT code, status, type, tons FROM trucks WHERE code=?' + x.noTest('trucks', 'trucks')).get(t); } catch (e) { truck = null; }
  if (!truck) throw new Error('العربية غير موجودة');
  if (String(truck.status || '') === 'خارج الخدمة') throw new Error('العربية خارج الخدمة');
  const d = day(op.start_date) || day(op.delivery_date);
  if (d) {
    const busy = x.db.prepare("SELECT o.code FROM operations o WHERE o.truck=? AND o.code<>? AND COALESCE(o.status,'')<>'ملغاة' AND COALESCE(NULLIF(o.start_date,''), o.delivery_date)=?" + x.noTest('operations', 'o')).get(t, code, d);
    if (busy) throw new Error('العربية ' + t + ' عليها نقلة تانية في نفس اليوم (' + busy.code + ')');
    // UJ-OPS-06: نفس بوابة التعارض الفعلي (نقلة شغالة دلوقتي) — دالة واحدة في truckgate للعربية والسواق
    require('./truckgate').assertFreeNow('truck', t, { op: code, start_date: String(op.start_date || '').slice(0, 10) });
  }
  const started = String(op.status || '') !== 'جاري التنفيذ';
  const reason = String((input && input.reason) || '').trim().slice(0, 300);
  if (started && reason.length < 5) throw new Error('النقلة بدأت — تغيير العربية محتاج سبب مكتوب (٥ حروف على الأقل)');
  const old = String(op.truck || '');
  const patch = { truck: t, assigned_at: new Date().toISOString(), assigned_by: (u && (u.name || u.username)) || '' };
  if (input && input.clear_driver) { patch.driver = null; patch.driver_name = null; }
  x.db.prepare('UPDATE operations SET truck=?, assigned_at=?, assigned_by=?' + (input && input.clear_driver ? ', driver=NULL, driver_name=NULL' : '') + ' WHERE code=?').run(t, patch.assigned_at, patch.assigned_by, code);
  try { require('./db').audit((u && u.username) || 'system', 'truck_change', 'operations', code, { from: old, to: t, reason }); } catch (e) { }
  return { ok: true, code, from: old, to: t };
}

function cancelOp(code, u, input) {
  const x = DB();
  const op = opRow(code);
  if (!op) throw new Error('النقلة غير موجودة');
  if (String(op.status) === CANCELLED) throw new Error('النقلة ملغاة بالفعل');
  if (op.settled === 'نعم' || op.settle_status === 'معتمد') throw new Error('النقلة اتسوّت ماليًا — اعكس التسوية قبل الإلغاء');
  const reason = String((input && input.reason) || '').trim().slice(0, 300);
  if (reason.length < 5) throw new Error('سبب الإلغاء مطلوب (٥ حروف على الأقل)');
  const fee = feeFor(op);
  // ٢٨ ديسمبر ٢٠٢٦ (UJ-DEP-30): بنسجل مين حدد الرسوم — العمود بيتضاف في db.js بعد إنشاء الجداول،
  // وبنسأل عنه قبل الكتابة عشان أي قاعدة/فيكستشر قديم من غير العمود مايقعش.
  const _hasCFB = (() => { try { return x.db.prepare('PRAGMA table_info(operations)').all().some((c) => c.name === 'cancel_fee_by'); } catch (e) { return false; } })();
  const _args = [CANCELLED, reason, fee.amount, fee.basis, fee.amount > 0 ? 'مستحقة' : 'لا رسوم'];
  if (_hasCFB) _args.push(String((u && (u.username || u.name)) || 'system'));
  _args.push(code);
  x.db.prepare('UPDATE operations SET status=?, cancel_reason=?, cancel_fee=?, cancel_fee_basis=?, cancel_fee_state=?' + (_hasCFB ? ', cancel_fee_by=?' : '') + ' WHERE code=?').run(..._args);
  try { require('./db').audit((u && u.username) || 'system', 'op_cancel', 'operations', code, { reason, fee: fee.amount, basis: fee.basis, truck: op.truck || null }); } catch (e) { }
  return { ok: true, code, status: CANCELLED, fee: fee.amount, basis: fee.basis };
}

function info(code) {
  const op = opRow(code);
  if (!op) return null;
  const fee = feeFor(op);
  return { code: op.code, status: op.status, truck: op.truck || '', client: op.client_name || op.client || '', cancel_fee: fee.amount, cancel_basis: fee.basis, settled: op.settled === 'نعم' || op.settle_status === 'معتمد' };
}

function saveSettings(body, u) {
  const next = Object.assign({}, cfg());
  for (const k of Object.keys(DEFAULTS)) { if (body[k] != null && body[k] !== '') { const v = +body[k]; if (Number.isFinite(v) && v >= 0) next[k] = v; } }
  DB().setSetting('cancel', next);
  try { require('./db').audit((u && u.username) || 'system', 'cancel_settings', 'settings', 'cancel', next); } catch (e) { }
  return { ok: true, settings: next };
}

const WRITE_ROLES = ['admin', 'executive', 'operations'];
function canWrite(u) {
  if (!u) return false;
  if (WRITE_ROLES.includes(u.role)) return true;
  try { return ['ops_mgr', 'partner_owner'].includes(require('./roles').fullRole(u)); } catch (e) { return false; }
}
const canRead = (u) => !!u;

async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, forbid, bad, nf } = ctx;
  if (p[0] !== 'optruck') return false;
  if (!canRead(u)) throw forbid('تسجيل الدخول مطلوب');
  const guard = (fn) => { try { return fn(); } catch (e) { throw bad(e.message || 'خطأ'); } };
  if (method === 'GET' && p[1] === 'settings') { send(res, 200, { settings: cfg() }); return true; }
  if (method === 'POST' && p[1] === 'settings') { if (!canWrite(u)) throw forbid('إعدادات رسوم الإلغاء للإدارة والأوبريشن'); const b = await readBody(req); send(res, 200, guard(() => saveSettings(b, u))); return true; }
  if (method === 'GET' && p[1] && !p[2]) { const i = info(p[1]); if (!i) throw nf('النقلة غير موجودة'); send(res, 200, i); return true; }
  if (method === 'POST' && p[2] === 'truck') { if (!canWrite(u)) throw forbid('تغيير العربية للأوبريشن والإدارة'); const b = await readBody(req); send(res, 200, guard(() => changeTruck(p[1], b.truck, u, b))); return true; }
  // ٢٨ ديسمبر ٢٠٢٦ (قرار main ٦:١٨م — UJ-DEP-30): اعتماد الاسترداد عند الإلغاء.
  // بوابات: تصريح مالي (finpermit — payments) + كلمة مرور الحساب (step-up) + فصل مهام (اللي ألغى/حدد الرسوم
  // مايعتمدش) + الاسترداد مايتكررش على نفس النقلة. المعتمد: المحاسب أو الإدارة.
  if (method === 'POST' && p[2] === 'refund') {
    const b = await readBody(req);
    try { require('./finpermit').check(u, 'payments'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }
    const role = String((u && u.role) || '');
    if (!['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr'].includes(role)) throw forbid('اعتماد الاسترداد للمحاسب أو الإدارة فقط');
    const pw = String(b.account_password || '');
    const rw = (() => { try { return x_db().prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id); } catch (e) { return null; } })();
    if (!rw || !rw.hash || !require('./db').checkPw(pw, rw.salt, rw.hash)) {
      const e = bad(pw ? 'كلمة المرور غير صحيحة. هذا الإجراء حساس ويحتاج كلمة مرور حسابك.' : 'هذا الإجراء حساس: اكتب كلمة مرور حسابك للتأكيد.');
      e.extra = { need_stepup: true }; throw e;
    }
    const RR = require('./refundrule');
    const row = opRow(p[1]);
    if (!row) throw nf('النقلة غير موجودة');
    const pre = RR.ruleOf(row);
    if (b.amount != null && String(b.amount) !== '') {
      const asked = Math.round((+b.amount || 0) * 100) / 100;
      if (asked > pre.paid + 0.005) throw bad('الاسترداد المطلوب (' + asked + ') أكبر من المدفوع على النقلة (' + pre.paid + ')');
    }
    const done = (() => { try { return x_db().prepare("SELECT 1 AS x FROM client_credits WHERE ref=?").get('REFUND-' + row.code); } catch (e) { return null; } })();
    if (done) throw bad('الاسترداد اتعمل بالفعل على النقلة ' + row.code + ' — مفيش استرداد مرتين');
    let out;
    try { out = RR.applyRefund(row.code, u, { approved: true }); }
    catch (e) { if (e && e.code === 'REFUND_FOUR_EYES') throw forbid(e.message); throw bad((e && e.message) || 'تعذر تنفيذ الاسترداد'); }
    send(res, 200, out); return true;
  }
  if (method === 'POST' && p[2] === 'cancel') { if (!canWrite(u)) throw forbid('إلغاء النقلة للأوبريشن والإدارة'); const b = await readBody(req); send(res, 200, guard(() => cancelOp(p[1], u, b))); return true; }
  return false;
}

module.exports = { setDb, cfg, ensure, feeFor, changeTruck, cancelOp, info, saveSettings, route, DEFAULTS };
