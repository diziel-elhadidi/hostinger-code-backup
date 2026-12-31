'use strict';
// احتفاظ البيانات — مطابقة سياسة الخصوصية المنشورة (قسم ٩). قراءة فقط في وضع dry.
// القواعد: (١) بيانات الحساب ٣٠ يوم بعد الإغلاق · (٢) مستندات التحقق ١٢ شهر بعد الإغلاق
//          (٣) المراسلات ٢٤ شهر · (٤) طلبات غير مكتملة/مرفوضة ٩٠ يوم · (٥) صفوف persons الميتة
//          (٦) نقاط تتبع الموقع ٩٠ يوم من إغلاق الرحلة (بند 490 — ١٨ ديسمبر ٢٠٢٦): سجل الرحلة الأساسي بيفضل
// 2026-12-17 (بند 490 — الموانع): هنا التنفيذ الفعلي لمدد §٩ في public/privacy.html (الفواتير/البوالص
// الخمس سنوات مش بتتحذف أبدًا هنا — ده مقصود ومطابق للقانون، مش نقص). report() بتتنادى يوميًا من
// nightly.js:291، وتشغيل الحذف الفعلي عبر ~/private-backups-diziel/tools/retention.js --go (برة شجرة git).
const D = require('./db');
const db = D.db;
const DAY = 86400000;
const iso = (d) => new Date(d).toISOString();
const NOW = Date.now();
const CUT = { d30: iso(NOW - 30 * DAY), d90: iso(NOW - 90 * DAY), d365: iso(NOW - 365 * DAY), d730: iso(NOW - 730 * DAY), d1095: iso(NOW - 1095 * DAY) };   // d1095 = ٣٦ شهر

const ACC_FIELDS = ['name', 'phone', 'email', 'hash', 'salt', 'totp_secret', 'totp_recovery', 'totp_last', 'google_sub', 'prefs', 'person_code', 'last_login'];
const PER_FIELDS = ['name', 'national_id', 'phone', 'address', 'commercial_reg', 'tax_no', 'notes'];

function audit(action, detail) {
  db.prepare('INSERT INTO audit(at,user,action,entity,code,detail) VALUES(?,?,?,?,?,?)')
    .run(iso(Date.now()), 'system', action, 'retention', '', JSON.stringify(detail));
}

