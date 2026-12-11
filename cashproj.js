'use strict';
// ============================================================================
// التوقعات النقدية (Cash projection) — خطة ١٢ شهر قدام، شهر في سطر:
//   إيرادات متوقعة · التزامات · الصافي · الرصيد التراكمي
// ----------------------------------------------------------------------------
// المصادر التلقائية (من الموجود في النظام، من غير إدخال يدوي):
//   ١. مستحقات العملاء (تحصيل متوقع): من كشف حساب كل عميل — نفس منطق شاشة
//      «أعمار المديونيات»: كل فاتورة ناقص الدفعات، والدفعة بتتقاصّ على أقدم فاتورة،
//      والشهر = تاريخ الاستحقاق (due) ولو مفيش يبقى تاريخ الحركة. المتأخر بيتحسب
//      في الشهر الحالي.
//   ٢. مستحقات الموردين (اللي علينا): نفس الطريقة على كشف حساب المورد/المالك/البروكر.
//   ٣. المصروفات المتكررة: متوسط شهري لكل بند من المصروفات المعتمدة في آخر ٦ شهور.
//   ٤. الرصيد الافتتاحي: نقدية الخزينة الحالية من دفتر الخزينة (نفس شاشة دفتر الخزينة).
//
// البنود اليدوية (المحاسب بيدخلها): إيراد أو التزام، متكرر (شهري/ربع سنوي) أو مرة
// واحدة. والمصروفات الثابتة (إيجار، مرتبات، اشتراكات، تأمينات) بند مستقل واضح
// (bucket='fixed') بيظهر في عمود لوحده وفي قسم لوحده.
//
// السيناريو: واحد بسيط — «واقعي» (نسبة تحصيل متوقعة، افتراضي ٩٠٪) أو «متفائل»
// (١٠٠٪). السيناريو بيغيّر نسبة التحصيل بس، وكل حاجة تانية زي ما هي.
//
// الصلاحيات: المحاسب كتابة · الإدارة (تنفيذي) قراءة · الأدمن كامل.
//   READ  = admin, executive, accountant
//   WRITE = admin, accountant
//   DELETE = admin
// (مدير الحسابات acc_mgr دوره بيتحوّل لـ accountant وقت الدخول — فبياخد نفس صلاحية المحاسب.)
//
// العملة: الجنيه بس (زي شاشة الأعمار). أي مستحق بعملة تانية بيتعدّى ويتقال عليه في
// حقل notes في الرد — عشان ما يختفيش رقم من غير ما حد يعرف.
//
// فحص سريع على السيرفر:  DATA_DIR=... node cashproj.js --check
//   بيطبع الجدول، وبيقارن إجمالي مستحقات العملاء بحساب شاشة الأعمار، وبيتأكد إن
//   الصافي = إيراد − التزام، وإن الرصيد التراكمي متسلسل صح. بيرجع بكود 1 لو فيه فرق.
// ============================================================================
const M = require('./meta');

const READ = ['admin', 'executive', 'accountant'];
const WRITE = ['admin', 'accountant'];
const ADMIN = ['admin'];
const BASE = M.BASE_CUR || 'جنيه';
const KINDS = ['income', 'obligation'];
const BUCKETS = ['fixed', 'operating', 'other'];
const FREQS = ['monthly', 'quarterly', 'once'];
const BUCKET_AR = { fixed: 'مصروف ثابت', operating: 'تشغيلي', other: 'أخرى' };
const KIND_AR = { income: 'إيراد', obligation: 'التزام' };
const FREQ_AR = { monthly: 'شهري', quarterly: 'ربع سنوي', once: 'مرة واحدة' };
const DEFAULTS = { scenario: 'realistic', collect_pct: 90, baseline: true, include_test: false, months: 12, window: 6 };
const SETTINGS_KEY = 'cash_proj';

