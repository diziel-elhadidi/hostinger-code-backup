'use strict';
// ============================================================================
// التوقعات النقدية (Cash projection) — خطة ١٢ شهر قدام، شهر في سطر:
//   إيرادات متوقعة · التزامات · الصافي · الرصيد التراكمي
// ----------------------------------------------------------------------------
// قواعد الشاشة (أمر main — ١ يناير ٢٠٢٧، بند CASH-PROJ-12M):
//   ١. كل رقم في الشاشة له مصدر ظاهر للمستخدم: قالب الحساب + المرجع.
//      الرد بيرجّع traces: مفتاح لكل رقم فيه { v, tpl, tpl_en, vars, ref, kind }،
//      والشاشة بتفتح «من إين الرقم؟» على أي رقم. مفيش رقم محسوب بصمت — التيست
//      بيتأكد إن كل حقل رقمي في rows/totals له trace بنفس القيمة.
//   ٢. الافتراضات مكتوبة على الشاشة وقابلة للتعديل (نسبة التحصيل · أيام السداد ·
//      المصروفات الثابتة الشهرية · حد أمان الكاش) — مش مخفية في الكود.
//   ٣. مفيش داتا تجريبية ومفيش أرقام مخترعة: لو مفيش بيانات كفاية الشاشة بترجع
//      enough.ok=false وأسباب، والشهور بترجع فاضية — الشاشة بتقول
//      «مفيش بيانات كفاية للتوقع» بدل جدول أصفار.
//   ٤. كل نص عربي وله إنجليزي: قوالب الحساب بتيجي بالعربي والإنجليزي (tpl/tpl_en)،
//      ونصوص الواجهة في قاموس public/i18n-en.js.
// ----------------------------------------------------------------------------
// المصادر التلقائية (من الموجود في النظام، من غير إدخال يدوي):
//   ١. مستحقات العملاء (تحصيل متوقع): من كشف حساب كل عميل — نفس منطق شاشة
//      «أعمار المديونيات»: كل فاتورة ناقص الدفعات، والدفعة بتتقاصّ على أقدم فاتورة،
//      والشهر = تاريخ الاستحقاق + «أيام السداد» (افتراض). المتأخر يُحسب في الشهر الحالي.
//   ٢. مستحقات الموردين (التي علينا): نفس الطريقة على كشف حساب المورد/المالك/البروكر،
//      من غير «أيام السداد» (بنحن اللي بنسدد في تاريخ الاستحقاق).
//   ٣. المصروفات المتكررة: متوسط شهري لكل بند من المصروفات المعتمدة في آخر ٦ شهور،
//      أو رقم الافتراض اللي المحاسب كتبه لو كتبه.
//   ٤. الرصيد الافتتاحي: نقدية الخزينة الحالية من دفتر الخزينة (نفس شاشة دفتر الخزينة).
//
// البنود اليدوية (المحاسب بيدخلها): إيراد أو التزام، متكرر (شهري/ربع سنوي) أو مرة
// واحدة. والمصروفات الثابتة (إيجار، مرتبات، اشتراكات، تأمينات) بند مستقل واضح
// (bucket='fixed') يظهر في عمود وحده وفي قسم وحده.
//
// السيناريو: واحد بسيط — «واقعي» (نسبة تحصيل متوقعة، افتراضي ٩٠٪) أو «متفائل»
// (١٠٠٪). السيناريو يغيّر نسبة التحصيل فقط، وكل شيء آخر كما هو.
//
// الصلاحيات: المحاسب كتابة · الإدارة (تنفيذي) قراءة · الأدمن كامل.
//   READ  = admin, executive, accountant
//   WRITE = admin, accountant
//   DELETE = admin
// (مدير الحسابات acc_mgr دوره بيتحوّل لـ accountant وقت الدخول — فبياخد نفس صلاحية المحاسب.)
//
// العملة: الجنيه بس (زي شاشة الأعمار). أي مستحق بعملة تانية بيتعدّى ويتقال عليه في
// حقل notes في الرد — حتى لا يختفي رقم دون أن يعرف أحد.
//
// فحص سريع على السيرفر:  DATA_DIR=... node cashproj.js --check
//   بيطبع الجدول والافتراضات، وبيتأكد إن كل رقم له مصدر، وإن الصافي = إيراد − التزام،
//   وإن الرصيد التراكمي متسلسل، وإن الحالة «مفيش بيانات كفاية» شغالة. كود 1 لو فيه فرق.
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
const DEFAULTS = { scenario: 'realistic', collect_pct: 90, pay_days: 0, fixed_monthly: null, baseline: true, include_test: false, months: 12, window: 6, min_cash: 0 };
const SETTINGS_KEY = 'cash_proj';

