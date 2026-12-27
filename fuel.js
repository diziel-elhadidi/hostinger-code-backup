'use strict';
// وحدة الوقود (بترو اب) — المرحلة الأولى: تسجيل يدوي بالكامل (الرصيد صفر والتكامل مقفول).
//   المحفظة عند بترو اب، والعقل هنا: كل تعبئة تتسجل، تتوزع على الشاحنة والسواق والرحلة، وتتحول مصروف على الشاحنة.
//   نفس الجداول تستقبل بيانات الـAPI بعدين، فمفيش شغل هيتلغي.
const D = require('./db'); const K = require('./compute');
// 2026-12-21 (توجيه main): مفيش رقم سعر مكتوب بإيد. الافتراضي من الإعداد settings.pricing.fuel.price،
// والـ13.5 القديم احتياطي أخير بس لو الإعداد فاضي (سعر ملف بترو اب يناير ٢٠٢٥).
const LEGACY_PRICE_DEFAULT = 13.5;
function priceDefault() {
  try { const c = (D.getSettings() || {}).pricing || {}; const v = Number((c.fuel || {}).price); if (Number.isFinite(v) && v > 0) return v; } catch (e) {}
  return LEGACY_PRICE_DEFAULT;
}

let _ready = false;
function ensureTables() {
  if (_ready) return;
  D.db.prepare(`CREATE TABLE IF NOT EXISTS fuel_wallets (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, balance REAL NOT NULL DEFAULT 0, balance_at TEXT, total_topup REAL NOT NULL DEFAULT 0, total_spend REAL NOT NULL DEFAULT 0, alert_min REAL, price REAL, note TEXT, created_at TEXT, updated_at TEXT)`).run();
  D.db.prepare(`CREATE TABLE IF NOT EXISTS fuel_cards (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL UNIQUE, nfc_serial TEXT, install_code TEXT, status TEXT, tank_l REAL, l_per_100 REAL, created_at TEXT, updated_at TEXT)`).run();
  D.db.prepare(`CREATE TABLE IF NOT EXISTS fuel_limits (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL UNIQUE, period TEXT, amount_limit REAL, liter_limit REAL, per_fill_limit REAL, fills_per_day REAL, work_days TEXT, carry_over INTEGER, created_at TEXT, updated_at TEXT)`).run();
  D.db.prepare(`CREATE TABLE IF NOT EXISTS fuel_fills (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT NOT NULL, truck TEXT NOT NULL, driver TEXT, operation TEXT, station TEXT, station_lat REAL, station_lng REAL, liters REAL NOT NULL, price REAL NOT NULL, total REAL NOT NULL, odometer REAL, off_network INTEGER NOT NULL DEFAULT 0, petro_ref TEXT, source TEXT NOT NULL DEFAULT 'يدوي', match_state TEXT, expense_code TEXT, photo_id INTEGER, note TEXT, created_by TEXT, created_at TEXT)`).run();
  D.db.prepare(`CREATE TABLE IF NOT EXISTS fuel_topups (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT NOT NULL, amount REAL NOT NULL, method TEXT, transfer_ref TEXT, bank_confirmed_by TEXT, confirmed_at TEXT, note TEXT, created_by TEXT, created_at TEXT, state TEXT)`).run();
  D.db.prepare(`CREATE TABLE IF NOT EXISTS fuel_allocations (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT NOT NULL, month TEXT NOT NULL, amount REAL, liters REAL, consumed REAL, created_at TEXT)`).run();
  D.db.prepare(`CREATE TABLE IF NOT EXISTS fuel_statements (id INTEGER PRIMARY KEY AUTOINCREMENT, month TEXT NOT NULL, truck TEXT NOT NULL, driver TEXT, liters REAL, egp REAL, km REAL, l_per_100 REAL, prev_egp REAL, created_at TEXT)`).run();
  D.db.prepare(`CREATE TABLE IF NOT EXISTS fuel_alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, akey TEXT UNIQUE, truck TEXT, type TEXT NOT NULL, reason TEXT, value REAL, threshold REAL, state TEXT NOT NULL DEFAULT 'مفتوح', seen_by TEXT, seen_at TEXT, created_at TEXT)`).run();
  try { D.db.prepare('CREATE INDEX IF NOT EXISTS ix_fuel_fills_truck_date ON fuel_fills(truck, date)').run(); } catch (e) {}
  try { D.db.prepare('CREATE INDEX IF NOT EXISTS ix_fuel_alerts_state ON fuel_alerts(state)').run(); } catch (e) {}
  try { const tc = D.db.prepare("SELECT name FROM pragma_table_info('fuel_topups')").all().map(r => r.name);
    if (!tc.includes('state')) D.db.exec('ALTER TABLE fuel_topups ADD COLUMN state TEXT');
    // ٢٧/١٢: الشحن لازم يعرف لمين — من غيره الفلوس بتروح لحساب الشركة والتفويلة مابتلاقيش رصيد
    if (!tc.includes('owner_code')) D.db.exec('ALTER TABLE fuel_topups ADD COLUMN owner_code TEXT');
    if (!tc.includes('truck')) D.db.exec('ALTER TABLE fuel_topups ADD COLUMN truck TEXT');
  } catch (e) {}
  const w = D.db.prepare('SELECT * FROM fuel_wallets LIMIT 1').get();
  if (!w) D.db.prepare('INSERT INTO fuel_wallets(code,balance,balance_at,total_topup,total_spend,alert_min,price,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run('WALLET', 0, null, 0, 0, null, priceDefault(), 'محفظة بترو اب — المرحلة اليدوية', D.now(), D.now());
  _ready = true;
}
try { setImmediate(() => { try { ensureTables(); } catch (e) {} }); } catch (e) {}

const money = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[\u0660-\u0669]/g, (d) => '\u0660\u0661\u0662\u0663\u0664\u0665\u0666\u0667\u0668\u0669'.indexOf(d)).replace(/,/g, '')); return Number.isFinite(n) ? n : NaN; };
// ٢٧ ديسمبر ٢٠٢٦ (بند ٢٥١٤): الرصيد بقى مجموع حركات من wallet.js — مفيش عمود محفوظ.
// شكل الإرجاع زي ما هو بالحرف عشان الشاشات ما تتغيرش.
const wallet = () => {
  ensureTables();
  const row = D.db.prepare('SELECT price, alert_min FROM fuel_wallets LIMIT 1').get() || {};
  const WL = require('./wallet');
  const s = WL.fuelStats();
  return {
    balance: s.balance_minor / WL.MINOR,
    balance_at: s.balance_at,
    total_topup: s.topup_minor / WL.MINOR,
    total_spend: s.spend_minor / WL.MINOR,
    alert_min: row.alert_min == null ? null : Number(row.alert_min),
    price: Number(row.price) || priceDefault(),
  };
};

