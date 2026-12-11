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
const DEFAULTS = { scenario: 'realistic', collect_pct: 90, baseline: true, include_test: false, months: 12, window: 6, min_cash: 0, cons_delay: 1, cons_extra_pct: 10 };
// متحفظ: الإيراد يتأخر cons_delay شهر والالتزامات تزيد cons_extra_pct٪. أساسي (realistic): التحصيل بنسبته. متفائل: ١٠٠٪.
const SCENARIOS = ['conservative', 'realistic', 'optimistic'];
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
  db.exec("CREATE TABLE IF NOT EXISTS cash_plan_scenarios (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, params TEXT, created_at TEXT, created_by TEXT)");
  db.exec("CREATE TABLE IF NOT EXISTS cash_plan_snapshots (id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT, payload TEXT, created_at TEXT, created_by TEXT)");
}

// ---------- الإعدادات ----------
function settingsOf(D) {
  let s = null; try { s = (D.getSettings() || {})[SETTINGS_KEY]; } catch { s = null; }
  const o = Object.assign({}, DEFAULTS, (s && typeof s === 'object') ? s : {});
  if (!SCENARIOS.includes(o.scenario)) o.scenario = DEFAULTS.scenario;
  o.cons_delay = clamp(Math.trunc(+o.cons_delay || 0), 0, 6);
  o.cons_extra_pct = clamp(+o.cons_extra_pct || 0, 0, 100);
  o.collect_pct = clamp(+o.collect_pct || 0, 0, 100) || DEFAULTS.collect_pct;
  o.months = clamp(+o.months || 0, 1, 24) || DEFAULTS.months;
  o.window = clamp(+o.window || 0, 1, 24) || DEFAULTS.window;
  o.min_cash = clamp(+o.min_cash || 0, 0, 1e12);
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
    rows = D.db.prepare(`SELECT category, SUM(amount) AS total, COUNT(*) AS n FROM expenses
      WHERE status='معتمد' AND date >= ? AND date < ?${test} GROUP BY category ORDER BY total DESC`).all(from, to);
    const f = D.db.prepare(`SELECT MIN(date) AS d FROM expenses WHERE status='معتمد' AND date >= ? AND date < ?${test}`).get(from, to);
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


// ---------- الإيراد والالتزام المتوقع من التشغيل نفسه (نقلات مفتوحة لسه ملهاش بوليصة) ----------
const OPS_OPEN_STATUS = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
function opsProjection(D, K, st) {
  const income = new Map(), cost = new Map();
  const detail = []; const notes = []; let skippedFx = 0;
  let rows = [];
  try {
    const inc = (st && st.include_test) ? '' : 'AND COALESCE(o.is_test,0)=0';
    rows = D.db.prepare("SELECT o.code,o.start_date,o.delivery_date,o.c_rate,o.s_rate,o.status,o.c_cur,o.s_cur FROM operations o "
      + "LEFT JOIN bols b ON b.op_code=o.code WHERE b.id IS NULL AND COALESCE(o.is_archived,0)=0 "
      + "AND o.status IN ('" + OPS_OPEN_STATUS.join("','") + "') " + inc).all();
  } catch (e) {
    return { income: income, cost: cost, rows: [], count: 0, note: 'تعذر قراءة النقلات المفتوحة: ' + e.message };
  }
  const todayM = K.todayISO().slice(0, 7);
  for (const r of rows) {
    let m = monthOf(r.delivery_date) || '';
    if (!m) { const sd = monthOf(r.start_date); m = sd ? addM(sd, 1) : todayM; }
    if (m < todayM) m = todayM;
    const rev = +r.c_rate || 0, cst = +r.s_rate || 0;
    const revOk = (r.c_cur || BASE) === BASE, cstOk = (r.s_cur || BASE) === BASE;
    if (!revOk || !cstOk) { skippedFx++; continue; }
    if (rev) income.set(m, K.round2((income.get(m) || 0) + rev));
    if (cst) cost.set(m, K.round2((cost.get(m) || 0) + cst));
    detail.push({ code: r.code, month: m, status: r.status, revenue: rev, cost: cst });
  }
  if (skippedFx) notes.push('فيه ' + skippedFx + ' نقلة مفتوحة بعملة غير الجنيه — مش داخلة في التوقعات.');
  return { income: income, cost: cost, rows: detail, count: detail.length, note: notes.join(' ') };
}

// رصيد النقدية (خزينة وبنك) لحد تاريخ. closing بتاع cashbook بيشمل حركات بعد التاريخ، فبناخد رصيد آخر سطر جوه المدى.
function cashAt(deps, date) {
  const cb = deps.cashbook ? deps.cashbook(BASE, null, date) : require('./statements').cashbook(BASE, null, date);
  const rows = cb && Array.isArray(cb.rows) ? cb.rows : null;
  return deps.K.round2(deps.K.N(rows ? (rows.length ? rows[rows.length - 1].balance : 0) : (cb && cb.closing)));
}

// ---------- الحساب الأساسي ----------
// deps: { K: compute, D: db module, cashbook: (cur, from, to) => { closing } }
function computePlan(deps, opts) {
  const { K, D } = deps; const o = Object.assign({}, opts || {});
  ensure(D.db);
  const st = settingsOf(D);
  const months = clamp(+o.months || st.months, 1, 24);
  const scenario = SCENARIOS.includes(o.scenario) ? o.scenario : st.scenario;
  const cons = scenario === 'conservative';
  const delay = cons ? clamp(Math.trunc(+(o.cons_delay != null ? o.cons_delay : st.cons_delay) || 0), 0, 6) : 0;
  const extra = cons ? clamp(+(o.cons_extra_pct != null ? o.cons_extra_pct : st.cons_extra_pct) || 0, 0, 100) : 0;
  const pct = scenario === 'optimistic' ? 100 : clamp(o.pct != null && o.pct !== '' ? +o.pct : st.collect_pct, 0, 100);
  const today = K.todayISO(); const todayM = today.slice(0, 7);
  const horizon = []; for (let i = 0; i < months; i++) horizon.push(addM(todayM, i));
  const lastM = horizon[months - 1];
  const notes = [];

  // ١) الرصيد الافتتاحي: نقدية الخزينة الحالية
  let opening = 0, opening_src = 'خزينة';
  let moved = 0; const lock = st.opening_lock && st.opening_lock.month === todayM ? st.opening_lock : null;
  try {
    opening = cashAt(deps, today);
    // الافتتاحي المثبّت أول الخطة: اللي اتحرك بعد التثبيت بيظهر في الشهر الحالي عشان الرصيد يفضل مطابق للخزينة
    if (lock) { moved = K.round2(opening - lock.amount); opening = K.round2(+lock.amount || 0); opening_src = 'مثبّت أول الخطة'; }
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
  const ops = opsProjection(D, K, st);
  if (ops.note) notes.push(ops.note);
  const offCur = items.filter((i) => i.active && (i.cur || BASE) !== BASE);
  if (offCur.length) notes.push(`فيه ${offCur.length} بند بعملة غير الجنيه مش داخلين في الخطة.`);

  // ٥) تجميع الشهور
  const rows = []; let bal = opening;
  const NONE = { income: 0, obligations: 0, fixed: 0, lines: [] };
  if (cons) notes.push(`سيناريو متحفظ: الإيرادات متأخرة ${delay} شهر، والالتزامات زايدة ${extra}%.`);
  for (const [i, m] of horizon.entries()) {
    const src = i >= delay ? horizon[i - delay] : null;   // شهر الإيراد الأصلي
    const r = (src && recv.get(src)) || 0, p = pay.get(m) || 0;
    const mn = manual.get(m) || NONE;
    const mnIn = src ? (manual.get(src) || NONE) : NONE;
    const opsInc = (src && ops.income.get(src)) || 0, opsCost = ops.cost.get(m) || 0;
    const movedIn = i === 0 && moved > 0 ? moved : 0, movedOut = i === 0 && moved < 0 ? -moved : 0;
    const collect = K.round2(r * pct / 100);
    const baselineM = bl.monthly || 0;
    const revenue = K.round2(collect + mnIn.income + opsInc + movedIn);
    const planned = K.round2(p + mn.obligations + baselineM + opsCost);
    const stress = K.round2(planned * extra / 100);
    const obligations = K.round2(planned + stress + movedOut);
    const net = K.round2(revenue - obligations);
    bal = K.round2(bal + net);
    const income_lines = [];
    if (r) income_lines.push({ label: `تحصيل مستحقات عملاء (${pct}% من ${fmt(r)})`, amount: collect });
    if (opsInc) income_lines.push({ label: 'من التشغيل: نقلات مفتوحة (سعر العميل)', amount: opsInc });
    for (const l of mnIn.lines) if (l.kind === 'income') income_lines.push({ label: l.label, amount: l.amount });
    if (movedIn) income_lines.push({ label: 'اتحصّل فعلًا من وقت تثبيت الافتتاحي', amount: movedIn });
    const oblig_lines = [];
    if (p) oblig_lines.push({ label: 'سداد مستحقات موردين', amount: p });
    if (opsCost) oblig_lines.push({ label: 'من التشغيل: نقلات مفتوحة (سعر المورد)', amount: opsCost });
    if (baselineM) oblig_lines.push({ label: `مصروفات متكررة (متوسط ${bl.months_div || bl.window} شهر)`, amount: baselineM });
    for (const l of mn.lines) if (l.kind === 'obligation') oblig_lines.push({ label: l.label + (l.bucket === 'fixed' ? ' · ثابت' : ''), amount: l.amount });
    if (stress) oblig_lines.push({ label: `زيادة احتياطية (${extra}%)`, amount: stress });
    if (movedOut) oblig_lines.push({ label: 'اتصرف فعلًا من وقت تثبيت الافتتاحي', amount: movedOut });
    rows.push({
      month: m, label: monthLabel(m),
      receivables: r, collect_pct: pct, collect,
      payables: p, baseline: baselineM, manual_income: mnIn.income, stress, moved_in: movedIn, moved_out: movedOut, manual_obligations: mn.obligations, manual_fixed: mn.fixed,
      ops_income: opsInc, ops_cost: opsCost,
      fixed: K.round2(mn.fixed + baselineM),
      revenue, obligations, net, balance: bal,
      income_lines, obligation_lines: oblig_lines,
    });
  }
  const total = (f) => K.round2(rows.reduce((s, r) => s + f(r), 0));
  const minRow = rows.reduce((a, r) => (r.balance < a.balance ? r : a), rows[0] || { balance: opening, month: todayM });
  return {
    today, currency: BASE, months, scenario, collect_pct: pct,
    opening_cash: opening, opening_src, opening_lock: lock, cons_delay: delay, cons_extra_pct: extra,
    rows,
    totals: {
      revenue: total((r) => r.revenue), obligations: total((r) => r.obligations), net: total((r) => r.net),
      receivables: acc.recv_total, payables: acc.pay_total, fixed: total((r) => r.fixed), baseline: total((r) => r.baseline),
      closing: rows.length ? rows[rows.length - 1].balance : opening,
      min_balance: minRow.balance, min_month: minRow.month,
    },
    auto: acc, baseline_detail: bl, items, ops_open: ops.count, ops_rows: ops.rows,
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
// ---------- سيناريوهات محفوظة · تنبيه عجز الكاش · مقارنة متوقع/فعلي (2026-12-09) ----------
const r2 = (n) => Math.round((+n || 0) * 100) / 100;
function nowStamp() { return new Date().toISOString().slice(0, 19).replace('T', ' '); }
function rowsOf(plan) { return (plan && (plan.rows || plan.months)) || []; }
function balOf(r) { return r.balance != null ? r.balance : (r.close != null ? r.close : 0); }
function alertOf(plan, minCash) {
  const mc = +minCash || (plan && +plan.min_cash) || 0;
  const below = rowsOf(plan).filter(r => balOf(r) < mc).map(r => ({ month: r.month, label: r.label || monthLabel(r.month), balance: balOf(r) }));
  return { min_cash: mc, below: below, first: below[0] || null, count: below.length };
}
function scenariosList(D) {
  ensure(D.db);
  return D.db.prepare('SELECT id,name,params,created_at,created_by FROM cash_plan_scenarios ORDER BY id DESC').all().map(r => {
    let pp = {}; try { pp = JSON.parse(r.params || '{}'); } catch (e) { pp = {}; }
    return { id: r.id, name: r.name, params: pp, created_at: r.created_at, created_by: r.created_by };
  });
}
function scenarioSave(D, body, user) {
  ensure(D.db);
  const name = String((body && body.name) || '').trim().slice(0, 80);
  if (!name) throw new Error('اكتب اسم للسيناريو');
  const cur = settingsOf(D);
  const params = {
    scenario: body && SCENARIOS.includes(body.scenario) ? body.scenario : cur.scenario,
    cons_delay: cur.cons_delay, cons_extra_pct: cur.cons_extra_pct,
    collect_pct: (body && body.collect_pct != null && body.collect_pct !== '') ? clamp(+body.collect_pct, 0, 100) : cur.collect_pct,
    baseline: (body && body.baseline != null) ? !!body.baseline : cur.baseline,
    include_test: cur.include_test, months: cur.months, window: cur.window, min_cash: cur.min_cash
  };
  D.db.prepare('INSERT INTO cash_plan_scenarios(name,params,created_at,created_by) VALUES(?,?,?,?)').run(name, JSON.stringify(params), nowStamp(), user || '');
  const id = D.db.prepare('SELECT id FROM cash_plan_scenarios ORDER BY id DESC LIMIT 1').get().id;
  if (D.audit) D.audit(user, 'cash_plan_scenario_save', 'cash_plan', String(id), { name: name });
  return { id: id, name: name, params: params };
}
function scenarioDelete(D, id, user) {
  ensure(D.db);
  const row = D.db.prepare('SELECT id,name FROM cash_plan_scenarios WHERE id=?').get(+id);
  if (!row) throw new Error('السيناريو مش موجود');
  D.db.prepare('DELETE FROM cash_plan_scenarios WHERE id=?').run(+id);
  if (D.audit) D.audit(user, 'cash_plan_scenario_delete', 'cash_plan', String(id), { name: row.name });
  return { deleted: 1, id: +id };
}
function optsOf(params) {
  return { months: params.months, scenario: params.scenario, pct: params.collect_pct, baseline: params.baseline !== false, include_test: !!params.include_test, cons_delay: params.cons_delay, cons_extra_pct: params.cons_extra_pct };
}
function planFor(D, K, params) { return computePlan({ K: K, D: D, cashbook: require('./statements').cashbook }, optsOf(params || {})); }
function totalsOf(plan) {
  const rows = rowsOf(plan);
  let revenue = 0, obligations = 0, net = 0, minb = null, end = 0;
  rows.forEach(r => { revenue += (+r.revenue || 0); obligations += (+r.obligations || 0); net += (+r.net || 0); const b = balOf(r); if (minb === null || b < minb) minb = b; end = b; });
  return { revenue: r2(revenue), obligations: r2(obligations), net: r2(net), min_balance: minb === null ? null : r2(minb), end_balance: r2(end) };
}
function comparePlans(D, K, aId, bId) {
  const all = scenariosList(D);
  const pick = (id) => all.find(x => String(x.id) === String(id)) || null;
  const A = aId ? pick(aId) : null, B = bId ? pick(bId) : null;
  if (aId && !A) throw new Error('السيناريو الأول مش موجود');
  if (bId && !B) throw new Error('السيناريو التاني مش موجود');
  const pa = A ? planFor(D, K, A.params) : planCached({ K: K, D: D }, {});
  const pb = B ? planFor(D, K, B.params) : planCached({ K: K, D: D }, {});
  const ra = rowsOf(pa), rb = rowsOf(pb), seen = {}, ms = [];
  ra.concat(rb).forEach(r => { if (!seen[r.month]) { seen[r.month] = 1; ms.push(r.month); } });
  ms.sort();
  const series = ms.map(m => {
    const x = ra.find(r => r.month === m), y = rb.find(r => r.month === m);
    return { month: m, label: monthLabel(m), a_net: x ? r2(x.net) : null, b_net: y ? r2(y.net) : null, a_balance: x ? r2(balOf(x)) : null, b_balance: y ? r2(balOf(y)) : null };
  });
  const ta = totalsOf(pa), tb = totalsOf(pb);
  return {
    a: { id: A ? A.id : null, name: A ? A.name : 'الحالي', params: A ? A.params : settingsOf(D), totals: ta },
    b: { id: B ? B.id : null, name: B ? B.name : 'الحالي', params: B ? B.params : settingsOf(D), totals: tb },
    series: series,
    diff: { net: r2((ta.net || 0) - (tb.net || 0)), min_balance: r2((ta.min_balance || 0) - (tb.min_balance || 0)) }
  };
}
function snapshotSave(D, user, plan) {
  ensure(D.db);
  const payload = {
    months: rowsOf(plan).map(r => ({ month: r.month, revenue: r2(r.revenue), obligations: r2(r.obligations), net: r2(r.net), balance: r2(balOf(r)) })),
    scenario: plan.scenario, collect_pct: plan.collect_pct, min_cash: plan.min_cash
  };
  const first = (payload.months[0] || {}).month || '';
  D.db.prepare('INSERT INTO cash_plan_snapshots(month,payload,created_at,created_by) VALUES(?,?,?,?)').run(first, JSON.stringify(payload), nowStamp(), user || '');
  const id = D.db.prepare('SELECT id FROM cash_plan_snapshots ORDER BY id DESC LIMIT 1').get().id;
  if (D.audit) D.audit(user, 'cash_plan_snapshot', 'cash_plan', String(id), { months: payload.months.length });
  return { id: id, at: nowStamp(), months: payload.months.length };
}
function actualVsForecast(D, K) {
  ensure(D.db);
  const snap = D.db.prepare('SELECT * FROM cash_plan_snapshots ORDER BY id DESC LIMIT 1').get();
  if (!snap) return { snapshot: null, rows: [], note: 'مفيش صورة محفوظة للتوقعات لسه — احفظ صورة أول الشهر، والمقارنة بتظهر بعد ما الشهر يعدي.' };
  let payload = {}; try { payload = JSON.parse(snap.payload || '{}'); } catch (e) { payload = {}; }
  const todayM = K.todayISO().slice(0, 7);
  const out = [];
  (payload.months || []).forEach(m => {
    if (m.month >= todayM) return;
    let actual = null;
    try {
      const cb = require('./statements').cashbook(BASE, m.month + '-01', m.month + '-31');
      actual = r2((cb.rows || []).reduce((s, x) => s + (+x.in || 0) - (+x.out || 0), 0));
    } catch (e) { actual = null; }
    out.push({ month: m.month, label: monthLabel(m.month), forecast_net: r2(m.net), actual_net: actual, diff: actual == null ? null : r2(actual - m.net) });
  });
  return {
    snapshot: { id: snap.id, at: snap.created_at, scenario: payload.scenario, collect_pct: payload.collect_pct },
    rows: out,
    note: out.length ? '' : 'كل شهور الصورة لسه مجتش — المقارنة بتظهر بعد ما الشهر يعدي.'
  };
}
async function extraRoute(x) {
  const { req, res, p, method, u, send, readBody, bad, forbid, D, K, canWrite, canDelete } = x;
  const user = (u && u.username) || '';
  if (p[1] === 'scenarios' && method === 'GET') {
    return send(res, 200, { rows: scenariosList(D), can: { write: canWrite, delete: canDelete } }), true;
  }
  if (p[1] === 'scenarios' && p[2] === 'delete' && method === 'POST') {
    if (!canDelete) throw forbid('حذف السيناريو للأدمن بس');
    const b = await readBody(req);
    try { return send(res, 200, scenarioDelete(D, b && b.id, user)), true; } catch (e) { throw bad(e.message); }
  }
  if (p[1] === 'scenarios' && method === 'POST') {
    if (!canWrite) throw forbid('حفظ السيناريو للمحاسب والأدمن بس');
    const b = await readBody(req);
    try { return send(res, 200, scenarioSave(D, b, user)), true; } catch (e) { throw bad(e.message); }
  }
  if (p[1] === 'compare' && method === 'GET') {
    const q = new URL(req.url, 'http://x').searchParams;
    try { return send(res, 200, comparePlans(D, K, q.get('a'), q.get('b'))), true; } catch (e) { throw bad(e.message); }
  }
  if (p[1] === 'snapshot' && method === 'POST') {
    if (!canWrite) throw forbid('حفظ صورة التوقعات للمحاسب والأدمن بس');
    return send(res, 200, snapshotSave(D, user, planCached({ K: K, D: D }, {}))), true;
  }
  if (p[1] === 'actual' && method === 'GET') {
    return send(res, 200, actualVsForecast(D, K)), true;
  }
  return false;
}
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
    plan.min_cash = settingsOf(D).min_cash;
    plan.alert = alertOf(plan);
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
    if (b && b.scenario != null) { if (!SCENARIOS.includes(b.scenario)) throw bad('السيناريو لازم يكون متحفظ أو أساسي أو متفائل'); next.scenario = b.scenario; }
    if (b && b.cons_delay != null && b.cons_delay !== '') { const v = +b.cons_delay; if (!(Number.isInteger(v) && v >= 0 && v <= 6)) throw bad('تأخير الإيراد من 0 لـ6 شهور'); next.cons_delay = v; }
    if (b && b.cons_extra_pct != null && b.cons_extra_pct !== '') { const v = +b.cons_extra_pct; if (!(v >= 0 && v <= 100)) throw bad('زيادة الالتزامات من 0 لـ100'); next.cons_extra_pct = v; }
    if (b && b.lock_opening === true) { const day = K.todayISO(); next.opening_lock = { month: day.slice(0, 7), amount: cashAt({ K }, day), at: day, by: u.username }; }
    if (b && b.lock_opening === false) delete next.opening_lock;
    if (b && b.collect_pct != null && b.collect_pct !== '') { const v = +b.collect_pct; if (!(v >= 0 && v <= 100)) throw bad('نسبة التحصيل من 0 لـ100'); next.collect_pct = v; }
    if (b && b.baseline != null) next.baseline = !!b.baseline;
    if (b && b.include_test != null) next.include_test = !!b.include_test;
    if (b && b.min_cash != null && b.min_cash !== '') { const mv = +b.min_cash; if (!(mv >= 0)) throw bad('حد أمان الكاش لازم يكون صفر أو أكبر'); next.min_cash = mv; }
    D.setSetting(SETTINGS_KEY, next); D.audit(u.username, 'cash_plan_settings', 'cash_plan', '', next);
    return send(res, 200, { settings: settingsOf(D) }), true;
  }
  if (await extraRoute({ req, res, p, method, u, send, readBody, bad, forbid, D: D, K: K, canWrite: canWrite, canDelete: canDelete })) return true;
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
    if (Math.abs(r.revenue - (r.collect + r.manual_income + (r.ops_income || 0) + r.moved_in)) > 0.011) bad.push('الإيراد مش مجموع مصادره في ' + r.month);
    if (Math.abs(r.obligations - (r.payables + r.manual_obligations + r.baseline + (r.ops_cost || 0) + r.stress + r.moved_out)) > 0.011) bad.push('الالتزامات مش مجموع مصادرها في ' + r.month);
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

module.exports = { route, ensure, computePlan, planCached, settingsOf, listItems, saveItem, deleteItem, baseline, expandItems, openLines, report, READ, WRITE, ADMIN, SETTINGS_KEY, DDL, monthLabel, alertOf, scenariosList, scenarioSave, scenarioDelete, comparePlans, snapshotSave, actualVsForecast };
