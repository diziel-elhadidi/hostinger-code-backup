'use strict';
// ============================================================================
// tenderbids.js — تقديمات الموردين على المناقصات (EX-115)
//
//   المورد (مورد / مالك فرد / بروكر) يشوف المناقصات المتاحة ويقدّم سعره، ديزل تقارن
//   وتُرسي (بند بند أو المناقصة كلها)، والإرساء بيتسجّل باسم اللي أرسى ووقته،
//   وبعد الإرساء tenders.convert بيفتح العقد والطلبات على المورد الفايز، والعميل
//   بيتابع الطلبات من بوابته زي أي طلب تاني.
//
// قواعد ثابتة في الملف ده:
//   ١) **المورد مايشوفش فلوس داخلية**: سعر العميل · التكلفة · الهامش · القيمة التقديرية ·
//      العمولة. كل رد للمورد بيتبني من قايمة حقول مسموحة (SAFE_TENDER / laneOut / bidOut)،
//      ومفيش صف بيتصدّر بـSELECT * للمورد. المورد يشوف سعره هو بس (قرار main ١ يناير ٢٠٢٧).
//   ٢) **الإرساء قرار ستاف مسجّل**: awarded_by / awarded_at + حدث في tender_events + تدقيق.
//   ٣) **التقديم في التاريخ**: السحب/الرفض بيغيّر الحالة، ومفيش حذف صف. جولة (round) لكل تقديم جديد.
//   ٤) **السياسة من الإعدادات مش من الكود** (قرار main): التقديم مفتوح/مقفول · بدعوة بس ·
//      تأمين مطلوب · نسبة العمولة. نسبة العمولة فاضية = صفر + تحذير، والإرساء بيمشي عادي.
// ============================================================================
const D = require('./db');
const NT = require('./notify');

const BIDDER_TYPES = ['مورد', 'مالك فرد', 'بروكر'];                       // مين يقدر يقدّم
const BID = { NEW: 'مقدّم', ACCEPTED: 'مقبول', REJECTED: 'مرفوض', WITHDRAWN: 'مسحوب' };
const BID_STATUSES = [BID.NEW, BID.ACCEPTED, BID.REJECTED, BID.WITHDRAWN];
const OPEN_BID = ['جديدة', 'قيد التسعير', 'قيد المراجعة', 'جاهزة للتقديم'];  // حالات المناقصة اللي التقديم فيها مفتوح
const CLOSED = ['فايزة', 'خاسرة', 'ملغاة', 'مسحوبة'];