// ---------- أدوات تواريخ (شهور وأيام) ----------
const pad2 = (n) => String(n).padStart(2, '0');
const isMonth = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ''));
const monthOf = (d) => { const s = String(d || ''); return isMonth(s.slice(0, 7)) ? s.slice(0, 7) : ''; };
function addM(m, k) { const [y, mm] = m.split('-').map(Number); const t = y * 12 + (mm - 1) + k; return `${Math.floor(t / 12)}-${pad2((t % 12) + 1)}`; }
function mDiff(a, b) { const [ay, am] = a.split('-').map(Number), [by, bm] = b.split('-').map(Number); return (by * 12 + bm) - (ay * 12 + am); }
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// إضافة أيام على تاريخ (YYYY-MM-DD) — UTC عشان مايتأثرش بالتوقيت الصيفي
function addDaysISO(d, n) {
  const s = String(d || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  const t = new Date(s + 'T00:00:00Z');
  if (Number.isNaN(t.getTime())) return '';
  t.setUTCDate(t.getUTCDate() + (Math.round(+n) || 0));
  return t.toISOString().slice(0, 10);
}

// ---------- مسجّل المصادر ----------
// كل رقم بيخرج من الحساب لازم يتسجل هنا: القيمة + قالب الحساب بالعربي والإنجليزي +
// المتغيرات + المرجع (الجدول/الشاشة اللي الرقم جه منها). التيست بيتأكد إن التغطية كاملة.
function tracer() {
  const map = {};
  return {
    map,
    num(key, value, src) {
      const s = src || {};
      map[key] = { v: value, tpl: s.tpl || '', tpl_en: s.tpl_en || '', vars: s.vars || {}, ref: s.ref || '', kind: s.kind || 'computed' };
      return value;
    },
  };
}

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

// ---------- الإعدادات (الافتراضات) ----------
function settingsOf(D) {
  let s = null; try { s = (D.getSettings() || {})[SETTINGS_KEY]; } catch { s = null; }
  const o = Object.assign({}, DEFAULTS, (s && typeof s === 'object') ? s : {});
  if (!['realistic', 'optimistic'].includes(o.scenario)) o.scenario = DEFAULTS.scenario;
  o.collect_pct = clamp(+o.collect_pct || 0, 0, 100) || DEFAULTS.collect_pct;
  o.months = clamp(+o.months || 0, 1, 24) || DEFAULTS.months;
  o.window = clamp(+o.window || 0, 1, 24) || DEFAULTS.window;
  o.pay_days = clamp(Math.round(+o.pay_days || 0), 0, 365);
  o.fixed_monthly = (o.fixed_monthly == null || o.fixed_monthly === '') ? null : Math.round(Math.max(0, +o.fixed_monthly || 0) * 100) / 100;
  o.min_cash = Math.round((+o.min_cash || 0) * 100) / 100;
  o.baseline = o.baseline !== false;
  o.include_test = o.include_test === true;
  o.updated_at = (s && s.updated_at) || null;
  o.updated_by = (s && s.updated_by) || null;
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
  if (!KINDS.includes(o.kind)) return { error: 'نوع البند يجب أن يكون إيراد أو التزام' };
  if (!BUCKETS.includes(o.bucket)) return { error: 'تصنيف البند غير معروف' };
  if (!FREQS.includes(o.freq)) return { error: 'التكرار يجب أن يكون شهري أو ربع سنوي أو مرة واحدة' };
  if (!o.title) return { error: 'اكتب اسم البند' };
  if (!(o.amount > 0)) return { error: 'المبلغ لازم يكون أكبر من صفر' };
  if (!isMonth(o.start_month)) return { error: 'شهر البداية يجب أن يكون بصيغة سنة-شهر (2026-12)' };
  if (o.end_month && !isMonth(o.end_month)) return { error: 'شهر النهاية يجب أن يكون بصيغة سنة-شهر' };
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
    if (!old) throw new Error('البند غير موجود');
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
  if (!row) throw new Error('البند غير موجود');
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
  const test = opts.include_test ? '' : ' AND (is_test IS NULL OR CAST(COALESCE(is_test,0) AS REAL)=0)';
  let rows = [], firstM = '';
  try {
    rows = D.db.prepare(`SELECT category, SUM(amount) AS total, COUNT(*) AS n FROM expenses
      WHERE status='معتمد' AND date >= ? AND date < ?${test} GROUP BY category ORDER BY total DESC`).all(from, to);
    const f = D.db.prepare(`SELECT MIN(date) AS d FROM expenses WHERE status='معتمد' AND date >= ? AND date < ?${test}`).get(from, to);
    firstM = monthOf(f && f.d);
  } catch { rows = []; }
  // عدد الشهور التي نقسم عليها: من أول شهر فيه مصروف حتى الشهر الحالي، بحد أقصى نافذة الفحص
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
  const payDays = clamp(o.pay_days != null && o.pay_days !== '' ? Math.round(+o.pay_days) : st.pay_days, 0, 365);
  const fixedOverride = o.fixed_monthly !== undefined
    ? ((o.fixed_monthly === '' || o.fixed_monthly == null) ? null : Math.max(0, +o.fixed_monthly || 0))
    : st.fixed_monthly;
  const minCash = o.min_cash != null && o.min_cash !== '' ? Math.round((+o.min_cash || 0) * 100) / 100 : st.min_cash;
  const today = K.todayISO(); const todayM = today.slice(0, 7);
  const horizon = []; for (let i = 0; i < months; i++) horizon.push(addM(todayM, i));
  const lastM = horizon[months - 1];
  const notes = [];
  const T = tracer();

  // ١) الرصيد الافتتاحي: نقدية الخزينة الحالية
  let opening = 0, openingOk = true;
  try {
    const cb = deps.cashbook ? deps.cashbook(BASE, null, today) : require('./statements').cashbook(BASE, null, today);
    opening = K.round2(K.N(cb && cb.closing));
  } catch (e) {
    openingOk = false; opening = 0;
    notes.push('تعذر حساب رصيد الخزينة الافتتاحي: ' + e.message + ' — الخطة اتحسبت برصيد افتتاحي صفر.');
  }
  T.num('opening_cash', opening, openingOk ? {
    tpl: 'رصيد النقدية في الخزينة حتى {date} — من دفتر الخزينة (نفس شاشة دفتر الخزينة)',
    tpl_en: 'Cash balance in the till up to {date} — from the cashbook (same as the Cashbook screen)',
    vars: { date: today }, ref: 'دفتر الخزينة · #/cashbook', kind: 'auto',
  } : {
    tpl: 'الخزينة ماقرتش — الرصيد الافتتاحي صفر لحد ما دفتر الخزينة يقرا',
    tpl_en: 'The cashbook could not be read — opening balance is zero until it can',
    vars: {}, ref: 'دفتر الخزينة · #/cashbook', kind: 'auto',
  });

  // ٢) المستحقات: عملاء (لينا) وموردين (علينا)
  const recv = new Map(), pay = new Map(), recvN = new Map(), payN = new Map();
  const acc = { recv_total: 0, pay_total: 0, recv_overdue: 0, pay_overdue: 0, recv_beyond: 0, pay_beyond: 0, recv_parties: 0, pay_parties: 0, recv_shifted: 0 };
  let parties = [];
  try { const c = K.computeAll(); parties = (c && c.R && c.R.parties) || []; } catch (e) { notes.push('تعذر قراءة الأطراف: ' + e.message); }
  for (const p of parties) {
    const isCl = String(p.type || '').startsWith('عميل');
    const lines = openLines(K, p.code, BASE);
    if (!lines.length) continue;
    const target = isCl ? recv : pay;
    if (isCl) acc.recv_parties++; else acc.pay_parties++;
    for (const l of lines) {
      // «أيام السداد» بتأخّر تحصيل العميل بعد تاريخ الاستحقاق (المستحقات علينا بتتسدد في الاستحقاق)
      const eff = (isCl && payDays) ? (addDaysISO(l.due, payDays) || l.due) : l.due;
      if (isCl && payDays && monthOf(eff) !== monthOf(l.due)) acc.recv_shifted = K.round2(acc.recv_shifted + l.amount);
      let m = monthOf(eff);
      if (!m) m = todayM;
      let overdue = false;
      if (m < todayM) { m = todayM; overdue = true; }
      if (m > lastM) {
        if (isCl) { acc.recv_beyond = K.round2(acc.recv_beyond + l.amount); acc.recv_total = K.round2(acc.recv_total + l.amount); }
        else { acc.pay_beyond = K.round2(acc.pay_beyond + l.amount); acc.pay_total = K.round2(acc.pay_total + l.amount); }
        continue;
      }
      target.set(m, K.round2((target.get(m) || 0) + l.amount));
      if (isCl) { recvN.set(m, (recvN.get(m) || 0) + 1); acc.recv_total = K.round2(acc.recv_total + l.amount); if (overdue) acc.recv_overdue = K.round2(acc.recv_overdue + l.amount); }
      else { payN.set(m, (payN.get(m) || 0) + 1); acc.pay_total = K.round2(acc.pay_total + l.amount); if (overdue) acc.pay_overdue = K.round2(acc.pay_overdue + l.amount); }
    }
  }
  if (acc.recv_beyond) notes.push(`يوجد ${fmt(acc.recv_beyond)} ${BASE} مستحقات عملاء استحقاقها بعد الـ${months} شهر — برة الخطة.`);
  if (acc.pay_beyond) notes.push(`يوجد ${fmt(acc.pay_beyond)} ${BASE} مستحقات موردين استحقاقها بعد الـ${months} شهر — برة الخطة.`);
  if (acc.recv_overdue) notes.push(`يوجد ${fmt(acc.recv_overdue)} ${BASE} متأخرات عملاء محسوبة في الشهر الحالي.`);

  // ٣) المصروفات المتكررة (متوسط آخر ٦ شهور) — أو افتراض المحاسب لو كتبه
  const bl = (st.baseline !== false && o.baseline !== false) ? baseline(D, K, { window: st.window, include_test: st.include_test }) : { monthly: 0, lines: [], months_div: 0, from: null, to: null, window: st.window };
  const fixedAuto = bl.monthly || 0;
  const fixedM = fixedOverride != null ? K.round2(fixedOverride) : fixedAuto;
  const fixedSource = fixedOverride != null ? 'assumption' : 'auto';
  if (fixedOverride != null && Math.abs(fixedOverride - fixedAuto) > 0.01) notes.push(`المصروفات الثابتة الشهرية في الخطة ${fmt(fixedM)} (افتراض مكتوب على الشاشة) — والمتوسط المحسوب من المعتمد ${fmt(fixedAuto)}.`);

  // ٤) البنود اليدوية
  const items = listItems(D);
  const manual = expandItems(items, horizon);
  const activeItems = items.filter((i) => i.active);
  const offCur = activeItems.filter((i) => (i.cur || BASE) !== BASE);
  if (offCur.length) notes.push(`هناك ${offCur.length} بند بعملة غير الجنيه غير داخلين في الخطة.`);

  // ٥) هل فيه بيانات كفاية للتوقع؟ (مفيش أرقام مخترعة)
  const reasons = [];
  if (!openingOk) reasons.push({
    code: 'cashbook', tpl: 'دفتر الخزينة ماقرتش — مفيش رصيد افتتاحي نبني عليه.',
    tpl_en: 'The cashbook could not be read, so there is no opening balance to project from.', ref: 'دفتر الخزينة · #/cashbook',
  });
  const anyData = (acc.recv_total > 0) || (acc.pay_total > 0) || (fixedM > 0) || (activeItems.length > 0);
  if (!anyData) reasons.push({
    code: 'no_data',
    tpl: 'مفيش مستحقات عملاء ولا مستحقات علينا ولا مصروفات معتمدة ولا بنود يدوية — مفيش حاجة نبني عليها التوقع.',
    tpl_en: 'No client receivables, no payables, no approved expenses and no manual plan items — there is nothing to project from.',
    ref: 'الفواتير · المصروفات · بنود الخطة',
  });
  if (fixedM <= 0 && !activeItems.length) reasons.push({
    code: 'no_fixed', tpl: 'مفيش مصروفات معتمدة في آخر {w} شهر ولا بند ثابت مكتوب — الالتزامات الشهرية ناقصة.',
    tpl_en: 'No approved expenses in the last {w} months and no fixed item entered, so monthly obligations are missing.',
    vars: { w: st.window }, ref: 'المصروفات العامة · #/expenses',
  });
  const enough = { ok: reasons.length === 0, reasons };

  // ٦) تجميع الشهور
  const rows = []; let bal = opening;
  if (enough.ok) {
    for (const m of horizon) {
      const r = recv.get(m) || 0, p = pay.get(m) || 0;
      const mn = manual.get(m) || { income: 0, obligations: 0, fixed: 0, lines: [] };
      const collect = K.round2(r * pct / 100);
      const revenue = K.round2(collect + mn.income);
      const obligations = K.round2(p + mn.obligations + fixedM);
      const net = K.round2(revenue - obligations);
      const prev = bal;
      bal = K.round2(bal + net);
      const fixedRow = K.round2(mn.fixed + fixedM);

      T.num(`row.${m}.receivables`, r, {
        tpl: 'مجموع {n} فاتورة عميل مستحقة في {month} من كشوف الحسابات' + (payDays ? ' (تاريخ الاستحقاق + {d} يوم سداد)' : ''),
        tpl_en: 'Sum of {n} client invoices due in {month} from the account statements' + (payDays ? ' (due date + {d} payment days)' : ''),
        vars: { n: recvN.get(m) || 0, month: monthLabel(m), d: payDays }, ref: 'كشوف حساب العملاء · #/aging', kind: 'auto',
      });
      T.num(`row.${m}.receivables_n`, recvN.get(m) || 0, {
        tpl: 'عدد فواتير العملاء المستحقة في {month} (مصدر مبلغ المستحقات فوق)',
        tpl_en: 'Number of client invoices due in {month} (the source of the receivables figure above)',
        vars: { month: monthLabel(m) }, ref: 'كشوف حساب العملاء · #/aging', kind: 'auto',
      });
      T.num(`row.${m}.collect_pct`, pct, {
        tpl: 'نسبة التحصيل المستخدمة = {p}% (من الافتراضات المكتوبة على الشاشة)',
        tpl_en: 'Collection rate used = {p}% (from the assumptions shown on screen)',
        vars: { p: pct }, ref: 'افتراض: نسبة التحصيل', kind: 'assumption',
      });
      T.num(`row.${m}.collect`, collect, {
        tpl: 'نسبة التحصيل {p}% × مستحقات الشهر {recv}',
        tpl_en: 'Collection rate {p}% × this month’s receivables {recv}',
        vars: { p: pct, recv: fmt(r) }, ref: 'افتراض: نسبة التحصيل', kind: 'assumption',
      });
      T.num(`row.${m}.manual_income`, mn.income, {
        tpl: 'مجموع بنود الإيراد اليدوية المستحقة في {month}',
        tpl_en: 'Sum of manual income items falling in {month}',
        vars: { month: monthLabel(m) }, ref: 'بنود الخطة اليدوية', kind: 'manual',
      });
      T.num(`row.${m}.revenue`, revenue, {
        tpl: 'إيراد متوقع = تحصيل مستحقات {collect} + بنود إيراد يدوية {manual}',
        tpl_en: 'Expected revenue = collections {collect} + manual income items {manual}',
        vars: { collect: fmt(collect), manual: fmt(mn.income) }, ref: 'مجموع سطري الإيراد', kind: 'sum',
      });
      T.num(`row.${m}.payables`, p, {
        tpl: 'مجموع {n} مستحق علينا في {month} من كشوف حسابات الموردين والملاك',
        tpl_en: 'Sum of {n} payables due in {month} from supplier and owner statements',
        vars: { n: payN.get(m) || 0, month: monthLabel(m) }, ref: 'كشوف حساب الموردين · #/statement', kind: 'auto',
      });
      T.num(`row.${m}.payables_n`, payN.get(m) || 0, {
        tpl: 'عدد المستحقات علينا في {month} (مصدر مبلغ المستحقات فوق)',
        tpl_en: 'Number of payables due in {month} (the source of the payables figure above)',
        vars: { month: monthLabel(m) }, ref: 'كشوف حساب الموردين', kind: 'auto',
      });
      T.num(`row.${m}.baseline_auto`, fixedAuto, {
        tpl: 'المتوسط المحسوب من المصروفات المعتمدة = {v} (للمقارنة بالافتراض)',
        tpl_en: 'Average computed from approved expenses = {v} (for comparison with the assumption)',
        vars: { v: fmt(fixedAuto) }, ref: 'المصروفات العامة · #/expenses', kind: 'auto',
      });
      T.num(`row.${m}.baseline`, fixedM, fixedSource === 'assumption' ? {
        tpl: 'المصروفات الثابتة الشهرية = {v} (افتراض مكتوب على الشاشة)',
        tpl_en: 'Monthly fixed expenses = {v} (assumption set on screen)',
        vars: { v: fmt(fixedM) }, ref: 'افتراض: المصروفات الثابتة', kind: 'assumption',
      } : {
        tpl: 'المصروفات الثابتة الشهرية = {v} (متوسط {w} شهر من المصروفات المعتمدة)',
        tpl_en: 'Monthly fixed expenses = {v} (average of {w} months of approved expenses)',
        vars: { v: fmt(fixedM), w: bl.months_div || bl.window }, ref: 'المصروفات العامة · #/expenses', kind: 'auto',
      });
      T.num(`row.${m}.manual_obligations`, mn.obligations, {
        tpl: 'مجموع بنود الالتزام اليدوية المستحقة في {month}',
        tpl_en: 'Sum of manual obligation items falling in {month}',
        vars: { month: monthLabel(m) }, ref: 'بنود الخطة اليدوية', kind: 'manual',
      });
      T.num(`row.${m}.manual_fixed`, mn.fixed, {
        tpl: 'مجموع بنود المصروف الثابت اليدوية في {month}',
        tpl_en: 'Sum of manual fixed-expense items in {month}',
        vars: { month: monthLabel(m) }, ref: 'بنود الخطة اليدوية', kind: 'manual',
      });
      T.num(`row.${m}.obligations`, obligations, {
        tpl: 'التزامات = مستحقات علينا {pay} + بنود التزام يدوية {manual} + مصروفات ثابتة {fixed}',
        tpl_en: 'Obligations = payables {pay} + manual obligation items {manual} + fixed expenses {fixed}',
        vars: { pay: fmt(p), manual: fmt(mn.obligations), fixed: fmt(fixedM) }, ref: 'مجموع سطور الالتزام', kind: 'sum',
      });
      T.num(`row.${m}.fixed`, fixedRow, {
        tpl: 'منها مصروفات ثابتة = بنود ثابتة يدوية {mf} + ثابت شهري {fixed}',
        tpl_en: 'Of which fixed = manual fixed items {mf} + monthly fixed {fixed}',
        vars: { mf: fmt(mn.fixed), fixed: fmt(fixedM) }, ref: 'بنود الخطة + افتراض الثابت', kind: 'sum',
      });
      T.num(`row.${m}.net`, net, {
        tpl: 'الصافي = إيراد {rev} − التزامات {obl}',
        tpl_en: 'Net = revenue {rev} − obligations {obl}',
        vars: { rev: fmt(revenue), obl: fmt(obligations) }, ref: 'الفرق بين العمودين', kind: 'computed',
      });
      T.num(`row.${m}.balance`, bal, {
        tpl: 'الرصيد التراكمي = رصيد الشهر اللي قبله {prev} + صافي {net}',
        tpl_en: 'Running balance = previous month balance {prev} + net {net}',
        vars: { prev: fmt(prev), net: fmt(net) }, ref: 'تراكم من الرصيد الافتتاحي', kind: 'computed',
      });

      const income_lines = [];
      if (r) income_lines.push({ key: `row.${m}.collect`, label: `تحصيل مستحقات عملاء (${pct}% من ${fmt(r)})`, amount: collect });
      for (const l of mn.lines) if (l.kind === 'income') income_lines.push({ key: `row.${m}.manual_income`, label: l.label, amount: l.amount });
      const oblig_lines = [];
      if (p) oblig_lines.push({ key: `row.${m}.payables`, label: 'سداد مستحقات موردين', amount: p });
      if (fixedM) oblig_lines.push({ key: `row.${m}.baseline`, label: fixedSource === 'assumption' ? 'مصروفات ثابتة (افتراض)' : `مصروفات متكررة (متوسط ${bl.months_div || bl.window} شهر)`, amount: fixedM });
      for (const l of mn.lines) if (l.kind === 'obligation') oblig_lines.push({ key: `row.${m}.manual_obligations`, label: l.label + (l.bucket === 'fixed' ? ' · ثابت' : ''), amount: l.amount });

      rows.push({
        month: m, label: monthLabel(m),
        receivables: r, receivables_n: recvN.get(m) || 0, collect_pct: pct, collect,
        payables: p, payables_n: payN.get(m) || 0, baseline: fixedM, baseline_auto: fixedAuto, fixed_source: fixedSource,
        manual_income: mn.income, manual_obligations: mn.obligations, manual_fixed: mn.fixed,
        fixed: fixedRow,
        revenue, obligations, net, balance: bal,
        income_lines, obligation_lines: oblig_lines,
      });
    }
  }

  const total = (f) => K.round2(rows.reduce((s, r) => s + f(r), 0));
  const minRow = rows.length ? rows.reduce((a, r) => (r.balance < a.balance ? r : a), rows[0]) : null;
  const totals = {
    revenue: T.num('totals.revenue', total((r) => r.revenue), { tpl: 'مجموع الإيراد المتوقع على {n} شهر', tpl_en: 'Total expected revenue over {n} months', vars: { n: months }, ref: 'مجموع عمود الإيراد', kind: 'sum' }),
    obligations: T.num('totals.obligations', total((r) => r.obligations), { tpl: 'مجموع الالتزامات على {n} شهر', tpl_en: 'Total obligations over {n} months', vars: { n: months }, ref: 'مجموع عمود الالتزامات', kind: 'sum' }),
    net: T.num('totals.net', total((r) => r.net), { tpl: 'صافي الخطة = مجموع صافي الشهور', tpl_en: 'Plan net = sum of monthly net', vars: {}, ref: 'مجموع عمود الصافي', kind: 'sum' }),
    fixed: T.num('totals.fixed', total((r) => r.fixed), { tpl: 'منها مصروفات ثابتة على {n} شهر', tpl_en: 'Of which fixed expenses over {n} months', vars: { n: months }, ref: 'مجموع عمود الثابت', kind: 'sum' }),
    baseline: T.num('totals.baseline', K.round2((fixedM || 0) * (rows.length || 0)), { tpl: 'المصروفات الثابتة الشهرية {v} × {n} شهر', tpl_en: 'Monthly fixed expenses {v} × {n} months', vars: { v: fmt(fixedM), n: rows.length }, ref: 'افتراض الثابت', kind: 'computed' }),
    receivables: T.num('totals.receivables', acc.recv_total, { tpl: 'مجموع مستحقات العملاء من كشوف الحسابات', tpl_en: 'Total client receivables from the statements', vars: {}, ref: 'كشوف حساب العملاء · #/aging', kind: 'auto' }),
    payables: T.num('totals.payables', acc.pay_total, { tpl: 'مجموع المستحقات علينا من كشوف الحسابات', tpl_en: 'Total payables from the statements', vars: {}, ref: 'كشوف حساب الموردين', kind: 'auto' }),
    closing: T.num('totals.closing', rows.length ? rows[rows.length - 1].balance : opening, { tpl: 'رصيد آخر شهر في الخطة = آخر رصيد تراكمي', tpl_en: 'Closing balance = last running balance', vars: {}, ref: 'آخر سطر في الجدول', kind: 'computed' }),
    min_balance: T.num('totals.min_balance', minRow ? minRow.balance : opening, { tpl: 'أقل رصيد في الخطة — في {month}', tpl_en: 'Lowest balance in the plan — in {month}', vars: { month: minRow ? monthLabel(minRow.month) : '—' }, ref: 'أقل قيمة في عمود الرصيد', kind: 'computed' }),
    min_month: minRow ? minRow.month : null,
  };

  // ٧) الافتراضات — مكتوبة على الشاشة بمصدرها
  const setSrc = st.updated_at
    ? { tpl: 'آخر تعديل {at} بواسطة {by}', tpl_en: 'Last changed {at} by {by}', vars: { at: st.updated_at, by: st.updated_by || '—' } }
    : { tpl: 'الافتراضي في النظام — ماتغيّرش من الشاشة', tpl_en: 'System default — not changed from the screen', vars: {} };
  const assumptions = [
    { key: 'collect_pct', value: pct, unit: '%', tpl: 'نسبة التحصيل المتوقعة', tpl_en: 'Expected collection rate',
      note_tpl: 'من كل فاتورة عميل مستحقة، متوقع تحصيل {p}% منها فقط. المتفائل = ١٠٠٪.', note_tpl_en: 'Of every due client invoice, only {p}% is expected to be collected. Optimistic = 100%.',
      src: setSrc, editable: true },
    { key: 'pay_days', value: payDays, unit: 'يوم', tpl: 'أيام السداد', tpl_en: 'Payment days',
      note_tpl: 'بتأخّر تحصيل العميل {d} يوم بعد تاريخ الاستحقاق. المستحقات علينا بتتسدد في تاريخ استحقاقها.', note_tpl_en: 'Delays client collection by {d} days after the due date. Our payables settle on their due date.',
      src: setSrc, editable: true },
    { key: 'fixed_monthly', value: fixedM, unit: BASE, tpl: 'المصروفات الثابتة الشهرية', tpl_en: 'Monthly fixed expenses',
      note_tpl: fixedSource === 'assumption' ? 'رقم مكتوب على الشاشة. المتوسط المحسوب من المعتمد: {auto}.' : 'متوسط آخر {w} شهر من المصروفات المعتمدة. تكتب رقم هنا يبقى هو المستخدم.',
      note_tpl_en: fixedSource === 'assumption' ? 'Figure set on screen. The computed average from approved expenses: {auto}.' : 'Average of the last {w} months of approved expenses. Type a figure here to use it instead.',
      vars: { auto: fmt(fixedAuto), w: bl.months_div || bl.window }, src: fixedSource === 'assumption' ? setSrc : { tpl: 'محسوب من المصروفات المعتمدة', tpl_en: 'Computed from approved expenses', vars: {} }, editable: true },
    { key: 'min_cash', value: minCash, unit: BASE, tpl: 'حد أمان الكاش', tpl_en: 'Cash safety floor',
      note_tpl: 'أي شهر رصيده يقل عن {v} يظهر في تنبيه عجز.', note_tpl_en: 'Any month whose balance falls below {v} is flagged in the cash-shortage alert.',
      src: setSrc, editable: true },
    { key: 'scenario', value: scenario, tpl: 'السيناريو', tpl_en: 'Scenario',
      note_tpl: 'السيناريو بيغيّر نسبة التحصيل بس، ومابيغيّرش أي مصدر تاني.', note_tpl_en: 'The scenario only changes the collection rate; no other source changes.',
      src: setSrc, editable: true },
  ];

  // ٨) تنبيه حد أمان الكاش
  const below = rows.filter((r) => r.balance < minCash).map((r) => ({ month: r.month, label: r.label, balance: r.balance }));
  const alert = { min_cash: minCash, count: below.length, below, first: below[0] || null };

  return {
    today, currency: BASE, months, scenario, collect_pct: pct, pay_days: payDays, min_cash: minCash,
    opening_cash: opening, opening_ok: openingOk,
    rows, totals, assumptions, alert,
    enough, insufficient: enough.ok ? null : { ok: false, reasons: enough.reasons },
    traces: T.map,
    auto: acc, baseline_detail: Object.assign({}, bl, { monthly: fixedAuto, used: fixedM, source: fixedSource }),
    items, settings: st, notes,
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
      pay_days: q.get('pay_days'), fixed_monthly: q.get('fixed_monthly'), min_cash: q.get('min_cash'),
    });
    plan.can = { write: canWrite, delete: canDelete };
    return send(res, 200, plan), true;
  }
  if (method === 'GET' && p[1] === 'items') return send(res, 200, { rows: listItems(D), can: { write: canWrite, delete: canDelete } }), true;

  if (method === 'POST' && p[1] === 'items') {
    if (!canWrite) throw forbid('إدخال بنود الخطة للمحاسب والأدمن فقط');
    const b = await readBody(req);
    try { return send(res, 200, saveItem(D, b, u.username)), true; }
    catch (e) { throw bad(e.message); }
  }
  if (method === 'POST' && p[1] === 'delete') {
    if (!canDelete) throw forbid('حذف بند نهائيًا للأدمن فقط — المحاسب بيوقف البند');
    const b = await readBody(req);
    try { return send(res, 200, deleteItem(D, b && b.id, u.username)), true; }
    catch (e) { throw bad(e.message); }
  }
  if (method === 'POST' && p[1] === 'settings') {
    if (!canWrite) throw forbid('إعدادات الخطة للمحاسب والأدمن فقط');
    const b = await readBody(req); const cur = settingsOf(D);
    const next = Object.assign({}, cur);
    if (b && b.scenario != null) { if (!['realistic', 'optimistic'].includes(b.scenario)) throw bad('السيناريو يجب أن يكون واقعي أو متفائل'); next.scenario = b.scenario; }
    if (b && b.collect_pct != null && b.collect_pct !== '') { const v = +b.collect_pct; if (!(v >= 0 && v <= 100)) throw bad('نسبة التحصيل من 0 لـ100'); next.collect_pct = v; }
    if (b && b.pay_days != null && b.pay_days !== '') { const v = Math.round(+b.pay_days); if (!(v >= 0 && v <= 365)) throw bad('أيام السداد من 0 لـ365 يوم'); next.pay_days = v; }
    if (b && b.fixed_monthly !== undefined) {
      if (b.fixed_monthly === null || b.fixed_monthly === '') next.fixed_monthly = null;
      else { const v = +b.fixed_monthly; if (!(v >= 0)) throw bad('المصروفات الثابتة لازم تكون صفر أو أكبر'); next.fixed_monthly = v; }
    }
    if (b && b.min_cash != null && b.min_cash !== '') { const v = +b.min_cash; if (!(v >= 0)) throw bad('حد أمان الكاش لازم يكون صفر أو أكبر'); next.min_cash = v; }
    if (b && b.baseline != null) next.baseline = !!b.baseline;
    if (b && b.include_test != null) next.include_test = !!b.include_test;
    next.updated_at = new Date().toISOString().slice(0, 19).replace('T', ' ');
    next.updated_by = u.username;
    D.setSetting(SETTINGS_KEY, next); D.audit(u.username, 'cash_plan_settings', 'cash_plan', '', next);
    try { D.bump(); } catch {}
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
  lines.push('التوقعات النقدية — فحص ' + plan.today + ' · العملة ' + plan.currency + ' · السيناريو ' + plan.scenario + ' (' + plan.collect_pct + '%) · أيام السداد ' + plan.pay_days);
  lines.push('الافتراضات: ' + plan.assumptions.map((a) => a.tpl + ' = ' + a.value).join(' · '));
  lines.push('الرصيد الافتتاحي (خزينة): ' + fmt(plan.opening_cash));
  lines.push('');
  if (!plan.enough.ok) {
    lines.push('مفيش بيانات كفاية للتوقع:');
    plan.enough.reasons.forEach((r) => lines.push('• ' + r.tpl));
  } else {
    lines.push(['الشهر', 'إيرادات', 'التزامات', 'منها ثابت', 'الصافي', 'الرصيد'].map((x) => x.padEnd(12)).join(''));
    for (const r of plan.rows) lines.push([r.month, fmt(r.revenue), fmt(r.obligations), fmt(r.fixed), fmt(r.net), fmt(r.balance)].map((x) => String(x).padEnd(12)).join(''));
    lines.push('');
    lines.push('إجمالي: إيرادات ' + fmt(plan.totals.revenue) + ' · التزامات ' + fmt(plan.totals.obligations) + ' · صافي ' + fmt(plan.totals.net) + ' · رصيد آخر الشهر ' + fmt(plan.totals.closing));
  }
  lines.push('مستحقات عملاء خلال الخطة: ' + fmt(plan.auto.recv_total - plan.auto.recv_beyond) + ' (' + plan.auto.recv_parties + ' عميل) · متأخرات ' + fmt(plan.auto.recv_overdue) + ' · بعد الخطة ' + fmt(plan.auto.recv_beyond));
  lines.push('مستحقات موردين خلال الخطة: ' + fmt(plan.auto.pay_total - plan.auto.pay_beyond) + ' (' + plan.auto.pay_parties + ' طرف) · متأخرات ' + fmt(plan.auto.pay_overdue) + ' · بعد الخطة ' + fmt(plan.auto.pay_beyond));
  lines.push('مصروفات متكررة شهريًا: ' + fmt(plan.baseline_detail.monthly) + ' (' + plan.baseline_detail.lines.length + ' بند، قسمة على ' + plan.baseline_detail.months_div + ' شهر) · المستخدم في الخطة ' + fmt(plan.baseline_detail.used) + ' (' + plan.baseline_detail.source + ')');
  plan.notes.forEach((n) => lines.push('• ' + n));

  // فحوص الحساب
  const bad = [];
  for (const r of plan.rows) {
    if (Math.abs((r.revenue - r.obligations) - r.net) > 0.011) bad.push('صافي غلط في ' + r.month);
    if (Math.abs(r.fixed - (r.baseline + r.manual_fixed)) > 0.011) bad.push('عمود المصروفات الثابتة غلط في ' + r.month);
    if (Math.abs(r.revenue - (r.collect + r.manual_income)) > 0.011) bad.push('الإيراد لم تُجمع مصادره في ' + r.month);
    if (Math.abs(r.obligations - (r.payables + r.manual_obligations + r.baseline)) > 0.011) bad.push('الالتزامات لم تُجمع مصادرها في ' + r.month);
  }
  let run = plan.opening_cash;
  for (const r of plan.rows) { run = Math.round((run + r.net) * 100) / 100; if (Math.abs(run - r.balance) > 0.011) bad.push('الرصيد التراكمي مقطوع في ' + r.month); }
  if (Math.abs(plan.totals.net - plan.rows.reduce((s, r) => s + r.net, 0)) > 0.011) bad.push('إجمالي الصافي لا يساوي مجموع الشهور');

  // كل رقم له مصدر: كل حقل رقمي في كل سطر وكل إجمالي لازم يكون له trace بنفس القيمة
  const miss = missingTraces(plan);
  if (miss.length) bad.push('أرقام من غير مصدر: ' + miss.slice(0, 8).join(' · ') + (miss.length > 8 ? ' (+' + (miss.length - 8) + ')' : ''));

  // مقارنة مع شاشة أعمار المديونيات (نفس الأساس: كل العملاء، الجنيه)
  let agingTotal = null, agingCompared = false;
  try { agingTotal = K.round2(K.N(K.aging(null).totals.total)); } catch (e) { lines.push('• تعذر حساب شاشة الأعمار للمقارنة: ' + e.message); }
  if (agingTotal != null) {
    const mine = K.round2(plan.auto.recv_total - plan.auto.recv_beyond);
    const diff = K.round2(mine - agingTotal);
    lines.push('مقارنة شاشة الأعمار: عندي ' + fmt(mine) + ' · الشاشة ' + fmt(agingTotal) + ' · الفرق ' + fmt(diff));
    agingCompared = true;
    if (Math.abs(diff) > 0.05) bad.push('إجمالي مستحقات العملاء غير مطابق لشاشة الأعمار (فرق ' + fmt(diff) + ')');
  }
  lines.push('');
  const good = '✓ الحساب مظبوط: الصافي = إيراد − التزام في كل شهر، وكل شهر = مجموع مصادره، والرصيد التراكمي متسلسل، وكل رقم له مصدر مكتوب' + (agingCompared ? '، وإجمالي مستحقات العملاء مطابق لشاشة أعمار المديونيات' : '') + '.';
  lines.push(bad.length ? '✗ فشل: ' + bad.join(' · ') : good);
  console.log(lines.join('\n'));
  return bad.length ? 1 : 0;
}