// عربيات الطرف: المالك بملكيته، والمورد بمورده (نفس قاعدة بوابة المصروفات)
function myTrucks(c, party, kind) {
  if (!party) return (c.R.trucks || []).filter(t => !t.is_archived);   // 2026-12-21: مسار الموظفين (fueladmin/fills) — كل العربيات، والصلاحية isStaff في السيرفر
  return (c.R.trucks || []).filter(t => kind === 'supplier' ? t.supplier === party.code : require('./linking').ownsTruck(t.code, party.code));
}
function mine(c, party, kind, code) {
  const t = (c.maps.trk || new Map()).get(String(code || '').toUpperCase());
  if (!t) return null;
  if (!party) return t;   // 2026-12-21: الموظف مسموح له بأي عربية (المسار محمي بـisStaff)
  const ok = kind === 'supplier' ? t.supplier === party.code : require('./linking').ownsTruck(t.code, party.code);
  return ok ? t : null;
}

function cardOf(truck) { ensureTables(); return D.db.prepare('SELECT * FROM fuel_cards WHERE truck=?').get(truck) || null; }
function limitOf(truck) { ensureTables(); return D.db.prepare('SELECT * FROM fuel_limits WHERE truck=?').get(truck) || null; }
function lastFill(truck) { ensureTables(); return D.db.prepare('SELECT * FROM fuel_fills WHERE truck=? ORDER BY date DESC, id DESC LIMIT 1').get(truck) || null; }

// ٢٧ ديسمبر ٢٠٢٦ (أمر محمد): كل رقم فلوس في تقارير الوقود من wallet_movements — مفيش SUM(total) على fuel_fills.
// بيرجع null لو المحفظة مش متثبتة (مش صفر) — الرقم الغلط أسوأ من غياب الرقم.
function walletEgp(truck, from, to) {
  try { return require('./wallet').fuelReport({ truck_code: truck || null, from, to }).total; }
  catch (e) { console.error('[fuel] تقرير الوقود من المحفظة مش متاح: ' + ((e && e.message) || e)); return null; }
}

