'use strict';
// حساب العربية الخاص (5ب): صيانة وتشغيل وأرباح كل عربية للمالك والوكيل. **منفصل تماماً عن حسابات ديزل**: مش بيدخل دفاترها ولا عمولتها،
// وما فيش شاشة ولا مسار للموظفين عليه. المالك يشوف عرباته، والوكيل يشوف العربيات اللي هو وكيلها المفعّل بس.
// الدخل من ديزل بيتقري من رحلاتها (صافي المالك أو نسبة الوكيل)، والرحلات الخارجية من جدولها، والباقي قيود يدوية: مصروفات وإيرادات.
const D = require('./db'); const K = require('./compute'); const M = require('./meta');

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const N = (v) => +v || 0;
const EXPENSE = ['وقود', 'صيانة', 'إطارات', 'قطع غيار', 'رسوم طريق', 'تأمين وتراخيص', 'مرتب سائق', 'غسيل وتشحيم', 'غرامات', 'أخرى'];
const INCOME = ['إيراد خارجي', 'أخرى'];
const cats = (kind) => { const S = D.getSettings(); const l = kind === 'expense' ? S.car_expense_categories : S.car_income_categories; return Array.isArray(l) && l.length ? l : kind === 'expense' ? EXPENSE : INCOME; };

// العربيات اللي الطرف يشوف حسابها: المالك (اللي ملكه أو شغّله)، الوكيل (اللي هو وكيلها المفعّل)
function trucksOf(side, code) {
  const c = K.computeAll();
  if (side === 'agent') { const set = new Set(require('./links').fleetOf(code)); return c.R.trucks.filter(t => set.has(t.code)); }   // عربيات الوكيل: الخاصة + اللي بيديرها لغيره
  const pk = (() => { const p = D.getRow('parties', code); return p && p.phone ? require('./identity').phoneKey(p.phone) : ''; })();
  const mineOwn = require('./linking').ownerTruckSet(code);
  return c.R.trucks.filter(t => t.supplier === code || mineOwn.has(t.code) || (pk && t.owner_phone && require('./identity').phoneKey(t.owner_phone) === pk));
}
const inRange = (d, from, to) => (!from || String(d || '') >= from) && (!to || String(d || '') <= to);

