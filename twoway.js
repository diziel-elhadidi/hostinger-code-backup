'use strict';
const { clientIp } = require('./netip');
// تقييم في الاتجاهين بعد كل رحلة: العميل يقيّم السواق، والسواق يقيّم العميل.
//   التقييم يُفتح بعد التسليم (تم التسليم / مقفلة ماليًا) لمدة 14 يوم، مرة واحدة لكل طرف، والتعديل متاح 48 ساعة من أول تقييم.
//   التقييم مخفي: الطرف الآخر لا يرى النجوم ولا الكلام إلا عندما يقيّم هو أيضًا أو تنتهي المدة.
//   التقييم السالب (نجمتين أو أقل) بيعمل سجل في «النزاعات والحوادث» على طول، وبيفضل مفتوح لحد ما التشغيل يقفله بحل مكتوب.
//   متوسط تقييم العميل بيدخل في الجدارة الائتمانية، ومتوسط تقييم السواق بيدخل في تقييم القوة والالتزام.
//   GET  /api/twoway/trip?code=OP-...      حالة التقييم على رحلة من ناحية من داخل
//   GET  /api/twoway/pending               رحلات مستنية تقييمي
//   GET  /api/twoway/summary?kind=clients|drivers&code=XX   ملخص تقييم طرف (للإدارة أو لنفسه)
//   POST /api/twoway/rate  { code, stars, tags[], note }
const D = require('./db');

const WINDOW_DAYS = 14;      // مدة إتاحة التقييم بعد التسليم
const EDIT_HOURS = 0;        // UJ-TWOWAY-FINAL: مفيش تعديل — التقييم نهائي بعد التسليم
const NEG_MAX = 2;           // 1 أو 2 نجمة = تقييم سالب → سجل تشغيل
const CREDIT_MIN = 3;        // أقل عدد تقييمات تدخل الجدارة الائتمانية
const CREDIT_DAYS = 180;     // const CREDIT_DAYS = 180;     // نافذة التقييمات التي تدخل الجدارة
const MAX_NOTE = 300;
const MAX_TAGS = 3;

const TAGS = {
  client: ['السواقة بأمان', 'تعامل محترم', 'في الميعاد', 'الشحنة وصلت سليمة', 'العربية نظيفة', 'انتظار طويل', 'مشكلة في التواصل'],
  driver: ['التحميل كان جاهز', 'التفريغ كان سريع', 'التزام بالمواعيد', 'دقة الوزن', 'جاهزية المستندات', 'تعامل محترم', 'دفع / إكرامية', 'انتظار طويل', 'العنوان غلط', 'مشكلة في التواصل']   // 2026-12-09: تاجات تقييم السواق للعميل — ضفنا الالتزام بالمواعيد ودقة الوزن وجاهزية المستندات
};
const SIDE_LBL = { client: 'العميل', driver: 'السواق' };

// الجداول تُنشأ عند التحميل لا عند أول كتابة
function ensure() {
  D.db.prepare(`CREATE TABLE IF NOT EXISTS trip_ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    operation TEXT NOT NULL,
    side TEXT NOT NULL,
    rater_code TEXT NOT NULL,
    ratee_side TEXT NOT NULL,
    ratee_code TEXT NOT NULL,
    stars INTEGER NOT NULL,
    tags TEXT,
    note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT,
    edits INTEGER NOT NULL DEFAULT 0,
    user_id INTEGER,
    username TEXT,
    ip TEXT,
    ua TEXT,
    case_code TEXT,
    hidden INTEGER NOT NULL DEFAULT 0,
    UNIQUE(operation, side)
  )`).run();
  D.db.prepare('CREATE INDEX IF NOT EXISTS ix_trip_ratings_ratee ON trip_ratings(ratee_side, ratee_code)').run();
  D.db.prepare('CREATE INDEX IF NOT EXISTS ix_trip_ratings_op ON trip_ratings(operation)').run();
}
let _ready = false;
function ready() { if (_ready) return; ensure(); _ready = true; }
try { setImmediate(() => { try { ready(); } catch (e) { console.error('twoway tables:', e.message); } }); } catch (e) {}

const todayISO = () => { try { return require('./compute').todayISO(); } catch (e) { return new Date().toISOString().slice(0, 10); } };
const dayOf = (v) => String(v || '').slice(0, 10);
const validDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const addDays = (iso, n) => { const t = Date.parse(iso + 'T00:00:00Z'); return isNaN(t) ? null : new Date(t + n * 864e5).toISOString().slice(0, 10); };
const parseTags = (v) => { try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a.filter(x => typeof x === 'string') : []; } catch (e) { return []; } };

