'use strict';
// ============================================================================
// indicative.js — EX-110 (بند فلوس ٩): السعر الاسترشادي القابل للتعديل
//
//   قرار محمد عبر main (٢٨ ديسمبر ٢٠٢٦): السعر الاسترشادي **يتعدّل من التشغيل والإدارة بس**،
//   العميل **يشوفه ومش يعدّله**، وكل تعديل **يتسجل في التدقيق بمين وامتى والقيمة القديمة والجديدة**.
//
//   الفرق عن price_hint: price_hint هو **سعر العميل المتوقع** وقت الطلب (بيكتبه العميل).
//   indicative_price هو **سعر الشركة الاسترشادي** اللي بيحدده التشغيل للعميل قبل التسعير الرسمي.
//   مفيش حساب فلوس هنا: الرقم بيتخزن زي ما التشغيل كتبه، والحساب الرسمي في مساره.
// ============================================================================
const D = require('./db');

const WRITE = ['operations', 'ops_mgr', 'admin', 'executive', 'sales', 'sales_mgr'];
const READ = ['operations', 'ops_mgr', 'admin', 'executive', 'sales', 'sales_mgr', 'accountant', 'acc_mgr', 'fin_mgr', 'reports', 'data'];
const N = (v) => (v == null || v === '' || isNaN(+v)) ? null : +v;
const err = (status, msg) => { const e = new Error(msg); e.status = status; return e; };

let _ok = false;
function ensure() {
  if (_ok) return;
  for (const [c, ty] of [['indicative_price', 'REAL'], ['indicative_note', 'TEXT'], ['indicative_by', 'TEXT'], ['indicative_at', 'TEXT']]) {
    try { D.db.exec('ALTER TABLE offers ADD COLUMN ' + c + ' ' + ty); } catch (e) { /* موجود */ }
  }
  _ok = true;
}

function view(code) {
  ensure();
  const r = D.db.prepare('SELECT code, indicative_price, indicative_note, indicative_by, indicative_at FROM offers WHERE code=?').get(String(code || ''));
  if (!r) return null;
  return { code: r.code, price: r.indicative_price == null ? null : Number(r.indicative_price), note: r.indicative_note || null, by: r.indicative_by || null, at: r.indicative_at || null };
}

// التعديل: التشغيل والإدارة. قيمة فاضية = مسح السعر الاسترشادي (وبيتسجل برضه).
function set(code, input, u) {
  ensure();
  const role = String((u && u.role) || '');
  if (!WRITE.includes(role)) throw err(403, 'السعر الاسترشادي بيتعدّل من التشغيل والإدارة فقط');
  const c = String(code || '').trim();
  const row = D.db.prepare('SELECT code, indicative_price FROM offers WHERE code=?').get(c);
  if (!row) throw err(404, 'الطلب غير موجود');
  const b = input || {};
  const amount = (b.price == null || String(b.price).trim() === '') ? null : N(b.price);
  if (b.price != null && String(b.price).trim() !== '' && !(amount > 0)) throw err(400, 'السعر الاسترشادي يجب أن يكون رقم أكبر من صفر');
  if (amount != null && amount > 1e9) throw err(400, 'السعر الاسترشادي كبير بشكل غير معقول');
  const note = b.note == null ? null : String(b.note).trim().slice(0, 300) || null;
  const from = row.indicative_price == null ? null : Number(row.indicative_price);
  const who = String((u && (u.name || u.username)) || 'system');
  const at = D.now();
  D.tx(() => {
    D.db.prepare('UPDATE offers SET indicative_price=?, indicative_note=?, indicative_by=?, indicative_at=? WHERE code=?').run(amount, note, who, at, c);
    D.audit((u && u.username) || 'system', 'indicative_price', 'offers', c, { from, to: amount, note, role });
  });
  D.bump();
  try {
    const NT = require('./notify');
    if (amount != null) {
      const off = D.db.prepare('SELECT client FROM offers WHERE code=?').get(c);
      if (off && off.client) NT.party(off.client, { title: 'سعر استرشادي على طلبك ' + c, body: 'السعر الاسترشادي: ' + amount + ' ج.م' + (note ? ' — ' + note : ''), url: '/client/#/order/' + encodeURIComponent(c), tag: 'indic-' + c }, 'money');
    }
  } catch (e) { /* الإشعار مش شرط للتسجيل */ }
  return view(c);
}

async function route({ req, res, p, method, u, send, readBody, bad }) {
  if (p[0] !== 'offers' || p[2] !== 'indicative') return false;
  if (method === 'GET') {
    if (!u) throw bad('سجّل الدخول الأول');
    const v = view(p[1]);
    if (!v) { send(res, 404, { error: 'الطلب غير موجود' }); return true; }
    if (!READ.includes(String(u.role || ''))) throw bad('مالكش صلاحية قراءة السعر الاسترشادي');
    return send(res, 200, v), true;
  }
  if (method === 'POST') {
    if (!u) throw bad('سجّل الدخول الأول');
    const body = await readBody(req);
    try { return send(res, 200, set(p[1], body, u)), true; }
    catch (e) { if (e && e.status === 403) { send(res, 403, { error: e.message }); return true; } if (e && e.status === 404) { send(res, 404, { error: e.message }); return true; } throw bad(e && e.message ? e.message : 'تعذر حفظ السعر الاسترشادي'); }
  }
  return false;
}

module.exports = { route, set, view, ensure, WRITE, READ };