function summary({ side, code, truck, from, to }) {
  const c = K.computeAll(); const AP = require('./approve'); const L = require('./links'); const trs = trucksOf(side, code).filter(t => !truck || t.code === truck); const out = [];
  for (const t of trs) {
    let dz = 0, trips = 0, ded = 0;
    for (const o of c.R.operations) {
      if (o.truck !== t.code || !AP.isApproved(o) || o.status === 'ملغاة' || !o._due || o.s_cur !== M.BASE_CUR || !inRange(o.delivery_date || o.start_date, from, to)) continue;
      const own = side === 'agent' && L.ownParty(code) && (o.supplier === L.ownParty(code) || o._o1 === L.ownParty(code) || o._o2 === L.ownParty(code)); const sp = L.splitOf(c, o); const mine = own ? N(o.sinv) : side === 'agent' ? (sp.agent === code ? sp.parts.agent.due : 0) : (o.supplier === code || o._o1 === code || o._o2 === code ? N(o.sinv) - sp.parts.agent.due : 0);
      if (!mine) continue; trips++; dz += mine; if (side === 'owner') ded += N(o._sded);
    }
    const ex = D.db.prepare("SELECT COALESCE(SUM(price),0) s, COUNT(*) n FROM external_trips WHERE truck=? AND kind=? AND by_party=? AND status IN ('approved','done') AND price IS NOT NULL AND start_date BETWEEN ? AND ?").get(t.code, side === 'agent' ? 'agent' : 'owner', code, from || '0000-01-01', to || '9999-12-31');
    const rows = D.db.prepare('SELECT * FROM car_entries WHERE truck=? AND void=0 AND date BETWEEN ? AND ?').all(t.code, from || '0000-01-01', to || '9999-12-31');
    const manualIn = r2(rows.filter(e => e.kind === 'income').reduce((a, e) => a + e.amount, 0)); const byCat = {}; for (const e of rows.filter(e => e.kind === 'expense')) byCat[e.category] = r2((byCat[e.category] || 0) + e.amount);
    const exp = r2(Object.values(byCat).reduce((a, b) => a + b, 0)); const income = r2(dz + N(ex.s) + manualIn);
    out.push({ truck: t.code, plate: t.head_plate || '', type: t.type || '', income: { from_diziel: r2(dz), diziel_trips: trips, external: r2(N(ex.s)), external_trips: ex.n, manual: manualIn, total: income }, expenses: { total: exp, by_category: byCat }, profit: r2(income - exp), profit_per_trip: trips + ex.n ? r2((income - exp) / (trips + ex.n)) : null });
  }
  const tot = out.reduce((a, x) => ({ income: r2(a.income + x.income.total), expenses: r2(a.expenses + x.expenses.total), profit: r2(a.profit + x.profit) }), { income: 0, expenses: 0, profit: 0 });
  return { side, from: from || null, to: to || null, currency: M.BASE_CUR, trucks: out, total: tot, categories: { expense: cats('expense'), income: cats('income') }, note: 'حساب خاص بيك. ديزل ما بتشوفوش ومش داخل في دفاترها.' };
}
const entryView = (e, side, code) => ({ id: e.id, truck: e.truck, kind: e.kind, category: e.category, amount: e.amount, date: e.date, note: e.note || '', by: e.by_kind, mine: e.by_kind === side, created_at: e.created_at, can_void: side === 'owner' || (e.by_kind === 'agent' && e.by_code === code) });
function list({ side, code, truck, from, to }) {
  const mine = new Set(trucksOf(side, code).map(t => t.code)); if (truck && !mine.has(truck)) return null;
  /* M14 (قرار main): الفلترة في SQL قبل الحد — كان بياخد ٥٠٠ صف على مستوى كل العربيات وبعدين يفلتر، فحساب العربية كان بيتقطع */
  const _mine = Array.from(mine); if (!_mine.length) return [];
  const _ph = _mine.map(() => '?').join(',');
  const _args = [from || '0000-01-01', to || '9999-12-31'].concat(_mine);
  let _sql = 'SELECT * FROM car_entries WHERE void=0 AND date BETWEEN ? AND ? AND truck IN (' + _ph + ')';
  if (truck) { _sql += ' AND truck=?'; _args.push(truck); }
  _sql += ' ORDER BY date DESC, id DESC LIMIT 500';
  const rows = D.db.prepare(_sql).all(..._args);
  return rows.map(e => entryView(e, side, code));
}
function add({ side, code, body, bad, nf }) {
  const mine = new Set(trucksOf(side, code).map(t => t.code)); const truck = clip(body.truck, 20); if (!mine.has(truck)) throw nf('العربية دي مش على حسابك');
  const kind = body.kind === 'income' ? 'income' : body.kind === 'expense' ? 'expense' : null; if (!kind) throw bad('اختر مصروف أو إيراد');
  const category = clip(body.category, 40); if (!cats(kind).includes(category)) throw bad('اختر البند من القايمة');
  const amount = +body.amount; if (!(amount > 0 && amount < 1e9)) throw bad('المبلغ لازم يكون أكبر من صفر'); const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? body.date : K.todayISO();
  const open = D.db.prepare('SELECT COUNT(*) n FROM car_entries WHERE by_code=? AND created_at>?').get(code, new Date(Date.now() - 3600000).toISOString()).n; if (open > 300) throw bad('قيود كتير في ساعة. استنى شوية.');
  const id = Number(D.db.prepare('INSERT INTO car_entries(truck,kind,category,amount,date,note,by_kind,by_code,created_at,void) VALUES(?,?,?,?,?,?,?,?,?,0)').run(truck, kind, category, r2(amount), date, clip(body.note, 200) || null, side, code, new Date().toISOString()).lastInsertRowid);
  D.audit(code, 'car_entry', 'trucks', truck, { id, kind, category, amount: r2(amount) }); return { id };
}
function voidEntry({ side, code, id, reason, bad, nf }) {
  const e = D.db.prepare('SELECT * FROM car_entries WHERE id=?').get(+id); const mine = new Set(trucksOf(side, code).map(t => t.code)); if (!e || !mine.has(e.truck)) throw nf('القيد غير موجود');
  if (e.void) throw bad('القيد ملغي بالفعل'); if (side === 'agent' && !(e.by_kind === 'agent' && e.by_code === code)) throw bad('الوكيل يلغي قيوده هو بس'); const why = clip(reason, 200); if (why.length < 3) throw bad('اكتب سبب الإلغاء');
  D.db.prepare('UPDATE car_entries SET void=1, void_reason=?, void_by=?, void_at=? WHERE id=? AND void=0').run(why, side + ':' + code, new Date().toISOString(), e.id); D.audit(code, 'car_entry_void', 'trucks', e.truck, { id: e.id, reason: why }); return { ok: true };
}
module.exports = { summary, list, add, voidEntry, cats, trucksOf };
