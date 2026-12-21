'use strict';
// «مكملش» (بند محمد 81305235 عبر Main): كل كيان بدأ تسجيله أو خطوة في الويزارد ومكملش خلال 48 ساعة.
// الحالة تُحسب آليًا من البيانات نفسها (لا تعديل على صفوف العملاء): آخر خطوة ناقصة، آخر حركة، الرقم، المصدر، والسبب.
// القايمة دي مستقلة، وفيها «متابعة» (بتسجل إن حد كلمه) و«رجّع للقايمة» (بتخرجه من القايمة دي).
const D = require('./db');
const ROLES = ['admin', 'executive', 'data', 'sales'];
try {
  D.db.exec("CREATE TABLE IF NOT EXISTS incomplete_followups(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, code TEXT, note TEXT, at TEXT, by_user TEXT)");
  D.db.exec("CREATE TABLE IF NOT EXISTS incomplete_resumed(kind TEXT, code TEXT, at TEXT, by_user TEXT, PRIMARY KEY(kind, code))");
} catch (e) { /* قاعدة مقفولة */ }
const nowMs = () => Date.now();
const ms = (v) => { const s = String(v || '').trim(); if (!s) return 0; const n = Number(s); if (Number.isFinite(n) && s.length > 10) return n; const t = Date.parse(s.includes('T') ? s : s.replace(' ', 'T') + (s.length <= 19 ? 'Z' : '')); return Number.isFinite(t) ? t : 0; };
const DEFS = [
  { key: 'drivers', label: 'سواق', table: 'drivers', hasArch: true,
    name: (r) => r.name, phone: (r) => r.phone, src: (r) => r.acquired_by || r.source,
    steps: [['البيانات الأساسية', (r) => !!(r.name && r.phone)], ['الرقم القومي', (r) => !!r.national_id], ['بيانات الرخصة', (r) => !!r.license_no], ['صورة الوجه المعتمدة', (r) => !!r.face_ref_approved]] },
  { key: 'parties', label: 'طرف', table: 'parties', hasArch: true,
    name: (r) => r.name, phone: (r) => r.phone, src: (r) => r.acquired_by || r.source,
    steps: [['البيانات الأساسية', (r) => !!(r.name && r.phone)], ['العنوان', (r) => !!r.address], ['الرقم الضريبي أو القومي', (r) => !!(r.tax_no || r.national_id)]] },
  { key: 'trucks', label: 'عربية', table: 'trucks', hasArch: true,
    name: (r) => r.code, phone: (r) => r.owner_phone, src: (r) => r.source,
    steps: [['بيانات العربية', (r) => !!(r.head_plate && r.type)], ['المالك', (r) => !!(r.owner1 || r.owner_name)], ['الحمولة', (r) => !!r.tons], ['التأمين أو الترخيص', (r) => !!(r.insurance_exp || r.license_unit)]] },
  { key: 'leads', label: 'فرصة', table: 'leads', hasArch: false,
    name: (r) => r.name, phone: (r) => r.phone, src: (r) => r.source,
    steps: [['شاشة الفرص — المرحلة: ' + '\u0000', () => true]],
    custom: (r) => { const st = String(r.stage || '').trim() || 'جديدة'; const done = (require('./meta').CLOSED_STAGES || []).includes(st);
      return { done, lastStep: 'شاشة الفرص — المرحلة: ' + st, missing: done ? [] : ['المرحلة ما اتقدمتش'], reason: done ? '' : 'واقفة على مرحلة «' + st + '» من غير حركة' }; } },
  { key: 'signups', label: 'تسجيل', table: 'signups', hasArch: false,
    name: (r) => r.name, phone: (r) => r.phone, src: (r) => r.src_channel || r.referrer || r.utm,
    custom: (r) => { const st = String(r.status || '').trim(); const done = st !== 'بانتظار المراجعة';
      return { done, lastStep: 'شاشة التسجيل — ' + (st || 'بدون حالة'), missing: done ? [] : ['المراجعة ما تمتش'], reason: done ? '' : (String(r.reason || '').trim() || 'الطلب بانتظار المراجعة من غير حركة') }; } },
];
function collect(hours) {
  const cut = nowMs() - hours * 3600e3;
  const resumed = new Set(D.db.prepare('SELECT kind, code FROM incomplete_resumed').all().map((r) => r.kind + '|' + r.code));
  const fu = {};
  for (const f of D.db.prepare('SELECT kind, code, COUNT(*) n, MAX(at) last FROM incomplete_followups GROUP BY kind, code').all()) fu[f.kind + '|' + f.code] = { n: f.n, last: f.last };
  const out = [];
  const counters = [];
  for (const d of DEFS) {
    let rows = [];
    try { rows = D.db.prepare('SELECT * FROM "' + d.table + '"').all(); } catch (e) { continue; }
    const live = d.hasArch ? rows.filter((r) => !r.is_archived) : rows;
    let inc = 0;
    for (const r of live) {
      let st;
      if (d.custom) st = d.custom(r);
      else {
        const miss = d.steps.filter((s) => !s[1](r)).map((s) => s[0]);
        st = { done: miss.length === 0, lastStep: miss.length ? 'شاشة التسجيل — وقف عند: ' + miss[0] : 'مكتمل', missing: miss, reason: miss.length ? 'ناقص: ' + miss.join('، ') : '' };
      }
      if (st.done) continue;
      const act = ms(r.updated_at || r.created_at), created = ms(r.created_at) || act;
      if (!act || act > cut) continue;                                   //       ما زال في الـ48 ساعة
      const id = d.key + '|' + r.code;
      if (resumed.has(id)) continue;
      inc++;
      const f = fu[id] || { n: 0, last: '' };
      out.push({ kind: d.key, kind_label: d.label, code: r.code, name: String(d.name(r) || '').trim(), phone: String(d.phone(r) || '').trim(), source: String(d.src(r) || '').trim() || 'مباشر', last_step: st.lastStep, last_activity: new Date(act).toISOString(), age_hours: Math.floor((nowMs() - act) / 3600e3), reason: st.reason, missing: st.missing, followups: f.n, followed_at: f.last || '', created_at: created ? new Date(created).toISOString() : '' });
    }
    counters.push({ kind: d.key, label: d.label, started: live.length, incomplete: inc, pct: live.length ? Math.round(((live.length - inc) / live.length) * 1000) / 10 : 100 });
  }
  out.sort((a, b) => b.age_hours - a.age_hours);
  return { rows: out, counters, total: out.length };
}
async function route(ctx) {
  const { req, res, url, p, method, u, send, forbid, bad, readBody } = ctx;
  if (p[0] !== 'incomplete') return false;
  if (!ROLES.includes(u.role)) throw forbid('قايمة «مكملوش» للإدارة والمبيعات والبيانات');
  const hours = Math.max(1, Math.min(24 * 60, Number(url.searchParams.get('hours')) || 48));
  if (method === 'GET' && p.length === 1) {
    const r = collect(hours);
    const type = String(url.searchParams.get('type') || '').trim();
    const rows = type ? r.rows.filter((x) => x.kind === type) : r.rows;
    return send(res, 200, { hours, counters: r.counters, rows, total: rows.length, total_all: r.total }), true;
  }
  if (method === 'POST' && ['follow-up', 'resume'].includes(p[1])) {
    let body = {};
    try { body = (await readBody(req)) || {}; } catch (e) { throw bad('البيانات غير مقروءة'); }
    const kind = String(body.kind || '').trim(), code = String(body.code || '').trim();
    const def = DEFS.find((d) => d.key === kind);
    if (!def || !code) throw bad('نوع أو كود ناقص');
    let row = null;
    try { row = D.db.prepare('SELECT * FROM "' + def.table + '" WHERE code=?').get(code); } catch (e) { row = null; }
    if (!row) throw bad('السجل غير موجود: ' + code);
    const at = new Date().toISOString(), by = String(u.username || u.id || '');
    if (p[1] === 'follow-up') {
      const note = String(body.note || '').slice(0, 500);
      D.db.prepare('INSERT INTO incomplete_followups(kind, code, note, at, by_user) VALUES(?,?,?,?,?)').run(kind, code, note, at, by);
      const n = D.db.prepare('SELECT COUNT(*) n FROM incomplete_followups WHERE kind=? AND code=?').get(kind, code).n;
      return send(res, 200, { ok: true, kind, code, followups: n, at, by }), true;
    }
    D.db.prepare('INSERT OR REPLACE INTO incomplete_resumed(kind, code, at, by_user) VALUES(?,?,?,?)').run(kind, code, at, by);
    return send(res, 200, { ok: true, kind, code, resumed: true, at }), true;
  }
  return false;
}
module.exports = { route, collect, DEFS };