// (١) حسابات مقفولة أقدم من ٣٠ يوم
function accountsDue() {
  return db.prepare('SELECT id,username,closed_at FROM users WHERE active=0 AND closed_at IS NOT NULL AND closed_at < ? ORDER BY closed_at').all(CUT.d30);
}
// (٥) صفوف persons الميتة: لا حساب نشط يشير إليها ولا سجل مالي على الكيان المربوط بها
const FIN_TABLES = [['operations', 'code'], ['bols', 'op_code'], ['ledger', 'party'], ['custody', 'party'], ['expenses', 'party'], ['offers', 'client'], ['supplier_quotes', 'supplier'], ['client_contracts', 'party_code']];
function personsDue() {
  const rows = db.prepare(`SELECT code,name FROM persons WHERE name IS NOT NULL AND name<>''`).all();
  const usersByPerson = new Map();
  for (const u of db.prepare(`SELECT person_code,active,closed_at FROM users WHERE person_code IS NOT NULL AND person_code<>''`).all()) {
    if (!usersByPerson.has(u.person_code)) usersByPerson.set(u.person_code, []);
    usersByPerson.get(u.person_code).push(u);
  }
  const links = db.prepare('SELECT person_code,entity_code FROM person_links').all();
  const byPerson = new Map();
  for (const l of links) { if (!byPerson.has(l.person_code)) byPerson.set(l.person_code, []); byPerson.get(l.person_code).push(l.entity_code); }
  const due = [], kept = [];
  for (const p of rows) {
    const us = usersByPerson.get(p.code);
    if (!us || !us.length) { kept.push([p.code, 'لا يوجد حساب مربوط']); continue; }
    if (us.some(u => u.active === 1)) { kept.push([p.code, 'حساب نشط']); continue; }
    if (us.some(u => !u.closed_at)) { kept.push([p.code, 'حساب مقفول من غير تاريخ']); continue; }
    const lastClose = us.map(u => u.closed_at).sort().pop();
    if (!(lastClose < CUT.d30)) { kept.push([p.code, 'مقفول من أقل من ٣٠ يوم']); continue; }
    let why = null;
    for (const ec of (byPerson.get(p.code) || [])) {
      for (const [t, c] of FIN_TABLES) {
        try { if (db.prepare(`SELECT 1 FROM "${t}" WHERE "${c}"=? LIMIT 1`).get(ec)) { why = t; break; } } catch (e) {}
      }
      if (why) break;
    }
    if (why) kept.push([p.code, 'سجل مالي: ' + why]); else due.push([p.code, p.name]);
  }
  return { due, kept };
}
// (٢) مستندات التحقق لحساب مقفول أقدم من ١٢ شهر
function docsDue() {
  return db.prepare(`SELECT a.id,a.ref_code,a.name,a.stored FROM attachments a
    LEFT JOIN parties p ON p.code=a.ref_code
    LEFT JOIN drivers d ON d.code=a.ref_code
    LEFT JOIN users up ON up.party=p.code
    LEFT JOIN users ud ON ud.id=d.user_id
    WHERE (up.active=0 AND up.closed_at IS NOT NULL AND up.closed_at < ?)
       OR (ud.active=0 AND ud.closed_at IS NOT NULL AND ud.closed_at < ?)`).all(CUT.d365, CUT.d365);
}
// (٣) مراسلات أقدم من ٢٤ شهر
function corrDue() {
  const out = [];
  for (const t of ['chat_history', 'trip_chat']) {
    try { const hasAt = db.prepare(`PRAGMA table_info("${t}")`).all().some(c => c.name === 'at'); const col = hasAt ? 'at' : 'created_at'; const n = db.prepare(`SELECT count(*) n FROM "${t}" WHERE "${col}" < ?`).get(CUT.d730).n; out.push([t, n]); } catch (e) { out.push([t, 'ERR ' + e.message]); }
  }
  return out;
}
// (٤) طلبات غير مكتملة أو مرفوضة أقدم من ٩٠ يوم
// (٦) نقاط تتبع الموقع: ٩٠ يوم من إغلاق الرحلة (سياسة الخصوصية §٩: «٩٠ يوماً من إغلاق الرحلة، وبعدها يبقى سجل الرحلة
// الأساسي (المسافة والوقت ونقطة التسليم) دون نقاط التتبع التفصيلية»). بند 490 — ١٨ ديسمبر ٢٠٢٦.
// TEST-FILTER: الاحتفاظ بيشمل صفوف التيست كمان — دي بيانات بتتمسح مش أرقام بتتحسب
const TRACK_DAYS = 90;
const trackCutMs = () => NOW - TRACK_DAYS * DAY;
// ٢٢ ديسمبر ٢٠٢٦ (طلب main): النقلة اللي عليها نزاع أو شكوى مفتوحة نقاطها ما تتمسحش — دي الدليل.
// حادث/شكوى «مفتوح» = حالته مش من قايمة الإغلاق. ومطالبة تأمين مفتوحة بتحجز نقلتها برضه.
const INCIDENT_CLOSED = ['تم الحل', 'مغلق بدون حل'];
const CLAIM_CLOSED = ['مقبولة', 'مرفوضة'];
const hasTable = (t) => { try { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(String(t)); } catch (e) { return false; } };
function trackHoldSql() {   // شرط «عليها نزاع مفتوح»
  const parts = [];
  if (hasTable('incidents')) parts.push(`EXISTS (SELECT 1 FROM incidents i WHERE i.operation = o.code AND COALESCE(i.status,'') NOT IN ('${INCIDENT_CLOSED.join("','")}'))`);
  if (hasTable('claims')) parts.push(`EXISTS (SELECT 1 FROM claims c JOIN incidents i2 ON i2.code = c.incident WHERE i2.operation = o.code AND COALESCE(c.status,'مفتوحة') NOT IN ('${CLAIM_CLOSED.join("','")}'))`);
  return parts.length ? ' AND NOT (' + parts.join(' OR ') + ')' : '';
}
const TRACK_BASE = ` FROM track_points t JOIN operations o ON o.code = t.operation
  WHERE o.delivery_date IS NOT NULL AND o.delivery_date <> '' AND o.delivery_date < ?`;