function monthAgg(truck, month) {
  ensureTables();
  const r = D.db.prepare('SELECT COALESCE(SUM(liters),0) AS liters, COUNT(*) AS n, MIN(odometer) AS min_odo, MAX(odometer) AS max_odo FROM fuel_fills WHERE truck=? AND substr(date,1,7)=?').get(truck, month) || {};
  const egp = walletEgp(truck, month + '-01', month + '-31');   // الفلوس من الحركات، مش من fuel_fills.total
  const km = (r.max_odo != null && r.min_odo != null) ? Math.round((r.max_odo - r.min_odo) * 10) / 10 : null;
  const lp100 = (km && km > 0) ? Math.round((r.liters / km * 100) * 10) / 10 : null;
  return { liters: money(r.liters), egp, n: r.n || 0, km, l_per_100: lp100, wallet_down: egp == null };
}

// التنبيهات الستة بأرقامها — تتحدّث مع كل قراءة وتسجيل، ومفيش تكرار (akey فريد)
function refreshAlerts(c, party, kind, withWallet) {
  ensureTables();
  const today = c.today || K.todayISO();
  const month = today.slice(0, 7);
  const since30 = new Date(Date.parse(today) - 30 * 86400000).toISOString().slice(0, 10);
  const since7 = new Date(Date.parse(today) - 7 * 86400000).toISOString().slice(0, 10);
  const add = (akey, truck, type, reason, value, threshold) => {
    try { D.db.prepare('INSERT INTO fuel_alerts(akey,truck,type,reason,value,threshold,state,created_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(akey) DO UPDATE SET reason=excluded.reason, value=excluded.value, threshold=excluded.threshold WHERE fuel_alerts.state=\'مفتوح\'').run(akey, truck, type, reason, value == null ? null : money(value), threshold == null ? null : money(threshold), 'مفتوح', D.now()); } catch (e) {}
  };
  const trucks = myTrucks(c, party, kind);
  const W = wallet();
  const all7 = walletEgp(null, since7, today);   // مصروف ٧ أيام من الحركات
  const dayRate = (Number(all7) || 0) / 7;
  for (const t of trucks) {
    const mon = monthAgg(t.code, month);
    const lm = limitOf(t.code);
    const card = cardOf(t.code);
    const fills = D.db.prepare('SELECT * FROM fuel_fills WHERE truck=? ORDER BY date DESC, id DESC LIMIT 60').all(t.code);
    // ١) رصيد العربية قليل: المتاح من الحد أقل من ٥٠٠ ج أو أقل من استهلاك ٣ أيام
    const lim = lm && lm.amount_limit != null ? Number(lm.amount_limit) : null;
    if (lim != null && lim > 0) {
      const left = mon.egp == null ? null : money(lim - mon.egp);
      const perDay = mon.n && mon.egp != null ? mon.egp / Math.max(1, new Set(fills.filter(f => String(f.date).startsWith(month)).map(f => f.date)).size) : 0;
      if (left != null && (left < 500 || (perDay > 0 && left < perDay * 3))) add('lowbal:' + t.code + ':' + month, t.code, 'رصيد العربية قليل', 'المتاح على ' + t.code + ' ' + left + ' ج من حد ' + lim + ' ج', left, 500);
    }
    // ١ب) تجاوز الحد الشهري — يُسجل مرة لكل شهر برقمه المحدّث
    if (lim != null && lim > 0 && mon.egp != null && mon.egp > lim) add('overlimit:' + t.code + ':' + month, t.code, 'تجاوز الحد الشهري', 'مصروف ' + t.code + ' ' + mon.egp + ' ج والحد ' + lim + ' ج (زيادة ' + money(mon.egp - lim) + ' ج)', mon.egp, lim);
    // ٢) استهلاك غير طبيعي: لتر/١٠٠كم أعلى من متوسط ٣٠ يوم بـ٢٥٪ (٣ تعبئات على الأقل)
    const f30 = fills.filter(f => f.date >= since30);
    if (f30.length >= 3) {
      const odo = f30.map(f => Number(f.odometer)).filter(n => Number.isFinite(n) && n > 0);
      const km30 = odo.length >= 2 ? Math.max(...odo) - Math.min(...odo) : 0;
      const lit30 = f30.reduce((a, f) => a + (Number(f.liters) || 0), 0);
      const avg = km30 > 0 ? lit30 / km30 * 100 : 0;
      if (mon.l_per_100 != null && avg > 0 && mon.l_per_100 > avg * 1.25) add('abnormal:' + t.code + ':' + month, t.code, 'استهلاك غير طبيعي', 'هذا الشهر ' + mon.l_per_100 + ' لتر/١٠٠كم ومتوسط ٣٠ يوم ' + Math.round(avg * 10) / 10, mon.l_per_100, Math.round(avg * 125) / 100);
    }
    // ٣) تعبئة أكبر من التانك (١١٠٪)
    if (card && card.tank_l) for (const f of fills) if (Number(f.liters) > Number(card.tank_l) * 1.1) add('bigtank:' + f.code, t.code, 'تعبئة أكبر من التانك', f.liters + ' لتر والتانك ' + card.tank_l + ' لتر (' + f.date + ')', f.liters, Number(card.tank_l) * 1.1);
    // ٤) تعبئتين في نفس اليوم
    const byDay = new Map(); for (const f of fills) byDay.set(f.date, (byDay.get(f.date) || 0) + 1);
    for (const [d, n] of byDay) if (n > 1) add('twice:' + t.code + ':' + d, t.code, 'تعبئتين في يوم', n + ' تعبئات على ' + t.code + ' في ' + d, n, 1);
    // ٥) تعبئة والعربية ليست على رحلة
    for (const f of fills.slice(0, 20)) if (!f.operation) add('notrip:' + f.code, t.code, 'تعبئة غير مرتبطة برحلة', 'تعبئة ' + f.date + ' على ' + t.code + ' من غير رحلة', f.total, null);
  }
  // ٦) رصيد المحفظة قليل: أقل من استهلاك ٧ أيام
  if (withWallet && dayRate > 0 && Number(W.balance || 0) < dayRate * 7) add('lowwallet:' + today.slice(0, 7), null, 'رصيد المحفظة قليل', 'رصيد المحفظة ' + money(W.balance) + ' ج واستهلاك ٧ أيام ' + money(dayRate * 7) + ' ج', W.balance, dayRate * 7);
  return D.db.prepare("SELECT * FROM fuel_alerts WHERE state='مفتوح' ORDER BY id DESC LIMIT 60").all();
}

