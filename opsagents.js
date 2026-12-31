'use strict';
// opsagents.js — وكلاء التشغيل (بند 584 و585 من قايمة العمل، أمر محمد 2026-12-18 عبر Main)
//
// القاعدة اللي مش قابلة للتفاوض:
//   ١) صفر إرسال تلقائي لأي حد. كل مخرج للعميل مسودة، والموافقة بشر.
//   ٢) صفر قرار مالي تلقائي. التسعير اقتراح، والإسناد اقتراح — الاعتماد بضغطة من المشغّل.
//   ٣) كل وكيل بيسجل اقتراحه وسببه (agent_suggestions.reason + agent_runs).
//   ٤) كل وكيل له مفتاح إيقاف من الإعدادات (agent_*_on) — والتوجل بيتسجل في audit.
//
// الوكيل هنا محرك قواعد على بيانات التشغيل نفسها. مفيش أي موديل خارجي، ومفيش أي بيانات بتطلع من السيرفر.
// كل وكيل بيشتغل على قاعدة فاضية من غير ما يفترض وجود بيانات: يرجّع أصفار ورسالة، لا يرمي.

const D = require('./db');

const TZ = 'Africa/Cairo';
const ISO = (ms) => new Date(ms).toISOString();
const NI = require('./numinput');   // أرقام عربية/فواصل — قراءة آمنة
const num = (v) => { const n = NI.toNum(v); return n == null ? 0 : n; };
const money = (v) => { const n = NI.toMoney(v); return n == null ? 0 : n; };

// ترتيب البناء اللي محمد حدده: التسعير → التحصيل → الحركة → الإسناد → المتابعة → الوصول
const AGENTS = {
  pricing: { key: 'pricing', name: 'وكيل التسعير', flag: 'agent_pricing_on', order: 1,
    what: 'يقترح سعر لكل طلب من المعادلة المعتمدة (شرائح الكيلومتر + السولار + الوعر + النوع)، ويقول السبب في سطر. مابيرسلش عرض من نفسه.' },
  collect: { key: 'collect', name: 'وكيل التحصيل', flag: 'agent_collect_on', order: 2,
    what: 'يطلّع المتأخرات وأعمار التأخير، ويجهّز رسالة تذكير للعميل — مسودة مش إرسال.' },
  movement: { key: 'movement', name: 'وكيل الحركة', flag: 'agent_move_on', order: 3,
    what: 'رصد توقف، خروج عن الطريق، تأخير، وتوقع وصول (ETA) — التنبيه للمشغّل ومسودة رد للعميل، مش إرسال.' },
  assign: { key: 'assign', name: 'وكيل الإسناد', flag: 'agent_assign_on', order: 4,
    what: 'يقترح عربية لكل نقلة من المتاح والقريب والمطابق، والمشغّل هو اللي بيوافق.' },
  eta: { key: 'eta', name: 'توقع الوصول (ETA)', flag: 'agent_eta_on', order: 6,
    what: 'يحسب وقت الوصول المتوقع لكل نقلة بتبعت نقاط تتبع: المسافة المتبقية من آخر نقطة ÷ متوسط السرعة، والساعة المتوقعة.' },
  followup: { key: 'followup', name: 'وكيل المتابعة', flag: 'agent_followup_on', order: 5,
    what: 'عملاء ساكتين، متابعات مستحقة، وعروض بلا رد — مسودة متابعة مش إرسال.' }
};

const DEFAULTS = {
  agent_stop_minutes: 60,        // توقف أكتر من ساعة في غير نقطة تحميل/تفريغ
  agent_stop_radius_km: 3,       // حدود نقطة التحميل/التفريغ
  agent_deviation_km: 25,        // انحراف عن المسار المتوقع
  agent_delay_hours: 4,          // تأخير عن الميعاد المتوقع
  agent_eta_avg_kmh: 45,         // متوسط سرعة التوقع لو مفيش بيانات حركة كافية
  agent_collect_min_days: 1,     // أقل أيام تأخير تظهر في التحصيل
  agent_followup_idle_days: 14   // عميل ساكت أكتر من كده
};