function tracksDue() {   // المؤهل فعلًا: قديم ونقلة من غير نزاع مفتوح
  try {
    return db.prepare(`SELECT t.operation AS operation, COUNT(*) AS n, MIN(t.ts) AS oldest` + TRACK_BASE + trackHoldSql() + ` GROUP BY t.operation`)
      .all(iso(trackCutMs()).slice(0, 10));
  } catch (e) { return []; }
}
function tracksHeld() {  // القديم المحجوز: عليه نزاع/مطالبة مفتوحة
  try {
    const hold = trackHoldSql();
    if (!hold) return [];
    return db.prepare(`SELECT t.operation AS operation, COUNT(*) AS n, MIN(t.ts) AS oldest` + TRACK_BASE + hold.replace(' AND NOT (', ' AND (') + ` GROUP BY t.operation`)
      .all(iso(trackCutMs()).slice(0, 10));
  } catch (e) { return []; }
}
function purgeTracksDetailed(opts) {
  // دفعات (افتراضي ٥٠٠٠ صف للجملة): الحذف الكبير على قاعدة شغالة ما يتمشّيش في جملة واحدة.
  const B = Math.max(1, Math.min(50000, Number(opts && opts.batch) || 5000));
  const due = tracksDue(), held = tracksHeld();
  const oldest = due.map((r) => r.oldest).filter(Boolean).sort()[0] || null;
  let deleted = 0, batches = 0;
  try {
    const hold = trackHoldSql();
    for (;;) {
      const r = db.prepare(`DELETE FROM track_points WHERE id IN (SELECT t.id` + TRACK_BASE + hold + ` LIMIT ${B})`).run(iso(trackCutMs()).slice(0, 10));
      const n = Number((r && r.changes) || 0);
      if (!n) break;
      deleted += n; batches++;
      if (batches >= 5000) break;   // سقف أمان
    }
  } catch (e) { /* بأي خطأ بنوقف ونرجّع اللي اتحذف لحد دلوقتي */ }
  audit('retention_track_purge', {
    rule: 'track_points_90d_after_trip_close',
    deleted: deleted, batches: batches, days: TRACK_DAYS,
    oldest_point: oldest,
    held_open_dispute_ops: held.length,
    held_open_dispute_points: held.reduce((n, r) => n + (+r.n || 0), 0),
    cutoff: iso(trackCutMs()).slice(0, 10),
  });
  return { deleted: deleted, batches: batches, oldest: oldest, held_ops: held.length, held_points: held.reduce((n, r) => n + (+r.n || 0), 0), due_ops: due.length };
}
// العقد القديم: purgeTracks بترجّع عدد الصفوف (اختبارات p490 بتستخدمها كرقم). التفاصيل في purgeTracksDetailed.
function purgeTracks(opts) { return purgeTracksDetailed(opts).deleted; }
function signupsDue() {
  return db.prepare("SELECT id,status,created_at FROM signups WHERE 1=1" + D.noTest('signups') + " AND status IN ('بانتظار المراجعة','مرفوض') AND created_at < ?").all(CUT.d90);
}

// (٧) سجلات التدقيق: ١٢ شهر — RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED (2026-12-25)
// سياسة الخصوصية المنشورة بتقول ١٢ شهر للتدقيق و٣٦ شهر لإقرارات المستندات القانونية، ومفيش تنفيذ ليهم في أي مكان
// (لا في dry/report ولا في run) ⇒ البيانات بتفضل أطول من المعلن. الاتنين بيتحسبوا هنا وبيتنفذوا في run() بس،
// وrun() نفسها مقفولة على المسار اليدوي (retentiongate) — يعني مفيش حذف تلقائي.
function auditDue() {
  try { const r = db.prepare('SELECT COUNT(*) c, MIN(at) oldest FROM audit WHERE at < ?').get(CUT.d365) || {}; return { rule: 'audit_12m', due: Number(r.c || 0), oldest: r.oldest || null, cutoff: CUT.d365 }; }
  catch (e) { return { rule: 'audit_12m', due: 0, oldest: null, cutoff: CUT.d365, error: String((e && e.message) || e) }; }
}
function legalDue() {
  try { const r = db.prepare('SELECT COUNT(*) c, MIN(at) oldest FROM legal_accept WHERE at < ?').get(CUT.d1095) || {}; return { rule: 'legal_accept_36m', due: Number(r.c || 0), oldest: r.oldest || null, cutoff: CUT.d1095 }; }
  catch (e) { return { rule: 'legal_accept_36m', due: 0, oldest: null, cutoff: CUT.d1095, error: String((e && e.message) || e) }; }
}

