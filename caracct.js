'use strict';
// حساب العربية الخاص (5ب): صيانة وتشغيل وأرباح كل عربية للمالك والوكيل. **منفصل تماماً عن حسابات ديزل**: لا يدخل دفاترها ولا عمولتها،
// ولا شاشة ولا مسار للموظفين عليه. المالك يرى مركباته، والوكيل يرى المركبات التي هو وكيلها المفعّل فقط.
// بند 512 (الموانع): ده هو — EXPENSE فوق فيه "صيانة" كفئة، car_entries (جدول) سجل منفصل لكل عربية (truck)،
// trucksOf() بيفصل عربيات المالك عن الوكيل. مكشوف في الواجهة: public/app.js:10922/10950/11019 ("حساب العربية الخاص").
// الدخل من ديزل بيتقري من رحلاتها (صافي المالك أو نسبة الوكيل)، والرحلات الخارجية من جدولها، والباقي قيود يدوية: مصروفات وإيرادات.
const D = require('./db'); const K = require('./compute'); const M = require('./meta');

const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const clip = (v, n) => String(v ?? '').trim().slice(0, n);
const N = (v) => +v || 0;
const EXPENSE = ['وقود', 'صيانة', 'إطارات', 'قطع غيار', 'رسوم طريق', 'تأمين وتراخيص', 'مرتب سائق', 'غسيل وتشحيم', 'غرامات', 'أخرى'];
const INCOME = ['إيراد خارجي', 'أخرى'];
const cats = (kind) => { const S = D.getSettings(); const l = kind === 'expense' ? S.car_expense_categories : S.car_income_categories; return Array.isArray(l) && l.length ? l : kind === 'expense' ? EXPENSE : INCOME; };

// كود الوكيل الحقيقي: حساب الوكيل ممكن يكون مربوط بطرف الوكيل (own_party) مش بكود سجل الوكيل.
// من غير الفصل ده، عربيات الوكيل الخاصة ما كانتش تظهر في حساب العربية.
function agentCodeOf(code) {
  const k = String(code || '');
  try {
    const r = D.db.prepare('SELECT code FROM agents WHERE code=? OR own_party=? OR user_id IN (SELECT id FROM users WHERE party=?) ORDER BY (code=?) DESC, id LIMIT 1').get(k, k, k, k);
    return r && r.code ? String(r.code) : k;
  } catch (e) { return k; }
}
const ownPartyOf = (code) => { try { return require('./links').ownParty(agentCodeOf(code)); } catch (e) { return null; } };

// المركبات التي يرى الطرف حسابها: المالك (ما يملكه أو شغّله)، الوكيل (ما هو وكيله المفعّل)
function trucksOf(side, code) {
  const c = K.computeAll();
  if (side === 'agent') { const set = new Set(require('./links').fleetOf(agentCodeOf(code))); return c.R.trucks.filter(t => set.has(t.code)); }   // عربيات الوكيل: الخاصة + التي يديرها لغيره
  const pk = (() => { const p = D.getRow('parties', code); return p && p.phone ? require('./identity').phoneKey(p.phone) : ''; })();
  const mineOwn = require('./linking').ownerTruckSet(code);
  return c.R.trucks.filter(t => t.supplier === code || mineOwn.has(t.code) || (pk && t.owner_phone && require('./identity').phoneKey(t.owner_phone) === pk));
}
const inRange = (d, from, to) => (!from || String(d || '') >= from) && (!to || String(d || '') <= to);

// UJ-AGENT-10/11 (٢٠ ديسمبر ٢٠٢٦): فصل «عربياتي» عن «عربيات الغير» في حساب العربية.
// الوكيل: عربيته = اللي على طرفه الخاص أو مسجلة باسمه؛ الباقي = بيديرها لمالك تاني.
// المالك: كل عربياته في مجموعة واحدة (own).
function groupOf(side, code, truck) {
  if (side !== 'agent') return 'own';
  const agCode = agentCodeOf(code);
  const ownParty = ownPartyOf(code);
  const t = (D.getRow('trucks', truck) || {});
  if (ownParty && (String(t.supplier || '') === String(ownParty) || String(t.owner1 || '') === String(ownParty) || String(t.owner2 || '') === String(ownParty))) return 'own';
  if (String(t.supplier || '') === String(agCode) || String(t.agent || '') === String(agCode)) return 'own';
  return 'managed';
}
const GROUP_LABEL = { own: 'عربياتي', managed: 'عربيات الغير' };

