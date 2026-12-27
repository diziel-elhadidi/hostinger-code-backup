'use strict';
// شاشة الوقود للإدارة: كل عربيات الشركة، التنبيهات مجمّعة، واعتماد الشحن.
//   المحفظة عند بترو اب، وديزل هي التي تشحن وتعتمد وتتابع. والشحن لا يُحسب في الرصيد إلا بعد اعتماد الإدارة.
const D = require('./db'); const K = require('./compute');
const money = (n) => Math.round((Number(n) || 0) * 100) / 100;
const num = (v) => { const n = Number(String(v == null ? '' : v).replace(/[^\d.\-]/g, '')); return Number.isFinite(n) ? n : NaN; };

function isStaff(u) { return !!u && !['portal', 'driver', 'agent', 'applicant'].includes(String(u.role || '')); }
function ensure() { try { require('./fuel').ensureTables(); } catch (e) {} }

function view() {
  ensure();
  const c = K.computeAll(); const today = c.today || K.todayISO(); const month = today.slice(0, 7);
  const W = require('./fuel').wallet();
  const partyName = (code) => { try { const r = D.db.prepare('SELECT name FROM parties WHERE code=?').get(code); return r ? r.name : code; } catch (e) { return code; } };
  const trucks = (c.R.trucks || []).filter(t => !t.is_archived && !K.TEST_FLAG(t)).map(t => {   // TEST-FILTER: هذه الشاشة تقرأ c.R مباشرة وليس scopedR، وشاحنة تيست ليس لها وقود حقيقي
    const card = D.db.prepare('SELECT * FROM fuel_cards WHERE truck=?').get(t.code) || null;
    const lim = D.db.prepare('SELECT * FROM fuel_limits WHERE truck=?').get(t.code) || null;
    const m0 = D.db.prepare('SELECT COALESCE(SUM(liters),0) AS liters, COUNT(*) AS n, MIN(odometer) AS min_odo, MAX(odometer) AS max_odo FROM fuel_fills WHERE truck=? AND substr(date,1,7)=?').get(t.code, month) || {};
    const m = Object.assign({}, m0, { egp: require('./fuel').walletEgp(t.code, month + '-01', month + '-31') });   // ٢٧/١٢: الفلوس من wallet_movements
    const km = (m.max_odo != null && m.min_odo != null) ? Math.round((m.max_odo - m.min_odo) * 10) / 10 : null;
    const lf = D.db.prepare('SELECT date,liters,total,odometer FROM fuel_fills WHERE truck=? ORDER BY date DESC, id DESC LIMIT 1').get(t.code) || null;
    const na = D.db.prepare("SELECT COUNT(*) c FROM fuel_alerts WHERE truck=? AND state='مفتوح'").get(t.code).c;
    const limA = lim && lim.amount_limit != null ? Number(lim.amount_limit) : null;
    return { code: t.code, plate: t.head_plate || t.code, type: t.type || '', approval: t.approval || '',
      owner: partyName(t.owner1 || t.owner2 || ''), supplier: partyName(t.supplier || ''),
      card: card ? { serial: card.nfc_serial || '', status: card.status || '', tank_l: card.tank_l == null ? null : Number(card.tank_l) } : null,
      limit: limA, month_egp: m.egp == null ? null : money(m.egp), month_liters: money(m.liters), fills: m.n || 0,
      left: (limA == null || m.egp == null) ? null : money(limA - m.egp), over: (limA != null && m.egp != null) ? Math.max(0, money(m.egp - limA)) : 0,
      l_per_100: (km && km > 0) ? Math.round((Number(m.liters) / km * 100) * 10) / 10 : null,
      odometer: lf && lf.odometer != null ? Number(lf.odometer) : null, last_fill: lf ? lf.date : null, alerts: na };
  });
  const alerts = D.db.prepare("SELECT * FROM fuel_alerts WHERE state='مفتوح' ORDER BY id DESC LIMIT 200").all();
  const topups = D.db.prepare('SELECT * FROM fuel_topups ORDER BY id DESC LIMIT 60').all();
  const spent7 = require('./fuel').walletEgp(null, new Date(Date.parse(today) - 7 * 86400000).toISOString().slice(0, 10), today);   // ٢٧/١٢: من الحركات
  return {
    wallet: { balance: money(W.balance), balance_at: W.balance_at || null, total_topup: money(W.total_topup), total_spend: money(W.total_spend), price: Number(W.price) || require('./fuel').priceDefault(), spend_7d: spent7 == null ? null : money(spent7) },
    month, truck_count: trucks.length,
    totals: { month_egp: trucks.some(t => t.month_egp == null) ? null : money(trucks.reduce((a, t) => a + t.month_egp, 0)), month_liters: money(trucks.reduce((a, t) => a + t.month_liters, 0)), alerts: alerts.length, pending_topups: topups.filter(t => t.state === 'بانتظار الاعتماد').length },
    trucks, alerts: alerts.map(a => ({ id: a.id, type: a.type, reason: a.reason || '', truck: a.truck || '', value: a.value, threshold: a.threshold, created_at: a.created_at })),
    topups: topups.map(t => ({ code: t.code, date: t.date, amount: money(t.amount), method: t.method || '', ref: t.transfer_ref || '', state: t.state || 'معتمد', confirmed_by: t.bank_confirmed_by || '', created_by: t.created_by || '', note: t.note || '' }))
  };
}