function dry() {
  const a = accountsDue(), p = personsDue(), d = docsDue(), s = signupsDue();
  console.log('cutoffs:', JSON.stringify(CUT));
  console.log('(1) حسابات مؤهلة للمسح:', a.length, a.slice(0, 5).map(x => x.username).join(', '));
  console.log('(5) persons هتتنضف:', p.due.length, '| هتفضل:', p.kept.length);
  const byReason = {}; for (const [, r] of p.kept) byReason[r] = (byReason[r] || 0) + 1;
  console.log('    أسباب الاحتفاظ:', JSON.stringify(byReason));
  console.log('(2) مستندات مؤهلة:', d.length);
  console.log('(3) مراسلات:', JSON.stringify(corrDue()));
  console.log('(4) طلبات مؤهلة:', s.length);
  const au = auditDue(), lg = legalDue();
  console.log('(7) سجلات تدقيق أقدم من ١٢ شهر:', au.due, au.oldest ? ('| أقدم: ' + au.oldest) : '');
  console.log('(8) إقرارات مستندات أقدم من ٣٦ شهر:', lg.due, lg.oldest ? ('| أقدم: ' + lg.oldest) : '');
  const tD = tracksDue(), tH = tracksHeld();
  console.log('(6) نقاط تتبع مؤهلة:', tD.reduce((n, r) => n + (+r.n || 0), 0), 'على', tD.length, 'نقلة | محجوزة بنزاع مفتوح:', tH.reduce((n, r) => n + (+r.n || 0), 0), 'على', tH.length, 'نقلة');
  return { a: a.length, p: p.due.length, pk: p.kept.length, d: d.length, s: s.length };
}

