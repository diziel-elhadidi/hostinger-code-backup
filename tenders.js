'use strict';
// المناقصات (WP-55) — كيان مستقل عن الـlead والعميل المحتمل.
//   مناقصة بتتسجل برقمها ومواعيدها (UJ-TN-1)، تنبيه موعد التقديم (UJ-TN-2)، مستنداتها (UJ-TN-3)،
//   تسعيرها ببنود ومراجعته (UJ-TN-4)، تقديمها ومين قدّمها (UJ-TN-5)، متابعة النتيجة (UJ-TN-6)،
//   التسعير الفايز (UJ-TN-7)، التحويل لعقد مفتوح وطلبات/نقلات (UJ-TN-8)، الخسارة وسببها (UJ-TN-9)، ولوحة المناقصات (UJ-TN-10).
//   التخزين في كيان tenders (meta.js) + جدولين مساعدين: بنود التسعير وسجل الأحداث.
//   مفيش حذف: الحالة بتتغير (مسحوبة/ملغاة/خاسرة)، والسجل بيفضل.
const D = require('./db'); const M = require('./meta'); const K = require('./compute'); const NT = require('./notify');
const AL = require('./actionlog');

const READ = ['admin', 'executive', 'sales', 'operations', 'reviewer'];
const WRITE = ['admin', 'executive', 'sales'];            // تسجيل/تعديل المناقصة
const PRICE = ['admin', 'executive', 'sales'];            // تسعير البنود
const REVIEW = ['admin', 'executive', 'fin_mgr'];         // مراجعة التسعير
const DECIDE = ['admin', 'executive'];                    // النتيجة والتحويل لعقد
const CLOSED = ['فايزة', 'خاسرة', 'ملغاة', 'مسحوبة'];
const OPEN = ['جديدة', 'قيد التسعير', 'قيد المراجعة', 'جاهزة للتقديم', 'تم التقديم'];
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
const today = () => K.todayISO();
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 300);
const num = (v) => { if (v === '' || v == null) return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
const daysBetween = (a, b) => Math.round((Date.parse(String(b).slice(0, 10) + 'T00:00:00Z') - Date.parse(String(a).slice(0, 10) + 'T00:00:00Z')) / 86400000);
const who = (u) => (u && (u.name || u.username)) || '';

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS tender_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT, tender TEXT NOT NULL, seq INTEGER,
    from_place TEXT, to_place TEXT, truck_type TEXT, cargo TEXT, tons REAL, trips INTEGER DEFAULT 1,
    unit_price REAL, cost_price REAL, awarded INTEGER DEFAULT 0, awarded_price REAL,
    note TEXT, created_at TEXT, created_by TEXT, updated_at TEXT, updated_by TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS tender_items_tender ON tender_items(tender)');
  D.db.exec(`CREATE TABLE IF NOT EXISTS tender_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, tender TEXT NOT NULL, at TEXT, kind TEXT, note TEXT, by TEXT, by_name TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS tender_events_tender ON tender_events(tender)');
  ready = true;
}
ensure();

function row(code) { const r = D.db.prepare('SELECT * FROM tenders WHERE code=?').get(String(code || '')); return r || null; }
function rowOrThrow(code, nf) { const r = row(code); if (!r) throw nf('المناقصة غير موجودة'); return r; }
function items(code) { return D.db.prepare('SELECT * FROM tender_items WHERE tender=? ORDER BY COALESCE(seq,id), id').all(String(code || '')); }
function events(code) { return D.db.prepare('SELECT * FROM tender_events WHERE tender=? ORDER BY id DESC LIMIT 200').all(String(code || '')); }
function log(code, kind, note, u) {
  try { D.db.prepare('INSERT INTO tender_events(tender,at,kind,note,by,by_name) VALUES(?,?,?,?,?,?)').run(code, D.now(), kind, clip(note, 500) || null, (u && u.username) || 'system', who(u)); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'tenders.js:46' }); } catch (x) {} }
}
function staffRoles(roles) { try { return NT.staff(roles) || []; } catch (e) { return []; } }
function alert(roles, t, n) { try { NT.safe(() => NT.notify(staffRoles(roles), Object.assign({ url: '/staff/#/tenders/' + encodeURIComponent(t.code), type: 'tenders', tag: t.code }, n))); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'tenders.js:49' }); } catch (x) {} } }

// إعادة حساب مجاميع البنود على المناقصة — المصدر الوحيد لأرقام العرض
function recalc(code) {
  const it = items(code);
  const price_total = r2(it.reduce((a, x) => a + (Number(x.unit_price) || 0) * (Number(x.trips) || 1), 0));
  const cost_total = r2(it.reduce((a, x) => a + (Number(x.cost_price) || 0) * (Number(x.trips) || 1), 0));
  D.db.prepare('UPDATE tenders SET price_total=?, cost_total=?, margin_value=?, updated_at=? WHERE code=?')
    .run(price_total || null, cost_total || null, r2(price_total - cost_total) || null, D.now(), code);
  D.bump();
  return { price_total, cost_total, margin_value: r2(price_total - cost_total), items: it.length };
}

// ---------- قراءة ----------
function all() { return D.db.prepare('SELECT * FROM tenders ORDER BY id DESC').all(); }
function openList() { return all().filter((t) => !CLOSED.includes(String(t.status || ''))); }
function withDays(t) {
  const d = t.deadline ? daysBetween(today(), t.deadline) : null;
  return Object.assign({}, t, { days_left: d, late: d != null && d < 0 && OPEN.includes(String(t.status || '')), items_count: 0 });
}
function board() {
  const rows = all();
  const by = {};
  for (const t of rows) { const s = String(t.status || 'جديدة'); by[s] = (by[s] || 0) + 1; }
  const open = rows.filter((t) => OPEN.includes(String(t.status || '')));
  const won = rows.filter((t) => String(t.status) === 'فايزة');
  const lost = rows.filter((t) => String(t.status) === 'خاسرة');
  const sum = (arr, k) => r2(arr.reduce((a, t) => a + (Number(t[k]) || 0), 0));
  const upcoming = open.filter((t) => t.deadline).map(withDays)
    .filter((t) => t.days_left != null && t.days_left >= 0 && t.days_left <= 30)
    .sort((a, b) => a.days_left - b.days_left).slice(0, 12);
  const late = open.map(withDays).filter((t) => t.late).sort((a, b) => a.days_left - b.days_left).slice(0, 12);
  const ch = {};
  for (const t of rows) { const c = String(t.channel || 'غير محدد'); ch[c] = (ch[c] || 0) + 1; }
  const decided = won.length + lost.length;
  return {
    counts: { total: rows.length, open: open.length, won: won.length, lost: lost.length, by_status: by },
    money: {
      pipeline: sum(open, 'estimated_value'), won_value: sum(won, 'award_value'), lost_value: sum(lost, 'estimated_value'),
      our_open_prices: sum(open, 'price_total')
    },
    win_rate: decided ? r2((won.length / decided) * 100) : null,
    upcoming, late,
    by_channel: Object.keys(ch).map((k) => ({ channel: k, n: ch[k] })).sort((a, b) => b.n - a.n),
    recent_results: rows.filter((t) => CLOSED.includes(String(t.status || '')))
      .sort((a, b) => String(b.result_at || b.updated_at || '').localeCompare(String(a.result_at || a.updated_at || ''))).slice(0, 10)
      .map((t) => ({ code: t.code, title: t.title, status: t.status, award_value: t.award_value, lose_reason: t.lose_reason, lost_to: t.lost_to, result_at: t.result_at }))
  };
}
function card(code, nf) {
  const t = withDays(rowOrThrow(code, nf));
  const it = items(code);
  t.items = it.map((x) => Object.assign({}, x, { total: r2((Number(x.unit_price) || 0) * (Number(x.trips) || 1)) }));
  t.items_count = it.length;
  t.awarded_count = it.filter((x) => +x.awarded === 1).length;
  t.events = events(code);
  try { t.docs = D.db.prepare("SELECT id,kind,name,mime,size,created_at,created_by FROM attachments WHERE entity='tenders' AND ref_code=? ORDER BY id DESC").all(code); } catch (e) { t.docs = []; }
  try { t.contract_row = t.contract ? D.db.prepare('SELECT code,client,start_date,status,notice_days FROM open_contracts WHERE code=?').get(t.contract) : null; } catch (e) { t.contract_row = null; }
  try { t.offers = D.db.prepare('SELECT code,date,from_place,to_place,status,price,trucks_needed FROM offers WHERE 1=1' + D.noTest('offers') + ' AND notes LIKE ? ORDER BY id').all('%مناقصة ' + code + '%'); } catch (e) { t.offers = []; }
  return t;
}

// ---------- بنود التسعير (UJ-TN-4) ----------
function saveItem(t, b, u, bad) {
  if (String(t.status) === 'فايزة' && t.contract) throw bad('المناقصة اتحولت لعقد — بنود التسعير مقفولة. عدّل على الطلبات نفسها.');
  const seq = num(b.seq) || (items(t.code).length + 1);
  const rec = {
    tender: t.code, seq, from_place: clip(b.from_place, 160) || null, to_place: clip(b.to_place, 160) || null,
    truck_type: clip(b.truck_type, 80) || null, cargo: clip(b.cargo, 120) || null,
    tons: num(b.tons), trips: Math.max(1, Math.trunc(num(b.trips) || 1)),
    unit_price: num(b.unit_price), cost_price: num(b.cost_price), note: clip(b.note, 300) || null,
    updated_at: D.now(), updated_by: (u && u.username) || null
  };
  if (!rec.from_place && !rec.to_place && !rec.cargo && !b.note) throw bad('البند لازم يكون فيه مسار أو بضاعة على الأقل');
  let id = num(b.id);
  if (id) {
    const ex = D.db.prepare('SELECT id FROM tender_items WHERE id=? AND tender=?').get(id, t.code);
    if (!ex) throw bad('البند مش تابع للمناقصة دي');
    const keys = Object.keys(rec);
    D.db.prepare('UPDATE tender_items SET ' + keys.map((k) => k + '=?').join(',') + ' WHERE id=?').run(...keys.map((k) => rec[k]), id);
  } else {
    rec.created_at = D.now(); rec.created_by = (u && u.username) || null;
    const keys = Object.keys(rec);
    id = Number(D.db.prepare('INSERT INTO tender_items(' + keys.join(',') + ') VALUES(' + keys.map(() => '?').join(',') + ')').run(...keys.map((k) => rec[k])).lastInsertRowid);
  }
  const totals = recalc(t.code);
  if (OPEN.includes(String(t.status || '')) && String(t.status) === 'جديدة') D.db.prepare('UPDATE tenders SET status=? WHERE code=?').run('قيد التسعير', t.code);
  log(t.code, 'item_save', 'بند تسعير ' + (rec.from_place || '') + ' ← ' + (rec.to_place || '') + (rec.unit_price != null ? ' بسعر ' + rec.unit_price : ''), u);
  return { ok: true, id, totals };
}
function delItem(t, b, u, bad) {
  const id = num(b.id); if (!id) throw bad('مفيش بند محدد');
  const ex = D.db.prepare('SELECT * FROM tender_items WHERE id=? AND tender=?').get(id, t.code);
  if (!ex) throw bad('البند مش تابع للمناقصة دي');
  if (String(t.status) === 'فايزة' && t.contract) throw bad('المناقصة اتحولت لعقد — البنود مقفولة');
  D.db.prepare('DELETE FROM tender_items WHERE id=?').run(id);
  const totals = recalc(t.code);
  log(t.code, 'item_del', 'حذف بند تسعير (' + (ex.from_place || '') + ' ← ' + (ex.to_place || '') + ')', u);
  return { ok: true, totals };
}

// ---------- مراجعة التسعير (UJ-TN-4) ----------
function review(t, b, u, bad) {
  const action = String(b.action || '').trim();
  const it = items(t.code);
  if (action === 'request') {
    if (!it.length) throw bad('مفيش بنود تسعير — سعّر البنود الأول قبل ما تطلب مراجعة');
    D.db.prepare('UPDATE tenders SET review_state=?, status=?, review_note=?, updated_at=? WHERE code=?').run('مطلوب مراجعة', 'قيد المراجعة', clip(b.note, 300) || null, D.now(), t.code);
    log(t.code, 'review_request', 'طلب مراجعة التسعير' + (b.note ? ': ' + clip(b.note, 200) : ''), u);
    alert(REVIEW, t, { title: 'مناقصة محتاجة مراجعة تسعير', body: t.code + ' • ' + (t.title || '') + ' • عرضنا ' + (t.price_total || 0) });
    return { ok: true, status: 'قيد المراجعة' };
  }
  if (action === 'approve' || action === 'reject') {
    if (!REVIEW.includes(u.role)) throw bad('مراجعة التسعير للإدارة والمدير المالي');
    if (!it.length) throw bad('مفيش بنود تسعير');
    const t2 = row(t.code);
    if (action === 'approve') {
      if (!(Number(t2.price_total) > 0)) throw bad('إجمالي العرض صفر — سعّر البنود الأول');
      if (Number(t2.cost_total) > 0 && Number(t2.price_total) < Number(t2.cost_total) && !clip(b.note, 300)) throw bad('العرض أقل من التكلفة المتوقعة — اكتب سبب الاعتماد في الملاحظة');
      D.db.prepare('UPDATE tenders SET review_state=?, status=?, reviewed_by=?, reviewed_at=?, review_note=?, updated_at=? WHERE code=?')
        .run('تمت المراجعة', 'جاهزة للتقديم', who(u), D.now(), clip(b.note, 300) || null, D.now(), t.code);
      log(t.code, 'review_approve', 'اعتماد التسعير بإجمالي ' + t2.price_total + (b.note ? ' — ' + clip(b.note, 200) : ''), u);
      alert(['sales'], t, { title: 'مناقصة جاهزة للتقديم', body: t.code + ' • ' + (t.title || '') });
      return { ok: true, status: 'جاهزة للتقديم' };
    }
    D.db.prepare('UPDATE tenders SET review_state=?, status=?, reviewed_by=?, reviewed_at=?, review_note=?, updated_at=? WHERE code=?')
      .run('لسه', 'قيد التسعير', who(u), D.now(), clip(b.note, 300) || null, D.now(), t.code);
    log(t.code, 'review_reject', 'رفض مراجعة التسعير' + (b.note ? ': ' + clip(b.note, 200) : ''), u);
    alert(['sales'], t, { title: 'مراجعة التسعير اترفضت', body: t.code + ' • ' + (t.title || '') + (b.note ? ' • ' + clip(b.note, 120) : '') });
    return { ok: true, status: 'قيد التسعير' };
  }
  throw bad('إجراء المراجعة غير معروف');
}

// ---------- التقديم: مين قدّم وامتى (UJ-TN-5) ----------
function submit(t, b, u, bad) {
  if (CLOSED.includes(String(t.status || ''))) throw bad('المناقصة مقفولة (' + t.status + ') — التقديم مش متاح');
  if (!items(t.code).length) throw bad('مفيش بنود تسعير — التقديم من غير تسعير مرفوض');
  const by = clip(b.by, 120) || who(u);
  const at = clip(b.at, 10) || today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(at)) throw bad('تاريخ التقديم لازم يكون YYYY-MM-DD');
  if (t.deadline && at > String(t.deadline).slice(0, 10)) throw bad('تاريخ التقديم بعد آخر ميعاد (' + String(t.deadline).slice(0, 10) + ') — سجّل التقديم المتأخر كملاحظة مش كتقديم');
  const method = clip(b.method, 60) || null;
  D.db.prepare('UPDATE tenders SET status=?, submitted_by=?, submitted_at=?, submission_ref=?, submission_method=?, updated_at=? WHERE code=?')
    .run('تم التقديم', by, at, clip(b.ref, 120) || null, method, D.now(), t.code);
  log(t.code, 'submit', 'تقديم المناقصة — قدّمها ' + by + (b.ref ? ' • إيصال ' + clip(b.ref, 60) : '') + (method ? ' • ' + method : ''), u);
  alert(['admin', 'executive'], t, { title: 'مناقصة اتقدمت', body: t.code + ' • ' + (t.title || '') + ' • ' + by });
  return { ok: true, status: 'تم التقديم', submitted_by: by, submitted_at: at };
}

// ---------- النتيجة: فوز/خسارة/إلغاء (UJ-TN-6/7/9) ----------
function result(t, b, u, bad) {
  const res = String(b.result || '').trim();
  const now = D.now();
  if (res === 'win') {
    const val = num(b.award_value);
    if (!(val > 0)) throw bad('قيمة الترسية مطلوبة عند الفوز');
    const pick = Array.isArray(b.items) ? b.items : [];
    D.tx(() => {
      for (const x of pick) {
        const id = num(x.id); if (!id) continue;
        const it = D.db.prepare('SELECT * FROM tender_items WHERE id=? AND tender=?').get(id, t.code); if (!it) continue;
        const p = num(x.price);
        D.db.prepare('UPDATE tender_items SET awarded=1, awarded_price=?, updated_at=? WHERE id=?').run(p != null ? p : it.unit_price, now, id);
      }
      D.db.prepare('UPDATE tenders SET status=?, result_at=?, award_value=?, award_note=?, lost_to=NULL, updated_at=? WHERE code=?')
        .run('فايزة', clip(b.at, 10) || today(), val, clip(b.note, 500) || null, now, t.code);
      log(t.code, 'result_win', 'فوز المناقصة بقيمة ترسية ' + val + (b.note ? ' — ' + clip(b.note, 200) : ''), u);
    });
    alert(['admin', 'executive', 'sales'], t, { title: 'مناقصة فايزة', body: t.code + ' • ' + (t.title || '') + ' • ' + val });
    return { ok: true, status: 'فايزة' };
  }
  if (res === 'lose') {
    const why = clip(b.lose_reason, 80);
    if (!why) throw bad('سبب الخسارة مطلوب — عشان نتعلم من اللي جاي');
    D.db.prepare('UPDATE tenders SET status=?, result_at=?, lose_reason=?, lose_note=?, lost_to=?, updated_at=? WHERE code=?')
      .run('خاسرة', clip(b.at, 10) || today(), why, clip(b.lose_note, 500) || null, clip(b.lost_to, 160) || null, now, t.code);
    log(t.code, 'result_lose', 'خسارة المناقصة — السبب: ' + why + (b.lost_to ? ' • الفايز: ' + clip(b.lost_to, 80) : ''), u);
    alert(['admin', 'executive', 'sales'], t, { title: 'مناقصة خاسرة', body: t.code + ' • ' + why });
    return { ok: true, status: 'خاسرة' };
  }
  if (res === 'cancel' || res === 'withdraw') {
    const st = res === 'cancel' ? 'ملغاة' : 'مسحوبة';
    D.db.prepare('UPDATE tenders SET status=?, result_at=?, lose_note=?, updated_at=? WHERE code=?').run(st, clip(b.at, 10) || today(), clip(b.note, 500) || null, now, t.code);
    log(t.code, 'result_' + res, st + (b.note ? ' — ' + clip(b.note, 200) : ''), u);
    return { ok: true, status: st };
  }
  throw bad('نوع النتيجة غير معروف (win / lose / cancel / withdraw)');
}

// ---------- التحويل لعقد مفتوح وطلبات (UJ-TN-8) ----------
function nextContractCode() {
  const y = new Date().getFullYear(); const pre = 'OC-' + y + '-';
  const r = D.db.prepare('SELECT code FROM open_contracts WHERE code LIKE ? ORDER BY code DESC LIMIT 1').get(pre + '%');
  const n = r ? parseInt(String(r.code).slice(pre.length), 10) || 0 : 0;
  return pre + String(n + 1).padStart(4, '0');
}
function convert(t, b, u, bad) {
  if (String(t.status) !== 'فايزة') throw bad('التحويل لعقد وطلبات بعد الفوز بس (الحالة الحالية: ' + t.status + ')');
  if (t.contract) { const oc = D.db.prepare('SELECT * FROM open_contracts WHERE code=?').get(t.contract); return { ok: true, already: true, contract: t.contract, contract_row: oc || null }; }
  if (!t.issuer_party) throw bad('اربط الجهة بعميل مسجّل الأول (حقل «الجهة كعميل مسجّل») — العقد والطلبات بتتفتح على العميل');
  const cl = D.db.prepare('SELECT code,name,type FROM parties WHERE 1=1' + D.noTest('parties') + ' AND code=?').get(t.issuer_party);
  if (!cl) throw bad('العميل المسجّل مش موجود في الأطراف');
  let list = items(t.code).filter((x) => +x.awarded === 1);
  if (!list.length) list = items(t.code).filter((x) => Number(x.unit_price) > 0);   // لو محدش اتحدد فايز: كل المسعّر
  if (!list.length) throw bad('مفيش بنود مسعّرة للتحويل — سعّر بنود المناقصة الأول');
  const now = D.now(); const start = today();
  try { require('./opencontracts').ensure(); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'tenders.js:256' }); } catch (x) {} }   // جدول العقود المفتوحة وعمود العقد على الطلبات (المصدر واحد)
  const out = D.tx(() => {
    const ocCode = nextContractCode();
    D.db.prepare('INSERT INTO open_contracts (code,client,start_date,end_date,notice_days,status,notes,pricing_basis,created_at,created_by,updated_at,updated_by,is_test) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,0)')
      .run(ocCode, cl.code, start, null, 30, 'active', 'من مناقصة ' + t.code + (t.ref_no ? ' (رقم ' + t.ref_no + ')' : '') + ' — ' + (t.title || ''), 'agreed', now, u.username, now, u.username);
    const made = [];
    for (const x of list) {
      const price = Number(x.awarded_price != null && x.awarded_price !== '' ? x.awarded_price : x.unit_price) || null;
      // 2026-12-25 (SERVICE-STOP-NOT-ON-ALL-CREATION-PATHS): حارس واحد قبل الحفظ.
      // DEF-087 (٣١ ديسمبر ٢٠٢٦ — رد لثقب، مش قاعدة جديدة): البوابة كانت بتتنادى **بلا شرط دفع** لأن بند المناقصة
      // مالوش حقل شرط دفع، فكل مناقصة بتتحسب كاش ⇒ عميل آجل فوق حده بيعدّي من غير ما البوابة تشوف حده.
      // المصدر زي transportplans.js:414: شرط دفع عقد العميل لو موجود، وإلا من أيام الائتمان المتفق عليها
      // (صفر يوم = كاش زي ما النظام بيعرّفه). الافتراضي «صفر ائتمان» ما اتغيّرش — الثقب اللي اتسد هو تجاهل الشرط.
      const _payTerms = (() => {
        try {
          const _db = require('./db').db;
          const c = _db.prepare("SELECT pay_terms FROM client_contracts WHERE UPPER(COALESCE(party_code,''))=UPPER(?) AND COALESCE(status,'')<>'ملغى' ORDER BY id DESC LIMIT 1").get(String(cl.code));
          if (c && String(c.pay_terms || '').trim()) return String(c.pay_terms).trim();
          const pp = _db.prepare('SELECT credit_days FROM parties WHERE code=?').get(String(cl.code));
          return (+(pp && pp.credit_days) || 0) > 0 ? 'آجل' : 'كاش';
        } catch (e) { return null; }
      })();
      require('./createguard').guard(cl.code, u, x || {}, { value: Number(price) || 0, where: 'tenders.convert', payTerms: _payTerms });
      const code = D.insert('offers', {
        date: start, client: cl.code, from_place: x.from_place || null, to_place: x.to_place || null,
        cargo: x.cargo || null, truck_type: x.truck_type || null, tons: x.tons || null,
        trucks_needed: Math.max(1, Math.trunc(Number(x.trips) || 1)),
        unit: 'طن', calc: 'بالوزن (طن)', qty_plan: x.tons || null, weigh_tol: 0.003,
        // 2026-12-25 (قرار محمد ٦:٤٥ م): العرض بيتعمل ويتحفظ عادي — بس **مش اتفاق ملزم**.
        // مكان البوابة = الانتقال لـ«تم الاتفاق» (D.update)، فالمولّد من مناقصة بيبدأ «جديد»
        // وبيمشي على نفس مسار اعتماد السعر + القبول زي أي عرض تاني.
        price, status: 'جديد', open_contract: ocCode, price_basis: 'شامل',
        notes: 'من مناقصة ' + t.code + ' — ' + (t.title || '') + (t.ref_no ? ' (رقم ' + t.ref_no + ')' : '') + ' — بند ' + (x.seq || '')
      }, u.username);
      made.push(code);
    }
    D.db.prepare('UPDATE tenders SET contract=?, offers_count=?, updated_at=? WHERE code=?').run(ocCode, made.length, now, t.code);
    log(t.code, 'convert', 'تحويل لعقد مفتوح ' + ocCode + ' و' + made.length + ' طلب (' + made.join('، ') + ')', u);
    try { D.audit(u.username, 'tender_convert', 'tenders', t.code, { contract: ocCode, offers: made }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'tenders.js:276' }); } catch (x) {} }
    try { AL.log({ action: 'create', entity: 'open_contracts', entity_id: ocCode, username: u.username, role: u.role, detail: 'من مناقصة ' + t.code }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'tenders.js:277' }); } catch (x) {} }
    return { ok: true, contract: ocCode, offers: made };
  });
  alert(['admin', 'executive', 'sales', 'operations'], t, { title: 'مناقصة اتحولت لعقد وطلبات', body: t.code + ' → عقد ' + out.contract + ' • ' + out.offers.length + ' طلب' });
  return out;
}

// ---------- تنبيهات مواعيد التقديم (UJ-TN-2) ----------
function dueList(withinDays) {
  const w = Number(withinDays) > 0 ? Number(withinDays) : 30;
  return openList().filter((t) => t.deadline).map(withDays).filter((t) => t.days_left != null && t.days_left <= w).sort((a, b) => a.days_left - b.days_left);
}
function remindOnce() {
  const marks = [7, 3, 1, 0];
  let sent = 0;
  for (const t of openList()) {
    if (!t.deadline) continue;
    const d = daysBetween(today(), t.deadline);
    if (!marks.includes(d)) continue;
    const key = 'remind:' + String(t.deadline).slice(0, 10) + ':' + d;
    const seen = D.db.prepare('SELECT 1 x FROM tender_events WHERE tender=? AND kind=? LIMIT 1').get(t.code, key);
    if (seen) continue;
    const label = d === 0 ? 'آخر ميعاد التقديم النهاردة' : 'فاضل ' + d + ' يوم على آخر ميعاد تقديم';
    try {
      NT.safe(() => NT.notify(staffRoles(['admin', 'executive', 'sales']), { title: 'مناقصة: ' + label, body: t.code + ' • ' + (t.title || '') + ' • ' + String(t.deadline).slice(0, 10), url: '/staff/#/tenders/' + encodeURIComponent(t.code), type: 'tenders', tag: 'tn-' + t.code + '-' + d }));
      D.db.prepare('INSERT INTO tender_events(tender,at,kind,note,by,by_name) VALUES(?,?,?,?,?,?)').run(t.code, D.now(), key, label, 'system', 'النظام');
      sent++;
    } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'tenders.js:304' }); } catch (x) {} }
  }
  return sent;
}
let timer = null;
function start() {
  if (timer) return;
  const tick = () => { try { remindOnce(); } catch (e) { console.error('tenders remind', e.message); } };
  setTimeout(tick, 60 * 1000);
  timer = setInterval(tick, 6 * 60 * 60 * 1000);
  if (timer.unref) timer.unref();
}

// ---------- المسارات ----------
async function route(ctx) {
  const { p, method, u, send, readBody, bad, forbid, nf } = ctx;
  if (!p || p[0] !== 'tenders') return false;
  const sub = p[1] ? String(p[1]) : '';
  if (!sub) return false;                       // /api/tenders نفسها = الكيان العام (إنشاء/قراءة القايمة)
  if (!u) throw forbid('محتاج تسجيل دخول');
  if (!READ.includes(u.role)) throw forbid('المناقصات مش من صلاحيتك');

  if (method === 'GET' && sub === 'board') { send(ctx.res, 200, board()); return true; }
  if (method === 'GET' && sub === 'due') { send(ctx.res, 200, { rows: dueList(ctx.url && ctx.url.searchParams.get('days')) }); return true; }
  if (method === 'GET' && p[2] === 'card') { send(ctx.res, 200, card(decodeURIComponent(sub), nf)); return true; }
  if (method === 'GET' && p[2] === 'events') { const t = rowOrThrow(decodeURIComponent(sub), nf); send(ctx.res, 200, { events: events(t.code) }); return true; }

  if (method === 'POST' && p[2]) {
    const t = rowOrThrow(decodeURIComponent(sub), nf);
    const act = String(p[2]);
    const b = await readBody(ctx.req);
    const need = act === 'review' ? REVIEW : (act === 'convert' ? DECIDE : WRITE);
    if (!need.includes(u.role)) throw forbid('الإجراء ده مش من صلاحيتك');
    if (act === 'items') { send(ctx.res, 200, b.delete ? delItem(t, b, u, bad) : saveItem(t, b, u, bad)); return true; }
    if (act === 'review') { send(ctx.res, 200, review(t, b, u, bad)); return true; }
    if (act === 'submit') { send(ctx.res, 200, submit(t, b, u, bad)); return true; }
    if (act === 'result') { send(ctx.res, 200, result(t, b, u, bad)); return true; }
    if (act === 'convert') { send(ctx.res, 200, convert(t, b, u, bad)); return true; }
    if (act === 'note') {
      const n = clip(b.note, 500); if (!n) throw bad('اكتب الملاحظة الأول');
      log(t.code, 'note', n, u); send(ctx.res, 200, { ok: true }); return true;
    }
    throw nf('إجراء غير معروف');
  }
  return false;
}

module.exports = { route, start, board, card, items, recalc, dueList, remindOnce, convert, submit, result, review, OPEN, CLOSED, WRITE, READ, REVIEW, DECIDE };