function statement(c, party, kind, month) {
  ensureTables();
  const trucks = myTrucks(c, party, kind);
  const prev = (() => { const d = new Date(Date.parse(month + '-01')); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); })();
  return trucks.map(t => {
    const m = monthAgg(t.code, month); const p = monthAgg(t.code, prev);
    return { code: t.code, plate: t.head_plate || t.code, type: t.type || '', liters: m.liters, egp: m.egp, fills: m.n, km: m.km, l_per_100: m.l_per_100, prev_egp: p.egp, diff: (m.egp == null || p.egp == null) ? null : money(m.egp - p.egp) };
  }).sort((a, b) => (b.egp || 0) - (a.egp || 0));
}

// الحمولة التي تقرأها البوابة (تُحسب مع كل home)
function home(c, party, kind, perms) {
  ensureTables();
  const withWallet = !!(perms && perms.fuel_wallet);
  const today = c.today || K.todayISO(); const month = today.slice(0, 7);
  const W = wallet();
  const trucks = myTrucks(c, party, kind).map(t => {
    const card = cardOf(t.code); const lm = limitOf(t.code); const m = monthAgg(t.code, month); const lf = lastFill(t.code);
    const lim = lm && lm.amount_limit != null ? Number(lm.amount_limit) : null;
    const al = D.db.prepare("SELECT type,reason,created_at FROM fuel_alerts WHERE truck=? AND state='مفتوح' ORDER BY id DESC LIMIT 1").get(t.code);
    return { code: t.code, plate: t.head_plate || t.code, type: t.type || '', approval: t.approval || '',
      card: card ? { serial: card.nfc_serial || '', status: card.status || '', install_code: card.install_code || '', tank_l: card.tank_l == null ? null : Number(card.tank_l) } : null,
      limit: lm ? { period: lm.period || 'شهري', amount: lm.amount_limit == null ? null : Number(lm.amount_limit), liters: lm.liter_limit == null ? null : Number(lm.liter_limit), per_fill: lm.per_fill_limit == null ? null : Number(lm.per_fill_limit), fills_per_day: lm.fills_per_day == null ? null : Number(lm.fills_per_day) } : null,
      month: m, left: (lim == null || m.egp == null) ? null : money(lim - m.egp),
      odometer: lf && lf.odometer != null ? Number(lf.odometer) : null, last_fill: lf ? { date: lf.date, liters: lf.liters, total: lf.total, station: lf.station || '', odometer: lf.odometer } : null,
      alert: al ? { type: al.type, reason: al.reason || '' } : null };
  });
  const fills = D.db.prepare('SELECT * FROM fuel_fills ORDER BY date DESC, id DESC LIMIT 40').all().filter(f => trucks.some(t => t.code === f.truck));
  const alerts = refreshAlerts(c, party, kind, withWallet).filter(a => !a.truck || trucks.some(t => t.code === a.truck));
  const out = { price: Number(W.price) || priceDefault(), month, trucks, alerts,
    fills: fills.map(f => ({ code: f.code, date: f.date, truck: f.truck, station: f.station || '', liters: f.liters, price: f.price, total: f.total, odometer: f.odometer, off_network: !!f.off_network, operation: f.operation || null, expense: f.expense_code || null, driver: f.driver || null, note: f.note || '' })),
    statement: statement(c, party, kind, month), can_wallet: withWallet };
  if (withWallet) {
    out.wallet = { balance: money(W.balance), balance_at: W.balance_at || null, total_topup: money(W.total_topup), total_spend: money(W.total_spend), alert_min: W.alert_min == null ? null : money(W.alert_min), price: Number(W.price) || priceDefault() };
    out.topups = D.db.prepare('SELECT * FROM fuel_topups ORDER BY date DESC, id DESC LIMIT 20').all().map(t => ({ code: t.code, date: t.date, amount: t.amount, method: t.method || '', ref: t.transfer_ref || '', confirmed_by: t.bank_confirmed_by || '', note: t.note || '' }));
  }
  return out;
}

