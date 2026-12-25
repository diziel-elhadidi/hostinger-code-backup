'use strict';
/* ==========================================================================
   caproom.js — سقف المصروف الشهري للعربيات المملوكة للشركة (بند ١٧، 2026-12-08)
   القاعدة اللي حددها محمد: السقف ملك صاحب العربية بس.
   - العربية اللي ليها مالك خارجي (owner1/owner2) سقفها بيتحدد من بوابة المالك فقط،
     والشاشة دي بترفضها 403 حتى لو المستخدم هو مالك الشركة.
   - العربية المملوكة للشركة (مفيش owner1/owner2) سقفها بيتحدد من هنا.
   API:
     GET  /api/spend-caps/trucks        → { month, trucks:[{code,plate,cap,used,left}] }
     POST /api/spend-caps/trucks/:code  { cap } → { ok, truck, cap }
   (2026-12-22، قرار محمد عبر main: المسار اتغيّر من /api/caps — الاسم ده لصلاحيات النظام في caps.js. المسار القديم اتشال نهائيًا.)
   ========================================================================== */
const D = require('./db');

function isOwner(u) {
  try { return require('./backupx').ownerNames().includes(String(u && u.username).toLowerCase()); } catch (e) { return false; }
}
// 2026-12-15: «ملك الشركة» = لا مالك في العمود ولا في جدول روابط الملّاك النشطة
function ownerLinkedSet() { const s = new Set(); try { for (const r of D.db.prepare("SELECT truck FROM truck_owner_links WHERE status='نشط'").all()) if (r && r.truck) s.add(String(r.truck)); } catch (e) {} return s; }
function companyOwned(t, linked) { if (!t) return false; if (String(t.owner1 || '').trim() || String(t.owner2 || '').trim()) return false; return !(linked && linked.has(String(t.code || ''))); }
function monthNow() { return new Date().toISOString().slice(0, 7); }
function usedFor(code, m) {
  try {
    const r = D.db.prepare("SELECT COALESCE(SUM(amount),0) AS c FROM expenses WHERE 1=1" + D.noTest('expenses') + " AND truck=? AND status IN ('بانتظار الاعتماد','معتمد') AND substr(date,1,7)=?").get(code, m);
    return Math.round((Number(r && r.c) || 0) * 100) / 100;
  } catch (e) { return 0; }
}

async function route(ctx) {
  const { res, p, method, send, readBody, bad, forbid, nf, u } = ctx;
  if (await require('./periodlock').route(ctx)) return true;   // قفل الفترات: /api/periodlock (قرار محمد ٩ ديسمبر)
  if (await require('./creditnotes').route(ctx)) return true;   // CREDIT-NOTES-SILENT-SKIP (بند 73): إشعارات الدائن كانت مكتوبة ومش موصولة بأي مسار
  if (p[0] !== 'spend-caps') return false;
  if (!u) throw forbid('سجّل الدخول');
  if (!isOwner(u)) throw forbid('سقف المصروف يحدده صاحب الشاحنة وحده — وهذه الشاشة للمالك.');
  const m = monthNow();

  if (p[1] === 'trucks' && method === 'GET' && !p[2]) {
    let rows = [];
    try { rows = D.db.prepare('SELECT code,head_plate,owner1,owner2,expense_cap FROM trucks WHERE 1=1' + D.noTest('trucks') + ' ORDER BY code').all(); } catch (e) { rows = []; }
    const linked = ownerLinkedSet();
    const out = rows.filter((t) => companyOwned(t, linked)).map((t) => {
      const used = usedFor(t.code, m);
      const cap = (t.expense_cap === null || t.expense_cap === undefined) ? null : Number(t.expense_cap);
      return { code: t.code, plate: t.head_plate || '', cap, used, left: cap === null ? null : Math.round((cap - used) * 100) / 100 };
    });
    return send(res, 200, { month: m, trucks: out }), true;
  }

  if (p[1] === 'trucks' && p[2] && method === 'POST') {
    const code = String(p[2]).toUpperCase();
    const t = D.db.prepare('SELECT * FROM trucks WHERE 1=1' + D.noTest('trucks') + ' AND code=?').get(code);
    if (!t) throw nf('العربية غير موجودة');
    if (!companyOwned(t, ownerLinkedSet())) throw forbid('هذه الشاحنة مملوكة لصاحب شاحنة خارجي — وهو وحده يحدد سقفها من بوابته.');
    const b = (await readBody(ctx.req)) || {};
    const raw = b.cap !== undefined ? b.cap : b.amount;
    const num = Number(String(raw === undefined || raw === null ? '' : raw).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/,/g, ''));
    if (!Number.isFinite(num) || num < 0 || num > 1e9) throw bad('اكتب سقفًا شهريًا صحيحًا (اكتب ٠ إن لم ترد سقفًا)');
    const val = num > 0 ? Math.round(num * 100) / 100 : null;
    const old = (t.expense_cap === null || t.expense_cap === undefined) ? null : Number(t.expense_cap);
    D.tx(() => {
      D.db.prepare('UPDATE trucks SET expense_cap=?, updated_at=?, updated_by=? WHERE code=?').run(val, D.now(), u.username, code);
      D.audit(u.username, 'truck_expense_cap_staff', 'trucks', code, { cap: val, old });
    });
    D.bump();
    return send(res, 200, { ok: true, truck: code, cap: val }), true;
  }
  return false;
}

module.exports = { route };