const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const txt = (v) => String(v == null ? '' : v).trim();
const clip = (v, n) => txt(v).slice(0, n || 300);
const num = (v) => { if (v === '' || v == null) return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const today = () => new Date().toISOString().slice(0, 10);
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const daysLeft = (deadline) => { if (!isDay(String(deadline || '').slice(0, 10))) return null; return Math.round((Date.parse(String(deadline).slice(0, 10) + 'T00:00:00Z') - Date.parse(today() + 'T00:00:00Z')) / 86400000); };

const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const nf = (m) => { const e = new Error(m); e.status = 404; return e; };
const no = (m) => { const e = new Error(m); e.status = 403; return e; };
const clash = (m) => { const e = new Error(m); e.status = 409; return e; };

// ---------- الجداول ----------
let ready = false;
function ensure() {
  if (ready) return;
  require('./tenders');                                  // جداول tenders / tender_items بتتعمل هناك
  D.db.exec(`CREATE TABLE IF NOT EXISTS tender_bids (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tender TEXT NOT NULL,
    item INTEGER,
    party TEXT NOT NULL,
    party_kind TEXT,
    price REAL NOT NULL,
    price_unit TEXT,
    cur TEXT NOT NULL DEFAULT 'EGP',
    trucks INTEGER,
    available_from TEXT,
    note TEXT,
    status TEXT NOT NULL DEFAULT 'مقدّم',
    round INTEGER NOT NULL DEFAULT 1,
    at TEXT NOT NULL,
    by TEXT,
    decided_at TEXT, decided_by TEXT, decision_note TEXT,
    commission_pct REAL, commission_value REAL
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_tb_tender ON tender_bids(tender, status)');
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_tb_party ON tender_bids(party, status)');
  // تقديم مفتوح واحد لكل (مناقصة · بند · طرف): item فاضي = المناقصة كلها، عشان كده IFNULL
  D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_tb_open ON tender_bids(tender, IFNULL(item,0), party, round)');
  // الدعوات (لما «بدعوة بس» يتفتح من الإعدادات)
  D.db.exec(`CREATE TABLE IF NOT EXISTS tender_invites (
    id INTEGER PRIMARY KEY AUTOINCREMENT, tender TEXT NOT NULL, party TEXT NOT NULL,
    at TEXT NOT NULL, by TEXT
  )`);
  D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_ti ON tender_invites(tender, party)');
  // ربط الطلب (offers) بالبند الفايز والمورد: من غير أي عمود جديد على offers (شاشة الطلبات مابتتلمسش)
  D.db.exec(`CREATE TABLE IF NOT EXISTS tender_awards (
    id INTEGER PRIMARY KEY AUTOINCREMENT, tender TEXT NOT NULL, item INTEGER, party TEXT NOT NULL,
    offer TEXT, price REAL, at TEXT, by TEXT
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_ta2_tender ON tender_awards(tender, party)');
  D.db.exec('CREATE INDEX IF NOT EXISTS ix_ta2_offer ON tender_awards(offer)');
  // عمود المورد على بند المناقصة (إضافة فقط، من غير أي تغيير نوع)
  try {
    const cols = new Set(D.db.prepare('PRAGMA table_info("tender_items")').all().map((r) => r.name));
    if (!cols.has('supplier')) D.db.exec('ALTER TABLE "tender_items" ADD COLUMN "supplier" TEXT');
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'tenderbids.ensure' }); } catch (x) { } }
  ready = true;
}

// ---------- الإعدادات ----------
function settings() { try { return D.getSettings() || {}; } catch (e) { return {}; } }
function flag(key, def) {
  const v = settings()[key];
  if (v === undefined || v === null || v === '') return def;
  const t = String(v).trim().toLowerCase();
  return !(t === '0' || t === 'off' || t === 'false' || t === 'لا' || t === 'مقفول');
}
const bidsOpenSetting = () => flag('tender_bids_open', true);
const inviteOnly = () => flag('tender_bids_invite_only', false);
const depositRequired = () => flag('tender_bid_deposit_required', false);
const showCompetitorPrices = () => flag('tender_show_competitor_prices', false);   // مقفول: المورد يشوف سعره بس
function commissionPct() {
  const n = Number(settings().tender_commission_pct);
  return Number.isFinite(n) && n > 0 ? r2(n) : 0;
}

// ---------- قراءات أساسية ----------
function tenderRow(code) { return D.db.prepare('SELECT * FROM tenders WHERE code=?').get(String(code || '')) || null; }
function tenderOrThrow(code) { const t = tenderRow(code); if (!t) throw nf('المناقصة غير موجودة'); return t; }
function itemRows(code) { return D.db.prepare('SELECT * FROM tender_items WHERE tender=? ORDER BY COALESCE(seq,id), id').all(String(code || '')); }
function itemRow(id, code) { return D.db.prepare('SELECT * FROM tender_items WHERE id=? AND tender=?').get(Number(id) || 0, String(code || '')) || null; }
function bidRow(id) { return D.db.prepare('SELECT * FROM tender_bids WHERE id=?').get(Number(id) || 0) || null; }
function partyRow(code) { return D.db.prepare('SELECT code,name,type,status,approval FROM parties WHERE code=?').get(String(code || '')) || null; }
function invited(code, party) { return !!D.db.prepare('SELECT 1 x FROM tender_invites WHERE tender=? AND party=?').get(String(code), String(party)); }
function isOpenForBids(t) {
  if (!t) return false;
  if (CLOSED.includes(String(t.status || ''))) return false;
  if (!OPEN_BID.includes(String(t.status || ''))) return false;
  const d = daysLeft(t.deadline);
  return d == null || d >= 0;                             // الموعد عدّى = التقديم مقفول
}

