'use strict';
// ============================================================================
// partnerreturn.js — عائد الإحالة (٣١ ديسمبر ٢٠٢٦)
//
// قرار محمد (عبر main، ٣:٤٩): اللي بيجيب عميل بياخد **٥٪ من صافي ديزل** على **كل نقلة منفذة
// للعميل اللي جابه** — مش أول نقلة، ومش على أي نقلة تانية. النسبة مفتاح إعدادات
// (referral_pct، افتراضي ٥) بتتعدل من غير كود.
//
// الربط: المُحيل (users.referrer_user على حساب العميل) ← العميل. كل نقلة مقفولة للعميل ده
// بتولّد حركة محفظة نوعها «عائد إحالة» بمرجع كود النقلة.
//
// الوراثة: مستفيد بالاسم على الطرف لو موجود، وإلا الورثة الشرعيون — والقاعدة إن المجموعة
// اللي بتاخد العائد واحدة بس: المستفيد بالاسم بيحل محل الورثة، ومابيتجمعوش.
//
// النوع «عائد إحالة» **مقفول على الكود**: مش في قايمة أنواع الحركة اليدوية في الشاشة.
// ============================================================================
const D = require('./db');
const W = require('./wallet');

const TYPE = 'عائد إحالة';
const PCT_KEY = 'referral_pct';
// ٣١ ديسمبر ٢٠٢٦ (قاعدة محمد): البذرة في meta.DEFAULT_SETTINGS.referral_pct، والإعداد الناقص = رفض صريح
//   بدل صفر صامت (كان بيرجّع ٠ ويحسب مكافأة صفر من غير ما حد يعرف).
const DEFAULT_PCT = (() => { try { const d = require('./meta').DEFAULT_SETTINGS || {}; return +d.referral_pct; } catch (e) { return NaN; } })();
const KINDS = ['named', 'heir'];
const PARTY_WALLET = { 'عميل': 'client', 'عميل مباشر': 'client', 'مورد': 'supplier', 'مالك فرد': 'owner', 'مالك': 'owner', 'وكيل': 'agent', 'سائق': 'driver' };
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
// PCT-ONE-UNIT: النسبة بتتخزن رقم مئوي (٥ = ٥٪) والتحويل للكسر من pct.js وحده.
const P = require('./pct');
const bad = (m, code) => { const e = new Error(m); e.status = 400; if (code) e.code = code; return e; };
const ar2en = (v) => String(v == null ? '' : v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();

function ensure() {
  try { W.ensure(); } catch (e) { /* الجداول بتتعمل في wallet */ }
  D.db.exec(`CREATE TABLE IF NOT EXISTS referral_beneficiaries(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    referrer_user INTEGER NOT NULL,
    kind TEXT NOT NULL DEFAULT 'named',
    name TEXT NOT NULL,
    relation TEXT,
    share_pct REAL NOT NULL DEFAULT 100,
    phone TEXT,
    nid TEXT,
    wallet_owner_type TEXT,
    wallet_owner_code TEXT,
    status TEXT NOT NULL DEFAULT 'نشط',
    note TEXT,
    created_at TEXT NOT NULL,
    created_by TEXT
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS referral_beneficiaries_ref ON referral_beneficiaries(referrer_user, kind, status)');
  // منع التكرار: حركة واحدة لكل (نقلة + مستفيد). الـUNIQUE على idem_key الموجود في wallet_entries
  // هو اللي بيمنعها، والفهرس ده بيخلي القراءة السريعة للحالة واضحة كمان.
  D.db.exec("CREATE INDEX IF NOT EXISTS wallet_entries_referral ON wallet_entries(ref_type, ref_code) WHERE ref_type='عائد إحالة'");
  return true;
}

// النسبة: من الإعدادات، والافتراضي ٥. صفر = الباب مقفول (مفيش حركة).
function cfg() {
  let S = {};
  try { S = D.getSettings() || {}; } catch (e) { S = {}; }
  const raw = ar2en(S[PCT_KEY]);
  if (raw == null || raw === '') {
    const e = new Error('نسبة المكافأة (referral_pct) مش مسجّلة — سجّلها في الإعدادات الأول');
    e.code = 'REFERRAL_PCT_NOT_SET'; throw e;
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || n > 100) {
    const e = new Error('نسبة المكافأة غير صالحة (' + raw + ') — من صفر لـ١٠٠');
    e.code = 'REFERRAL_PCT_INVALID'; throw e;
  }
  const pct = Math.min(n, 100);
  return { pct: r2(pct), key: PCT_KEY, default_pct: DEFAULT_PCT, configured: pct > 0, raw: raw === '' ? null : raw };
}

// ---- المستفيدون: بالاسم وإلا الورثة ----
function beneficiaries(referrerUser) {
  ensure();
  const uid = Number(referrerUser) || 0;
  if (!uid) return { referrer_user: null, source: 'none', rows: [], share_total: 0 };
  const all = D.db.prepare("SELECT * FROM referral_beneficiaries WHERE referrer_user=? AND status='نشط' ORDER BY id").all(uid);
  const named = all.filter((r) => String(r.kind) === 'named');
  const heirs = all.filter((r) => String(r.kind) === 'heir');
  const rows = named.length ? named : heirs;
  const total = rows.reduce((s, r) => s + (Number(r.share_pct) || 0), 0);
  return { referrer_user: uid, source: named.length ? 'named' : (heirs.length ? 'heirs' : 'none'), rows, share_total: r2(total) };
}

function setBeneficiary(referrerUser, b) {
  ensure();
  const uid = Number(referrerUser) || 0;
  if (!uid) throw bad('حساب المُحيل مطلوب');
  const x = b || {};
  const kind = KINDS.includes(String(x.kind || '')) ? String(x.kind) : 'named';
  const name = String(x.name || '').trim();
  if (!name) throw bad('اسم المستفيد مطلوب');
  const share = x.share_pct == null || x.share_pct === '' ? 100 : Number(ar2en(x.share_pct));
  if (!(share > 0) || share > 100) throw bad('نسبة المستفيد لازم أكبر من صفر ولا تزيد عن ١٠٠');
  // مستفيد بالاسم واحد بس: الجديد بيحل محل القديم (القديم بيتوقف مش بيتحذف — الأثر بيفضل)
  if (kind === 'named') D.db.prepare("UPDATE referral_beneficiaries SET status='موقوف' WHERE referrer_user=? AND kind='named' AND status='نشط'").run(uid);
  const id = Number(D.db.prepare('INSERT INTO referral_beneficiaries(referrer_user,kind,name,relation,share_pct,phone,nid,wallet_owner_type,wallet_owner_code,status,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(uid, kind, name.slice(0, 120), x.relation ? String(x.relation).slice(0, 60) : null, r2(share),
      x.phone ? String(x.phone).slice(0, 30) : null, x.nid ? String(x.nid).slice(0, 30) : null,
      x.wallet_owner_type ? String(x.wallet_owner_type) : null, x.wallet_owner_code ? String(x.wallet_owner_code) : null,
      'نشط', x.note ? String(x.note).slice(0, 300) : null, D.now(), x.by || null).lastInsertRowid);
  try { D.audit(x.by || 'system', 'referral_beneficiary', 'referral_beneficiaries', String(id), { referrer_user: uid, kind, share: r2(share) }); } catch (e) { }
  return D.db.prepare('SELECT * FROM referral_beneficiaries WHERE id=?').get(id);
}

function stopBeneficiary(id, by, reason) {
  ensure();
  const why = String(reason || '').trim();
  if (why.length < 3) throw bad('اكتب سبب إيقاف المستفيد');
  D.db.prepare("UPDATE referral_beneficiaries SET status='موقوف', note=COALESCE(note,?) WHERE id=?").run(why.slice(0, 300), Number(id));
  try { D.audit(by || 'system', 'referral_beneficiary_stop', 'referral_beneficiaries', String(id), { reason: why.slice(0, 300) }); } catch (e) { }
  return D.db.prepare('SELECT * FROM referral_beneficiaries WHERE id=?').get(Number(id));
}

// ---- أساس الحساب: صافي ديزل من توزيع النقلة (قراءة من tripsplit — مفيش حساب فلوس هنا) ----
function splitOf(tripCode) {
  const TS = require('./tripsplit');
  const op = TS.computedOp(tripCode);
  if (!op) throw bad('النقلة مش موجودة أو مش محسوبة: ' + tripCode, 'NO_TRIP');
  const sp = TS.splitOf(op);
  if (!sp || sp.ok === false) throw bad('توزيع النقلة ' + tripCode + ' مش متاح: ' + ((sp && sp.message) || 'مدخلات ناقصة'), 'NO_SPLIT');
  return { op, sp };
}

// المُحيلون على النقلة: كل طرف في النقلة ليه كود إحالة (عميل · مالك · سائق · وكيل).
// النقلة الواحدة ممكن يكون عليها أكتر من مُحيل — سطر لكل صاحب كود، وكل واحد بياخد ٥٪ كاملة
// من صافي ديزل (قرار محمد ٣:٥٠: ٨٠ + ٨٠ = ١٦٠). مفيش تقسيم بينهم.
const SIDES = ['client', 'driver', 'supplier'];
// أطراف النقلة من صف النقلة نفسه (الخريطة المحسوبة مابتضمنش client لما النقلة مش جاية من عرض)،
// وأصحاب العربية من الروابط النشطة. مفيش تخمين: لو الطرف مش موجود، مفيش سطر.
function tripRow(code) { try { return D.db.prepare('SELECT * FROM operations WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } }
function referrersOfTrip(opOrCode) {
  const code = typeof opOrCode === 'string' ? opOrCode : String((opOrCode && opOrCode.code) || '');
  const row = tripRow(code);
  const o = Object.assign({}, (typeof opOrCode === 'object' && opOrCode) || {}, row || {});
  // العميل مش عمود على النقلة: بييجي من العرض اللي النقلة اتولدت منه
  let client = o.client;
  if (!client && o.offer) { try { client = (D.db.prepare('SELECT client FROM offers WHERE code=?').get(String(o.offer)) || {}).client || null; } catch (e) { } }
  const pairs = [['client', client]].concat(SIDES.filter((k) => k !== 'client').map((k) => [k, o[k]]));
  try { const OA = require('./opsaccept'); for (const ow of (OA.sidesOf(OA.truckOf(o.truck)) || [])) pairs.push(['owner', ow]); } catch (e) { }
  const seenParty = new Set(), seenRef = new Set(), out = [];
  for (const [side, raw] of pairs) {
    const party = String(raw || '').trim();
    if (!party || seenParty.has(party)) continue;
    seenParty.add(party);
    let u = null;
    try { u = D.db.prepare('SELECT id, username, name, party, referrer_user FROM users WHERE party=? AND referrer_user IS NOT NULL AND COALESCE(active,1)=1 ORDER BY id LIMIT 1').get(party); } catch (e) { u = null; }
    if (!u) continue;
    const rid = Number(u.referrer_user) || 0;
    if (!rid || seenRef.has(rid)) continue;   // نفس صاحب الكود مرتين = سطر واحد
    seenRef.add(rid);
    let ref = null;
    try { ref = D.db.prepare('SELECT id, username, name, party FROM users WHERE id=?').get(rid); } catch (e) { ref = null; }
    out.push({ side, party, referred_user: Number(u.id), referrer_user: rid, referrer: ref });
  }
  return out;
}

// محفظة المستفيد = محفظة **المُحيل** (قرار main ٣:٥٢): العائد بيروح لمحفظة صاحب الكود.
// محفظة محددة على المستفيد بتستخدم كبديل لما المُحيل نفسه مالوش طرف (زي وريث مش مسجل كطرف).
// مفيش محفظة = السطر بيتخطى بسبب مكتوب، ومابيتحطش في أي محفظة عشوائية.
function walletOf(ben, referrer) {
  const ref = referrer || {};
  const party = String(ref.party || '').trim();
  if (party) {
    let p = null;
    try { p = D.db.prepare('SELECT code, type FROM parties WHERE code=?').get(party); } catch (e) { p = null; }
    const t = p ? PARTY_WALLET[String(p.type || '')] : null;
    if (t) return { owner_type: t, owner_code: party, via: 'referrer_party' };
  }
  const b = ben || {};
  if (b.wallet_owner_type && b.wallet_owner_code) return { owner_type: String(b.wallet_owner_type), owner_code: String(b.wallet_owner_code), via: 'beneficiary' };
  // قرار محمد (٣١/١٢): المُحيل اللي مالوش طرف بنفتحله محفظة بنوع «referrer» وكود RU-<رقمه>.
  const rid = Number(ref.id) || 0;
  if (rid) return { owner_type: 'referrer', owner_code: 'RU-' + rid, via: 'referrer_wallet' };
  return null;
}

// معاينة بلا كتابة: الأرقام اللي هتتنزل لو التنفيذ اشتغل
function preview(tripCode, opts) {
  ensure();
  const o = opts || {};
  const c = cfg();
  const pct = o.pct != null ? r2(Number(ar2en(o.pct))) : c.pct;
  const { op, sp } = splitOf(tripCode);
  const diesel = r2(sp.dizel_take);
  const amount = pct > 0 ? r2(diesel * P.fracFromPct(pct)) : 0;
  const refs = referrersOfTrip(tripCode);
  const lines = refs.map((r) => {
    const ben = beneficiaries(r.referrer_user);
    return {
      side: r.side, party: r.party, referrer_user: r.referrer_user,
      referrer_name: (r.referrer && (r.referrer.name || r.referrer.username)) || null,
      beneficiary_source: ben.source,
      shares: ben.rows.map((b) => ({ id: b.id, name: b.name, kind: b.kind, share_pct: Number(b.share_pct) || 0, amount: r2(amount * P.fracFromPct(Number(b.share_pct) || 0)) })),
    };
  });
  const total = r2(lines.reduce((sum, l) => sum + l.shares.reduce((x, y) => x + y.amount, 0), 0));
  return {
    trip: String(tripCode), status: String(op.status || ''), client: op.client || null,
    diesel_net: diesel, pct, amount_per_referrer: amount, type: TYPE, dry_run: true,
    referrers: lines, referrers_count: lines.length, total_amount: total,
    total_pct_of_diesel: diesel > 0 ? r2(total / diesel * 100) : 0,
    configured: pct > 0,
  };
}

// قاعدة محمد (٣١/١٢): العائد بيستحق **بعد أول نقلة مكتملة للطرف المُحال** — طرف لسه ماكمّلش
// أول نقلة مالوش عائد خالص، حتى لو فيه نقلة لسه شغالة. النقلة المكتملة = «مقفلة مالياً».
function firstCompletedTrip(party) {
  const code = String(party || '').trim();
  if (!code) return null;
  try {
    const r = D.db.prepare("SELECT code FROM operations o WHERE o.status='مقفلة مالياً' AND (o.driver=? OR o.truck IN (SELECT code FROM trucks WHERE supplier=? OR owner1=? OR owner2=?) OR o.offer IN (SELECT code FROM offers WHERE client=?)) ORDER BY COALESCE(o.delivery_date,o.start_date) LIMIT 1").get(code, code, code, code, code);
    return r ? String(r.code) : null;
  } catch (e) { return null; }
}

// التنفيذ: سطر لكل صاحب كود على النقلة، ولكل مستفيد جواه. مفيش تكرار —
// نفس (النقلة + المُحيل + المستفيد) مرة واحدة، فإعادة النداء أو إعادة القفل مش بتضاعف.
function post(tripCode, opts) {
  ensure();
  const o = opts || {};
  const trip = String(tripCode || '').trim();
  if (!trip) throw bad('كود النقلة مطلوب');
  const c = cfg();
  const pct = o.pct != null ? r2(Number(ar2en(o.pct))) : c.pct;
  const out = { trip, type: TYPE, pct, posted: 0, skipped: 0, entries: [], lines: [], reason: null };
  if (!(pct > 0)) { out.reason = 'النسبة صفر — مفيش عائد إحالة (' + PCT_KEY + ')'; return out; }
  const { op, sp } = splitOf(trip);
  if (String(op.status || '') !== 'مقفلة مالياً') { out.reason = 'النقلة مش منفذة ومقفلة مالياً (الحالة: ' + String(op.status || '—') + ')'; return out; }   // نقلة ملغية أو شغالة = مفيش عائد
  const refs = referrersOfTrip(trip);
  if (!refs.length) { out.reason = 'مفيش طرف على النقلة جاي بإحالة'; return out; }
  const diesel = r2(sp.dizel_take);
  const amount = r2(diesel * P.fracFromPct(pct));
  out.diesel_net = diesel; out.amount_per_referrer = amount; out.referrers = refs.length;
  if (!(amount > 0)) { out.reason = 'صافي ديزل النقلة ' + diesel + ' — العائد صفر'; return out; }
  for (const r of refs) {
    const ben = beneficiaries(r.referrer_user);
    const line = { referrer_user: r.referrer_user, side: r.side, party: r.party, source: ben.source, posted: 0, skipped: 0, entries: [] };
    if (!firstCompletedTrip(r.party)) { line.skipped++; line.reason = 'الطرف لسه ماكمّلش أول نقلة'; out.skipped++; out.lines.push(line); continue; }
    if (!ben.rows.length) { line.skipped++; line.reason = 'مفيش مستفيد مسجل'; out.skipped++; out.lines.push(line); continue; }
    for (const b of ben.rows) {
      const share = r2(amount * P.fracFromPct(Number(b.share_pct) || 0));
      if (!(share > 0)) { line.skipped++; out.skipped++; line.entries.push({ beneficiary: b.name, skipped: 'نصيب صفر' }); continue; }
      const w = walletOf(b, r.referrer);
      if (!w) { line.skipped++; out.skipped++; line.entries.push({ beneficiary: b.name, skipped: 'مفيش محفظة محددة للمستفيد' }); continue; }
      const acc = W.account(w.owner_type, w.owner_code, { currency: o.currency || 'جنيه', by: o.by || 'referral' });
      try {
        const en = W.post(acc.id, {
          direction: 'in', amount: share, channel: 'استحقاق', accrual: true,
          ref_type: TYPE, ref_code: trip, status: 'approved', by: o.by || 'referral',
          idem_key: TYPE + '|' + trip + '|' + r.referrer_user + '|' + b.id,
          note: 'عائد إحالة ' + pct + '٪ من صافي ديزل ' + diesel + ' — نقلة ' + trip + ' — ' + b.name,
        });
        line.posted++; out.posted++;
        line.entries.push({ beneficiary: b.name, wallet: acc.id, entry: en.id, amount: share, gl_entry: en.gl_entry_id || null });
        out.entries.push({ referrer_user: r.referrer_user, beneficiary: b.name, entry: en.id, amount: share });
      } catch (e) {
        if (e && (e.code === 'WALLET_IDEM' || /متسجلة بالفعل/.test(String(e.message || '')))) { line.skipped++; out.skipped++; line.entries.push({ beneficiary: b.name, skipped: 'اتسجل قبل كده على نفس النقلة' }); continue; }
        throw e;
      }
    }
    out.lines.push(line);
  }
  out.total_amount = r2(out.entries.reduce((x, y) => x + y.amount, 0));
  return out;
}

// REFERRAL-RETURN-BACKFILL-SHEET (قرار main ٣:٥٢): ورقة **dry-run** بالنقلات القديمة المستحقة.
// صفر كتابة: مفيش حركة محفظة ولا قيد ولا تعديل صف. المعاينة بس عشان محمد يقرر.
function backfillSheet(opts) {
  ensure();
  const o = opts || {};
  const c = cfg();
  const pct = o.pct != null ? r2(Number(ar2en(o.pct))) : c.pct;
  let ops = [];
  try { ops = D.db.prepare("SELECT code FROM operations WHERE status='مقفلة مالياً'" + (o.include_test ? '' : ' AND COALESCE(is_test,0)=0') + ' ORDER BY code').all(); } catch (e) { ops = []; }
  const rows = [];
  let total = 0;
  for (const r of ops) {
    let sp = null;
    try { sp = splitOf(r.code); } catch (e) { continue; }
    const refs = referrersOfTrip(r.code);
    if (!refs.length) continue;
    const diesel = r2(sp.sp.dizel_take);
    const amount = pct > 0 ? r2(diesel * P.fracFromPct(pct)) : 0;
    for (const ref of refs) {
      if (!firstCompletedTrip(ref.party)) continue;   // قاعدة أول نقلة مكتملة
      const ben = beneficiaries(ref.referrer_user);
      const done = D.db.prepare("SELECT COUNT(*) c FROM wallet_entries WHERE ref_type=? AND ref_code=?").get(TYPE, r.code).c || 0;
      // UJ-SET-01/REFERRAL-RETURN (٤:٥٩): مُحيل من غير مستفيد مسجل **مايتخبّاش** من الورقة —
      // كان بيتشال خالص فالورقة تقول صفر والمستحق موجود. دلوقتي بيظهر بسطر «مفيش مستفيد مسجل».
      if (!ben.rows.length) {
        const w0 = walletOf({}, ref.referrer);
        rows.push({ trip: r.code, side: ref.side, party: ref.party, referrer_user: ref.referrer_user,
          referrer_name: (ref.referrer && (ref.referrer.name || ref.referrer.username)) || null,
          beneficiary: '(مفيش مستفيد مسجل)', source: 'none', share_pct: 0,
          diesel_net: diesel, amount: amount,
          wallet: w0 ? (w0.owner_type + ':' + w0.owner_code) : null, new_wallet: 0, already_posted: 0,
          action: 'بيتخطى — مفيش مستفيد مسجل للمُحيل' });
        continue;
      }
      for (const b of ben.rows) {
        const share = r2(amount * P.fracFromPct(Number(b.share_pct) || 0));
        const exists = D.db.prepare('SELECT id FROM wallet_entries WHERE idem_key=?').get(TYPE + '|' + r.code + '|' + ref.referrer_user + '|' + b.id);
        const w = walletOf(b, ref.referrer);
        let newWallet = 0;
        if (w) { try { newWallet = D.db.prepare('SELECT id FROM wallet_accounts WHERE owner_type=? AND owner_code=? AND currency=?').get(w.owner_type, w.owner_code, 'جنيه') ? 0 : 1; } catch (e) { newWallet = 0; } }
        rows.push({ trip: r.code, side: ref.side, party: ref.party, referrer_user: ref.referrer_user,
          referrer_name: (ref.referrer && (ref.referrer.name || ref.referrer.username)) || null,
          beneficiary: b.name, source: ben.source, share_pct: Number(b.share_pct) || 0,
          diesel_net: diesel, amount: share,
          wallet: w ? (w.owner_type + ':' + w.owner_code) : null,
          new_wallet: newWallet,
          already_posted: exists ? 1 : 0,
          action: exists ? 'متسجل قبل كده' : (w ? 'يتنزل لو التنفيذ اتوافق' : 'بيتخطى — مفيش محفظة للمُحيل') });
        if (!exists && w) total = r2(total + share);
      }
    }
  }
  const newWallets = new Set(rows.filter((r) => r.new_wallet).map((r) => r.wallet)).size;
  const skipped = rows.filter((r) => r.already_posted !== 1 && !/^يتنزل/.test(String(r.action)));
  return { dry_run: true, at: D.now(), pct, count: rows.length, new_total: total, new_wallets: newWallets,
    to_post: rows.filter((r) => /^يتنزل/.test(String(r.action))).length,
    already: rows.filter((r) => r.already_posted === 1).length,
    skipped: skipped.length, skipped_reasons: [...new Set(skipped.map((r) => r.action))], rows };
}

function entriesOf(tripCode) {
  ensure();
  return D.db.prepare("SELECT * FROM wallet_entries WHERE ref_type=? AND ref_code=? ORDER BY id").all(TYPE, String(tripCode || ''));
}

module.exports = { TYPE, PCT_KEY, DEFAULT_PCT, KINDS, SIDES, firstCompletedTrip, ensure, cfg, beneficiaries, setBeneficiary, stopBeneficiary, referrersOfTrip, walletOf, preview, post, entriesOf, splitOf, backfillSheet };
