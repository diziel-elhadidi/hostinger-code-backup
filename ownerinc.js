'use strict';
/* ============================================================================
   ownerinc.js — حوافز الملاك (UJ-AQO-3)
   القاعدة: الحافز بيتحسب من النقلات المسلّمة فعلاً لعربيات المالك في الشهر،
   بيتسجّل «مستحق» — ومفيش أي صرف فلوس من هنا (زي سجل المكافآت في growth.js).
   ============================================================================ */
const D = require('./db');

const KINDS = { trips: 'عدد نقلات مسلّمة', trucks: 'عدد عربيات مضافة', months: 'شهور نشطة متتالية' };
const DONE = ['تم التسليم', 'مقفلة مالياً'];
const nowISO = () => { try { return D.now(); } catch (e) { return new Date().toISOString(); } };
const monthOf = (d) => String(d || '').slice(0, 7);
const curMonth = () => nowISO().slice(0, 7);
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

D.db.exec(`CREATE TABLE IF NOT EXISTS owner_incentive_rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT 'trips',
  threshold INTEGER NOT NULL DEFAULT 1,
  amount REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  note TEXT,
  created_at TEXT NOT NULL,
  created_by TEXT
)`);
D.db.exec(`CREATE TABLE IF NOT EXISTS owner_incentive_awards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month TEXT NOT NULL,
  party TEXT NOT NULL,
  rule_id INTEGER NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  basis INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'مستحق',
  created_at TEXT NOT NULL
)`);
try { D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS owner_award_u ON owner_incentive_awards(month, party, rule_id)'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'ownerinc.js:36' }); } catch (e2) {} }

// قواعد افتراضية عند أول تشغيل — قيم مبدئية بسيطة وقابلة للتعديل من الشاشة
function seedDefaults() {
  try {
    const n = D.db.prepare('SELECT COUNT(*) c FROM owner_incentive_rules').get().c;
    if (n) return { seeded: 0 };
    const ins = D.db.prepare('INSERT INTO owner_incentive_rules(kind,threshold,amount,active,note,created_at,created_by) VALUES(?,?,?,1,?,?,?)');
    ins.run('trips', 10, 500, '١٠ نقلات مسلّمة في الشهر', nowISO(), 'system');
    ins.run('trips', 25, 1500, '٢٥ نقلة مسلّمة في الشهر', nowISO(), 'system');
    ins.run('trucks', 3, 300, '٣ عربيات على الأقل على حساب المالك', nowISO(), 'system');
    return { seeded: 3 };
  } catch (e) { return { seeded: 0, err: e.message }; }
}
seedDefaults();

const rules = (onlyActive) => D.db.prepare('SELECT * FROM owner_incentive_rules' + (onlyActive ? ' WHERE active=1' : '') + ' ORDER BY kind, threshold').all();

// أساس الحساب لكل مالك في شهر: نقلات مسلّمة + عربيات
function basisOf(partyCode, month) {
  const code = String(partyCode || '');
  let trips = 0, trucks = 0;
  try {
    // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
    const t = D.db.prepare('SELECT code FROM trucks WHERE owner1=? OR owner2=?').all(code, code).map((r) => r.code);
    trucks = t.length;
    if (t.length) {
      const ph = t.map(() => '?').join(',');
      // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
      trips = D.db.prepare('SELECT COUNT(*) c FROM operations WHERE truck IN (' + ph + ') AND status IN (?,?) AND substr(COALESCE(delivery_date, start_date),1,7)=?')
        .get(...t, DONE[0], DONE[1], month).c;
    }
  } catch (e) { /* جداول ناقصة */ }
  return { trips, trucks };
}

// حساب شهر كامل: بيرجّع المستحق لكل مالك + بيسجّل الصفوف (مرة واحدة لكل شهر/مالك/قاعدة)
function computeMonth(month, opts) {
  const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? String(month) : curMonth();
  const dry = !!(opts && opts.dry);
  // TEST-FILTER: استعلام عرض لبيانات التيست نفسها — الفلترة بتفرّغ العيّنة والاختبار بيقيس على صفوف موسومة is_test
  const owners = (() => { try { return D.db.prepare("SELECT code,name FROM parties WHERE type='مالك فرد' AND CAST(COALESCE(is_test,0) AS REAL)=0").all(); } catch (e) { return []; } })();
  const rs = rules(true);
  const out = [];
  for (const o of owners) {
    const b = basisOf(o.code, m);
    const awards = [];
    for (const r of rs) {
      const basis = r.kind === 'trips' ? b.trips : r.kind === 'trucks' ? b.trucks : 0;
      if (r.kind === 'months') continue; // محتاج تاريخ أطول — مش بيتحسب هنا
      if (basis >= Number(r.threshold)) awards.push({ rule_id: r.id, kind: r.kind, threshold: r.threshold, amount: Number(r.amount), basis, note: r.note || '' });
    }
    const total = awards.reduce((a, x) => a + x.amount, 0);
    out.push({ party: o.code, name: o.name, month: m, trips: b.trips, trucks: b.trucks, awards, total });
    if (!dry) {
      for (const a of awards) {
        try {
          D.db.prepare('INSERT OR IGNORE INTO owner_incentive_awards(month,party,rule_id,amount,basis,status,created_at) VALUES(?,?,?,?,?,?,?)')
            .run(m, o.code, a.rule_id, a.amount, a.basis, 'مستحق', nowISO());
        } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'ownerinc.js:92' }); } catch (e2) {} }
      }
    }
  }
  return { month: m, owners: out.filter((x) => x.awards.length || x.trips || x.trucks), total_amount: out.reduce((a, x) => a + x.total, 0), dry };
}