// ---------- أدوات تواريخ (شهور) ----------
const pad2 = (n) => String(n).padStart(2, '0');
const isMonth = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ''));
const monthOf = (d) => { const s = String(d || ''); return isMonth(s.slice(0, 7)) ? s.slice(0, 7) : ''; };
function addM(m, k) { const [y, mm] = m.split('-').map(Number); const t = y * 12 + (mm - 1) + k; return `${Math.floor(t / 12)}-${pad2((t % 12) + 1)}`; }
function mDiff(a, b) { const [ay, am] = a.split('-').map(Number), [by, bm] = b.split('-').map(Number); return (by * 12 + bm) - (ay * 12 + am); }
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// ---------- الجدول ----------
// سجل واحد لكل بند يدوي. ما بيتحذفش بالكامل إلا من الأدمن؛ المحاسب بيوقف البند (active=0).
const DDL = `CREATE TABLE IF NOT EXISTS cash_plan_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  bucket TEXT NOT NULL DEFAULT 'operating',
  title TEXT NOT NULL,
  party TEXT,
  amount REAL NOT NULL,
  cur TEXT,
  freq TEXT NOT NULL DEFAULT 'monthly',
  start_month TEXT NOT NULL,
  end_month TEXT,
  day INTEGER,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT
)`;
function ensure(db) {
  db.exec(DDL);
  db.exec('CREATE INDEX IF NOT EXISTS cash_plan_items_month ON cash_plan_items(start_month)');
}

// ---------- الإعدادات ----------
function settingsOf(D) {
  let s = null; try { s = (D.getSettings() || {})[SETTINGS_KEY]; } catch { s = null; }
  const o = Object.assign({}, DEFAULTS, (s && typeof s === 'object') ? s : {});
  if (!['realistic', 'optimistic'].includes(o.scenario)) o.scenario = DEFAULTS.scenario;
  o.collect_pct = clamp(+o.collect_pct || 0, 0, 100) || DEFAULTS.collect_pct;
  o.months = clamp(+o.months || 0, 1, 24) || DEFAULTS.months;
  o.window = clamp(+o.window || 0, 1, 24) || DEFAULTS.window;
  o.baseline = o.baseline !== false;
  o.include_test = o.include_test === true;
  return o;
}