// كل حقل رقمي في سطر/إجمالي لازم يكون له trace بنفس القيمة — ده اللي بيمنع أي رقم «محسوب بصمت»
const ROW_NUM_KEYS = ['receivables', 'receivables_n', 'collect_pct', 'collect', 'payables', 'payables_n', 'baseline', 'baseline_auto', 'manual_income', 'manual_obligations', 'manual_fixed', 'fixed', 'revenue', 'obligations', 'net', 'balance'];
const TOTAL_KEYS = ['revenue', 'obligations', 'net', 'fixed', 'baseline', 'receivables', 'payables', 'closing', 'min_balance'];
function missingTraces(plan) {
  const miss = [];
  const t = plan.traces || {};
  const check = (key, label, val) => {
    const x = t[key];
    if (!x) return miss.push(label + ' (مفيش مصدر)');
    if (Math.abs((+x.v || 0) - (+val || 0)) > 0.011) miss.push(label + ' (المصدر ' + x.v + ' ≠ القيمة ' + val + ')');
    if (!x.tpl || !x.tpl_en || !x.ref) miss.push(label + ' (مصدر ناقص: قالب/مرجع)');
  };
  for (const r of plan.rows) for (const k of ROW_NUM_KEYS) check(`row.${r.month}.${k}`, `سطر ${r.month}.${k}`, r[k]);
  for (const k of TOTAL_KEYS) check(`totals.${k}`, `إجمالي ${k}`, plan.totals[k]);
  check('opening_cash', 'الرصيد الافتتاحي', plan.opening_cash);
  return miss;
}

if (require.main === module) {
  if (process.argv.includes('--check')) process.exit(report());
  console.log('الاستخدام: node cashproj.js --check');
}

module.exports = { route, ensure, computePlan, planCached, settingsOf, listItems, saveItem, deleteItem, baseline, expandItems, openLines, report, missingTraces, ROW_NUM_KEYS, TOTAL_KEYS, READ, WRITE, ADMIN, SETTINGS_KEY, DDL, monthLabel, addDaysISO, DEFAULTS };