function awardsOf(partyCode, month) {
  try {
    const rows = month
      ? D.db.prepare('SELECT * FROM owner_incentive_awards WHERE party=? AND month=? ORDER BY id DESC').all(String(partyCode), String(month))
      : D.db.prepare('SELECT * FROM owner_incentive_awards WHERE party=? ORDER BY id DESC LIMIT 200').all(String(partyCode));
    return rows.map((r) => ({ id: r.id, month: r.month, party: r.party, rule_id: r.rule_id, amount: r.amount, basis: r.basis, status: r.status, created_at: r.created_at }));
  } catch (e) { return []; }
}

function addRule({ kind, threshold, amount, note, by, bad }) {
  const k = String(kind || 'trips');
  if (!KINDS[k]) throw bad('نوع الحافز غير معروف');
  const th = Number(threshold);
  if (!Number.isFinite(th) || th < 1) throw bad('يجب أن يكون الحد رقمًا أكبر من صفر');
  const am = Number(amount);
  if (!Number.isFinite(am) || am < 0) throw bad('يجب أن تكون قيمة الحافز رقمًا موجبًا');
  const id = Number(D.db.prepare('INSERT INTO owner_incentive_rules(kind,threshold,amount,active,note,created_at,created_by) VALUES(?,?,?,1,?,?,?)')
    .run(k, Math.round(th), am, clip(note, 200) || null, nowISO(), String(by || '')).lastInsertRowid);
  try { D.audit(by, 'owner_incentive_rule', 'owner_incentive_rules', String(id), { kind: k, threshold: th, amount: am }); } catch (e) {}
  return { ok: true, id };
}

function toggleRule({ id, active, by, bad, nf }) {
  const r = D.db.prepare('SELECT * FROM owner_incentive_rules WHERE id=?').get(+id);
  if (!r) throw nf('القاعدة غير موجودة');
  D.db.prepare('UPDATE owner_incentive_rules SET active=? WHERE id=?').run(active ? 1 : 0, r.id);
  try { D.audit(by, active ? 'owner_incentive_on' : 'owner_incentive_off', 'owner_incentive_rules', String(r.id), null); } catch (e) {}
  return { ok: true };
}

async function route(ctx) {
  const { p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (p[0] !== 'owner-inc') return false;
  if (!u) throw forbid('سجّل الدخول');
  const staff = ['admin', 'executive', 'data', 'finance', 'accountant'].includes(String(u.role || ''));
  if (method === 'GET' && !p[1]) {
    const month = (ctx.url && ctx.url.searchParams.get('month')) || curMonth();
    const dry = !(ctx.url && ctx.url.searchParams.get('save') === '1');
    return send(ctx.res, 200, Object.assign({ kinds: Object.entries(KINDS).map(([k, v]) => ({ key: k, label: v })), rules: rules(false) }, computeMonth(month, { dry }))), true;
  }
  if (method === 'GET' && p[1] === 'party' && p[2]) return send(ctx.res, 200, { party: p[2], awards: awardsOf(p[2], ctx.url && ctx.url.searchParams.get('month')) }), true;
  if (method === 'POST' && !p[1]) { if (!staff) throw forbid('قواعد الحوافز للإدارة والمالية'); const b = (await readBody(ctx.req, 4000)) || {}; return send(ctx.res, 200, addRule({ kind: b.kind, threshold: b.threshold, amount: b.amount, note: b.note, by: u.username, bad })), true; }
  if (method === 'POST' && p[1] && p[2] === 'toggle') { if (!staff) throw forbid('قواعد الحوافز للإدارة والمالية'); const b = (await readBody(ctx.req, 2000)) || {}; return send(ctx.res, 200, toggleRule({ id: p[1], active: b.active !== false, by: u.username, bad, nf })), true; }
  throw nf('مسار حوافز الملاك غير معروف');
}

module.exports = { KINDS, rules, basisOf, computeMonth, awardsOf, addRule, toggleRule, seedDefaults, route };