// ---------- البنود اليدوية ----------
function listItems(D) {
  ensure(D.db);
  return D.db.prepare('SELECT * FROM cash_plan_items ORDER BY active DESC, start_month, id').all()
    .map((r) => Object.assign({}, r, { kind_ar: KIND_AR[r.kind] || r.kind, bucket_ar: BUCKET_AR[r.bucket] || r.bucket, freq_ar: FREQ_AR[r.freq] || r.freq }));
}
function cleanItem(b) {
  const o = {
    kind: String(b.kind || '').trim(),
    bucket: String(b.bucket || 'operating').trim(),
    title: String(b.title || '').trim().slice(0, 200),
    party: String(b.party || '').trim() || null,
    amount: Math.round((+b.amount || 0) * 100) / 100,
    cur: String(b.cur || '').trim() || BASE,
    freq: String(b.freq || 'monthly').trim(),
    start_month: String(b.start_month || '').trim(),
    end_month: String(b.end_month || '').trim() || null,
    day: b.day == null || b.day === '' ? null : clamp(+b.day || 0, 1, 31),
    notes: String(b.notes || '').trim().slice(0, 500) || null,
    active: b.active === false || b.active === 0 || b.active === '0' ? 0 : 1,
  };
  if (!KINDS.includes(o.kind)) return { error: 'نوع البند لازم يكون إيراد أو التزام' };
  if (!BUCKETS.includes(o.bucket)) return { error: 'تصنيف البند مش معروف' };
  if (!FREQS.includes(o.freq)) return { error: 'التكرار لازم يكون شهري أو ربع سنوي أو مرة واحدة' };
  if (!o.title) return { error: 'اكتب اسم البند' };
  if (!(o.amount > 0)) return { error: 'المبلغ لازم يكون أكبر من صفر' };
  if (!isMonth(o.start_month)) return { error: 'شهر البداية لازم يكون بصيغة سنة-شهر (2026-12)' };
  if (o.end_month && !isMonth(o.end_month)) return { error: 'شهر النهاية لازم يكون بصيغة سنة-شهر' };
  if (o.end_month && o.end_month < o.start_month) return { error: 'شهر النهاية قبل شهر البداية' };
  if (o.freq === 'once') o.end_month = o.start_month;
  return { item: o };
}
function saveItem(D, body, user) {
  ensure(D.db);
  const { item, error } = cleanItem(body);
  if (error) throw new Error(error);
  const now = new Date().toISOString().slice(0, 19).replace('T', ' ');
  const id = body && body.id ? +body.id : 0;
  if (id) {
    const old = D.db.prepare('SELECT id FROM cash_plan_items WHERE id=?').get(id);
    if (!old) throw new Error('البند مش موجود');
    D.db.prepare(`UPDATE cash_plan_items SET kind=?,bucket=?,title=?,party=?,amount=?,cur=?,freq=?,start_month=?,end_month=?,day=?,notes=?,active=?,updated_at=?,updated_by=? WHERE id=?`)
      .run(item.kind, item.bucket, item.title, item.party, item.amount, item.cur, item.freq, item.start_month, item.end_month, item.day, item.notes, item.active, now, user, id);
    D.audit(user, 'cash_plan_edit', 'cash_plan', String(id), { title: item.title, amount: item.amount });
    try { D.bump(); } catch {}
    return { id };
  }
  D.db.prepare(`INSERT INTO cash_plan_items(kind,bucket,title,party,amount,cur,freq,start_month,end_month,day,notes,active,created_at,created_by,updated_at,updated_by)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(item.kind, item.bucket, item.title, item.party, item.amount, item.cur, item.freq, item.start_month, item.end_month, item.day, item.notes, item.active, now, user, now, user);
  const row = D.db.prepare('SELECT id FROM cash_plan_items ORDER BY id DESC LIMIT 1').get();
  D.audit(user, 'cash_plan_add', 'cash_plan', String(row.id), { title: item.title, amount: item.amount });
  try { D.bump(); } catch {}
  return { id: row.id };
}
function deleteItem(D, id, user) {
  ensure(D.db);
  const row = D.db.prepare('SELECT * FROM cash_plan_items WHERE id=?').get(+id);
  if (!row) throw new Error('البند مش موجود');
  D.db.prepare('DELETE FROM cash_plan_items WHERE id=?').run(+id);
  D.audit(user, 'cash_plan_delete', 'cash_plan', String(id), { title: row.title, amount: row.amount });
  try { D.bump(); } catch {}
  return { deleted: 1 };
}

// ---------- مستحقات طرف: فواتير ناقص دفعات، الدفعة على أقدم فاتورة ----------
function openLines(K, code, cur) {
  const st = K.statement(code, cur);
  if (!st || st.currency !== cur || !Array.isArray(st.lines)) return [];
  const inv = st.lines.filter((l) => K.N(l.invoice) > 0)
    .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  let paid = st.lines.reduce((s, l) => s + K.N(l.payment), 0);
  const out = [];
  for (const l of inv) {
    let amt = K.round2(K.N(l.invoice));
    if (paid > 0) { const use = Math.min(paid, amt); paid = K.round2(paid - use); amt = K.round2(amt - use); }
    if (amt > 0.004) out.push({ code: l.code, type: l.type, amount: amt, due: l.due || l.date || null });
  }
  return out;
}

// ---------- المصروفات المتكررة: متوسط شهري لكل بند من المعتمد ----------
function baseline(D, K, opts) {
  const today = K.todayISO(); const todayM = today.slice(0, 7);
  const win = clamp(opts.window || DEFAULTS.window, 1, 24);
  const from = addM(todayM, -win) + '-01', to = todayM + '-01';
  const test = opts.include_test ? '' : ' AND (is_test IS NULL OR is_test=0)';
  let rows = [], firstM = '';
  try {
    rows = D.db.prepare(`SELECT category, SUM(amount) AS total, COUNT(*) AS n FROM expenses WHERE 1=1${D.noTest('expenses')}
      WHERE status='معتمد' AND date >= ? AND date < ?${test} GROUP BY category ORDER BY total DESC`).all(from, to);
    const f = D.db.prepare(`SELECT MIN(date) AS d FROM expenses WHERE 1=1${D.noTest('expenses')} AND status='معتمد' AND date >= ? AND date < ?${test}`).get(from, to);
    firstM = monthOf(f && f.d);
  } catch { rows = []; }
  // عدد الشهور اللي بنقسم عليها: من أول شهر فيه مصروف لحد الشهر الحالي، بحد أقصى نافذة الفحص
  const span = firstM ? clamp(mDiff(firstM, todayM) + 1, 1, win) : win;
  const lines = rows.map((r) => ({ label: r.category || 'بدون بند', monthly: K.round2(K.N(r.total) / span), total: K.round2(K.N(r.total)), n: r.n }));
  const monthly = K.round2(lines.reduce((s, x) => s + x.monthly, 0));
  return { from, to, window: win, months_div: span, lines, monthly };
}

// ---------- تفريد البنود اليدوية على الشهور ----------
function expandItems(items, horizon) {
  const out = new Map();   // month -> { income, obligations, fixed, lines: [] }
  const first = horizon[0], last = horizon[horizon.length - 1];
  for (const it of items) {
    if (!it.active) continue;
    if ((it.cur || BASE) !== BASE) continue;   // عملة غير الجنيه: برة الخطة (بتتقال في notes)
    const amount = Math.round((+it.amount || 0) * 100) / 100;
    if (!(amount > 0)) continue;
    const start = isMonth(it.start_month) ? it.start_month : first;
    const end = it.freq === 'once' ? start : (isMonth(it.end_month) ? it.end_month : last);
    for (const m of horizon) {
      if (m < start || m > end) continue;
      if (it.freq === 'quarterly' && mDiff(start, m) % 3 !== 0) continue;
      const cell = out.get(m) || { income: 0, obligations: 0, fixed: 0, lines: [] };
      if (it.kind === 'income') cell.income = Math.round((cell.income + amount) * 100) / 100;
      else {
        cell.obligations = Math.round((cell.obligations + amount) * 100) / 100;
        if (it.bucket === 'fixed') cell.fixed = Math.round((cell.fixed + amount) * 100) / 100;
      }
      cell.lines.push({ kind: it.kind, bucket: it.bucket, label: it.title, amount });
      out.set(m, cell);
    }
  }
  return out;
}

// ---------- الحساب الأساسي ----------
// deps: { K: compute, D: db module, cashbook: (cur, from, to) => { closing } }
function computePlan(deps, opts) {
  const { K, D } = deps; const o = Object.assign({}, opts || {});
  ensure(D.db);
  const st = settingsOf(D);
  const months = clamp(+o.months || st.months, 1, 24);
  const scenario = ['realistic', 'optimistic'].includes(o.scenario) ? o.scenario : st.scenario;
  const pct = scenario === 'optimistic' ? 100 : clamp(o.pct != null && o.pct !== '' ? +o.pct : st.collect_pct, 0, 100);
  const today = K.todayISO(); const todayM = today.slice(0, 7);
  const horizon = []; for (let i = 0; i < months; i++) horizon.push(addM(todayM, i));
  const lastM = horizon[months - 1];
  const notes = [];

  // ١) الرصيد الافتتاحي: نقدية الخزينة الحالية
  let opening = 0, opening_src = 'خزينة';
  try {
    const cb = deps.cashbook ? deps.cashbook(BASE, null, today) : require('./statements').cashbook(BASE, null, today);
    opening = K.round2(K.N(cb && cb.closing));
  } catch (e) { notes.push('تعذر حساب رصيد الخزينة الافتتاحي: ' + e.message + ' — الخطة اتحسبت برصيد افتتاحي صفر.'); opening_src = 'صفر'; }

  // ٢) المستحقات: عملاء (لينا) وموردين (علينا)
  const recv = new Map(), pay = new Map();
  const acc = { recv_total: 0, pay_total: 0, recv_overdue: 0, pay_overdue: 0, recv_beyond: 0, pay_beyond: 0, recv_parties: 0, pay_parties: 0 };
  let parties = [];
  try { const c = K.computeAll(); parties = (c && c.R && c.R.parties) || []; } catch (e) { notes.push('تعذر قراءة الأطراف: ' + e.message); }
  for (const p of parties) {
    const isCl = String(p.type || '').startsWith('عميل');
    const lines = openLines(K, p.code, BASE);
    if (!lines.length) continue;
    const target = isCl ? recv : pay;
    if (isCl) acc.recv_parties++; else acc.pay_parties++;
    for (const l of lines) {
      let m = monthOf(l.due);
      if (!m) m = todayM;
      let overdue = false;
      if (m < todayM) { m = todayM; overdue = true; }
      if (m > lastM) {
        if (isCl) { acc.recv_beyond = K.round2(acc.recv_beyond + l.amount); acc.recv_total = K.round2(acc.recv_total + l.amount); }
        else { acc.pay_beyond = K.round2(acc.pay_beyond + l.amount); acc.pay_total = K.round2(acc.pay_total + l.amount); }
        continue;
      }
      target.set(m, K.round2((target.get(m) || 0) + l.amount));
      if (isCl) { acc.recv_total = K.round2(acc.recv_total + l.amount); if (overdue) acc.recv_overdue = K.round2(acc.recv_overdue + l.amount); }
      else { acc.pay_total = K.round2(acc.pay_total + l.amount); if (overdue) acc.pay_overdue = K.round2(acc.pay_overdue + l.amount); }
    }
  }
  if (acc.recv_beyond) notes.push(`فيه ${fmt(acc.recv_beyond)} ${BASE} مستحقات عملاء استحقاقها بعد الـ${months} شهر — برة الخطة.`);
  if (acc.pay_beyond) notes.push(`فيه ${fmt(acc.pay_beyond)} ${BASE} مستحقات موردين استحقاقها بعد الـ${months} شهر — برة الخطة.`);
  if (acc.recv_overdue) notes.push(`فيه ${fmt(acc.recv_overdue)} ${BASE} متأخرات عملاء محسوبة في الشهر الحالي.`);

  // ٣) المصروفات المتكررة (متوسط آخر ٦ شهور)
  const bl = (st.baseline !== false && o.baseline !== false) ? baseline(D, K, { window: st.window, include_test: st.include_test }) : { monthly: 0, lines: [], months_div: 0, from: null, to: null, window: st.window };
  if (bl.monthly > 0 && !bl.lines.length) notes.push('مفيش مصروفات معتمدة كفاية لحساب متوسط المصروفات المتكررة.');

  // ٤) البنود اليدوية
  const items = listItems(D);
  const manual = expandItems(items, horizon);
  const offCur = items.filter((i) => i.active && (i.cur || BASE) !== BASE);
  if (offCur.length) notes.push(`فيه ${offCur.length} بند بعملة غير الجنيه مش داخلين في الخطة.`);

  // ٥) تجميع الشهور
  const rows = []; let bal = opening;
  for (const m of horizon) {
    const r = recv.get(m) || 0, p = pay.get(m) || 0;
    const mn = manual.get(m) || { income: 0, obligations: 0, fixed: 0, lines: [] };
    const collect = K.round2(r * pct / 100);
    const baselineM = bl.monthly || 0;
    const revenue = K.round2(collect + mn.income);
    const obligations = K.round2(p + mn.obligations + baselineM);
    const net = K.round2(revenue - obligations);
    bal = K.round2(bal + net);
    const income_lines = [];
    if (r) income_lines.push({ label: `تحصيل مستحقات عملاء (${pct}% من ${fmt(r)})`, amount: collect });
    for (const l of mn.lines) if (l.kind === 'income') income_lines.push({ label: l.label, amount: l.amount });
    const oblig_lines = [];
    if (p) oblig_lines.push({ label: 'سداد مستحقات موردين', amount: p });
    if (baselineM) oblig_lines.push({ label: `مصروفات متكررة (متوسط ${bl.months_div || bl.window} شهر)`, amount: baselineM });
    for (const l of mn.lines) if (l.kind === 'obligation') oblig_lines.push({ label: l.label + (l.bucket === 'fixed' ? ' · ثابت' : ''), amount: l.amount });
    rows.push({
      month: m, label: monthLabel(m),
      receivables: r, collect_pct: pct, collect,
      payables: p, baseline: baselineM, manual_income: mn.income, manual_obligations: mn.obligations, manual_fixed: mn.fixed,
      fixed: K.round2(mn.fixed + baselineM),
      revenue, obligations, net, balance: bal,
      income_lines, obligation_lines: oblig_lines,
    });
  }
  const total = (f) => K.round2(rows.reduce((s, r) => s + f(r), 0));
  const minRow = rows.reduce((a, r) => (r.balance < a.balance ? r : a), rows[0] || { balance: opening, month: todayM });
  return {
    today, currency: BASE, months, scenario, collect_pct: pct,
    opening_cash: opening, opening_src,
    rows,
    totals: {
      revenue: total((r) => r.revenue), obligations: total((r) => r.obligations), net: total((r) => r.net),
      receivables: acc.recv_total, payables: acc.pay_total, fixed: total((r) => r.fixed), baseline: total((r) => r.baseline),
      closing: rows.length ? rows[rows.length - 1].balance : opening,
      min_balance: minRow.balance, min_month: minRow.month,
    },
    auto: acc, baseline_detail: bl, items,
    settings: st, notes,
  };
}

// كاش دقيقة واحدة: الشاشة بتتنقل بين السيناريوهات والنِسب بسرعة، وحساب الخزينة
// وكشوف كل الأطراف تقيل. أي كتابة أو تغيير في النظام (getVersion) بيلغي الكاش.
let PCACHE = null;
function planCached(deps, opts) {
  let v = 0; try { v = deps.D.getVersion ? deps.D.getVersion() : 0; } catch {}
  const key = JSON.stringify(opts || {}) + '|' + v + '|' + deps.K.todayISO();
  if (PCACHE && PCACHE.key === key && Date.now() - PCACHE.at < 60000) return PCACHE.val;
  const val = computePlan(deps, opts);
  PCACHE = { key, val, at: Date.now() };
  return val;
}

const fmt = (n) => (Math.round((+n || 0) * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
function monthLabel(m) { const [y, mm] = String(m).split('-').map(Number); return `${MONTHS_AR[mm - 1]} ${y}`; }

// ---------- الراوتر ----------
async function route({ req, res, url, p, method, u, send, readBody, bad, forbid }) {
  if (!p || p[0] !== 'cashproj') return false;
  if (!READ.includes(u.role)) throw forbid('شاشة التوقعات النقدية للحسابات والإدارة فقط');
  const canWrite = WRITE.includes(u.role), canDelete = ADMIN.includes(u.role);
  const D = require('./db'), K = require('./compute');
  ensure(D.db);
  const q = url.searchParams;

  if (method === 'GET' && !p[1]) {
    const plan = planCached({ K, D }, {
      months: q.get('months'), scenario: q.get('scenario'), pct: q.get('pct'), baseline: q.get('baseline') !== '0',
    });
    plan.can = { write: canWrite, delete: canDelete };
    return send(res, 200, plan), true;
  }
  if (method === 'GET' && p[1] === 'items') return send(res, 200, { rows: listItems(D), can: { write: canWrite, delete: canDelete } }), true;

  if (method === 'POST' && p[1] === 'items') {
    if (!canWrite) throw forbid('إدخال بنود الخطة للمحاسب والأدمن بس');
    const b = await readBody(req);
    try { return send(res, 200, saveItem(D, b, u.username)), true; }
    catch (e) { throw bad(e.message); }
  }
  if (method === 'POST' && p[1] === 'delete') {
    if (!canDelete) throw forbid('حذف بند نهائيًا للأدمن بس — المحاسب بيوقف البند');
    const b = await readBody(req);
    try { return send(res, 200, deleteItem(D, b && b.id, u.username)), true; }
    catch (e) { throw bad(e.message); }
  }
  if (method === 'POST' && p[1] === 'settings') {
    if (!canWrite) throw forbid('إعدادات الخطة للمحاسب والأدمن بس');
    const b = await readBody(req); const cur = settingsOf(D);
    const next = Object.assign({}, cur);
    if (b && b.scenario != null) { if (!['realistic', 'optimistic'].includes(b.scenario)) throw bad('السيناريو لازم يكون واقعي أو متفائل'); next.scenario = b.scenario; }
    if (b && b.collect_pct != null && b.collect_pct !== '') { const v = +b.collect_pct; if (!(v >= 0 && v <= 100)) throw bad('نسبة التحصيل من 0 لـ100'); next.collect_pct = v; }
    if (b && b.baseline != null) next.baseline = !!b.baseline;
    if (b && b.include_test != null) next.include_test = !!b.include_test;
    D.setSetting(SETTINGS_KEY, next); D.audit(u.username, 'cash_plan_settings', 'cash_plan', '', next);
    return send(res, 200, { settings: settingsOf(D) }), true;
  }
  throw bad('مسار غير معروف');
}

// ---------- فحص من الشل: node cashproj.js --check ----------
function report(depsIn) {
  const D = (depsIn && depsIn.D) || require('./db');
  const K = (depsIn && depsIn.K) || require('./compute');
  const cashbook = (depsIn && depsIn.cashbook) || undefined;
  ensure(D.db);
  const plan = computePlan({ K, D, cashbook }, {});
  const lines = [];
  lines.push('التوقعات النقدية — فحص ' + plan.today + ' · العملة ' + plan.currency + ' · السيناريو ' + plan.scenario + ' (' + plan.collect_pct + '%)');
  lines.push('الرصيد الافتتاحي (خزينة): ' + fmt(plan.opening_cash));
  lines.push('');
  lines.push(['الشهر', 'إيرادات', 'التزامات', 'منها ثابت', 'الصافي', 'الرصيد'].map((x) => x.padEnd(12)).join(''));
  for (const r of plan.rows) lines.push([r.month, fmt(r.revenue), fmt(r.obligations), fmt(r.fixed), fmt(r.net), fmt(r.balance)].map((x) => String(x).padEnd(12)).join(''));
  lines.push('');
  lines.push('إجمالي: إيرادات ' + fmt(plan.totals.revenue) + ' · التزامات ' + fmt(plan.totals.obligations) + ' · صافي ' + fmt(plan.totals.net) + ' · رصيد آخر الشهر ' + fmt(plan.totals.closing));
  lines.push('مستحقات عملاء خلال الخطة: ' + fmt(plan.auto.recv_total - plan.auto.recv_beyond) + ' (' + plan.auto.recv_parties + ' عميل) · متأخرات ' + fmt(plan.auto.recv_overdue) + ' · بعد الخطة ' + fmt(plan.auto.recv_beyond));
  lines.push('مستحقات موردين خلال الخطة: ' + fmt(plan.auto.pay_total - plan.auto.pay_beyond) + ' (' + plan.auto.pay_parties + ' طرف) · متأخرات ' + fmt(plan.auto.pay_overdue) + ' · بعد الخطة ' + fmt(plan.auto.pay_beyond));
  lines.push('مصروفات متكررة شهريًا: ' + fmt(plan.baseline_detail.monthly) + ' (' + plan.baseline_detail.lines.length + ' بند، قسمة على ' + plan.baseline_detail.months_div + ' شهر)');
  plan.notes.forEach((n) => lines.push('• ' + n));

  // فحوص الحساب
  const bad = [];
  for (const r of plan.rows) {
    if (Math.abs((r.revenue - r.obligations) - r.net) > 0.011) bad.push('صافي غلط في ' + r.month);
    if (Math.abs(r.fixed - (r.baseline + r.manual_fixed)) > 0.011) bad.push('عمود المصروفات الثابتة غلط في ' + r.month);
    if (Math.abs(r.revenue - (r.collect + r.manual_income)) > 0.011) bad.push('الإيراد مش مجموع مصادره في ' + r.month);
    if (Math.abs(r.obligations - (r.payables + r.manual_obligations + r.baseline)) > 0.011) bad.push('الالتزامات مش مجموع مصادرها في ' + r.month);
  }
  let run = plan.opening_cash;
  for (const r of plan.rows) { run = Math.round((run + r.net) * 100) / 100; if (Math.abs(run - r.balance) > 0.011) bad.push('الرصيد التراكمي مقطوع في ' + r.month); }
  if (Math.abs(plan.totals.net - plan.rows.reduce((s, r) => s + r.net, 0)) > 0.011) bad.push('إجمالي الصافي مش مجموع الشهور');

  // مقارنة مع شاشة أعمار المديونيات (نفس الأساس: كل العملاء، الجنيه)
  let agingTotal = null, agingCompared = false;
  try { agingTotal = K.round2(K.N(K.aging(null).totals.total)); } catch (e) { lines.push('• تعذر حساب شاشة الأعمار للمقارنة: ' + e.message); }
  if (agingTotal != null) {
    const mine = K.round2(plan.auto.recv_total - plan.auto.recv_beyond);
    const diff = K.round2(mine - agingTotal);
    lines.push('مقارنة شاشة الأعمار: عندي ' + fmt(mine) + ' · الشاشة ' + fmt(agingTotal) + ' · الفرق ' + fmt(diff));
    agingCompared = true;
    if (Math.abs(diff) > 0.05) bad.push('إجمالي مستحقات العملاء مش مطابق لشاشة الأعمار (فرق ' + fmt(diff) + ')');
  }
  lines.push('');
  const good = '✓ الحساب مظبوط: الصافي = إيراد − التزام في كل شهر، وكل شهر = مجموع مصادره، والرصيد التراكمي متسلسل' + (agingCompared ? '، وإجمالي مستحقات العملاء مطابق لشاشة أعمار المديونيات' : '') + '.';
  lines.push(bad.length ? '✗ فشل: ' + bad.join(' · ') : good);
  console.log(lines.join('\n'));
  return bad.length ? 1 : 0;
}

if (require.main === module) {
  if (process.argv.includes('--check')) process.exit(report());
  console.log('الاستخدام: node cashproj.js --check');
}

module.exports = { route, ensure, computePlan, planCached, settingsOf, listItems, saveItem, deleteItem, baseline, expandItems, openLines, report, READ, WRITE, ADMIN, SETTINGS_KEY, DDL, monthLabel };
