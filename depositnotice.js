'use strict';
// depositnotice.js — إشعار العميل بمبلغ الديبوزيت (بند UJ-DEP-31)
// 2026-12-22: قرار محمد (زي payremindtick.js) — **توليد بس، مفيش إرسال آلي**. الدورة بتسجّل
// الإشعار كمسودة (users=0) وبس؛ الإرسال بيحصل بفعل بشري من POST /api/deposit-notice/send.
// وكان عيب تاني: start() عمرها ما اشتغلت قبل أول فتح للشاشة (الموديول كان بيتحمّل كسول جوه
// الراوت) — بقى فيه سطر في startBackground في server.js. الإشعار مالوش أي أثر مالي.
// مبلغ العربون مش محسوب هنا: بياخده من جدول السداد الموجود (paysched.js) — نفس النسب اللي في الإعدادات
// (pay_sched_deposit / pay_sched_after_load / pay_sched_before_unload). الإشعار مالوش أي أثر مالي:
// بيعرّف العميل بالمبلغ المستحق وبس، والتحصيل بيمشي على مساراته القائمة.
const D = require('./db');
const PS = require('./paysched');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const PAGE = 200;   // حد تقني لعدد الطلبات في الدورة الواحدة (مش قاعدة عمل)

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS deposit_notices(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    offer TEXT NOT NULL, client TEXT, amount REAL NOT NULL, total REAL, pct REAL,
    at TEXT NOT NULL, by TEXT, users INTEGER NOT NULL DEFAULT 0, note TEXT,
    UNIQUE(offer, amount))`);
  D.db.exec('CREATE INDEX IF NOT EXISTS deposit_notices_offer ON deposit_notices(offer)');
  return true;
}
function offerOf(code) {
  try { return D.db.prepare('SELECT code, client, price, tons, trucks_needed, unit_price, unit, calc, qty_plan, currency, status, pay_terms, advance_pct, sales_quote, created_at FROM offers   /* ٢٦ ديسمبر: unit/calc لازمين — paysched.base بقى على pricelayer.normalizePrice اللي محتاج أساس الوحدة */ WHERE 1=1' + D.noTest('offers') + ' AND code=?').get(String(code || '')) || null; } catch (e) { return null; }
}
// المبلغ: جدول السداد الرسمي. لو الطلب «مقدم advance» بنسبة من العميل، النسبة دي هي المقدم بدل نسبة الجدول.
function depositOf(code) {
  const f = offerOf(code);
  if (!f) return { ok: false, code: 'NOT_FOUND', reason: 'الطلب غير موجود' };
  const sch = PS.schedule(f);
  if (!sch) return { ok: false, code: 'NO_BASE', reason: 'الطلب مفيهوش سعر/حمولة كافية لحساب العربون' };
  const adv = +f.advance_pct;
  if (String(f.pay_terms || '') === 'advance' && adv > 0 && adv < 100) {
    const amount = r2(sch.total * adv / 100);
    return { ok: true, offer: f.code, client: f.client || null, currency: f.currency || 'EGP', total: sch.total, pct: adv, amount, source: 'offer_advance', schedule: sch.parts };
  }
  const dep = (sch.parts || []).find((p) => p.key === 'deposit');
  if (!dep || !(dep.amount > 0)) return { ok: false, code: 'NO_DEPOSIT', reason: 'جدول السداد مفيهوش عربون' };
  return { ok: true, offer: f.code, client: f.client || null, currency: f.currency || 'EGP', total: sch.total, pct: dep.pct, amount: r2(dep.amount), source: 'schedule', schedule: sch.parts };
}
function clientUsers(client) {
  if (!client) return [];
  try { return D.db.prepare("SELECT id FROM users WHERE role='portal' AND active=1 AND party=?").all(String(client)).map((r) => r.id); } catch (e) { return []; }
}
// التوليد: بيسجّل الإشعار كمسودة من غير أي إرسال — ده اللي الدورة بتستخدمه
function generate(code, u, note) {
  ensure();
  // ٢٨ ديسمبر ٢٠٢٦: بوابة تصنيف الطرف **قبل** أي حساب — unknown ⇒ ممنوع ديبوزيت (نفس بوابة الفاتورة).
  //   بتتنفذ قبل depositOf عشان الرفض ييجي بكود التصنيف مش بسبب حساب ناقص.
  try {
    const _c = String(code || '');
    let _client = (() => { try { const r = D.db.prepare('SELECT client FROM offers WHERE code=?').get(_c); return r && r.client; } catch (e) { return null; } })();
    if (!_client) { try { const o = D.db.prepare('SELECT client FROM operations WHERE code=?').get(_c); _client = o && o.client; } catch (e) {} }
    if (!_client) { try { const o = D.db.prepare('SELECT client FROM operations WHERE offer=?').get(_c); _client = o && o.client; } catch (e) {} }
    if (_client) require('./invoices').assertMoneyAllowed(_client);
  } catch (e) { if (e && e.code) throw e; }
  const d = depositOf(code);
  if (!d.ok) { const e = new Error(d.reason); e.status = 400; throw e; }
  try { require('./invoices').assertMoneyAllowed(d.client); } catch (e) { if (e && e.code) throw e; }
  const ids = clientUsers(d.client);
  if (!ids.length) return { ok: false, code: 'NO_CLIENT_ACCOUNT', offer: d.offer, amount: d.amount,
    reason: 'مفيش حساب بوابة نشط للعميل ' + (d.client || '—') + ' — الإشعار محتاج حساب عميل مربوط بالطرف' };
  const ex = D.db.prepare('SELECT * FROM deposit_notices WHERE offer=? AND amount=?').get(d.offer, d.amount);
  if (ex) return { ok: true, offer: d.offer, amount: d.amount, already: true, at: ex.at, users: Number(ex.users || 0) };
  D.db.prepare('INSERT OR IGNORE INTO deposit_notices(offer,client,amount,total,pct,at,by,users,note) VALUES(?,?,?,?,?,?,?,0,?)')
    .run(d.offer, d.client, d.amount, d.total, d.pct, D.now(), (u && u.username) || 'system',
      String(note || '').slice(0, 300) || 'تلقائي — توليد بس، مفيش إرسال آلي');
  try { D.audit((u && u.username) || 'system', 'deposit_notice_generate', 'offers', d.offer, { amount: d.amount, pct: d.pct }); } catch (e) { }
  D.bump();
  return { ok: true, offer: d.offer, amount: d.amount, currency: d.currency, pct: d.pct, total: d.total, generated: true, users: 0 };
}

// الإرسال: بفعل بشري (زرار). لو فيه مسودة متولّدة، بيرسلها ويحدّثها بدل ما يعمل صف تاني.
function notifyFor(code, u, note) {
  ensure();
  const d = depositOf(code);
  if (!d.ok) { const e = new Error(d.reason); e.status = 400; throw e; }
  const ids = clientUsers(d.client);
  if (!ids.length) return { ok: false, code: 'NO_CLIENT_ACCOUNT', offer: d.offer, amount: d.amount,
    reason: 'مفيش حساب بوابة نشط للعميل ' + (d.client || '—') + ' — الإشعار محتاج حساب عميل مربوط بالطرف' };
  const ex = D.db.prepare('SELECT * FROM deposit_notices WHERE offer=? AND amount=?').get(d.offer, d.amount);
  if (ex && Number(ex.users || 0) > 0) return { ok: true, offer: d.offer, amount: d.amount, already: true, at: ex.at, users: ex.users };
  let sent = 0;
  try {
    const NT = require('./notify');
    sent = NT.notify(ids, {
      title: 'عربون حجز مستحق', title_en: 'Booking deposit due',
      body: 'الطلب ' + d.offer + ': العربون ' + d.amount + ' ' + (d.currency || 'EGP') + ' (' + d.pct + '% من ' + d.total + ').',
      body_en: 'Order ' + d.offer + ': deposit ' + d.amount + ' ' + (d.currency || 'EGP') + ' (' + d.pct + '% of ' + d.total + ').',
      url: '/client/#/offers/' + encodeURIComponent(d.offer), tag: 'deposit-' + d.offer + '-' + (d.id || D.now().slice(0, 10)),
      kind: 'deposit', type: 'deposit', ref_type: 'order', ref_code: d.offer,
    }) || 0;
  } catch (e) { sent = 0; }
  if (ex) {
    D.db.prepare('UPDATE deposit_notices SET users=?, at=?, by=?, note=? WHERE id=?')
      .run(sent, D.now(), (u && u.username) || 'system', String(note || '').slice(0, 300) || ex.note || null, ex.id);
  } else {
    D.db.prepare('INSERT OR IGNORE INTO deposit_notices(offer,client,amount,total,pct,at,by,users,note) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(d.offer, d.client, d.amount, d.total, d.pct, D.now(), (u && u.username) || 'system', sent, String(note || '').slice(0, 300) || null);
  }
  try { D.audit((u && u.username) || 'system', 'deposit_notice', 'offers', d.offer, { amount: d.amount, pct: d.pct, users: sent }); } catch (e) { }
  D.bump();
  return { ok: true, offer: d.offer, amount: d.amount, currency: d.currency, pct: d.pct, total: d.total, users: sent };
}
// الدورة الدورية: بتلقط الطلبات المؤكدة اللي لسه ما اتبعتش عنها إشعار
function sweep() {
  ensure();
  const skip = ['ملغي', 'ملغاة', 'مرفوض', 'قيد التسعير', 'جديد'];
  let offers = [];
  try {
    offers = D.db.prepare("SELECT code FROM offers WHERE 1=1" + D.noTest('offers') + " AND COALESCE(price,0) > 0 AND COALESCE(status,'') NOT IN (" + skip.map(() => '?').join(',') + ") AND CAST(COALESCE(is_test,0) AS REAL)=0 ORDER BY id DESC LIMIT ?").all(...skip, PAGE);
  } catch (e) { offers = []; }
  // مفيش إرسال هنا: الدورة بتولّد المسودات بس (قرار محمد). اللي بيبعت هو POST .../send.
  let generated = 0, skipped = 0, noAccount = 0;
  for (const f of offers) {
    const d = depositOf(f.code);
    if (!d.ok) { skipped++; continue; }
    const ex = D.db.prepare('SELECT id FROM deposit_notices WHERE offer=? AND amount=?').get(d.offer, d.amount);
    if (ex) { skipped++; continue; }
    const r = generate(f.code, null, 'تلقائي — دورة الديبوزيت (توليد بس)');
    if (r.ok && !r.already) generated++; else if (r.code === 'NO_CLIENT_ACCOUNT') noAccount++;
  }
  return { ok: true, scanned: offers.length, generated, sent: 0, skipped, no_client_account: noAccount };
}
function listNotices(limit) {
  ensure();
  try {
    return D.db.prepare('SELECT * FROM deposit_notices ORDER BY id DESC LIMIT ?').all(+limit > 0 ? +limit : 200)
      .map((r) => Object.assign({}, r, { sent: Number(r.users || 0) > 0 }));   // users=0 = مسودة متولّدة لسه مااتبعتتش
  } catch (e) { return []; }
}

let timer = null;
function start() {
  if (timer) return;
  const run = () => { try { sweep(); } catch (e) { try { console.error('deposit notice sweep:', e.message); } catch (x) { } } };
  const first = setTimeout(run, 45000); if (first.unref) first.unref();
  timer = setInterval(run, 30 * 60 * 1000); if (timer.unref) timer.unref();
}

const canRead = (u) => !!u && ['admin', 'executive', 'operations', 'accountant', 'fin_mgr', 'sales'].includes(String(u.role));
const canWrite = (u) => !!u && (['admin', 'executive', 'operations', 'sales'].includes(String(u.role)) || (() => { try { return require('./itperms').isOwner(u) === true; } catch (e) { return false; } })());

async function route(ctx) {
  // DEPOSITNOTICE-REQ (٣١ ديسمبر ٢٠٢٦): `req` كان مستخدم تحت (`readBody(req)`) ومش في الـdestructuring
  // ⇒ ReferenceError على POST /deposit-notice/send ⇒ ٥٠٠ على إرسال إشعار العربون.
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'deposit-notice') return false;
  if (method === 'GET') {
    if (!canRead(u)) throw forbid('إشعارات الديبوزيت للعمليات والمبيعات والمالية');
    if (p[1] === 'of') { const d = depositOf(p[2]); if (!d.ok) throw nf(d.reason); return send(res, 200, d), true; }
    return send(res, 200, { rows: listNotices(), can_write: canWrite(u) }), true;
  }
  if (method !== 'POST') throw nf();
  if (!canWrite(u)) throw forbid('إرسال إشعار الديبوزيت للعمليات والمبيعات');
  const b = (await readBody(req)) || {};
  if (p[1] === 'send') return send(res, 200, notifyFor(b.offer, u, b.note)), true;
  if (p[1] === 'sweep') return send(res, 200, sweep()), true;
  throw nf();
}

ensure();
start();
module.exports = { ensure, depositOf, notifyFor, generate, sweep, listNotices, clientUsers, start, route, canRead, canWrite };