// ---------- الحقول المسموحة للمورد (مافيش فلوس داخلية هنا) ----------
const SAFE_TENDER = ['code', 'ref_no', 'title', 'title_en', 'issuer', 'issuer_en', 'scope_desc', 'scope_desc_en', 'deadline', 'deadline_time', 'status'];
// الاسم الإنجليزي من جداول النظام (أماكن/بضائع/أنواع عربيات) — عشان الشاشة تبقى كلها لغة واحدة
// (قاعدة محمد: ممنوع شاشة مقسومة). لو مفيش مقابل إنجليزي، بيفضل العربي زي ما هو.
let _colsCache = {};
function colsOf(tbl) {
  if (_colsCache[tbl]) return _colsCache[tbl];
  try { _colsCache[tbl] = new Set(D.db.prepare('PRAGMA table_info("' + tbl + '")').all().map((r) => r.name)); }
  catch (e) { _colsCache[tbl] = new Set(); }
  return _colsCache[tbl];
}
function enLookup(tbl, arCols, name) {
  const n = txt(name);
  if (!n) return null;
  try {
    const c = colsOf(tbl);
    if (!c.has('name_en')) return null;
    const use = arCols.filter((x) => c.has(x));
    if (!use.length) return null;
    const r = D.db.prepare('SELECT name_en FROM "' + tbl + '" WHERE (' + use.map((x) => x + '=?').join(' OR ') + ") AND COALESCE(name_en,'')<>'' LIMIT 1").get(...use.map(() => n));
    return r && r.name_en ? r.name_en : null;
  } catch (e) { return null; }
}
function truckEn(name) {
  try { const r = require('./meta').truckTypesI18n([txt(name)])[0]; return r && r.name_en && r.name_en !== txt(name) ? r.name_en : null; } catch (e) { return null; }
}
function laneOut(x) {
  return { id: x.id, seq: x.seq, from: x.from_place || '', to: x.to_place || '', truck_type: x.truck_type || '', cargo: x.cargo || '',
    from_en: enLookup('places', ['name', 'name_ar'], x.from_place), to_en: enLookup('places', ['name', 'name_ar'], x.to_place),
    cargo_en: enLookup('cargo_types', ['name_ar', 'name'], x.cargo), truck_type_en: truckEn(x.truck_type),
    tons: x.tons == null ? null : +x.tons, trips: x.trips == null ? null : +x.trips, awarded: +x.awarded === 1 };
}
function bidOut(b) {
  if (!b) return null;
  return { id: b.id, tender: b.tender, item: b.item == null ? null : b.item, price: r2(b.price), price_unit: b.price_unit || null, cur: b.cur || 'EGP',
    trucks: b.trucks == null ? null : Number(b.trucks), available_from: b.available_from || null, note: b.note || null,
    status: b.status, round: Number(b.round) || 1, at: b.at, decided_at: b.decided_at || null };
}
function tenderOut(t, partyCode) {
  const o = {};
  for (const k of SAFE_TENDER) if (t[k] !== undefined) o[k] = t[k];
  o.days_left = daysLeft(t.deadline);
  o.open_for_bids = isOpenForBids(t);
  o.lanes = itemRows(t.code).map(laneOut);
  o.lanes_count = o.lanes.length;
  o.bids_open = bidsOpenSetting();
  o.invite_only = inviteOnly();
  o.invited = partyCode ? invited(t.code, partyCode) : false;
  // تقديمات الطرف نفسه بس. أسعار المنافسين مبتتبعتش للمورد (قرار main ١ يناير ٢٠٢٧).
  o.my_bids = partyCode ? D.db.prepare('SELECT * FROM tender_bids WHERE tender=? AND party=? ORDER BY id').all(t.code, String(partyCode)).map(bidOut) : [];
  return o;
}