// UJ-TRUCK-18: دفعات الصيانة المسجلة على العربية (repair_payments) بتتحسب في كشفها.
function repairsOf(truck, from, to) {
  try {
    const r = D.db.prepare("SELECT COALESCE(SUM(amount),0) s, COUNT(*) n FROM repair_payments WHERE truck=? AND void=0 AND date BETWEEN ? AND ?").get(String(truck), from || '0000-01-01', to || '9999-12-31');
    return { total: r2(N(r && r.s)), count: N(r && r.n) };
  } catch (e) { return { total: 0, count: 0 }; }
}

function summary({ side, code, truck, from, to, group }) {
  const c = K.computeAll(); const AP = require('./approve'); const L = require('./links'); const trs = trucksOf(side, code).filter(t => (!truck || t.code === truck) && (!group || groupOf(side, code, t.code) === group)); const out = [];
  for (const t of trs) {
    let dz = 0, trips = 0, ded = 0;
    for (const o of c.R.operations) {
      if (o.truck !== t.code || !AP.isApproved(o) || o.status === 'ملغاة' || !o._due || o.s_cur !== M.BASE_CUR || !inRange(o.delivery_date || o.start_date, from, to)) continue;
      const own = side === 'agent' && L.ownParty(code) && (o.supplier === L.ownParty(code) || o._o1 === L.ownParty(code) || o._o2 === L.ownParty(code)); const sp = L.splitOf(c, o); const mine = own ? N(o.sinv) : side === 'agent' ? (sp.agent === code ? sp.parts.agent.due : 0) : (o.supplier === code || o._o1 === code || o._o2 === code ? N(o.sinv) : 0)   // 2026-12-21 (قرار محمد): عمولة الوكيل فوق النولون — المالك مايتخصمش منه;
      if (!mine) continue; trips++; dz += mine; if (side === 'owner') ded += N(o._sded);
    }
    const ex = D.db.prepare("SELECT COALESCE(SUM(price),0) s, COUNT(*) n FROM external_trips WHERE truck=? AND kind=? AND by_party=? AND status IN ('approved','done') AND price IS NOT NULL AND start_date BETWEEN ? AND ?").get(t.code, side === 'agent' ? 'agent' : 'owner', code, from || '0000-01-01', to || '9999-12-31');
    const rows = D.db.prepare('SELECT * FROM car_entries WHERE truck=? AND void=0 AND date BETWEEN ? AND ?').all(t.code, from || '0000-01-01', to || '9999-12-31');
    const manualIn = r2(rows.filter(e => e.kind === 'income').reduce((a, e) => a + e.amount, 0)); const byCat = {}; for (const e of rows.filter(e => e.kind === 'expense')) byCat[e.category] = r2((byCat[e.category] || 0) + e.amount);
    const rep = repairsOf(t.code, from, to); const dfc = (() => { try { return require('./truckdefects').costsOf(t.code, from, to); } catch (e) { return { total: 0, count: 0 }; } })();
    // قرار main: العطل من غير تكلفة «غير مقيّم» مش صفر — بنعدّه ونعرضه، ومش بيدخل الإجمالي كصفر مضلل
    const dfcAll = (() => { try { const r = D.db.prepare("SELECT COUNT(*) n FROM truck_defects WHERE truck=? AND void=0 AND cost IS NULL AND date BETWEEN ? AND ? AND id NOT IN (SELECT breakdown_id FROM repair_payments WHERE breakdown_id IS NOT NULL AND void=0)").get(t.code, from || '0000-01-01', to || '9999-12-31'); return +((r && r.n) || 0); } catch (e) { return 0; } })();
    const exp = r2(Object.values(byCat).reduce((a, b) => a + b, 0) + rep.total + dfc.total); if (rep.total) byCat['دفعات صيانة (ورش)'] = rep.total; if (dfc.total) byCat['أعطال (سجل الأعطال)'] = dfc.total; const income = r2(dz + N(ex.s) + manualIn);
    const grp = groupOf(side, code, t.code);
    out.push({ truck: t.code, plate: t.head_plate || '', type: t.type || '', group: grp, group_label: GROUP_LABEL[grp], income: { from_diziel: r2(dz), diziel_trips: trips, external: r2(N(ex.s)), external_trips: ex.n, manual: manualIn, total: income }, expenses: { total: exp, repairs: rep.total, repairs_count: rep.count, defects: dfc.total, defects_count: dfc.count, defects_unpriced: dfcAll, by_category: byCat }, profit: r2(income - exp), profit_per_trip: trips + ex.n ? r2((income - exp) / (trips + ex.n)) : null });
  }
  const sumOf = (xs) => xs.reduce((a, x) => ({ income: r2(a.income + x.income.total), expenses: r2(a.expenses + x.expenses.total), profit: r2(a.profit + x.profit) }), { income: 0, expenses: 0, profit: 0 });
  const tot = sumOf(out);
  // UJ-AGENT-11: كل مبلغ مربوط بمجموعته — مفيش رقم مخلوط
  const groups = {}; for (const g of ['own', 'managed']) { const xs = out.filter((x) => x.group === g); groups[g] = { label: GROUP_LABEL[g], trucks: xs.length, totals: sumOf(xs) }; }
  return { side, from: from || null, to: to || null, currency: M.BASE_CUR, trucks: out, total: tot, groups, categories: { expense: cats('expense'), income: cats('income') }, note: 'حساب خاص بيك. ديزل ما بتشوفوش ومش داخل في دفاترها.' };
}
const entryView = (e, side, code) => ({ id: e.id, truck: e.truck, kind: e.kind, category: e.category, amount: e.amount, date: e.date, note: e.note || '', by: e.by_kind, mine: e.by_kind === side, created_at: e.created_at, can_void: side === 'owner' || (e.by_kind === 'agent' && e.by_code === code) });
function list({ side, code, truck, from, to, group }) {
  const mine = new Set(trucksOf(side, code).filter((t) => !group || groupOf(side, code, t.code) === group).map(t => t.code)); if (truck && !mine.has(truck)) return null;
  const rows = D.db.prepare('SELECT * FROM car_entries WHERE void=0 AND date BETWEEN ? AND ? ORDER BY date DESC, id DESC LIMIT 500').all(from || '0000-01-01', to || '9999-12-31').filter(e => mine.has(e.truck) && (!truck || e.truck === truck));
  return rows.map(e => Object.assign(entryView(e, side, code), { group: groupOf(side, code, e.truck), group_label: GROUP_LABEL[groupOf(side, code, e.truck)] }));
}
function add({ side, code, body, bad, nf }) {
  const mine = new Set(trucksOf(side, code).map(t => t.code)); const truck = clip(body.truck, 20); if (!mine.has(truck)) throw nf('هذه الشاحنة ليست على حسابك');
  const kind = body.kind === 'income' ? 'income' : body.kind === 'expense' ? 'expense' : null; if (!kind) throw bad('اختر مصروف أو إيراد');
  const category = clip(body.category, 40); if (!cats(kind).includes(category)) throw bad('اختر البند من القايمة');
  const amount = +body.amount; if (!(amount > 0 && amount < 1e9)) throw bad('المبلغ لازم يكون أكبر من صفر'); const date = /^\d{4}-\d{2}-\d{2}$/.test(String(body.date || '')) ? body.date : K.todayISO();
  const open = D.db.prepare('SELECT COUNT(*) n FROM car_entries WHERE by_code=? AND created_at>?').get(code, new Date(Date.now() - 3600000).toISOString()).n; if (open > 300) throw bad('قيود كتير في ساعة. استنى شوية.');
  const id = Number(D.db.prepare('INSERT INTO car_entries(truck,kind,category,amount,date,note,by_kind,by_code,created_at,void) VALUES(?,?,?,?,?,?,?,?,?,0)').run(truck, kind, category, r2(amount), date, clip(body.note, 200) || null, side, code, new Date().toISOString()).lastInsertRowid);
  D.audit(code, 'car_entry', 'trucks', truck, { id, kind, category, amount: r2(amount) }); return { id };
}
function voidEntry({ side, code, id, reason, bad, nf }) {
  const e = D.db.prepare('SELECT * FROM car_entries WHERE id=?').get(+id); const mine = new Set(trucksOf(side, code).map(t => t.code)); if (!e || !mine.has(e.truck)) throw nf('القيد غير موجود');
  if (e.void) throw bad('القيد ملغي بالفعل'); if (side === 'agent' && !(e.by_kind === 'agent' && e.by_code === code)) throw bad('الوكيل يلغي قيوده وحدها'); const why = clip(reason, 200); if (why.length < 3) throw bad('اكتب سبب الإلغاء');
  D.db.prepare('UPDATE car_entries SET void=1, void_reason=?, void_by=?, void_at=? WHERE id=? AND void=0').run(why, side + ':' + code, new Date().toISOString(), e.id); D.audit(code, 'car_entry_void', 'trucks', e.truck, { id: e.id, reason: why }); return { ok: true };
}
module.exports = { summary, list, add, voidEntry, cats, trucksOf, groupOf, GROUP_LABEL, repairsOf, agentCodeOf, ownPartyOf };