function tripOf(code) {
  const c = String(code || '').trim();
  if (!c) return null;
  return D.db.prepare(`SELECT o.code, o.status, o.driver, o.delivery_date, o.start_date, o.client_ok, f.client AS client, f.code AS offer
    FROM operations o LEFT JOIN offers f ON f.code = o.offer WHERE o.code = ?${D.noTest('operations', 'o')}`).get(c) || null;
}
const driverRow = (code) => { try { return D.db.prepare('SELECT code,name,driver_code,display_handle FROM drivers WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } };
const partyRow = (code) => { try { return D.db.prepare('SELECT code,name,type FROM parties WHERE code=?').get(String(code || '')) || null; } catch (e) { return null; } };
function nameOf(side, code) {
  if (side === 'driver') { const d = driverRow(code); return d ? (d.display_handle || d.name || d.code) : String(code || ''); }
  const p = partyRow(code); return p ? (p.name || p.code) : String(code || '');
}
// من هو داخل: السائق من حسابه أو من وضع السائق لصاحب المركبة، والعميل من حساب البوابة
function sideOf(u) {
  if (!u) return null;
  if (u.role === 'driver') { const d = driverRow(u.party); return d ? { side: 'driver', code: String(u.party) } : null; }
  if (u.role === 'portal') {
    let d = null; try { d = D.db.prepare('SELECT code FROM drivers WHERE user_id=?').get(u.id); } catch (e) { d = null; }   // TEST-FILTER: قراءة سجل واحد بالكود/الـid بعد فحص صلاحية أو ملكية — ليست قائمة ولا عدّاد
    if (d) return { side: 'driver', code: String(d.code) };
    const p = partyRow(u.party);
    if (p && String(p.type || '').startsWith('عميل')) return { side: 'client', code: String(p.code) };
    return null;
  }
  return null;
}
const isDelivered = (t) => ['تم التسليم', 'مقفلة مالياً'].includes(String((t && t.status) || ''));
function deadlineOf(t) {
  const a = dayOf(t.delivery_date) || dayOf(t.start_date);
  return validDay(a) ? addDays(a, WINDOW_DAYS) : null;
}
const rateeOf = (t, side) => side === 'client' ? String(t.driver || '') : String(t.client || '');

// ---------- حالة التقييم على رحلة ----------
function state(u, code) {
  ready();
  const t = tripOf(code); if (!t) return null;
  const me = sideOf(u);
  const rows = D.db.prepare('SELECT * FROM trip_ratings WHERE operation=?').all(t.code);
  const mine = me ? rows.find(r => r.side === me.side) || null : null;
  const other = me ? rows.find(r => r.side !== me.side) || null : null;
  const dl = deadlineOf(t); const closed = !dl || todayISO() > dl;
  const ratee = me ? rateeOf(t, me.side) : '';
  const onTrip = !!me && (me.side === 'client' ? String(t.client || '') === me.code : String(t.driver || '') === me.code);
  // UJ-TWOWAY-ISO (2026-12-22): الفحص ده كان محسوب وما كانش بيوقف حاجة — أي عميل أو سواق كان يكتب كود نقلة
  // حد تاني وياخد حالتها واسم الطرف المقابل. الطرف اللي مش على النقلة → مفيش حالة (الراوت بيرجّع ٤٠٤).
  if (me && !onTrip) return null;   // الستاف (me=null) زي ما هو — شاشات داخلية
  const eligible = !!me && onTrip && isDelivered(t) && !closed && !!ratee;
  const canEdit = false;   // UJ-TWOWAY-FINAL: التقييم نهائي بعد الإرسال
  const canRate = eligible && !mine;
  const revealed = (!!mine && !!other) || closed;
  const out = {
    code: t.code, status: t.status, side: me ? me.side : null,
    delivered: isDelivered(t), deadline: dl, closed,
    can_rate: canRate, can_edit: canEdit, stars_max: 5,
    ratee: ratee ? { code: ratee, name: nameOf(me.side === 'client' ? 'driver' : 'client', ratee) } : null,
    tags: me ? (TAGS[me.side] || []) : [],
    mine: mine ? { stars: mine.stars, tags: parseTags(mine.tags), note: mine.note || '', at: mine.created_at, case_code: mine.case_code || null } : null,
    theirs: (other && revealed) ? { stars: other.stars, tags: parseTags(other.tags), note: other.note || '', at: other.created_at } : null,
    theirs_pending: !!(other && !revealed)
  };
  return out;
}

// ---------- الإرسال ----------
function submit(u, body, req) {
  ready();
  const code = String((body && body.code) || '').trim();
  const stars = Math.round(Number(body && body.stars));
  const note = String((body && body.note) || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE);
  const tags = Array.isArray(body && body.tags) ? [...new Set(body.tags.map(x => String(x || '').trim()).filter(Boolean))].slice(0, MAX_TAGS) : [];
  const me = sideOf(u); if (!me) { const e = new Error('التقييم من تطبيق العميل أو تطبيق السواق'); e.status = 403; throw e; }
  const t = tripOf(code); if (!t) { const e = new Error('الرحلة غير موجودة'); e.status = 404; throw e; }
  const allowed = me.side === 'client' ? String(t.client || '') === me.code : String(t.driver || '') === me.code;
  if (!allowed) { const e = new Error('هذه الرحلة ليست على حسابك'); e.status = 403; throw e; }
  if (!isDelivered(t)) { const e = new Error('التقييم يفتح بعد تسليم الرحلة'); e.status = 400; throw e; }
  const dl = deadlineOf(t);
  if (!dl || todayISO() > dl) { const e = new Error('انتهت مدة التقييم على هذه الرحلة'); e.status = 400; throw e; }
  if (!(stars >= 1 && stars <= 5)) { const e = new Error('اختار من 1 لـ 5 نجوم'); e.status = 400; throw e; }
  const rateeCode = rateeOf(t, me.side);
  if (!rateeCode) { const e = new Error('الطرف الآخر غير مسجّل على الرحلة'); e.status = 400; throw e; }
  const rateeSide = me.side === 'client' ? 'driver' : 'client';
  const prev = D.db.prepare('SELECT * FROM trip_ratings WHERE operation=? AND side=?').get(t.code, me.side) || null;
  // UJ-TWOWAY-FINAL (قرار 2026-12-22): التقييم نهائي — مفيش تعديل ولا نافذة ٤٨ ساعة.
  //   أي محاولة تعديل بترجع 409 برسالة واضحة، والاعتراض طريقه شكوى منفصلة.
  if (prev) { const e = new Error('التقييم نهائي ومش هيتعدل. لو عندك اعتراض على التقييم، افتح شكوى من شاشة الشكاوى.'); e.status = 409; e.code = 'RATING_FINAL'; throw e; }
  const now = D.now();
  const ip = clientIp(req, 60);
  const ua = String(req && req.headers['user-agent'] || '').slice(0, 200) || null;
  let id = prev ? prev.id : null;
  D.tx(() => {
    if (prev) {
      D.db.prepare('UPDATE trip_ratings SET stars=?,tags=?,note=?,updated_at=?,edits=edits+1,username=?,ip=?,ua=? WHERE id=?')
        .run(stars, JSON.stringify(tags), note || null, now, u.username, ip, ua, prev.id);
    } else {
      const r = D.db.prepare('INSERT INTO trip_ratings (operation,side,rater_code,ratee_side,ratee_code,stars,tags,note,created_at,user_id,username,ip,ua) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(t.code, me.side, me.code, rateeSide, rateeCode, stars, JSON.stringify(tags), note || null, now, u.id, u.username, ip, ua);
      id = Number(r.lastInsertRowid);
    }
    D.audit(u.username, prev ? 'trip_rating_update' : 'trip_rating', 'operations', t.code, { side: me.side, stars, tags, note: note || null, ratee: rateeCode });
  });

  // التقييم السالب: سجل في النزاعات والحوادث على طول — ما يختفيش
  let caseCode = prev ? (prev.case_code || null) : null;
  // TWOWAY-WHO-SCOPE (٣١ ديسمبر ٢٠٢٦): `who` كان معرّف جوه بلوك `stars <= NEG_MAX` وبيتستخدم
  // بره البلوك في إشعار مسؤولي التشغيل (سطر ٢٠٤) ⇒ ReferenceError جوه NT.safe ⇒ الإشعار بيتبلع.
  const who = nameOf(rateeSide, rateeCode);
  if (stars <= NEG_MAX) {
    const bits = [`تقييم ${stars} من 5 من ${SIDE_LBL[me.side]} على الرحلة ${t.code}.`];
    if (tags.length) bits.push('الملاحظات المختارة: ' + tags.join(' / ') + '.');
    if (note) bits.push('كلامه: ' + note);
    if (prev && prev.case_code) {
      D.db.prepare('UPDATE incidents SET details=?, updated_at=? WHERE code=?').run(String(bits.join(' ') + ' (اتعدل التقييم من ' + prev.stars + ' لـ ' + stars + ' نجمة — راجع إن كان يستاهل الإغلاق)').slice(0, 600), now, prev.case_code);
    } else {
      caseCode = D.insert('incidents', {
        date: todayISO(), type: 'تقييم سلبي', severity: stars === 1 ? 'جسيم' : 'متوسط', status: 'مفتوح',
        title: ('تقييم سالب (' + stars + '/5) — ' + SIDE_LBL[rateeSide] + ': ' + who).slice(0, 200),
        operation: t.code, party: rateeSide === 'client' ? rateeCode : '', details: bits.join(' ').slice(0, 600),
        reported_by: me.side === 'client' ? 'تطبيق العميل' : 'تطبيق السائق'
      }, 'النظام');
      D.db.prepare('UPDATE trip_ratings SET case_code=? WHERE id=?').run(caseCode, id);
    }
  }
  D.bump();

  //   إشعارات: الطرف الذي قُيِّم (من غير كشف النجوم قبل أن يقيّم هو)، والتشغيل إن كان التقييم سالبًا
  try {
    const NT = require('./notify');
    const toIds = rateeSide === 'client'
      ? NT.party(rateeCode)
      : D.db.prepare("SELECT id FROM users WHERE role='driver' AND active=1 AND party=?").all(rateeCode).map(r => r.id);
    if (toIds && toIds.length) {
      NT.safe(() => NT.notify(toIds, {
        title: 'وصل تقييم على رحلة ' + t.code,
        body: 'التقييم بيتفتح بعد ما تقيّم أنت كمان أو تنتهي مدة التقييم.',
        url: rateeSide === 'client' ? '/client/#/shipment/' + encodeURIComponent(t.code) : '/driver/',
        tag: 'rate-' + t.code
      , type: 'trip'}));
    }
    if (caseCode) {
      const opsIds = NT.staff(['admin', 'operations']);
      if (opsIds && opsIds.length) NT.safe(() => NT.notify(opsIds, {
        title: 'تقييم سالب — محتاج مراجعة',
        body: (SIDE_LBL[rateeSide] + ' ' + who + ' خد ' + stars + '/5 على رحلة ' + t.code).slice(0, 160),
        url: '/staff/#/incidents/' + encodeURIComponent(caseCode),
        tag: 'ratecase-' + caseCode
      , type: 'incident'}));
    }
  } catch (e) { console.error('twoway notify', e && e.message); }

  return { ok: true, stars, case_code: caseCode, state: state(u, t.code) };
}

// ---------- التجميع للتقييم الائتماني ----------
let _idx = { v: -1, client: new Map(), driver: new Map() };
function index() {
  ready();
  const v = (() => { try { return D.getVersion(); } catch (e) { return -1; } })();
  if (_idx.v === v) return _idx;
  const since = addDays(todayISO(), -CREDIT_DAYS);
  const rows = D.db.prepare("SELECT ratee_side, ratee_code, stars FROM trip_ratings WHERE COALESCE(hidden,0)=0 AND substr(created_at,1,10) >= ?").all(since);
  const client = new Map(), driver = new Map();
  for (const r of rows) {
    const m = r.ratee_side === 'client' ? client : driver; const k = String(r.ratee_code || '');
    if (!k) continue;
    const o = m.get(k) || { n: 0, sum: 0 }; o.n++; o.sum += (+r.stars || 0); m.set(k, o);
  }
  _idx = { v, client, driver };
  return _idx;
}
// نجوم الطرف محوّلة لدرجة 0-100 (5 نجوم = 100، 1 نجمة = 0)
function starsOf(side, code) {
  const o = index()[side === 'client' ? 'client' : 'driver'].get(String(code || ''));
  if (!o || !o.n) return null;
  const avg = Math.round((o.sum / o.n) * 10) / 10;
  return { n: o.n, avg, v: Math.max(0, Math.min(100, Math.round((avg - 1) / 4 * 100))) };
}
// ملخص لملف الطرف
function summary(kind, code) {
  ready();
  const side = kind === 'drivers' ? 'driver' : 'client';
  const rows = D.db.prepare('SELECT * FROM trip_ratings WHERE ratee_side=? AND ratee_code=? ORDER BY id DESC LIMIT 200').all(side, String(code || ''));
  const shown = rows.filter(r => !r.hidden);
  const dist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0; for (const r of shown) { const s = Math.max(1, Math.min(5, +r.stars || 0)); dist[s] = (dist[s] || 0) + 1; sum += s; }
  const n = shown.length, avg = n ? Math.round(sum / n * 10) / 10 : null;
  return {
    kind, code, name: nameOf(side, code), n, avg, dist,
    label: avg == null ? '' : avg >= 4.5 ? 'ممتاز' : avg >= 3.5 ? 'جيد' : avg >= 2.5 ? 'متوسط' : 'ضعيف',
    credit: side === 'client' ? starsOf('client', code) : null,
    recent: shown.slice(0, 8).map(r => ({ stars: r.stars, tags: parseTags(r.tags), note: r.note || '', at: r.created_at, by: SIDE_LBL[r.side], case_code: r.case_code || null })),
    cases: shown.filter(r => r.case_code).length
  };
}
// رحلات مستنية تقييمي
function pending(u) {
  ready();
  const me = sideOf(u); if (!me) return [];
  const SQL = "SELECT o.code, o.driver AS other, o.delivery_date, o.start_date, o.status, f.client AS client FROM operations o JOIN offers f ON f.code=o.offer WHERE o.status IN ('تم التسليم','مقفلة مالياً')" + D.noTest('operations', 'o') + " AND ";
  const rows = me.side === 'client'
    ? D.db.prepare(SQL + "f.client=? ORDER BY o.id DESC LIMIT 60").all(me.code)
    : D.db.prepare(SQL + "o.driver=? ORDER BY o.id DESC LIMIT 60").all(me.code);
  const rated = new Set(D.db.prepare('SELECT operation FROM trip_ratings WHERE side=? AND rater_code=?').all(me.side, me.code).map(r => r.operation));
  const today = todayISO(); const out = [];
  for (const r of rows) {
    if (rated.has(r.code)) continue;
    const dl = deadlineOf(r); if (!dl || today > dl) continue;
    const ratee = me.side === 'client' ? nameOf('driver', r.other) : nameOf('client', r.client);
    if (!ratee) continue;
    out.push({ code: r.code, date: dayOf(r.delivery_date) || dayOf(r.start_date), deadline: dl, ratee });
    if (out.length >= 10) break;
  }
  return out;
}

function staffCan(u, kind) {
  try {
    const M = require('./meta'); const E = M.entities;
    const ent = kind === 'drivers' ? E.drivers : E.parties;
    return !!(u && ent && Array.isArray(ent.read) && ent.read.includes(u.role));
  } catch (e) { return false; }
}

async function route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf }) {
  if (p[0] !== 'twoway') return false;
  if (!u) throw forbid('سجّل الدخول الأول');
  const q = url.searchParams;
  if (method === 'GET' && p[1] === 'trip') {
    const st = state(u, q.get('code'));
    if (!st) throw nf('الرحلة غير موجودة');
    return send(res, 200, st), true;
  }
  if (method === 'GET' && p[1] === 'pending') {
    return send(res, 200, { rows: pending(u) }), true;
  }
  if (method === 'GET' && p[1] === 'summary') {
    const kind = String(q.get('kind') || ''); const code = String(q.get('code') || '');
    if (kind !== 'clients' && kind !== 'drivers') throw bad('نوع التقييم غلط');
    if (!code) throw bad('اكتب كود الطرف');
    const me = sideOf(u);
    const self = !!(me && ((kind === 'clients' && me.side === 'client' && code === me.code) || (kind === 'drivers' && me.side === 'driver' && code === me.code)));
    if (!self && !staffCan(u, kind)) throw forbid('هذا التقييم ليس من شغلك');
    return send(res, 200, summary(kind, code)), true;
  }
  if (method === 'POST' && p[1] === 'rate') {
    const b = await readBody(req, 8000);
    try { return send(res, 200, submit(u, b, req)), true; }
    catch (e) { if (e && e.status === 403) throw forbid(e.message); if (e && e.status === 404) throw nf(e.message); throw bad(e && e.message || 'تعذّر تسجيل التقييم'); }
  }
  throw nf();
}

module.exports = { route, state, summary, pending, submit, starsOf, index, sideOf, TAGS, WINDOW_DAYS, EDIT_HOURS, NEG_MAX, CREDIT_MIN };