// ---------- واجهة المورد ----------
function availableFor(partyCode) {
  ensure();
  const party = partyRow(partyCode);
  if (!party) throw nf('الطرف غير موجود');
  if (!BIDDER_TYPES.includes(String(party.type || ''))) throw no('التقديم على المناقصات للموردين والوكلاء بس');
  if (!bidsOpenSetting()) return { bids_open: false, total: 0, items: [], note: 'التقديم على المناقصات مقفول حاليًا' };
  const rows = D.db.prepare('SELECT * FROM tenders ORDER BY id DESC').all()
    .filter((t) => isOpenForBids(t))
    .filter((t) => !inviteOnly() || invited(t.code, party.code))
    .map((t) => tenderOut(t, party.code));
  return { bids_open: true, invite_only: inviteOnly(), total: rows.length, items: rows };
}

function cardFor(partyCode, code) {
  ensure();
  const t = tenderOrThrow(code);
  const party = partyRow(partyCode);
  if (!party) throw nf('الطرف غير موجود');
  if (inviteOnly() && !invited(t.code, party.code)) throw no('المناقصة دي بالدعوة بس');
  return tenderOut(t, party.code);
}

function myBids(partyCode) {
  ensure();
  const rows = D.db.prepare('SELECT * FROM tender_bids WHERE party=? ORDER BY id DESC').all(String(partyCode || ''));
  return rows.map((b) => {
    const t = tenderRow(b.tender) || {};
    const lane = b.item == null ? null : (D.db.prepare('SELECT * FROM tender_items WHERE id=?').get(Number(b.item)) || null);
    return Object.assign(bidOut(b), {
      title: t.title || null, title_en: t.title_en || null, tender_status: t.status || null, deadline: t.deadline || null,
      lane: lane ? { from: lane.from_place || '', to: lane.to_place || '', seq: lane.seq, from_en: enLookup('places', ['name', 'name_ar'], lane.from_place), to_en: enLookup('places', ['name', 'name_ar'], lane.to_place) } : null,
    });
  });
}