// ٢٧/١٢: شحن محفظة الوقود بقى له مالك. لو اتحدد مالك ⇒ الفلوس بتروح لمحفظة وقود المالك (٢١١١)
//   والتفويلة بتلاقي رصيد. لو مفيش مالك ⇒ ده شحن بترو اب للشركة (١٢١٠) وبيتطلب ليه رصيد كفاية قبل أي تفويلة.
function addTopup(u, b) {
  ensure();
  const amount = num(b.amount);
  if (!(amount > 0) || amount > 1e7) throw Object.assign(new Error('اكتب مبلغ شحن صحيح'), { status: 400 });
  if (b.bank_confirmed !== true) throw Object.assign(new Error('لا يُسجَّل شحن قبل تأكيد بيانات الحساب البنكي بالهاتف على الرقم الرسمي 01000192313.'), { status: 400 });
  const date = String(b.date || K.todayISO()).slice(0, 10);
  const W = require('./fuel').wallet();
  return D.tx(() => {
    const seq = (D.db.prepare('SELECT COUNT(*) c FROM fuel_topups').get().c || 0) + 1;
    const code = 'FT-' + String(seq).padStart(4, '0');
    const ownerCode = b.owner ? String(b.owner) : null;
    const truckCode = b.truck ? String(b.truck).toUpperCase() : null;
    D.db.prepare('INSERT INTO fuel_topups(code,date,amount,method,transfer_ref,bank_confirmed_by,confirmed_at,note,created_by,created_at,state,owner_code,truck) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(code, date, money(amount), String(b.method || 'تحويل بنكي'), String(b.ref || '').slice(0, 80), u.username, D.now(), String(b.note || '').slice(0, 200), u.username, D.now(), 'معتمد', ownerCode, truckCode);
    if (ownerCode) {
      require('./wallet').postFuelDeposit({ owner_code: ownerCode, truck_code: truckCode, amount_minor: Math.round(amount * 100), code, occurred_at: date, method_code: b.method_code || null, method_ref: b.ref || null, created_by: u.username, approved_by: u.username, memo: 'شحن محفظة وقود المالك ' + ownerCode });
    } else {
      require('./wallet').postFuelTopup({ amount_minor: Math.round(amount * 100), code, occurred_at: date, method_code: b.method_code || null, method_ref: b.ref || null, created_by: u.username, approved_by: u.username, memo: 'شحن محفظة وقود — الإدارة (بترو اب)' });
    }
    D.audit(u.username, 'fuel_topup_add', 'fuel_topups', code, { amount: money(amount), by: 'الإدارة', owner: ownerCode, truck: truckCode });
    return { code, balance: money(require('./fuel').wallet().balance) };
  });
}

function decideTopup(u, code, ok, b) {
  ensure();
  const t = D.db.prepare('SELECT * FROM fuel_topups WHERE code=?').get(String(code).toUpperCase());
  if (!t) throw Object.assign(new Error('الشحن غير موجود'), { status: 404 });
  if ((t.state || 'معتمد') !== 'بانتظار الاعتماد') throw Object.assign(new Error('هذا الشحن تعامل معه من قبل (' + (t.state || 'معتمد') + ')'), { status: 400 });
  const W = require('./fuel').wallet();
  return D.tx(() => {
    if (ok) {
      D.db.prepare("UPDATE fuel_topups SET state='معتمد', confirmed_at=?, bank_confirmed_by=COALESCE(bank_confirmed_by,?), note=? WHERE code=?").run(D.now(), u.username, String((b && b.note) || t.note || '').slice(0, 200), t.code);
      require('./wallet').postFuelTopup({ amount_minor: Math.round(Number(t.amount || 0) * 100), code: t.code, occurred_at: t.date, method_code: t.method_code || null, method_ref: t.transfer_ref || null, created_by: u.username, approved_by: u.username, memo: 'اعتماد شحن محفظة وقود' });
    } else {
      D.db.prepare("UPDATE fuel_topups SET state='مرفوض', note=? WHERE code=?").run(String((b && b.note) || 'مرفوض من الإدارة').slice(0, 200), t.code);
    }
    D.audit(u.username, ok ? 'fuel_topup_approve' : 'fuel_topup_reject', 'fuel_topups', t.code, { amount: t.amount, note: (b && b.note) || '' });
    return { ok: true, code: t.code, state: ok ? 'معتمد' : 'مرفوض', balance: money(require('./fuel').wallet().balance) };
  });
}

function seenAlert(u, id) {
  ensure();
  const a = D.db.prepare('SELECT * FROM fuel_alerts WHERE id=?').get(+id);
  if (!a) throw Object.assign(new Error('التنبيه غير موجود'), { status: 404 });
  D.db.prepare("UPDATE fuel_alerts SET state='اتحل', seen_by=?, seen_at=? WHERE id=?").run(u.username, D.now(), a.id);
  D.audit(u.username, 'fuel_alert_seen', 'fuel_alerts', String(a.id), { type: a.type, truck: a.truck });
  return { ok: true };
}

module.exports = { isStaff, view, addTopup, decideTopup, seenAlert };