// تسجيل تعبئة: بيتحقق من الإجمالي والعداد، ويسجّل مصروف على الشاحنة في نفس الحركة
function addFill(ctx, u, party, kind, c, b) {
  ensureTables();
  const t = mine(c, party, kind, b.truck); if (!t) throw ctx.nf('هذه الشاحنة ليست تابعة لك');
  // ٢٧ ديسمبر ٢٠٢٦ (قرار محمد): مفيش سولار بدون رصيد — والرصيد بيتدفع من محفظة المالك.
  // عربية بلا مالك = مفيش محفظة تتدفع منها ⇒ رسالة مفهومة بدل PARTY_REQUIRED من wallet.
  if (!t.owner1) throw ctx.bad('العربية ' + t.code + ' مش مربوطة بمالك، ومحفظة الوقود بتتفتح للمالك. سجّل مالك العربية الأول وبعدها سجّل التعبئة.');
  if (require('./track').tooMany('fuelfill|' + u.id, 40)) throw ctx.bad('محاولات كثيرة. انتظر دقيقة وحاول مرة أخرى.');
  const date = String(b.date || K.todayISO()).slice(0, 10);
  const liters = num(b.liters); const price = num(b.price);
  const W = wallet(); const pr = Number.isFinite(price) && price > 0 ? price : (Number(W.price) || priceDefault());
  if (!(liters > 0) || liters > 2000) throw ctx.bad('اكتب عدد لتر صحيح (أكبر من صفر)');
  if (!(pr > 0) || pr > 1000) throw ctx.bad('اكتب سعر لتر صحيح');
  const calc = money(liters * pr);
  let total = b.total == null || b.total === '' ? calc : num(b.total);
  if (!Number.isFinite(total) || total <= 0) throw ctx.bad('اكتب إجمالي صحيح');
  if (Math.abs(total - calc) > 1) throw ctx.bad('الإجمالي لازم يساوي اللتر × السعر (' + calc + ' ج.م). الفرق المسموح جنيه واحد.');
  total = calc;
  // العداد لازم يزيد عن آخر قراءة لنفس العربية
  const lf = lastFill(t.code); const odo = b.odometer == null || b.odometer === '' ? null : num(b.odometer);
  if (odo != null) {
    if (!Number.isFinite(odo) || odo <= 0) throw ctx.bad('قراءة العداد غير صحيحة');
    if (lf && lf.odometer != null && odo <= Number(lf.odometer)) throw ctx.bad('قراءة العداد لازم تزيد عن آخر قراءة للعربية (' + lf.odometer + '). راجع القراءة قبل الحفظ.');
  }
  // الرحلة (اختياري): لازم تكون على نفس العربية
  let operation = null;
  if (b.operation) {
    const op = (c.R.operations || []).find(o => String(o.code) === String(b.operation));
    if (!op) throw ctx.bad('الرحلة غير موجودة');
    if (op.truck !== t.code) throw ctx.bad('هذه الرحلة على شاحنة أخرى');
    operation = op.code;
  }
  const station = String(b.station || '').trim().slice(0, 120);
  const offNet = b.off_network === true || b.off_network === 'true' || b.off_network === 1 || b.off_network === '1';
  const driver = b.driver ? String(b.driver).trim().slice(0, 40) : null;
  // مصروف على الشاحنة في نفس الحركة — الوقود مصروف، وبيظهر في «مصروفات الشاحنة» فورًا
  const cap = Number(t.expense_cap) || 0;
  let capNote = null;
  if (cap > 0) {
    const used = D.db.prepare("SELECT COALESCE(SUM(amount),0) AS c FROM expenses WHERE 1=1" + D.noTest('expenses') + " AND truck=? AND status IN ('بانتظار الاعتماد','معتمد') AND substr(date,1,7)=?").get(t.code, date.slice(0, 7));
    const left = money(cap - (Number(used && used.c) || 0));
    if (total > left + 0.005) capNote = 'تجاوز سقف العربية (السقف ' + cap + ' ج، المتبقي ' + left + ' ج)';
  }
  const actor = { role: 'data', username: u.username, name: u.name };
  const det = ('وقود — ' + liters + ' لتر × ' + pr + ' ج' + (station ? ' @ ' + station : '') + (offNet ? ' (بره الشبكة)' : '')).slice(0, 200);
  // مصروف العربية: إن كانت العربية ما زالت قيد المراجعة فلا يُسجل مصروف الوقود (قاعدة الاعتماد)، وتُسجل التعبئة مع تنبيه واضح بدل أن تُفقد
  let prep = null; let deferNote = null;
  try { prep = ctx.prepare('expenses', { date, category: 'وقود', amount: total, details: capNote ? (det + ' • ' + capNote) : det, truck: t.code, method: 'محفظة إلكترونية' }, actor, null, { source: 'تطبيق' }); }
  catch (e) { prep = null; deferNote = String((e && e.message) || 'المصروف غير مسجَّل'); }
  const res = D.tx(() => {
    const exCode = prep ? D.insert('expenses', prep.out, u.username) : null; if (prep && prep.after) prep.after(exCode);
    const seq = (D.db.prepare('SELECT COUNT(*) c FROM fuel_fills').get().c || 0) + 1;
    const code = 'FF-' + String(seq).padStart(4, '0');
    let photoId = null;
    if (b.name && b.data) { const EX = require('./extras'); const f = EX.storeUpload(b.name, b.data, ctx.bad, ['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
      photoId = D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('fuel_fills', code, 'فاتورة تعبئة', f.name, f.mime, f.size, f.stored, 'إيصال تعبئة من البوابة', D.now(), u.username).lastInsertRowid; }
    D.db.prepare('INSERT INTO fuel_fills(code,date,truck,driver,operation,station,liters,price,total,odometer,off_network,source,match_state,expense_code,photo_id,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(code, date, t.code, driver, operation, station, liters, pr, total, odo, offNet ? 1 : 0, 'يدوي', (deferNote ? ('مصروف مؤجل — ' + deferNote).slice(0, 160) : 'مسجّل يدوي'), exCode, photoId, String(b.note || '').slice(0, 200), u.username, D.now());
    // ٢٧ ديسمبر (بند ٢٥١٤): الحركة المالية للتفويلة — جوه نفس الـtransaction.
    require('./wallet').postFuelFill({
      truck_code: t.code, owner_code: t.owner1 || null,
      amount_minor: Math.round(total * 100), code, occurred_at: date,
      created_by: u.username, memo: 'تعبئة ' + liters + ' لتر — ' + station,
    });
    D.audit(u.username, 'fuel_fill_add', 'fuel_fills', code, { truck: t.code, liters, total, expense: exCode, off_network: offNet, deferred: deferNote || null });
    if (!exCode) { try { D.db.prepare('INSERT OR IGNORE INTO fuel_alerts(akey,truck,type,reason,value,threshold,state,created_at) VALUES(?,?,?,?,?,?,?,?)').run('defer:' + code, t.code, 'مصروف وقود مؤجل', 'تعبئة ' + date + ' على ' + t.code + ' اتسجلت بس مصروفها ما اتسجلش: ' + deferNote, total, null, 'مفتوح', D.now()); } catch (e2) {} }
    return { code, expense: exCode, total };
  });
  D.bump();
  refreshAlerts(c, party, kind, !!(ctx.perms && ctx.perms.fuel_wallet));
  return res;
}

function addTopup(ctx, u, party, kind, c, b) {
  ensureTables();
  if (!(ctx.perms && ctx.perms.fuel_wallet)) throw ctx.forbid('تسجيل شحن المحفظة محتاج صلاحية محفظة الوقود.');
  if (b.bank_confirmed !== true) throw ctx.bad('لا يُسجَّل شحن قبل تأكيد بيانات الحساب البنكي بالهاتف. علّم على التأكيد أولًا — والتواصل بواتساب من صفحة التواصل.');
  const amount = num(b.amount);
  if (!(amount > 0) || amount > 1e7) throw ctx.bad('اكتب مبلغ شحن صحيح');
  const date = String(b.date || K.todayISO()).slice(0, 10);
  const W = wallet();
  const res = D.tx(() => {
    const seq = (D.db.prepare('SELECT COUNT(*) c FROM fuel_topups').get().c || 0) + 1;
    const code = 'FT-' + String(seq).padStart(4, '0');
    //     الشحن من البوابة يدخل «بانتظار اعتماد الإدارة» — الرصيد يُحسب فقط بعد الاعتماد
    const ownerCode = (party && party.code) ? String(party.code) : (b.owner ? String(b.owner) : null);
    const truckCode = b.truck ? String(b.truck).toUpperCase() : null;
    D.db.prepare('INSERT INTO fuel_topups(code,date,amount,method,method_code,transfer_ref,bank_confirmed_by,confirmed_at,note,created_by,created_at,state,owner_code,truck) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(code, date, money(amount), String(b.method || 'تحويل بنكي'), (String(b.method_code || '') || null), String(b.ref || '').slice(0, 80), u.username, D.now(), String(b.note || '').slice(0, 200), u.username, D.now(), 'بانتظار الاعتماد', ownerCode, truckCode);
    D.audit(u.username, 'fuel_topup_request', 'fuel_topups', code, { amount: money(amount), method: b.method || '', owner: ownerCode, truck: truckCode });
    return { code, pending: true, balance: money(W.balance) };
  });
  D.bump(); return res;
}

// اعتماد شحن مطلوب من البوابة: ده اللي بيحوّل «بانتظار الاعتماد» لفلوس فعلية.
//   من غيره طلب المالك بيفضل معلّق للأبد، والإدارة بتعمل صف تاني بدل ما تعتمد الطلب.
function approveTopup(ctx, u, c, b) {
  ensureTables();
  if (!(ctx.perms && ctx.perms.fuel_wallet)) throw ctx.forbid('اعتماد الشحن محتاج صلاحية محفظة الوقود.');
  const code = String(b.code || '').trim().toUpperCase();
  const row = D.db.prepare('SELECT * FROM fuel_topups WHERE code=?').get(code);
  if (!row) throw ctx.nf('طلب الشحن غير موجود');
  if (row.state === 'معتمد') throw ctx.bad('الطلب معتمد بالفعل');
  const ownerCode = row.owner_code || (b.owner ? String(b.owner) : null);
  const res = D.tx(() => {
    const amountMinor = Math.round((Number(row.amount) || 0) * 100);
    if (!(amountMinor > 0)) throw ctx.bad('مبلغ الطلب غير صحيح');
    if (ownerCode) {
      require('./wallet').postFuelDeposit({ owner_code: ownerCode, truck_code: row.truck || null, amount_minor: amountMinor, code: row.code, occurred_at: row.date, method_code: row.method_code || null, method_ref: row.transfer_ref || null, created_by: row.created_by, approved_by: u.username, memo: 'اعتماد شحن محفظة وقود — ' + ownerCode });
    } else {
      require('./wallet').postFuelTopup({ amount_minor: amountMinor, code: row.code, occurred_at: row.date, method_code: row.method_code || null, created_by: row.created_by, approved_by: u.username, memo: 'اعتماد شحن بترو اب — الإدارة' });
    }
    D.db.prepare("UPDATE fuel_topups SET state='معتمد' WHERE code=?").run(row.code);
    D.audit(u.username, 'fuel_topup_approve', 'fuel_topups', row.code, { amount: row.amount, owner: ownerCode });
    return { code: row.code, approved: true, owner: ownerCode, balance: money(wallet().balance) };
  });
  D.bump(); return res;
}

function setCard(ctx, u, party, kind, c, b) {
  ensureTables();
  const t = mine(c, party, kind, b.truck); if (!t) throw ctx.nf('هذه الشاحنة ليست تابعة لك');
  const serial = String(b.serial || '').trim().slice(0, 40);
  const status = String(b.status || '').trim() || 'مطلوبة';
  const tank = b.tank_l == null || b.tank_l === '' ? null : num(b.tank_l);
  if (tank != null && (!(tank > 0) || tank > 2000)) throw ctx.bad('اكتب سعة تانك صحيحة باللتر');
  const old = cardOf(t.code);
  D.tx(() => {
    if (old) D.db.prepare('UPDATE fuel_cards SET nfc_serial=?,install_code=?,status=?,tank_l=?,updated_at=? WHERE truck=?').run(serial || old.nfc_serial, String(b.install_code || old.install_code || '').slice(0, 40), status, tank == null ? old.tank_l : tank, D.now(), t.code);
    else D.db.prepare('INSERT INTO fuel_cards(truck,nfc_serial,install_code,status,tank_l,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(t.code, serial, String(b.install_code || '').slice(0, 40), status, tank, D.now(), D.now());
    D.audit(u.username, 'fuel_card_set', 'fuel_cards', t.code, { serial, status, tank });
  });
  D.bump(); return { ok: true, truck: t.code };
}

function setLimit(ctx, u, party, kind, c, b) {
  ensureTables();
  const t = mine(c, party, kind, b.truck); if (!t) throw ctx.nf('هذه الشاحنة ليست تابعة لك');
  const amt = b.amount == null || b.amount === '' ? null : num(b.amount);
  if (amt != null && (!(amt >= 0) || amt > 1e7)) throw ctx.bad('اكتب حد شهري صحيح بالجنيه');
  const per = String(b.period || 'شهري');
  const perFill = b.per_fill == null || b.per_fill === '' ? null : num(b.per_fill);
  const fpd = b.fills_per_day == null || b.fills_per_day === '' ? null : num(b.fills_per_day);
  const old = limitOf(t.code);
  D.tx(() => {
    if (old) D.db.prepare('UPDATE fuel_limits SET period=?,amount_limit=?,per_fill_limit=?,fills_per_day=?,updated_at=? WHERE truck=?').run(per, amt, perFill, fpd, D.now(), t.code);
    else D.db.prepare('INSERT INTO fuel_limits(truck,period,amount_limit,per_fill_limit,fills_per_day,created_at,updated_at) VALUES(?,?,?,?,?,?,?)').run(t.code, per, amt, perFill, fpd, D.now(), D.now());
    D.audit(u.username, 'fuel_limit_set', 'fuel_limits', t.code, { amount: amt, period: per });
  });
  D.bump(); return { ok: true, truck: t.code, amount: amt };
}

function seenAlert(ctx, u, id) {
  ensureTables();
  const a = D.db.prepare('SELECT * FROM fuel_alerts WHERE id=?').get(+id); if (!a) throw ctx.nf('التنبيه غير موجود');
  D.db.prepare("UPDATE fuel_alerts SET state='اتحل', seen_by=?, seen_at=? WHERE id=?").run(u.username, D.now(), a.id);
  D.bump(); return { ok: true };
}

module.exports = { wallet, walletEgp, ensureTables, home, statement, addFill, addTopup, approveTopup, setCard, setLimit, seenAlert, refreshAlerts, myTrucks, priceDefault };