// كل فشل بيتسجل — مفيش catch فاضي. حارس البلع في test/swallow-write بيتأكد من ده.
function logErr(e, where) {
  const msg = String((e && e.message) || e).slice(0, 200);
  try { console.error('opsagents ' + where + ': ' + msg); } catch (e2) { console.error('opsagents log fail'); }
  try {
    require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'opsagents-errors.log'),
      JSON.stringify({ at: new Date().toISOString(), where: where, error: msg }) + String.fromCharCode(10), { mode: 0o600 });
  } catch (e3) { console.error('opsagents file log fail: ' + String((e3 && e3.message) || e3)); }
}

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS agent_suggestions(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent TEXT NOT NULL,
    kind TEXT NOT NULL,
    ref_entity TEXT,
    ref_code TEXT,
    title TEXT,
    reason TEXT,
    payload TEXT,
    score REAL,
    status TEXT NOT NULL DEFAULT 'pending',
    decided_by TEXT,
    decided_at TEXT,
    decision_note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT,
    dedupe TEXT UNIQUE
  )`);
  D.db.exec('CREATE INDEX IF NOT EXISTS agent_suggestions_status ON agent_suggestions(status, agent)');
  // 2026-12-21 (روستر الأقسام): مراجعة المسؤول قبل الاعتماد + تصعيد الفلوس للمالك.
  // ALTER مضمون لو العمود مش موجود، ومسكوب لو موجود — نفس نمط ترقيات الأعمدة في db.js.
  for (const [c, t] of [['review_state', 'TEXT'], ['reviewed_by', 'TEXT'], ['reviewed_at', 'TEXT'], ['escalated_to', 'TEXT']]) {
    try { D.db.exec('ALTER TABLE agent_suggestions ADD COLUMN ' + c + ' ' + t); } catch (e) { /* موجود بالفعل */ }
  }
  D.db.exec(`CREATE TABLE IF NOT EXISTS agent_runs(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    agent TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ms INTEGER,
    scanned INTEGER,
    made INTEGER,
    note TEXT
  )`);
}
ensure();

function cfgNum(k) {
  try { const s = D.getSettings(); const v = s[k]; const n = +v; return Number.isFinite(n) && n > 0 ? n : DEFAULTS[k]; } catch (e) { return DEFAULTS[k]; }
}

// 2026-12-18 (قرار محمد عبر Main): كل وكيل بيترفع **مقفول افتراضيًا**.
// أول تشغيل بيبقى قرار انسان من الشاشة، مش حاجة بتحصل لوحدها على بيانات حقيقية.
function isOn(key) {
  const a = AGENTS[key]; if (!a) return false;
  try {
    const s = D.getSettings(); const v = s[a.flag];
    return v === true || v === 1 || v === '1' || v === 'true';
  } catch (e) { return false; }
}

function setOn(key, on, user) {
  const a = AGENTS[key]; if (!a) { const e = new Error('وكيل غير معروف'); e.status = 400; throw e; }
  D.setSetting(a.flag, !!on, user);
  try { D.audit(user, on ? 'agent_on' : 'agent_off', 'agent_suggestions', a.key, { flag: a.flag }); } catch (e) { logErr(e, 'setOn.audit'); }
  return isOn(key);
}

function logRun(agent, startedMs, scanned, made, note) {
  try { D.db.prepare('INSERT INTO agent_runs(agent,started_at,ms,scanned,made,note) VALUES(?,?,?,?,?,?)')
    .run(agent, ISO(startedMs), Date.now() - startedMs, scanned | 0, made | 0, note ? String(note).slice(0, 300) : null); } catch (e) { logErr(e, 'logRun'); }
}

// اقتراح واحد لكل (وكيل + مرجع + نوع + يوم) — الرفض مايتكررش تلقائيًا في نفس اليوم
function putSuggestion(s) {
  const now = new Date().toISOString();
  const ex = D.db.prepare('SELECT id,status FROM agent_suggestions WHERE dedupe=?').get(s.dedupe);
  if (ex) {
    if (ex.status !== 'pending') return 0;
    D.db.prepare('UPDATE agent_suggestions SET title=?,reason=?,payload=?,score=?,updated_at=? WHERE id=?')
      .run(s.title || null, s.reason || null, JSON.stringify(s.payload || {}), num(s.score), now, ex.id);
    return ex.id;
  }
  // 2026-12-21: السقف اليومي والشهري لكل وكيل — بيتحسب هنا عشان مفيش وكيل يعدّي سقفه
  // من أي مسار (دورة مجدولة أو تشغيل يدوي). الاقتراح الموجود بالفعل بيتحدث ومش بيتحسب.
  const hit = capHit(s.agent);
  if (hit) { try { logRun(s.agent, Date.now(), 0, 0, 'CAP ' + hit.cap + ' ' + hit.used + '/' + hit.limit); } catch (e) { } return 0; }
  const r = D.db.prepare('INSERT INTO agent_suggestions(agent,kind,ref_entity,ref_code,title,reason,payload,score,status,created_at,updated_at,dedupe) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(s.agent, s.kind, s.ref_entity || null, s.ref_code || null, s.title || null, s.reason || null, JSON.stringify(s.payload || {}), num(s.score), 'pending', now, now, s.dedupe);
  return Number(r.lastInsertRowid || 0);
}

function today() { try { return require('./compute').todayISO(); } catch (e) { return new Date().toISOString().slice(0, 10); } }

// ---------------------------------------------------------------- وكيل التسعير
// المدخل: طلبات لسه ملهاش سعر (جديد / ناقص بيانات). المخرج: اقتراح سعر + سطر سبب + تفصيل الشرائح.
// المعادلة نفسها من pricing.js (المعتمدة): شرائح الكيلومتر + معامل السولار + الوعر + النوع + الوزن.
function priceOne(offer, cfg, quoteFn, bad) {
  const input = { from: offer.from_place, to: offer.to_place, tons: num(offer.tons) || num(offer.load_gross_ton) };
  if (offer.truck_type) input.truck_type = offer.truck_type;
  if (offer.rough_km) input.rough_km = num(offer.rough_km);
  let q = null, kmFrom = 'catalog';
  try { q = quoteFn(cfg, input, bad); }
  catch (e) {
    // 2026-12-18: أماكن الطلب ممكن تكون نص حر أو كود مكان لسه مش في كتالوج المسافات.
    // في الحالة دي بنسعّر بمسافة الطلب المسجلة (distance_km) ونقول في السبب إن المسافة من الطلب مش من الكتالوج.
    const km = num(offer.distance_km);
    if (!(km > 0)) throw e;
    const inp2 = Object.assign({}, input, { km: km }); delete inp2.from; delete inp2.to;
    q = quoteFn(cfg, inp2, bad); kmFrom = 'request';
  }
  if (!q || !(q.price > 0)) return null;
  if (q.on_request) return { on_request: true, label: q.label || '', note: q.note || '' };
  const lines = Array.isArray(q.lines) ? q.lines : [];
  const bits = [];
  if (q.km) bits.push(q.km + ' كم' + (q.km_auto ? ' (من كتالوج المسافات)' : ''));
  if (q.per_ton) bits.push(money(q.per_ton).toLocaleString('en-US') + ' ج/طن');
  if (q.trucks > 1) bits.push(q.trucks + ' عربية');
  if (q.truck_capacity) bits.push('حمولة ' + money(q.truck_capacity) + ' طن');
  const fuel = lines.find((l) => /وقود|سولار/.test(String(l.label || '')));
  const rough = lines.find((l) => /وعر/.test(String(l.label || '')));
  const reason = 'من معادلة التسعير المعتمدة: ' + (bits.join(' · ') || 'شرائح المسافة') + (kmFrom === 'request' ? ' · المسافة من الطلب' : '')
    + (fuel ? ' · ' + fuel.label : '') + (rough ? ' · ' + rough.label : '');
  return { price: money(q.price), per_ton: money(q.per_ton), km: q.km, km_auto: !!q.km_auto, km_source: kmFrom, tons: q.tons,
    trucks: q.trucks || 1, capacity: q.truck_capacity || null, lines: lines.slice(0, 12), reason };
}

function sweepPricing() {
  const t0 = Date.now();
  let PR, cfg, c;
  try { PR = require('./pricing'); cfg = PR.get(); c = require('./compute').computeAll(); }
  catch (e) {
    const err = String((e && e.message) || e).slice(0, 140);
    logRun('pricing', t0, 0, 0, 'QUERY_ERROR: ' + err);
    return { scanned: 0, made: 0, error: err, skipped: [] };
  }
  const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
  const rows = (c.R.offers || []).filter((o) => ['جديد', 'ناقص بيانات'].includes(String(o.status || '').trim()) && !(num(o.price) > 0));
  let made = 0; const skipped = [];
  for (const o of rows.slice(0, 80)) {
    let r = null;
    try { r = priceOne(o, cfg, PR.quote, bad); } catch (e) { skipped.push(o.code + ': ' + String(e.message || e).slice(0, 90)); continue; }
    if (!r) { skipped.push(o.code + ': مفيش سعر من المعادلة'); continue; }
    if (r.on_request) { skipped.push(o.code + ': نوع بيتسعّر بعد المعاينة (' + r.label + ')'); continue; }
    const id = putSuggestion({
      agent: 'pricing', kind: 'price', ref_entity: 'offers', ref_code: o.code,
      title: 'سعر مقترح ' + r.price.toLocaleString('en-US') + ' ج — ' + (o.client_name || '') + ' ' + (o.from_place || '') + ' ← ' + (o.to_place || ''),
      reason: r.reason, payload: Object.assign({}, r, { status: o.status }), score: 1,
      dedupe: 'pricing|offers|' + o.code + '|' + today()
    });
    if (id) made++;
  }
  logRun('pricing', t0, rows.length, made, skipped.length ? 'skipped: ' + skipped.slice(0, 6).join(' ; ') : '');
  return { scanned: rows.length, made: made, error: null, skipped: skipped.slice(0, 12) };
}


// ---------------------------------------------------------------- وكيل التحصيل
// المدخل: نفس أرقام شاشة «أعمار المديونيات» (compute.aging) — مرجع واحد، مفيش حساب تاني يخالفها.
// المخرج: اقتراح لكل عميل عليه متأخرات + مسودة تذكير مكتوبة. **مفيش إرسال** — النسخ واتساب/إيميل بيد الإنسان.
const AGING_LABELS = [['b0', 'حتى ٣٠ يوم'], ['b30', '٣١–٦٠ يوم'], ['b60', '٦١–٩٠ يوم'], ['b90', 'أكتر من ٩٠ يوم']];

function collectDraft(r, company) {
  const n = (v) => Math.round((+v || 0)).toLocaleString('en-US');
  const parts = AGING_LABELS.filter(([k]) => (+r[k] || 0) > 0).map(([k, l]) => l + ': ' + n(r[k]) + ' ج');
  const lines = [];
  lines.push('مساء الخير ' + String(r.name || '').trim() + '،');
  lines.push('معاك ' + (company || 'ديزل') + '. عندنا مستحقات متأخرة على حسابك بإجمالي ' + n(r.total) + ' جنيه.');
  if (parts.length) lines.push('التفصيل بالأعمار: ' + parts.join(' · ') + '.');
  if (+r.credit_days > 0) lines.push('مدة السداد المتفق عليها ' + (+r.credit_days) + ' يوم، والمبلغ ده اتعدّى ميعاده.');
  lines.push('لو تحب نبعتلك كشف حساب مفصّل بالفواتير والرحلات، قول لنا ونبعته. ولو تحب نرتب خطة سداد على دفعات، إحنا جاهزين.');
  lines.push('شكرًا لتعاملك معانا.');
  return lines.join('\n');
}

function collectReason(r) {
  const n = (v) => Math.round((+v || 0)).toLocaleString('en-US');
  const bits = ['متأخر ' + n(r.total) + ' ج'];
  const worst = (+r.b90 > 0) ? 'أكتر من ٩٠ يوم' : (+r.b60 > 0) ? '٦١–٩٠ يوم' : (+r.b30 > 0) ? '٣١–٦٠ يوم' : 'حتى ٣٠ يوم';
  bits.push('أقدم شريحة: ' + worst);
  if (+r.b90 > 0) bits.push(n(r.b90) + ' ج منها فوق ٩٠ يوم');
  if (r.over) bits.push('تجاوز الجدارة الائتمانية');
  if (+r.credit_days > 0) bits.push('شروط الدفع ' + (+r.credit_days) + ' يوم');
  return bits.join(' · ');
}

function sweepCollect() {
  const t0 = Date.now();
  let A;
  try { A = require('./compute').aging(); }
  catch (e) {
    const err = String((e && e.message) || e).slice(0, 140);
    logRun('collect', t0, 0, 0, 'QUERY_ERROR: ' + err);
    return { scanned: 0, made: 0, error: err, skipped: [] };
  }
  const rows = (A.rows || []).filter((r) => (+r.total || 0) > 0);
  const minDays = cfgNum('agent_collect_min_days');
  let made = 0;
  const skipped = [];
  for (const r of rows.slice(0, 120)) {
    if (!(+r.total > 0)) continue;
    if (minDays > 1 && !(+r.b30 > 0 || +r.b60 > 0 || +r.b90 > 0)) { skipped.push(r.code + ': داخل المهلة'); continue; }
    const id = putSuggestion({
      agent: 'collect', kind: 'reminder', ref_entity: 'parties', ref_code: r.code,
      title: 'تذكير دفع ' + Math.round(r.total).toLocaleString('en-US') + ' ج — ' + (r.name || r.code),
      reason: collectReason(r),
      payload: { total: r.total, b0: r.b0, b30: r.b30, b60: r.b60, b90: r.b90, credit_days: r.credit_days, over: !!r.over, phone: r.phone || '', sales_name: r.sales_name || '', draft: collectDraft(r) },
      score: +r.total || 0,
      dedupe: 'collect|parties|' + r.code + '|' + today()
    });
    if (id) made++;
  }
  logRun('collect', t0, rows.length, made, skipped.length ? 'skipped: ' + skipped.slice(0, 5).join(' ; ') : '');
  return { scanned: rows.length, made: made, total_overdue: A.totals ? A.totals.total : null, error: null, skipped: skipped.slice(0, 8) };
}


// ---------------------------------------------------------------- وكيل الحركة (بند 585)
// المدخل: نقاط التتبع اللي التطبيق بيسجلها (track_points). المخرج: تنبيه للمشغل + مسودة رد للعميل.
// مفيش ارسال: التنبيه بيظهر في الشاشة، والمسودة بتتنسخ بيد المشغل.
const R_EARTH = 6371;
function havKm(a, b) {
  const dLat = (b.lat - a.lat) * Math.PI / 180, dLng = (b.lng - a.lng) * Math.PI / 180;
  const la1 = a.lat * Math.PI / 180, la2 = b.lat * Math.PI / 180;
  const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(la1) * Math.cos(la2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}
function offLineKm(pt, a, b) {
  const kx = 111.32 * Math.cos((a.lat + b.lat) / 2 * Math.PI / 180), ky = 110.57;
  const bx = (b.lng - a.lng) * kx, by = (b.lat - a.lat) * ky;
  const px = (pt.lng - a.lng) * kx, py = (pt.lat - a.lat) * ky;
  const L2 = bx * bx + by * by;
  if (!L2) return Math.sqrt(px * px + py * py);
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / L2));
  const cx = bx * t, cy = by * t;
  return Math.sqrt((px - cx) * (px - cx) + (py - cy) * (py - cy));
}
function stopSpan(points) {
  const p = (points || []).filter((x) => Number.isFinite(+x.lat) && Number.isFinite(+x.lng) && Number.isFinite(+x.ts));
  if (!p.length) return { minutes: 0, at: null };
  let best = 0, at = null, runStart = null;
  for (let i = 0; i < p.length; i++) {
    const slow = !(+p[i].speed > 5);
    if (slow) { if (runStart == null) runStart = p[i].ts; const mins = (p[i].ts - runStart) / 60000; if (mins > best) { best = mins; at = p[i]; } }
    else runStart = null;
  }
  return { minutes: Math.round(best), at };
}
function etaFrom(points, destKm, avgKmh) {
  const p = (points || []).filter((x) => Number.isFinite(+x.lat));
  if (!p.length) return null;
  const speed = +avgKmh > 0 ? +avgKmh : 45;
  return { hours: destKm > 0 ? Math.round((destKm / speed) * 10) / 10 : 0, avg_kmh: speed };
}


function movementDraft(op, a) {
  if (a.kind === 'stop') return 'مساء الخير ' + (op.client_name || '') + '،\nعربية الشحنة واقفة من حوالي ' + a.minutes + ' دقيقة في ' + (a.place || 'نقطة على الطريق') + '.\nبنتابع الموقف وبنوافيك بأول تحديث. شكرًا لصبرك.';
  if (a.kind === 'deviation') return 'مساء الخير ' + (op.client_name || '') + '،\nمسار العربية خرج حوالي ' + a.km + ' كم عن الطريق المتوقع، وبنتأكد من السبب مع السواق.\nهنوافيك بالتحديث. شكرًا.';
  if (a.kind === 'delay') return 'مساء الخير ' + (op.client_name || '') + '،\nالوصول المتوقع اتأخر عن الميعاد المتفق عليه. بنتابع الرحلة وبنبعتلك الوقت المتوقع الجديد أول ما يتأكد. شكرًا لتفهمك.';
  return '';
}

function sweepMovement() {
  const t0 = Date.now();
  let ops = [], opsErr = '';
  try {
    // 2026-12-18: مش بنفلتر بحالة مكتوبة (نص الحالة ممكن يختلف شكله) — بنتابع أي نقلة بتبعت نقاط
    // تتبع في آخر 48 ساعة. النقلة المتسلمة بتبطل تبعت، فبتخرج من الرصد لوحدها.
    ops = D.db.prepare('SELECT o.code, o.status, o.delivery_date, o.start_date, o.offer, f.from_place, f.to_place, f.from_lat, f.from_lng, f.to_lat, f.to_lng, COALESCE(p.name, f.client, ?) AS client_name FROM operations o LEFT JOIN offers f ON f.code=o.offer LEFT JOIN parties p ON p.code=f.client WHERE EXISTS (SELECT 1 FROM track_points t WHERE t.operation=o.code AND t.ts > ?)').all('', Date.now() - 48 * 3600000);
  } catch (e) { ops = []; opsErr = String((e && e.message) || e).slice(0, 140); }
  const stopMin = cfgNum('agent_stop_minutes'), devKm = cfgNum('agent_deviation_km');
  const delayH = cfgNum('agent_delay_hours'), avg = cfgNum('agent_eta_avg_kmh'), rad = cfgNum('agent_stop_radius_km');
  let made = 0, scanned = 0; const skipped = [];
  const nowMs = Date.now();
  for (const op of ops.slice(0, 200)) {
    let pts = [];
    try { pts = D.db.prepare('SELECT lat,lng,acc,speed,ts FROM track_points WHERE operation=? ORDER BY ts ASC LIMIT 600').all(op.code); } catch (e) { pts = []; }
    if (!pts.length) continue;
    scanned++;
    const last = pts[pts.length - 1];
    const from = (+op.from_lat && +op.from_lng) ? { lat: +op.from_lat, lng: +op.from_lng } : null;
    const to = (+op.to_lat && +op.to_lng) ? { lat: +op.to_lat, lng: +op.to_lng } : null;
    const alerts = [];
    const st = stopSpan(pts);
    if (st.minutes >= stopMin && st.at) {
      const far = (!from || havKm(st.at, from) > rad) && (!to || havKm(st.at, to) > rad);
      if (far) alerts.push({ kind: 'stop', minutes: st.minutes, place: 'آخر نقطة مسجلة' });
    }
    if (from && to) { const off = offLineKm(last, from, to); if (off > devKm) alerts.push({ kind: 'deviation', km: Math.round(off) }); }
    if (op.delivery_date) {
      const due = Date.parse(String(op.delivery_date).slice(0, 10) + 'T18:00:00+02:00');
      if (Number.isFinite(due) && nowMs > due + delayH * 3600000) alerts.push({ kind: 'delay', hours: Math.round((nowMs - due) / 3600000) });
    }
    let eta = null;
    if (to) { const rem = havKm(last, to); eta = Object.assign({ remaining_km: Math.round(rem) }, etaFrom(pts, rem, avg)); }
    for (const a of alerts) {
      const id = putSuggestion({
        agent: 'movement', kind: 'alert', ref_entity: 'operations', ref_code: op.code,
        title: (a.kind === 'stop' ? 'توقف ' + a.minutes + ' دقيقة — ' : a.kind === 'deviation' ? 'خروج عن الطريق ' + a.km + ' كم — ' : 'تأخير ' + a.hours + ' ساعة — ') + (op.client_name || op.code),
        reason: (a.kind === 'stop' ? 'العربية واقفة ' + a.minutes + ' دقيقة على آخر نقطة، بره نقطة تحميل/تفريغ' : a.kind === 'deviation' ? 'المسافة عن خط السير المتوقع ' + a.km + ' كم' : 'اتأخرت ' + a.hours + ' ساعة عن ميعاد التسليم'),
        payload: Object.assign({}, a, { eta: eta, last: { lat: last.lat, lng: last.lng, ts: last.ts }, draft: movementDraft(op, a) }),
        score: a.kind === 'delay' ? 3 : a.kind === 'stop' ? 2 : 1,
        dedupe: 'movement|operations|' + op.code + '|' + a.kind + '|' + today()
      });
      if (id) made++;
    }
    if (!alerts.length) skipped.push(op.code + ': ماشية طبيعي');
  }
  // 2026-12-18: خطأ في الاستعلام مايتحولش لصفر صامت — بيتكتب في سجل التشغيل وبيرجع في الرد.
  logRun('movement', t0, scanned, made, opsErr ? 'QUERY_ERROR: ' + opsErr : (skipped.length ? skipped.slice(0, 5).join(' ; ') : ''));
  return { scanned: scanned, made: made, error: opsErr || null, skipped: skipped.slice(0, 8) };
}


// ---------------------------------------------------------------- وكيل الاسناد
// المدخل: نقلات لسه من غير عربية + عربيات مش مشغولة. الترتيب: تطابق الحمولة، وبعدين القرب من نقطة التحميل.
// مفيش اسناد تلقائي: الاعتماد بضغطة المشغل، وبيكتب العربية على النقلة بس (السواق بيد المشغل عبر بوابة الاسناد).
function dayShift(iso, n) { return new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }

function sweepAssign() {
  const t0 = Date.now();
  const T = today();
  const since = dayShift(T, -3);
  let ops = [], trucks = [], busy = new Set(), err = '';
  try {
    ops = D.db.prepare("SELECT o.code, o.tons, o.offer, o.start_date, f.from_place, f.to_place, f.tons AS offer_tons, f.truck_type, f.client FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE 1=1" + D.noTest('operations') + " AND (o.truck IS NULL OR TRIM(o.truck) = '') AND (o.start_date IS NULL OR o.start_date >= ?) AND " + require('./opsfilter').active('o') + "").all(since);   // CANCELLED-TRIP-NOT-FILTERED: الملغاة مش طلب محتاج عربية
    trucks = D.db.prepare('SELECT code, head_plate, type, base_place, tons, payload_tons, rated_capacity_ton, gross_kg, empty_kg, supplier FROM trucks').all();
    busy = new Set(D.db.prepare("SELECT DISTINCT truck FROM operations WHERE truck IS NOT NULL AND TRIM(truck) <> '' AND (delivery_date IS NULL OR delivery_date >= ?)").all(since).map((r) => r.truck));
  } catch (e) {
    err = String((e && e.message) || e).slice(0, 140);
    logRun('assign', t0, 0, 0, 'QUERY_ERROR: ' + err);
    return { scanned: 0, made: 0, error: err, skipped: [] };
  }
  let PR = null, cfg = null;
  try { PR = require('./pricing'); cfg = PR.get(); } catch (e) { PR = null; cfg = null; }
  const TC = (() => { try { return require('./truckcap'); } catch (e) { return null; } })();
  const capOf = (t) => {
    try { if (TC && TC.ratedOf) { const r = +TC.ratedOf(t); if (r > 0) return r; } } catch (e) { logErr(e, 'capOf.truckcap'); }
    if (+t.rated_capacity_ton > 0) return +t.rated_capacity_ton;
    if (+t.payload_tons > 0) return +t.payload_tons;
    if (+t.tons > 0) return +t.tons;
    if (+t.gross_kg > 0 && +t.empty_kg > 0) return Math.round(((+t.gross_kg - +t.empty_kg) / 1000) * 10) / 10;
    return 0;
  };
  const free = trucks.filter((t) => !busy.has(t.code) && capOf(t) > 0);
  // UJ-KA-3 (keyaccounts.js): نقلة العميل الكبير بتاخد الأولوية في الطابور — قبل الترتيب الزمني.
  try { const KA = require('./keyaccounts'); ops = KA.orderForAssignment(ops, (r) => r && r.client); } catch (e) { logErr(e, 'assign.keypriority'); }
  const keyOf = (code) => { try { return require('./keyaccounts').isKey(code); } catch (e) { return { key: false }; } };
  let made = 0; const skipped = [];
  for (const op of ops.slice(0, 80)) {
    const tons = +op.tons || +op.offer_tons || 0;
    if (!(tons > 0)) { skipped.push(op.code + ': مفيش وزن'); continue; }
    const fits = free.filter((t) => capOf(t) >= tons);
    const pool = fits.length ? fits : free;
    if (!pool.length) { skipped.push(op.code + ': مفيش عربية متاحة'); continue; }
    const scored = pool.map((t) => {
      let km = null;
      try { if (cfg && t.base_place && op.from_place) { const d = PR.distance(cfg, t.base_place, op.from_place); if (d && d.km > 0) km = Math.round(d.km); } } catch (e) { km = null; }
      return { truck: t.code, plate: t.head_plate || '', type: t.type || '', capacity: capOf(t), supplier: t.supplier || '', base_place: t.base_place || '', km_from_pickup: km, fits: capOf(t) >= tons };
    }).sort((a, b) => (b.fits - a.fits) || ((a.km_from_pickup == null ? 1e9 : a.km_from_pickup) - (b.km_from_pickup == null ? 1e9 : b.km_from_pickup)) || (a.capacity - b.capacity));
    const top = scored.slice(0, 3);
    const best = top[0];
    const kk = keyOf(op.client);
    const reason = 'اقرب عربية مطابقة: ' + (best.plate || best.truck) + ' — حمولة ' + best.capacity + ' طن' + (best.km_from_pickup != null ? ' · على ' + best.km_from_pickup + ' كم من ' + (op.from_place || 'نقطة التحميل') : '') + (top.length > 1 ? ' · وبدائل: ' + top.slice(1).map((x) => (x.plate || x.truck)).join('، ') : '');
    const id = putSuggestion({
      agent: 'assign', kind: 'truck', ref_entity: 'operations', ref_code: op.code,
      title: (kk.key ? '★ عميل كبير — ' : '') + 'اقتراح عربية — ' + (best.plate || best.truck) + ' (' + best.capacity + ' طن) للنقلة ' + op.code,
      reason: reason, payload: { candidates: top, tons: tons, from_place: op.from_place || '', key_account: kk.key === true, tier: kk.tier || null },
      score: (best.fits ? 2 : 1) + (kk.key ? 1 : 0),
      dedupe: 'assign|operations|' + op.code + '|' + T
    });
    if (id) made++;
  }
  logRun('assign', t0, ops.length, made, err ? 'QUERY_ERROR: ' + err : (skipped.length ? skipped.slice(0, 5).join(' ; ') : ''));
  return { scanned: ops.length, made: made, error: err || null, skipped: skipped.slice(0, 8) };
}


// ---------------------------------------------------------------- وكيل المتابعة
// المدخل: أرقام compute الجاهزة (نفس اللي شاشات العملاء بتعرضها) + الطلبات اللي لسه جديد.
// المخرج: مسودة متابعة لكل عميل ساكت أو عرض بلا رد. مفيش ارسال — النسخ بيد المشغل.
function followDraft(kind, name, extra) {
  if (kind === 'silent') return 'مساء الخير ' + name + '،\nمعاك ديزل. بقالنا فترة ما اتكلمناش عن أي شحنة، وحابين نتطمن إن كل حاجة ماشية تمام.\nلو عندك أي نقل قريب — حتى لو لسه بتفكر — ابعتلنا التفاصيل وإحنا نظبطها.';
  if (kind === 'no_reply') return 'مساء الخير ' + name + '،\nعرض السعر اللي بعتناه' + (extra ? ' (' + extra + ')' : '') + ' مستني ردك.\nلو محتاج تعديل في التفاصيل أو في السعر قول لنا، ولو الشحنة اتأجلت برضه خبرنا عشان نقفل الطلب.';
  return '';
}

function sweepFollowup() {
  const t0 = Date.now();
  const idleDays = cfgNum('agent_followup_idle_days');
  let c, err = '';
  try { c = require('./compute').computeAll(); }
  catch (e) {
    err = String((e && e.message) || e).slice(0, 140);
    logRun('followup', t0, 0, 0, 'QUERY_ERROR: ' + err);
    return { scanned: 0, made: 0, error: err, skipped: [] };
  }
  let made = 0, scanned = 0; const skipped = [];
  const parties = (c.R.parties || []).filter((p) => String(p.type || '').startsWith('عميل'));
  scanned += parties.length;
  for (const p of parties.slice(0, 300)) {
    const idle = +p.days_idle || 0;
    if (!(idle >= idleDays)) continue;
    if (+p.balance > 0 && +p.overdue > 0) { skipped.push(p.code + ': عليه متأخرات (وكيل التحصيل)'); continue; }
    const id = putSuggestion({
      agent: 'followup', kind: 'followup', ref_entity: 'parties', ref_code: p.code,
      title: 'عميل ساكت ' + idle + ' يوم — ' + (p.name || p.code),
      reason: 'مفيش أي نقل أو تواصل من ' + idle + ' يوم (الحد ' + idleDays + ' يوم)' + (p.sales_name ? ' · مسؤول المبيعات: ' + p.sales_name : ''),
      payload: { kind: 'silent', days_idle: idle, phone: p.phone || '', sales_name: p.sales_name || '', draft: followDraft('silent', p.name || p.code) },
      score: idle,
      dedupe: 'followup|parties|' + p.code + '|silent|' + today()
    });
    if (id) made++;
  }
  const offers = (c.R.offers || []).filter((o) => String(o.status || '').trim() === 'جديد');
  scanned += offers.length;
  const T = Date.now();
  for (const o of offers.slice(0, 200)) {
    const created = Date.parse(String(o.created_at || o.date || '').slice(0, 10) + 'T00:00:00Z');
    if (!Number.isFinite(created)) { skipped.push(o.code + ': مفيش تاريخ'); continue; }
    const days = Math.floor((T - created) / 86400000);
    if (days < 3) continue;
    const id = putSuggestion({
      agent: 'followup', kind: 'followup', ref_entity: 'offers', ref_code: o.code,
      title: 'عرض بلا رد ' + days + ' يوم — ' + (o.client_name || o.code),
      reason: 'الطلب لسه جديد من ' + days + ' يوم من غير رد' + (o.price ? ' · السعر المرسل ' + o.price : ''),
      payload: { kind: 'no_reply', days: days, price: o.price || null, phone: o.notify_phone || '', draft: followDraft('no_reply', o.client_name || o.code, o.price ? o.price + ' ج' : '') },
      score: days,
      dedupe: 'followup|offers|' + o.code + '|noreply|' + today()
    });
    if (id) made++;
  }
  logRun('followup', t0, scanned, made, skipped.length ? skipped.slice(0, 5).join(' ; ') : '');
  return { scanned: scanned, made: made, error: null, skipped: skipped.slice(0, 8) };
}


// ---------------------------------------------------------------- توقع الوصول (مرحلة مستقلة)
// مش تنبيه: قراءة لكل نقلة جارية — آخر نقطة، المسافة المتبقية، والوقت المتوقع للوصول بساعة القاهرة.
function cairoClock(ms) {
  try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }).format(new Date(ms)); }
  catch (e) { return new Date(ms).toISOString().slice(11, 16); }
}

function sweepEta() {
  const t0 = Date.now();
  let ops = [], err = '';
  try {
    ops = D.db.prepare('SELECT o.code, o.offer, o.delivery_date, f.from_place, f.to_place, f.to_lat, f.to_lng, f.client FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE EXISTS (SELECT 1 FROM track_points t WHERE t.operation=o.code AND t.ts > ?)').all(Date.now() - 48 * 3600000);
  } catch (e) {
    err = String((e && e.message) || e).slice(0, 140);
    logRun('eta', t0, 0, 0, 'QUERY_ERROR: ' + err);
    return { scanned: 0, made: 0, error: err, skipped: [] };
  }
  const avg = cfgNum('agent_eta_avg_kmh');
  let made = 0; const skipped = [];
  for (const op of ops.slice(0, 200)) {
    let pts = [];
    try { pts = D.db.prepare('SELECT lat,lng,speed,ts FROM track_points WHERE operation=? ORDER BY ts DESC LIMIT 30').all(op.code); } catch (e) { pts = []; }
    if (!pts.length) { skipped.push(op.code + ': مفيش نقاط'); continue; }
    const last = pts[0];
    if (!(+op.to_lat && +op.to_lng)) { skipped.push(op.code + ': مفيش إحداثيات تسليم'); continue; }
    const rem = havKm({ lat: +last.lat, lng: +last.lng }, { lat: +op.to_lat, lng: +op.to_lng });
    const moving = pts.filter((p) => +p.speed > 5);
    const avgSpeed = moving.length ? Math.round(moving.reduce((a, p) => a + +p.speed, 0) / moving.length) : avg;
    const speed = Math.max(10, avgSpeed);
    const hours = Math.round((rem / speed) * 10) / 10;
    const etaAt = Date.now() + hours * 3600000;
    const id = putSuggestion({
      agent: 'eta', kind: 'eta', ref_entity: 'operations', ref_code: op.code,
      title: 'وصول متوقع ' + cairoClock(etaAt) + ' — ' + (op.client || op.code),
      reason: 'باقي ' + Math.round(rem) + ' كم من آخر نقطة · متوسط السرعة ' + speed + ' كم/س · الوقت المتوقع ' + cairoClock(etaAt) + (op.delivery_date ? ' · الميعاد المتفق ' + op.delivery_date : ''),
      payload: { remaining_km: Math.round(rem), hours: hours, speed_kmh: speed, eta_at: new Date(etaAt).toISOString(), eta_clock: cairoClock(etaAt), last: { lat: last.lat, lng: last.lng, ts: last.ts } },
      score: 1,
      dedupe: 'eta|operations|' + op.code + '|' + today()
    });
    if (id) made++;
  }
  logRun('eta', t0, ops.length, made, skipped.length ? skipped.slice(0, 5).join(' ; ') : '');
  return { scanned: ops.length, made: made, error: null, skipped: skipped.slice(0, 8) };
}

const SWEEPS = { pricing: sweepPricing, collect: sweepCollect, movement: sweepMovement, assign: sweepAssign, followup: sweepFollowup, eta: sweepEta };

function runAgent(key) {
  if (key === 'all') {
    const out = {};
    for (const k of Object.keys(AGENTS)) { if (!SWEEPS[k]) continue; out[k] = isOn(k) ? SWEEPS[k]() : { off: true }; }
    return out;
  }
  if (!AGENTS[key]) { const e = new Error('وكيل غير معروف'); e.status = 400; throw e; }
  if (!isOn(key)) return { off: true };
  if (!SWEEPS[key]) return { not_built: true };
  return SWEEPS[key]();
}

// ---------------------------------------------------------------- الاعتماد والرفض
function decide(id, action, u, note) {
  let s = null;
  try { s = D.db.prepare('SELECT * FROM agent_suggestions WHERE id=?').get(id); } catch (e) { s = null; }
  if (!s) { const e = new Error('الاقتراح غير موجود'); e.status = 404; throw e; }
  if (s.status !== 'pending') { const e = new Error('الاقتراح محسوم من قبل: ' + s.status); e.status = 400; throw e; }
  // 2026-12-21 (روستر الأقسام): تلات بوابات قبل أي اعتماد.
  //   ١) مفيش وكيل يوافق على شغله (زي socialauto: اللي كتب مايوافقش).
  //   ٢) اقتراح الموظف لازم يكون مراجَع من مسؤوله/تنفيذي بلوكه الأول.
  //   ٣) اقتراح فيه فلوس يقف عند المالك (محمد) — المسؤول مايصرفش، والتنفيذي مايصرفش.
  const _def = AGENTS[s.agent] || null;
  const _uname = String((u && u.username) || '');
  if (_def && _def.kind && _def.kind !== 'legacy') {
    if (_uname === String(s.agent) || _uname === ('agent:' + String(s.agent))) { const e = new Error('الوكيل مايعتمدش شغله بنفسه'); e.status = 403; throw e; }
    if (_def.needs_review && String(s.review_state || '') !== 'ok') { const e = new Error('الاقتراح مستني مراجعة ' + (_def.reviewer || 'المالك') + ' قبل الاعتماد'); e.status = 400; throw e; }
    if (_def.money) {
      let _owner = false;
      try { _owner = !!require('./backupx').isOwner(u); } catch (e) { _owner = false; }
      if (!_owner) { const e = new Error('الفلوس بتقف عند محمد — اعتماد المالك بس'); e.status = 403; throw e; }
    }
  }
  const who = (u && (u.name || u.username)) || '?';
  const at = new Date().toISOString();
  if (action !== 'accept') {
    D.db.prepare('UPDATE agent_suggestions SET status=?,decided_by=?,decided_at=?,decision_note=?,updated_at=? WHERE id=?')
      .run('rejected', who, at, note ? String(note).slice(0, 300) : null, at, id);
    return { id, status: 'rejected' };
  }
  const p = (() => { try { return JSON.parse(s.payload || '{}'); } catch (e) { return {}; } })();
  if (s.kind === 'price') {
    const off = D.getRow('offers', s.ref_code);
    if (!off) { const e = new Error('الطلب غير موجود'); e.status = 404; throw e; }
    if (num(off.price) > 0) { const e = new Error('الطلب بقى له سعر — الاقتراح قديم، شغّل الوكيل تاني'); e.status = 400; throw e; }
    D.tx(() => {
      D.update('offers', off.code, { price: money(p.price), price_reason: 'وكيل التسعير (اعتماد ' + who + '): ' + (s.reason || '') }, u && u.username);
      D.audit(u && u.username, 'agent_price_accept', 'offers', off.code, { suggestion: id, price: money(p.price) });
    });
  } else if (s.kind === 'truck') {
    const op = D.getRow('operations', s.ref_code);
    if (!op) { const e = new Error('النقلة مش موجودة'); e.status = 404; throw e; }
    if (String(op.truck || '').trim()) { const e = new Error('النقلة بقى لها عربية — الاقتراح قديم'); e.status = 400; throw e; }
    const cand = (p.candidates || [])[0];
    if (!cand) { const e = new Error('مفيش مرشح في الاقتراح'); e.status = 400; throw e; }
    D.tx(() => {
      D.update('operations', op.code, { truck: cand.truck, plate: cand.plate || '', supplier: cand.supplier || '' }, u && u.username);
      D.audit(u && u.username, 'agent_truck_accept', 'operations', op.code, { suggestion: id, truck: cand.truck, plate: cand.plate });
    });
  } else if (s.kind === 'reminder' || s.kind === 'followup') {
    // مسودة اتصال/تحصيل: الاعتماد معناه «المسودة دي جاهزة» — مفيش أي إرسال من النظام.
    try { D.audit(u && u.username, 'agent_draft_accept', s.ref_entity || '', s.ref_code || '', { suggestion: id, agent: s.agent }); } catch (e) { logErr(e, 'decide.audit.draft'); }
  } else if (_def && _def.kind && _def.kind !== 'legacy') {
    // 2026-12-21 (روستر الأقسام): الاعتماد معناه «الاقتراح ده معتمد للتنفيذ من الشاشة» —
    // مفيش كتابة على أي جدول هنا. الوكيل ماينفّذش؛ اللي بينفّذ موظف بصلاحية في الشاشة نفسها.
    try { D.audit(u && u.username, 'agent_item_accept', s.ref_entity || '', s.ref_code || '', { suggestion: id, agent: s.agent, kind: s.kind, escalated_to: s.escalated_to || null }); } catch (e) { logErr(e, 'decide.audit.item'); }
  } else { const e = new Error('نوع الاقتراح مش مدعوم للاعتماد'); e.status = 400; throw e; }
  D.db.prepare('UPDATE agent_suggestions SET status=?,decided_by=?,decided_at=?,decision_note=?,updated_at=? WHERE id=?')
    .run('accepted', who, at, note ? String(note).slice(0, 300) : null, at, id);
  return { id, status: 'accepted', applied: s.kind };
}

function overview() {
  const counts = {};
  try {
    for (const r of D.db.prepare("SELECT agent, status, COUNT(*) n FROM agent_suggestions GROUP BY agent, status").all()) {
      counts[r.agent] = counts[r.agent] || {}; counts[r.agent][r.status] = r.n;
    }
  } catch (e) { logErr(e, 'overview.counts'); }
  const last = {};
  try { for (const r of D.db.prepare('SELECT agent, MAX(started_at) at, SUM(made) made FROM agent_runs GROUP BY agent').all()) last[r.agent] = { at: r.at, made: r.made }; } catch (e) { logErr(e, 'overview.last'); }
  const agents = Object.values(AGENTS).sort((a, b) => a.order - b.order).map((a) => ({
    key: a.key, name: a.name, what: a.what, on: isOn(a.key), built: !!SWEEPS[a.key],
    kind: a.kind || 'legacy', block: a.block || null, route: a.route || null, money: !!a.money,
    caps: capsOf(a.key), reviewer: a.reviewer || null,
    pending: (counts[a.key] || {}).pending || 0, accepted: (counts[a.key] || {}).accepted || 0, rejected: (counts[a.key] || {}).rejected || 0,
    last_run: (last[a.key] || {}).at || null
  }));
  return { agents, policy: { auto_send: false, auto_money: false, log_reason: true, kill_switch: true, default_on: false } };
}

function listSuggestions(agent, status, limit) {
  // قاعدة فاضية أو قديمة من غير الجدول: قايمة فاضية، مش خطأ 500.
  const st = status || 'pending';
  let rows = [];
  try {
    rows = agent
      ? D.db.prepare('SELECT * FROM agent_suggestions WHERE agent=? AND status=? ORDER BY id DESC LIMIT ?').all(agent, st, limit || 100)
      : D.db.prepare('SELECT * FROM agent_suggestions WHERE status=? ORDER BY id DESC LIMIT ?').all(st, limit || 100);
  } catch (e) { rows = []; }
  return (rows || []).map((r) => { let p = {}; try { p = JSON.parse(r.payload || '{}'); } catch (e) { logErr(e, 'listSuggestions.json'); } return Object.assign({}, r, { payload: p }); });
}

function start() {
  if (String(process.env.DZ_STAGING_NO_JOBS || '') === '1') return;
  const tick = () => {
    try { runAgent('all'); } catch (e) { try { console.error('opsagents sweep', e.message); } catch (e2) { } }
    // UJ-CT-09: إشعار انتهاء العقد بيشتغل على نفس التايمر (كل ١٠ دقايق) — تنبيه داخلي للستاف، مرة واحدة لكل عقد/تاريخ
    try { require('./contractexpiry').sweep(); } catch (e) { try { console.error('contractexpiry sweep', e && e.message); } catch (e2) { } }
  };
  const t = setInterval(tick, 10 * 60 * 1000); if (t.unref) t.unref();
  const t2 = setTimeout(tick, 45 * 1000); if (t2.unref) t2.unref();
}

// ---------------------------------------------------------------- السقوف والروستر (٢١ ديسمبر)
// كل وكيل له سقف يومي وشهري. الستة الموجودين مالهمش سقف مكتوب، فبياخدوا سقف قديم سخي
// (٦٠/٦٠٠) لحد ما يتحدد لهم رقم — والروستر بيحدد سقفه بنفسه في تعريف كل وكيل.
const CAP_LEGACY = { day: 60, month: 600 };
function capsOf(key) {
  const a = AGENTS[key] || {};
  const base = (a.caps && a.caps.day > 0) ? a.caps : CAP_LEGACY;
  const out = { day: +base.day, month: +base.month };
  try {
    const s = D.getSettings();
    const kk = String(key).replace(/[^a-z0-9]+/gi, '_');
    const d = +s['agent_' + kk + '_cap_day'], m = +s['agent_' + kk + '_cap_month'];
    if (d > 0) out.day = d;
    if (m > 0) out.month = m;
  } catch (e) { /* إعدادات مش متاحة = السقف الافتراضي */ }
  return out;
}

function capHit(key) {
  const c = capsOf(key);
  const day = today(), mon = day.slice(0, 7);
  let d = 0, m = 0;
  try {
    // AGENT-DAILY-CAP-NOT-ENFORCED (٢٥ ديسمبر): created_at مخزّن UTC، والسقف بيتحسب بيوم القاهرة.
    // substr على النص كان بياخد يوم UTC — فبين ١٢ و٢ الفجر القاهرة الصفوف بتتحسب على إمبارح والسقف مايتطبقش.
    // الحل: كل صف بيتحوّل ليوم القاهرة قبل العد (مصدر واحد للتوقيت: dzday).
    const DZ = require('./dzday');
    const rows = D.db.prepare('SELECT created_at FROM agent_suggestions WHERE agent=?').all(key);
    for (const r of rows) {
      const ymd = DZ.today(r.created_at);   // يوم القاهرة للصف
      if (!ymd) continue;
      if (ymd === day) d++;
      if (ymd.slice(0, 7) === mon) m++;
    }
  } catch (e) { return null; }
  if (d >= c.day) return { cap: 'day', used: d, limit: c.day };
  if (m >= c.month) return { cap: 'month', used: m, limit: c.month };
  return null;
}

const errSt = (m, st) => { const e = new Error(m); e.status = st; return e; };

// تسجيل وكيل جديد على نفس الآلية (نفس AGENTS و SWEEPS و agent_suggestions و agent_runs).
function registerAgent(def, fn) {
  if (!def || !def.key) throw errSt('تعريف وكيل بلا مفتاح', 400);
  if (AGENTS[def.key]) return AGENTS[def.key];
  if (typeof fn !== 'function') throw errSt('الوكيل لازم يكون له مهمة', 400);
  AGENTS[def.key] = Object.assign({}, def, {
    key: def.key, name: def.name || def.key, flag: def.flag || ('agent_' + def.key + '_on'),
    order: +def.order || 100, what: def.what || '', kind: def.kind || 'employee', block: def.block || null,
    route: def.route || null, money: !!def.money, caps: def.caps || null, perms: def.perms || null,
    needs_review: !!def.needs_review, reviewer: def.reviewer || null
  });
  SWEEPS[def.key] = function () { return fn(def); };   // المهمة بتاخد تعريف الوكيل (اسمه/بلوكه/راوته)
  return AGENTS[def.key];
}

// مراجعة المسؤول/التنفيذي: بتعلم review_state بس — مش بتعتمد الاقتراح ومش بتطبقه.
// مفيش وكيل بيراجع شغله: reviewer = author → رفض. والمراجع لازم يكون المسؤول المباشر بالحرف.
function review(id, reviewerKey, action, note) {
  const s = D.db.prepare('SELECT * FROM agent_suggestions WHERE id=?').get(+id);
  if (!s) throw errSt('الاقتراح غير موجود', 404);
  const def = AGENTS[s.agent] || null;
  if (!def || !def.kind || def.kind === 'legacy') throw errSt('الاقتراح مش تابع لروستر الأقسام', 400);
  const rdef = AGENTS[reviewerKey] || null;
  if (!rdef || !(rdef.kind === 'manager' || rdef.kind === 'exec')) throw errSt('المراجع لازم يكون مسؤول أو تنفيذي', 403);
  if (String(reviewerKey) === String(s.agent)) throw errSt('الوكيل مايراجعش شغله بنفسه', 403);
  if (String(def.reviewer || '') !== String(reviewerKey)) throw errSt('المراجعة للمسؤول المباشر بس: ' + (def.reviewer || 'المالك'), 403);
  if (s.status !== 'pending') throw errSt('الاقتراح محسوم من قبل: ' + s.status, 400);
  const at = new Date().toISOString();
  const state = action === 'ok' ? 'ok' : 'rejected';
  const esc = (state === 'ok' && def.money) ? 'owner' : null;
  D.db.prepare('UPDATE agent_suggestions SET review_state=?,reviewed_by=?,reviewed_at=?,escalated_to=?,decision_note=COALESCE(?,decision_note),updated_at=? WHERE id=?')
    .run(state, String(reviewerKey), at, esc, note ? String(note).slice(0, 300) : null, at, s.id);
  try { D.audit(String(reviewerKey), state === 'ok' ? 'agent_review_ok' : 'agent_review_reject', 'agent_suggestions', String(s.id), { author: s.agent, money: !!def.money }); } catch (e) { logErr(e, 'review.audit'); }
  return { id: s.id, review_state: state, reviewed_by: String(reviewerKey), escalated_to: esc };
}

module.exports = { AGENTS, DEFAULTS, ensure, isOn, setOn, runAgent, decide, overview, listSuggestions, start, putSuggestion, priceOne, cfgNum, collectDraft, collectReason, followDraft, cairoClock, havKm, offLineKm, stopSpan, etaFrom, capsOf, capHit, registerAgent, review, logRun };

// ---------------------------------------------------------------- الـAPI
async function route(ctx) {
  const { req, res, p, method, url, send, readBody, bad, forbid, nf, u } = ctx;
  const M = require('./meta');
  const eO = M.entities.offers, eOp = M.entities.operations;
  const canRead = !!(u && ((eO && eO.read.includes(u.role)) || (eOp && eOp.read.includes(u.role))));
  const canDecide = !!(u && ((eO && eO.update.includes(u.role)) || ['admin', 'executive'].includes(u.role)));
  const canToggle = !!(u && (['admin', 'executive'].includes(u.role) || u.is_owner));
  const a = p[1] || '';

  if (method === 'GET' && !a) {
    if (!canRead) throw forbid('هذه الشاشة ليست من صلاحيتك');
    return send(res, 200, overview());
  }
  if (method === 'GET' && a === 'suggestions') {
    if (!canRead) throw forbid('هذه الشاشة ليست من صلاحيتك');
    const agent = String(url.searchParams.get('agent') || '').trim() || null;
    const status = String(url.searchParams.get('status') || 'pending').trim();
    if (!['pending', 'accepted', 'rejected', 'all'].includes(status)) throw bad('حالة غير معروفة');
    if (status === 'all') {
      return send(res, 200, listSuggestions(agent, 'pending', 200).concat(listSuggestions(agent, 'accepted', 200), listSuggestions(agent, 'rejected', 200)));
    }
    return send(res, 200, listSuggestions(agent, status, 200));
  }
  if (method === 'GET' && a === 'knowledge') {
    // مخزن المعرفة (موظف الذاكرة): القرارات والأخطاء — قراءة لمن له صلاحية الشاشة.
    if (!canRead) throw forbid('هذه الشاشة ليست من صلاحيتك');
    const q = String(url.searchParams.get('q') || '').trim();
    const lim = Math.min(+url.searchParams.get('n') || 50, 200);
    const K = require('./ops/agent_roster');
    return send(res, 200, { entries: q ? K.recall(q, lim) : K.knowledgeList(lim) });
  }
  if (method === 'POST' && a === 'knowledge') {
    // تسجيل قرار/خطأ من صاحب صلاحية — نفس شروط التسجيل في موظف الذاكرة (مصدر إلزامي).
    if (!canDecide) throw forbid('تسجيل القرارات للأدمن أو التنفيذي');
    const b = (await readBody(req)) || {};
    const K = require('./ops/agent_roster');
    const saved = K.record(Object.assign({}, b, { agent: String(b.agent || ('user:' + (u && u.username))) }));
    try { D.audit(u.username, 'knowledge_record', 'knowledge_entries', String(saved.id), { kind: saved.kind }); } catch (e) { logErr(e, 'route.knowledge.audit'); }
    return send(res, 200, { ok: true, entry: saved });
  }
  if (method === 'POST' && a === 'run') {
    if (!canRead) throw forbid('هذه الشاشة ليست من صلاحيتك');
    const b = (await readBody(req)) || {};
    const key = String(b.agent || 'all');
    if (key !== 'all' && !AGENTS[key]) throw bad('وكيل غير معروف');
    const out = runAgent(key);
    try { D.audit(u.username, 'agent_run', 'agent_suggestions', key, { by: u.username }); } catch (e) { logErr(e, 'route.run.audit'); }
    return send(res, 200, { ok: true, result: out });
  }
  if (method === 'POST' && a === 'toggle') {
    if (!canToggle) throw forbid('مفتاح الإيقاف للمالك أو الأدمن بس');
    const b = (await readBody(req)) || {};
    if (!AGENTS[String(b.agent || '')]) throw bad('وكيل غير معروف');
    const on = setOn(String(b.agent), !!b.on, u.username);
    return send(res, 200, { ok: true, agent: b.agent, on });
  }
  if (method === 'POST' && a === 'review-run') {
    // تشغيل دورة المراجعة يدويًا (المسؤول/التنفيذي) — نفس دورة الجدولة، بنفس مفتاح الإيقاف.
    if (!canToggle) throw forbid('دورة المراجعة للمالك أو الأدمن');
    const b = (await readBody(req)) || {};
    const key = String(b.agent || '');
    const def = AGENTS[key];
    if (!def || !(def.kind === 'manager' || def.kind === 'exec')) throw bad('المراجعة للمسؤول أو التنفيذي بس');
    const out = runAgent(key);
    try { D.audit(u.username, 'agent_review_run', 'agent_suggestions', key, { by: u.username }); } catch (e) { logErr(e, 'route.reviewrun.audit'); }
    return send(res, 200, { ok: true, result: out });
  }
  if (method === 'POST' && a === 'decide') {
    if (!canDecide) throw forbid('الاعتماد مش من صلاحيتك');
    const b = (await readBody(req)) || {};
    const id = Math.trunc(+b.id || 0);
    if (!id) throw bad('رقم الاقتراح مطلوب');
    const act = String(b.action || '');
    if (!['accept', 'reject'].includes(act)) throw bad('القرار لازم accept أو reject');
    return send(res, 200, Object.assign({ ok: true }, decide(id, act, u, b.note)));
  }
  throw nf();
}
module.exports.route = route;