function submitBid(partyCode, code, input, u) {
  ensure();
  const party = partyRow(partyCode);
  if (!party) throw nf('الطرف غير موجود');
  if (!BIDDER_TYPES.includes(String(party.type || ''))) throw no('التقديم على المناقصات للموردين والوكلاء بس');
  if (String(party.status || '') === 'موقوف') throw clash('حسابك موقوف — مش بيقدّم');
  if (!bidsOpenSetting()) throw clash('التقديم على المناقصات مقفول حاليًا');
  const t = tenderOrThrow(code);
  if (CLOSED.includes(String(t.status || ''))) throw clash('المناقصة مقفولة (' + t.status + ')');
  if (!OPEN_BID.includes(String(t.status || ''))) throw clash('المناقصة في حالة «' + t.status + '» — التقديم مش متاح');
  const d = daysLeft(t.deadline);
  if (d != null && d < 0) throw clash('آخر ميعاد التقديم عدّى (' + String(t.deadline).slice(0, 10) + ')');
  if (inviteOnly() && !invited(t.code, party.code)) throw no('المناقصة دي بالدعوة بس — كلّم ديزل');
  if (depositRequired()) throw clash('التأمين على التقديم مطلوب حسب الإعدادات، ومسار التأمين لسه مش مبني — التقديم مقفول لحد ما يتبني');

  const b = input || {};
  const price = Number(b.price);
  if (!(price > 0)) throw bad('سعر التقديم لازم يكون أكبر من صفر');
  const trucks = b.trucks == null || b.trucks === '' ? null : Math.trunc(Number(b.trucks));
  if (trucks != null && !(trucks > 0)) throw bad('عدد العربيات لازم يكون أكبر من صفر');
  const from = b.available_from ? clip(b.available_from, 10) : null;
  if (from && !isDay(from)) throw bad('تاريخ الإتاحة مش سليم');
  let item = null;
  if (b.item != null && b.item !== '') {
    const it = itemRow(b.item, t.code);
    if (!it) throw bad('البند مش تابع للمناقصة دي');
    item = Number(it.id);
  }
  const open = D.db.prepare("SELECT * FROM tender_bids WHERE tender=? AND IFNULL(item,0)=? AND party=? AND status=?").get(t.code, item || 0, party.code, BID.NEW);
  if (open) throw clash('عندك تقديم مفتوح على ' + (item ? 'البند ده' : 'المناقصة دي') + ' (جولة ' + open.round + ') — اسحبه الأول قبل ما تقدّم تاني');
  const round = (D.db.prepare('SELECT MAX(round) m FROM tender_bids WHERE tender=? AND IFNULL(item,0)=? AND party=?').get(t.code, item || 0, party.code).m || 0) + 1;
  const at = D.now();
  const by = (u && u.username) || party.code;
  const info = D.db.prepare(`INSERT INTO tender_bids (tender,item,party,party_kind,price,price_unit,cur,trucks,available_from,note,status,round,at,by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(t.code, item, party.code, party.type || null, r2(price), clip(b.price_unit, 20) || null, clip(b.cur, 8) || 'EGP',
      trucks, from, clip(b.note, 400) || null, BID.NEW, round, at, by);
  const bid = bidRow(Number(info.lastInsertRowid));
  logEvent(t.code, 'bid', 'تقديم مورد ' + party.code + ' بسعر ' + r2(price) + (item ? ' على بند ' + item : ' على المناقصة كلها'), u, party.name);
  notifyStaff(t, { title: 'تقديم جديد على مناقصة', title_en: 'New tender bid', body: t.code + ' • ' + (t.title || '') + ' • ' + (party.name || party.code) + ' بسعر ' + r2(price), body_en: t.code + ' • ' + (t.title || '') + ' • ' + (party.name || party.code) + ' at ' + r2(price) });
  try { D.audit(by, 'tender_bid_submit', 'tenders', t.code, { party: party.code, item, price: r2(price), round }); } catch (e) { }
  return bidOut(bid);
}

function withdrawBid(partyCode, bidId, u) {
  ensure();
  const b = bidRow(bidId);
  if (!b) throw nf('التقديم غير موجود');
  if (String(b.party) !== String(partyCode || '')) throw no('ده تقديم طرف تاني');
  if (b.status !== BID.NEW) throw clash('التقديم «' + b.status + '» — السحب على المقدّم بس');
  D.db.prepare('UPDATE tender_bids SET status=?, decided_at=?, decided_by=? WHERE id=? AND status=?')
    .run(BID.WITHDRAWN, D.now(), (u && u.username) || partyCode || null, b.id, BID.NEW);
  logEvent(b.tender, 'bid_withdraw', 'سحب تقديم ' + b.party + ' (جولة ' + b.round + ')', u, null);
  try { D.audit((u && u.username) || partyCode, 'tender_bid_withdraw', 'tenders', b.tender, { bid: b.id, party: b.party, round: b.round }); } catch (e) { }
  return bidOut(bidRow(b.id));
}

// ---------- واجهة الستاف (ديزل) ----------
function bidsFor(code) {
  ensure();
  const t = tenderOrThrow(code);
  const rows = D.db.prepare('SELECT * FROM tender_bids WHERE tender=? ORDER BY id').all(t.code).map((b) => {
    const p = partyRow(b.party) || {};
    const lane = b.item == null ? null : (D.db.prepare('SELECT * FROM tender_items WHERE id=?').get(Number(b.item)) || null);
    return Object.assign(bidOut(b), {
      party_name: p.name || b.party, party_type: p.type || b.party_kind || null,
      lane: lane ? { id: lane.id, seq: lane.seq, from: lane.from_place || '', to: lane.to_place || '' } : null,
    });
  });
  const live = rows.filter((x) => x.status === BID.NEW);
  const prices = live.map((x) => x.price);
  const stat = prices.length ? { count: prices.length, min: Math.min.apply(null, prices), max: Math.max.apply(null, prices), avg: r2(prices.reduce((a, x) => a + x, 0) / prices.length) } : { count: 0, min: null, max: null, avg: null };
  const pct = commissionPct();
  return {
    tender: { code: t.code, title: t.title || null, status: t.status, deadline: t.deadline || null, open_for_bids: isOpenForBids(t), contract: t.contract || null,
      award_value: t.award_value == null ? null : r2(t.award_value), award_to: t.award_to || null, awarded_by: t.awarded_by || null, awarded_at: t.awarded_at || null },
    bids: rows,
    open_bids: stat,
    commission: { pct, warning: pct ? null : 'نسبة العمولة مش متسجلة في الإعدادات — الإرساء بيمشي والعمولة صفر' },
    settings: { bids_open: bidsOpenSetting(), invite_only: inviteOnly(), deposit_required: depositRequired(), show_competitor_prices: showCompetitorPrices() },
    invites: D.db.prepare('SELECT party, at, by FROM tender_invites WHERE tender=? ORDER BY id').all(t.code),
  };
}

function award(code, bidId, u, note) {
  ensure();
  const t = tenderOrThrow(code);
  const b = bidRow(bidId);
  if (!b || String(b.tender) !== String(t.code)) throw nf('التقديم غير موجود على المناقصة دي');
  if (b.status !== BID.NEW) throw clash('التقديم «' + b.status + '» — الإرساء على المقدّم بس');
  const p = partyRow(b.party);
  if (!p) throw nf('المورد مش موجود في الأطراف');
  const pct = commissionPct();
  const commission = r2(Number(b.price) * pct / 100);
  const now = D.now();
  const by = (u && u.username) || 'system';
  const targets = b.item == null ? itemRows(t.code).map((x) => Number(x.id)) : [Number(b.item)];

  D.tx(() => {
    D.db.prepare('UPDATE tender_bids SET status=?, decided_at=?, decided_by=?, decision_note=?, commission_pct=?, commission_value=? WHERE id=? AND status=?')
      .run(BID.ACCEPTED, now, by, clip(note, 400) || null, pct, commission, b.id, BID.NEW);
    for (const id of targets) {
      D.db.prepare('UPDATE tender_items SET awarded=1, awarded_price=?, supplier=? WHERE id=? AND tender=?')
        .run(r2(b.price), p.code, id, t.code);
    }
    // باقي التقديمات المفتوحة على نفس البنود بتترفض (الحالة بس، الصف بيفضل في التاريخ)
    for (const id of targets) {
      D.db.prepare("UPDATE tender_bids SET status=?, decided_at=?, decided_by=?, decision_note=? WHERE tender=? AND IFNULL(item,0) IN (0,?) AND id<>? AND status=?")
        .run(BID.REJECTED, now, by, 'الإرساء على مورد تاني', t.code, id, b.id, BID.NEW);
    }
    const it = itemRows(t.code);
    const awarded = it.filter((x) => +x.awarded === 1);
    const awardValue = r2(awarded.reduce((a, x) => a + (Number(x.awarded_price != null ? x.awarded_price : x.unit_price) || 0) * (Number(x.trips) || 1), 0));
    const suppliers = Array.from(new Set(awarded.map((x) => txt(x.supplier)).filter(Boolean)));
    const awardTo = suppliers.length === 1 ? suppliers[0] : (suppliers.length ? 'متعدد' : p.code);
    D.db.prepare('UPDATE tenders SET status=?, award_value=?, award_to=?, awarded_by=?, awarded_at=?, award_note=?, result_at=?, updated_at=? WHERE code=?')
      .run('فايزة', awardValue, awardTo, by, now, clip(note, 400) || null, today(), now, t.code);
  });

  logEvent(t.code, 'award', 'إرساء على ' + p.code + ' بسعر ' + r2(b.price) + (b.item == null ? ' (المناقصة كلها)' : ' (بند ' + b.item + ')') + ' — أرسى: ' + by, u, p.name);
  try { D.audit(by, 'tender_award', 'tenders', t.code, { bid: b.id, party: p.code, price: r2(b.price), item: b.item, commission_pct: pct, commission_value: commission }); } catch (e) { }
  try {
    NT.safe(() => NT.notify(partyUsers(p.code), {
      title: 'رسيت عليك مناقصة', title_en: 'Tender awarded to you',
      body: t.code + ' • ' + (t.title || '') + ' بسعر ' + r2(b.price), body_en: t.code + ' • ' + (t.title || '') + ' at ' + r2(b.price),
      url: '/vendor/tenders.html', tag: 'tender-award-' + t.code + '-' + b.id, type: 'tenders',
    }));
  } catch (e) { try { require('./procsafe').note('swallowed_notify', e, { where: 'tenderbids.award' }); } catch (x) { } }

  return { ok: true, bid: bidOut(bidRow(b.id)), award_value: awardValueOf(t.code), award_to: awardToOf(t.code),
    commission: { pct, value: commission, warning: pct ? null : 'نسبة العمولة مش متسجلة في الإعدادات — العمولة اتحسبت صفر' } };
}
function awardValueOf(code) { const t = tenderRow(code) || {}; return t.award_value == null ? null : r2(t.award_value); }
function awardToOf(code) { const t = tenderRow(code) || {}; return t.award_to || null; }

function reject(code, bidId, u, note) {
  ensure();
  const t = tenderOrThrow(code);
  const b = bidRow(bidId);
  if (!b || String(b.tender) !== String(t.code)) throw nf('التقديم غير موجود على المناقصة دي');
  if (b.status !== BID.NEW) throw clash('التقديم «' + b.status + '» — القرار على المقدّم بس');
  const now = D.now(); const by = (u && u.username) || 'system';
  D.db.prepare('UPDATE tender_bids SET status=?, decided_at=?, decided_by=?, decision_note=? WHERE id=? AND status=?')
    .run(BID.REJECTED, now, by, clip(note, 400) || null, b.id, BID.NEW);
  logEvent(t.code, 'bid_reject', 'رفض تقديم ' + b.party + (note ? ': ' + clip(note, 200) : ''), u, null);
  try { D.audit(by, 'tender_bid_reject', 'tenders', t.code, { bid: b.id, party: b.party, note: clip(note, 200) || null }); } catch (e) { }
  return { ok: true, bid: bidOut(bidRow(b.id)) };
}

function invite(code, partyCode, u) {
  ensure();
  const t = tenderOrThrow(code);
  const p = partyRow(partyCode);
  if (!p) throw nf('المورد مش موجود في الأطراف');
  if (!BIDDER_TYPES.includes(String(p.type || ''))) throw bad('الدعوة للموردين والوكلاء بس');
  try {
    D.db.prepare('INSERT INTO tender_invites (tender,party,at,by) VALUES (?,?,?,?)').run(t.code, p.code, D.now(), (u && u.username) || null);
  } catch (e) { throw clash('المورد مدعو بالفعل على المناقصة دي'); }
  logEvent(t.code, 'invite', 'دعوة مورد ' + p.code, u, p.name);
  return { ok: true, tender: t.code, party: p.code };
}

// ---------- أدوات داخلية ----------
function logEvent(code, kind, note, u, byName) {
  try {
    D.db.prepare('INSERT INTO tender_events (tender,at,kind,note,by,by_name) VALUES (?,?,?,?,?,?)')
      .run(String(code), D.now(), kind, clip(note, 500), (u && u.username) || 'system', byName || (u && (u.name || u.username)) || null);
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'tenderbids.logEvent' }); } catch (x) { } }
}
function staffIds() {
  try { return NT.staff(['admin', 'executive', 'sales', 'sales_mgr', 'ops']) || []; } catch (e) { return []; }
}
function notifyStaff(t, n) {
  const ids = staffIds();
  if (!ids.length) return;
  try { NT.safe(() => NT.notify(ids, Object.assign({ url: '/staff/#/tenders/' + encodeURIComponent(t.code), type: 'tenders', tag: 'tb-' + t.code }, n))); } catch (e) { }
}
function partyUsers(code) {
  try { return D.db.prepare("SELECT id FROM users WHERE party=? AND active=1").all(String(code || '')).map((r) => Number(r.id)); } catch (e) { return []; }
}

// ---------- ربط الطلب بالمورد الفايز (بتتنادى من tenders.convert بعد فتح الطلبات) ----------
function linkAward(tenderCode, o, u) {
  ensure();
  const b = o || {};
  if (!b.offer || !b.party) return null;
  const info = D.db.prepare('INSERT INTO tender_awards (tender,item,party,offer,price,at,by) VALUES (?,?,?,?,?,?,?)')
    .run(String(tenderCode), b.item == null ? null : Number(b.item), String(b.party), String(b.offer),
      b.price == null ? null : r2(b.price), D.now(), (u && u.username) || null);
  return Number(info.lastInsertRowid);
}

// ---------- متابعة الرحلات بعد الإرساء (للمورد: قراءة بس، ومن غير أي سعر) ----------
function tripsFor(partyCode, code) {
  ensure();
  const t = tenderOrThrow(code);
  const party = String(partyCode || '');
  const links = D.db.prepare('SELECT * FROM tender_awards WHERE tender=? AND party=? ORDER BY id').all(t.code, party);
  const trips = links.map((l) => {
    const o = D.db.prepare('SELECT code,date,from_place,to_place,status FROM offers WHERE code=?').get(l.offer) || {};
    let op = null;
    try { op = D.db.prepare('SELECT * FROM operations WHERE offer=? ORDER BY id DESC LIMIT 1').get(l.offer) || null; } catch (e) { op = null; }
    // مفيش سعر العميل ولا أي فلوس داخلية في رد المورد
    return { offer: l.offer, date: o.date || null, from: o.from_place || '', to: o.to_place || '', status: o.status || null,
      from_en: enLookup('places', ['name', 'name_ar'], o.from_place), to_en: enLookup('places', ['name', 'name_ar'], o.to_place),
      my_price: l.price == null ? null : r2(l.price),
      operation: op ? { code: op.code, status: op.status || null, start_date: op.start_date || null } : null };
  });
  return { tender: t.code, contract: t.contract || null, total: trips.length, trips };
}

// ---------- المسارات (ستاف) ----------
// بتتنادى من tenders.js بعد فحص الدور، فمفيش فحص صلاحية تاني هنا.
async function route(ctx) {
  const { p, method, u, send, readBody, bad: ctxBad, forbid, nf: ctxNf } = ctx;
  if (!p || p[0] !== 'tenders') return false;
  const code = p[1] ? decodeURIComponent(String(p[1])) : '';
  if (!code) return false;

  if (method === 'GET' && p[2] === 'bids' && !p[3]) { ensure(); send(ctx.res, 200, bidsFor(code)); return true; }

  if (method === 'POST' && p[2] === 'bids' && p[3] && p[4] === 'award') {
    ensure();
    const b = await readBody(ctx.req);
    send(ctx.res, 200, award(code, Number(p[3]), u, b && b.note));
    return true;
  }
  if (method === 'POST' && p[2] === 'bids' && p[3] && p[4] === 'reject') {
    ensure();
    const b = await readBody(ctx.req);
    send(ctx.res, 200, reject(code, Number(p[3]), u, b && b.note));
    return true;
  }
  if (method === 'POST' && p[2] === 'invite') {
    ensure();
    const b = await readBody(ctx.req);
    send(ctx.res, 200, invite(code, b && b.party, u));
    return true;
  }
  return false;
}

module.exports = {
  ensure, route,
  availableFor, cardFor, myBids, submitBid, withdrawBid, tripsFor, linkAward,
  bidsFor, award, reject, invite,
  BIDDER_TYPES, BID, BID_STATUSES, OPEN_BID, CLOSED,
  commissionPct, bidsOpenSetting, inviteOnly, depositRequired, showCompetitorPrices, isOpenForBids,
};