function run(manual) {
  // 2026-12-21 (بند ٤٩٠ + قرار محمد): الحذف التلقائي مقفول دايمًا. المسار اليدوي بس: مالك + سبب مكتوب + نسخة احتياطية حديثة.
  const _rg = require('./retentiongate');
  if (manual) { const _g = _rg.manualAllowed(manual); if (!_g.ok) throw new Error('الحذف اليدوي مرفوض: ' + _g.why.join(' · ')); }
  else if (!_rg.enforceOn(D.getSettings())) throw new Error('الحذف التلقائي مقفول (قرار المالك: أرشفة نعم، حذف لأ). الحذف اليدوي بس، بموافقة المالك وسبب ونسخة احتياطية.');
  const a = accountsDue();
  const p = personsDue();   // لازم قبل مسح الحسابات: المسح بيفضّي users.person_code فالربط يضيع
  for (const u of a) {
    const sets = ACC_FIELDS.map(f => `"${f}"=NULL`).join(',');
    // الأعلام التي تشير إلى بيانات فُضّت يجب أن تُصفَّر معها، وإلا ندّعي تليفون/إيميل متحقَّقًا منه وهو غير موجود
    db.prepare(`UPDATE users SET ${sets}, phone_verified=0, email_verified=0, totp_enabled=0, anonymized_at=? WHERE id=?`).run(iso(Date.now()), u.id);
  }
  if (a.length) audit('retention_account_scrub', { rule: 'account_30d', users: a.length, fields_cleared: ACC_FIELDS.length, field_names: ACC_FIELDS, usernames: a.slice(0, 30).map(x => x.username), username_kept: 'مفتاح تتبّع في 172 عمود — الوصول للأدمن فقط' });

  for (const [code] of p.due) {
    // persons.name عليه NOT NULL — بنحط علامة محايدة بدل الاسم، والباقي NULL
    const sets = PER_FIELDS.map(f => f === 'name' ? `"name"='[محذوف]'` : `"${f}"=NULL`).join(',');
    db.prepare(`UPDATE persons SET ${sets} WHERE code=?`).run(code);
  }
  if (p.due.length) audit('retention_person_scrub', { rule: 'person_no_active_user_no_fin', scrubbed: p.due.length, kept: p.kept.length, fields_cleared: PER_FIELDS.length, field_names: PER_FIELDS, codes: p.due.slice(0, 30).map(x => x[0]) });

  const d = docsDue();
  for (const row of d) {
    if (row.stored) { try { require('./actionlog').purgeFile(require('path').join(D.DATA_DIR, 'files', row.stored), 'retention: مرفق خارج مدة الاحتفاظ', { by: 'system', role: 'system' }); } catch (e) {} }   // 2026-12-14 (main): حذف الملف يُسجل بمساره وحجمه
    require('./db').deleteAttachment(row.id);   // DOC-ACCESS-FK-DANGLING
  }
  if (d.length) audit('retention_doc_purge', { rule: 'verification_docs_12m_after_close', deleted: d.length, ids: d.slice(0, 30).map(x => x.id) });

  const s = signupsDue();
  for (const r of s) {
    const docs = db.prepare('SELECT id FROM signup_docs WHERE signup_id=?').all(r.id);
    db.prepare('DELETE FROM signup_docs WHERE signup_id=?').run(r.id);
    db.prepare('DELETE FROM signups WHERE 1=1' + D.noTest('signups') + ' AND id=?').run(r.id);
  }
  if (s.length) audit('retention_signup_purge', { rule: 'incomplete_signups_90d', deleted: s.length, ids: s.slice(0, 30).map(x => x.id) });

  const tn = purgeTracks();   // الحذف بيتسجل في التدقيق جوه purgeTracks نفسها

  const c = corrDue();
  let cn = 0;
  for (const [t] of c) { try { cn += db.prepare(`DELETE FROM "${t}" WHERE at < ?`).run(CUT.d730).changes; } catch (e) {} }
  if (cn) audit('retention_corr_purge', { rule: 'correspondence_24m', deleted: cn });

  // (٧) و(٨) — RETENTION-AUDIT-LEGAL-NOT-IMPLEMENTED: المدد اللي في سياسة الخصوصية ومفيش لها تنفيذ.
  // نفس قواعد run التانية: تنفيذ في المسار اليدوي المعتمد بس (retentiongate)، وكل حذف بيتسجل في التدقيق.
  let an = 0, ln = 0;
  try { an = Number(db.prepare('DELETE FROM audit WHERE at < ?').run(CUT.d365).changes || 0); } catch (e) { an = 0; }
  if (an) audit('retention_audit_purge', { rule: 'audit_12m', deleted: an, cutoff: CUT.d365.slice(0, 10) });
  try { ln = Number(db.prepare('DELETE FROM legal_accept WHERE at < ?').run(CUT.d1095).changes || 0); } catch (e) { ln = 0; }
  if (ln) audit('retention_legal_purge', { rule: 'legal_accept_36m', deleted: ln, cutoff: CUT.d1095.slice(0, 10) });

  console.log('RUN done:', JSON.stringify({ accounts: a.length, persons: p.due.length, docs: d.length, signups: s.length, tracks: tn, corr: cn, audit: an, legal: ln }));
}

function report() {   // الوضع الليلي: عدّ فقط + تسجيل الأرقام في الـaudit
  const a = accountsDue(), p = personsDue(), d = docsDue(), s = signupsDue(), c = corrDue(), t = tracksDue(), th = tracksHeld();
  const au = auditDue(), lg = legalDue();
  const out = { mode: 'dry', audit_due: au.due, legal_accept_due: lg.due, accounts_due: a.length, persons_due: p.due.length, persons_kept: p.kept.length, docs_due: d.length, signups_due: s.length, corr: c,
    tracks_due_ops: t.length, tracks_due_points: t.reduce((n, r) => n + (+r.n || 0), 0), tracks_held_ops: th.length, tracks_held_points: th.reduce((n, r) => n + (+r.n || 0), 0), tracks_days: TRACK_DAYS, cutoffs: CUT };
  try { audit('retention_dryrun', out); } catch (e) {}
  return out;
}
if (require.main === module) { const mode = process.argv[2] || 'dry'; if (mode === 'dry') dry(); else if (mode === 'run') run(); else console.log('usage: retention.js dry|run'); }
module.exports = { dry, run, report, auditDue, legalDue, accountsDue, personsDue, docsDue, signupsDue, corrDue, tracksDue, tracksHeld, purgeTracks, purgeTracksDetailed, TRACK_DAYS, ACC_FIELDS, PER_FIELDS };
