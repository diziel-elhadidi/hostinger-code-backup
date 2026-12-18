'use strict';
// احتفاظ البيانات — مطابقة سياسة الخصوصية المنشورة (قسم ٩).
// 2026-12-17 (قرار محمد): الليلي بينادي tick() — بيعدّ دايماً، وبينفذ الحذف بس لو retention_enforce='on'.
// القواعد: (١) بيانات الحساب ٣٠ يوم بعد الإغلاق · (٢) مستندات التحقق ١٢ شهر بعد الإغلاق
//          (٣) المراسلات ٢٤ شهر · (٤) طلبات غير مكتملة/مرفوضة ٩٠ يوم · (٥) صفوف persons الميتة
const D = require('./db');
const db = D.db;
const DAY = 86400000;
const iso = (d) => new Date(d).toISOString();
const NOW = Date.now();
const CUT = { d30: iso(NOW - 30 * DAY), d90: iso(NOW - 90 * DAY), d365: iso(NOW - 365 * DAY), d730: iso(NOW - 730 * DAY) };
const gate = require('./retentiongate');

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
// (٥) صفوف persons الميتة: مفيش حساب نشط بيشاور عليها ومفيش سجل مالي على الكيان المربوط بيها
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
    if (!us || !us.length) { kept.push([p.code, 'مفيش حساب مربوط']); continue; }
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
function signupsDue() {
  return db.prepare("SELECT id,status,created_at FROM signups WHERE 1=1" + D.noTest('signups') + " AND status IN ('بانتظار المراجعة','مرفوض') AND created_at < ?").all(CUT.d90);
}


// (6) admin login log: 365 days (item 490 - published privacy policy)
function loginLogDue() {
  try { return db.prepare("SELECT count(*) c FROM admin_login_log WHERE at < ?").get(CUT.d365).c || 0; } catch (e) { return 0; }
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
  console.log('(6) login rows older than 365d:', loginLogDue());
  return { a: a.length, p: p.due.length, pk: p.kept.length, d: d.length, s: s.length };
}

function run() {
  const a = accountsDue();
  const p = personsDue();   // لازم قبل مسح الحسابات: المسح بيفضّي users.person_code فالربط يضيع
  for (const u of a) {
    const sets = ACC_FIELDS.map(f => `"${f}"=NULL`).join(',');
    // الأعلام اللي بتشاور على بيانات اتفضّت لازم تتصفّر معاها، وإلا بندّعي تليفون/إيميل متحقَّق منه وهو مش موجود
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
    if (row.stored) { try { require('./actionlog').purgeFile(require('path').join(D.DATA_DIR, 'files', row.stored), 'retention: مرفق خارج مدة الاحتفاظ', { by: 'system', role: 'system' }); } catch (e) {} }   // 2026-12-14 (main): حذف الملف بيتسجل بمساره وحجمه
    db.prepare('DELETE FROM attachments WHERE id=?').run(row.id);
  }
  if (d.length) audit('retention_doc_purge', { rule: 'verification_docs_12m_after_close', deleted: d.length, ids: d.slice(0, 30).map(x => x.id) });

  const s = signupsDue();
  for (const r of s) {
    const docs = db.prepare('SELECT id FROM signup_docs WHERE signup_id=?').all(r.id);
    db.prepare('DELETE FROM signup_docs WHERE signup_id=?').run(r.id);
    db.prepare('DELETE FROM signups WHERE 1=1' + D.noTest('signups') + ' AND id=?').run(r.id);
  }
  if (s.length) audit('retention_signup_purge', { rule: 'incomplete_signups_90d', deleted: s.length, ids: s.slice(0, 30).map(x => x.id) });

  const c = corrDue();
  let cn = 0;
  for (const [t] of c) { try { cn += db.prepare(`DELETE FROM "${t}" WHERE at < ?`).run(CUT.d730).changes; } catch (e) {} }
  if (cn) audit('retention_corr_purge', { rule: 'correspondence_24m', deleted: cn });

  let ln = 0;
  try { ln = db.prepare('DELETE FROM admin_login_log WHERE at < ?').run(CUT.d365).changes; } catch (e) { ln = 0; }
  if (ln) audit('retention_loginlog_purge', { rule: 'admin_login_log_365d', deleted: ln });

  console.log('RUN done:', JSON.stringify({ accounts: a.length, persons: p.due.length, docs: d.length, signups: s.length, corr: cn, loginlog: ln }));
}

function report() {   // الوضع الليلي: عدّ فقط + تسجيل الأرقام في الـaudit
  const a = accountsDue(), p = personsDue(), d = docsDue(), s = signupsDue(), c = corrDue();
  const out = { mode: 'dry', accounts_due: a.length, persons_due: p.due.length, persons_kept: p.kept.length, docs_due: d.length, signups_due: s.length, corr: c, loginlog_due: loginLogDue(), cutoffs: CUT };
  try { audit('retention_dryrun', out); } catch (e) {}
  return out;
}
// (٦) الليلي: عدّ في كل الأحوال، وحذف بس لما المفتاح يتفتح — من غير ما نلمس أي صف قبل كده
function tick() {
  const corr = corrDue();
  const corrN = corr.reduce((s, r) => s + (typeof r[1] === 'number' ? r[1] : 0), 0);
  const counts = { accounts: accountsDue().length, persons: personsDue().due.length, docs: docsDue().length, signups: signupsDue().length, corr: corrN };
  const lines = gate.summarize(counts);
  const on = gate.enforceOn(D.getSettings ? D.getSettings() : {});
  if (!on) {
    const out = { mode: 'dry', enforced: false, counts, lines, corr_detail: corr, cutoffs: CUT };
    try { audit('retention_dryrun', out); } catch (e) {}
    return out;
  }
  const r = run();   // الحذف الفعلي بنفس الدوال الموجودة، من غير أي SQL جديد
  const out = { mode: 'enforce', enforced: true, counts, lines, corr_detail: corr, done: r || null };
  try { audit('retention_enforce', out); } catch (e) {}
  return out;
}

const mode = process.argv[2] || 'dry';
if (mode === 'dry') dry(); else if (mode === 'run') run(); else console.log('usage: retention.js dry|run');
module.exports = { dry, run, report, tick, accountsDue, personsDue, docsDue, signupsDue, corrDue, loginLogDue, ACC_FIELDS, PER_FIELDS };
