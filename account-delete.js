'use strict';
// ============================================================================
// حذف حساب نهائي — قرار محمد ١١ ديسمبر ٢٠٢٦
//   • فوري، لا مهلة رجوع (جوجل بلاي تقيس «حذف» لا «إغلاق»).
//   • محرك واحد لكل الأنواع: العميل والمورد والمالك والبروكر والسواق والوكيل والمتقدّم
//     والموظف. الفرق بين التطبيقات في الواجهة والصلاحية فقط، لا هنا.
//   • المستند القانوني الصادر (فاتورة/عقد/بوليصة) الاسم يبقى داخل الملف نفسه،
//     وبيتعمّى في كل صف قاعدة بيانات. لو المستند اتلغي أو اتعاد إصداره، النسخة
//     الجديدة بتطلع من صف معمّى أصلاً.
//   • هذا المسار كتابة، لا قراءة: لا يستخدم D.noTest ولا testAllowed. حساب تيست
//     بيتمسح زي أي حساب.
// ============================================================================
// TEST-FILTER-ALL: مسار حذف، لا قراءة — يجب أن يرى كل الصفوف بما فيها صفوف التيست (قرار محمد: حساب تيست يُمسح مثل أي حساب).
const D = require('./db');
const db = D.db;
const fs = require('node:fs');
const path = require('node:path');

const ACTIVE_OPS = ['جاري التنفيذ', 'تم التحميل', 'في الطريق'];
const TOMB = (code) => '[محذوف ' + code + ']';

const hasTable = (t) => { try { return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(t); } catch (e) { return false; } };
const colsOf = (t) => { try { return db.prepare(`PRAGMA table_info("${t}")`).all().map(c => c.name); } catch (e) { return []; } };
const has = (t, c) => colsOf(t).includes(c);
const num = (v) => (v == null || v === '' || Number.isNaN(+v)) ? null : +v;

// ---------- التحقق: صف المستخدم اتشال ولا اتجهّل فعلًا ----------
// 2026-12-26 (ACCT-DELETE-LEAVES-USER · قرار محمد 264518733): الحذف كان بيعلن «منفذ» من غير ما
// يتأكد إن صف users اتلمس — طلب 14 لـdel_test_638770 (user_id 232) «منفذ» وerr فاضي والصف لسه
// في users. التحقق ده هو اللي بيمنع «منفذ» كدبة: أي عمود شخصي لسه فيه قيمة = الصف ما اتجهّلش.
const USER_PII_NULLS = ['email', 'phone', 'hash', 'salt', 'totp_secret', 'totp_recovery', 'totp_last', 'google_sub', 'prefs', 'last_login', 'party', 'employee'];
function userResidue(userId) {
  const id = num(userId);
  if (id == null) return { ok: true, skip: 'no user_id' };
  if (!hasTable('users')) return { ok: true, skip: 'no users table' };
  const u = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  if (!u) return { ok: true, gone: true, id };
  const left = [];
  if (!/^deleted-\d+$/.test(String(u.username || ''))) left.push('username');
  if (u.name != null && String(u.name).trim() !== '' && String(u.name).trim().charAt(0) !== '[') left.push('name');
  for (const f of USER_PII_NULLS) if (has('users', f) && u[f] != null && String(u[f]) !== '') left.push(f);
  if (has('users', 'active') && Number(u.active) !== 0) left.push('active');
  if (has('users', 'anonymized_at') && !u.anonymized_at) left.push('anonymized_at');
  return { ok: left.length === 0, id, left };
}

// ---------- حذف صفوف ----------
function delRows(t, col, vals) {
  if (!hasTable(t) || !has(t, col)) return 0;
  const v = (Array.isArray(vals) ? vals : [vals]).filter(x => x !== null && x !== undefined && x !== '');
  if (!v.length) return 0;
  try { return db.prepare(`DELETE FROM "${t}" WHERE "${col}" IN (${v.map(() => '?').join(',')})`).run(...v).changes; } catch (e) { return 0; }
}
function delWhere(t, sql, params) {
  if (!hasTable(t)) return 0;
  try { return db.prepare(`DELETE FROM "${t}" WHERE ${sql}`).run(...params).changes; } catch (e) { return 0; }
}

// ---------- تعمية صف ----------
function anon(t, whereCol, code, opts) {
  if (!hasTable(t) || !has(t, whereCol)) return 0;
  const sets = [], vals = [];
  for (const c of (opts.nulls || [])) if (has(t, c)) { sets.push(`"${c}"=NULL`); }
  for (const [c, v] of Object.entries(opts.set || {})) if (has(t, c)) { sets.push(`"${c}"=?`); vals.push(v); }
  if (!sets.length) return 0;
  try { return db.prepare(`UPDATE "${t}" SET ${sets.join(',')} WHERE "${whereCol}"=?`).run(...vals, code).changes; } catch (e) { return 0; }
}

// ---------- تعمية نص حر في جداول الاحتفاظ ----------
// 2026-12-19 (أمر main): جدول audit عليه trigger audit_no_update (append-only) فالتعمية العادية بترمي.
// المسار المرخّص: BEGIN → DROP TRIGGER audit_no_update → UPDATE → CREATE TRIGGER (نفس تعريف schema.sql) → COMMIT.
// أي فشل = ROLLBACK، فالـtrigger بيرجع زي ما كان. audit_no_delete ما بيتلمسش: الحذف يفضل ممنوع.
// 2026-12-19 (أمر main): جداول الاحتفاظ اللي عليها trigger بيمنع الـUPDATE (append-only).
// المسار المرخّص: SAVEPOINT → DROP TRIGGER <no_upd> → UPDATE → CREATE TRIGGER (نفس تعريف schema.sql) → RELEASE.
// أي فشل = ROLLBACK TO + إعادة إنشاء الـtrigger. triggers الحذف (audit_no_delete · action_log_no_del) ما بتتلمسش خالص.
const LOCKED_TABLES = {
  audit: { trigger: 'audit_no_update', sql: "CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit BEGIN SELECT RAISE(ABORT, 'audit is append-only'); END;" },
  action_log: { trigger: 'action_log_no_upd', sql: "CREATE TRIGGER IF NOT EXISTS action_log_no_upd BEFORE UPDATE ON action_log BEGIN SELECT RAISE(ABORT,'action_log is append-only'); END;" },
};

// تنفيذ كتابة على جدول مقفول: SAVEPOINT → دروب trigger الـUPDATE → الكتابة → إعادة الـtrigger → RELEASE.
function withUnlocked(t, fn) {
  const L = LOCKED_TABLES[t] || null;
  let out;
  db.exec('SAVEPOINT scrub_locked');   // الحذف نفسه شغّال جوه ترانزاكشن — SAVEPOINT مش BEGIN
  try {
    if (L) db.exec('DROP TRIGGER IF EXISTS ' + L.trigger);
    out = fn();
    if (L) db.exec(L.sql);
    db.exec('RELEASE scrub_locked');
    return out;
  } catch (e) {
    try { db.exec('ROLLBACK TO scrub_locked'); db.exec('RELEASE scrub_locked'); }
    catch (e2) { require('./procsafe').note('swallowed_write:scrub_rollback', e2, { where: 'account-delete.js:withUnlocked', tbl: t }); }
    if (L) { try { db.exec(L.sql); } catch (e3) { require('./procsafe').note('swallowed_write:scrub_trigger_restore', e3, { where: 'account-delete.js:withUnlocked', tbl: t }); } }
    require('./procsafe').note('swallowed_write:scrub_locked', e, { where: 'account-delete.js:withUnlocked', tbl: t });
    throw Object.assign(new Error('تعمية ' + t + ' فشلت — الحذف اتوقف'), { status: 500, code: 'SCRUB_FAILED' });
  }
}

function scrubLocked(t, col, pii) {
  if (!hasTable(t) || !has(t, col)) return 0;
  const L = LOCKED_TABLES[t] || null;
  let n = 0;
  db.exec('SAVEPOINT scrub_locked');   // الحذف نفسه شغّال جوه ترانزاكشن — SAVEPOINT مش BEGIN
  try {
    if (L) db.exec('DROP TRIGGER IF EXISTS ' + L.trigger);
    for (const v of pii) {
      n += db.prepare('UPDATE "' + t + '" SET "' + col + '"=replace("' + col + '", ?, \'[محذوف]\') WHERE "' + col + '" LIKE ?').run(v, '%' + v + '%').changes;
    }
    if (L) db.exec(L.sql);
    db.exec('RELEASE scrub_locked');
  } catch (e) {
    try { db.exec('ROLLBACK TO scrub_locked'); db.exec('RELEASE scrub_locked'); }
    catch (e2) { require('./procsafe').note('swallowed_write:scrub_rollback', e2, { where: 'account-delete.js:scrubLocked', tbl: t, col: col }); }
    if (L) { try { db.exec(L.sql); } catch (e3) { require('./procsafe').note('swallowed_write:scrub_trigger_restore', e3, { where: 'account-delete.js:scrubLocked', tbl: t }); } }   // حزام أمان: الـtrigger يرجع حتى لو الـrollback نفسه اتكسح
    require('./procsafe').note('swallowed_write:scrub_locked', e, { where: 'account-delete.js:scrubLocked', tbl: t, col: col });
    throw Object.assign(new Error('تعمية ' + t + '.' + col + ' فشلت — الحذف اتوقف'), { status: 500, code: 'SCRUB_FAILED' });
  }
  return n;
}

function scrubAudit(pii) { return scrubLocked('audit', 'detail', pii); }


// 2026-12-19 (أمر main): deleted_rows.row_json وaction_log.before_json/after_json بيحتفظوا بنسخة **كاملة** من الصف
// المحذوف (بتتكتب من triggers del_audit_*) — يعني بيانات الحساب عايشة بعد حذفه. الاستبدال الجزئي مش كفاية لأن
// التوكنز واللقطات فيها قيم مركّبة. القرار: أي لقطة اتكتبت **جوه عملية الحذف نفسها** (id > علامة مائية) بتتمسح بالكامل.
function redactSince(WM) {
  const MARK = '{"redacted":1,"why":"حذف حساب"}';
  let n = 0;
  if (hasTable('deleted_rows') && has('deleted_rows', 'row_json')) {
    n += db.prepare('UPDATE deleted_rows SET row_json=? WHERE id>?').run(MARK, WM.deleted_rows).changes;
  }
  if (hasTable('action_log')) {
    n += withUnlocked('action_log', () => {
      let k = 0;
      if (has('action_log', 'before_json')) k += db.prepare('UPDATE action_log SET before_json=NULL WHERE id>? AND before_json IS NOT NULL').run(WM.action_log).changes;
      if (has('action_log', 'after_json')) k += db.prepare('UPDATE action_log SET after_json=NULL WHERE id>? AND after_json IS NOT NULL').run(WM.action_log).changes;
      return k;
    });
  }
  return n;
}

function scrubText(t, col, pii) {
  if (!hasTable(t) || !has(t, col)) return 0;
  if (LOCKED_TABLES[t]) return scrubLocked(t, col, pii);   // 2026-12-19: مسار مرخّص (append-only) — audit · action_log
  let n = 0, fails = 0;
  for (const s of pii) {
    try { n += db.prepare(`UPDATE "${t}" SET "${col}"=replace("${col}", ?, '[محذوف]') WHERE "${col}" LIKE ?`).run(s, '%' + s + '%').changes; }
    catch (e) { fails++; require('./procsafe').note('swallowed_write:scrub_text', e, { where: 'account-delete.js:scrubText', tbl: t, col: col }); }
  }
  // 2026-12-18: الحذف مايعلنش نجاح وفيه بيانات شخصية لسه في الجدول
  if (fails) throw Object.assign(new Error('تعمية ' + t + '.' + col + ' فشلت في ' + fails + ' محاولة — الحذف اتوقف'), { status: 500, code: 'SCRUB_FAILED' });
  return n;
}

// ---------- 1) هوية الحساب ----------
function context(kind, code) {
  const c = { kind, code: String(code || ''), ids: [], usernames: [], party: null, driver: null, agent: null, employee: null, signupIds: [], pii: new Set(), names: [], phones: [], emails: [] };
  const addPii = (v) => { const s = String(v == null ? '' : v).trim(); if (s.length >= 3) c.pii.add(s); };
  const addName = (v) => { const s = String(v == null ? '' : v).trim(); if (s.length >= 3) { c.names.push(s); c.pii.add(s); } };
  const addPhone = (v) => { const s = String(v == null ? '' : v).trim(); if (s.length >= 5) { c.phones.push(s); c.pii.add(s); } };
  const addEmail = (v) => { const s = String(v == null ? '' : v).trim(); if (s.includes('@')) { c.emails.push(s); c.pii.add(s); } };
  const addIdent = (v) => { const s = String(v == null ? '' : v).trim(); if (s.length >= 3) c.pii.add(s); };

  if (kind === 'applicant') {
    const s = hasTable('signups') ? db.prepare('SELECT * FROM signups WHERE id=? OR ref=? OR user_id=(SELECT id FROM users WHERE username=? LIMIT 1)').get(num(code) || -1, c.code, c.code) : null;
    if (s) { c.signupIds.push(s.id); [s.name].forEach(addName); [s.phone, s.contact].forEach(addPhone); [s.email].forEach(addEmail); [s.address, s.note].forEach(addPii); }
  }
  if (kind === 'employee') { c.employee = c.code; const e = hasTable('employees') ? db.prepare('SELECT * FROM employees WHERE code=?').get(c.code) : null; if (e) { addName(e.name); addPhone(e.phone); } }
  if (kind === 'agent') { c.agent = c.code; const a = hasTable('agents') ? db.prepare('SELECT * FROM agents WHERE code=?').get(c.code) : null; if (a) { addName(a.name); addPhone(a.phone); } }
  if (kind === 'driver') {
    c.driver = c.code; const d = hasTable('drivers') ? db.prepare('SELECT * FROM drivers WHERE code=?').get(c.code) : null;
    if (d) { addName(d.name); [d.phone, d.phone2, d.national_id, d.license_no].forEach(addPhone); addPii(d.address); }
  }
  if (['client', 'supplier', 'owner', 'broker'].includes(kind)) {
    c.party = c.code; const p = hasTable('parties') ? db.prepare('SELECT * FROM parties WHERE code=?').get(c.code) : null;
    if (p) { addName(p.name); [p.phone, p.phone2, p.national_id, p.tax_no, p.contact].forEach(addPhone); [p.address, p.commercial_reg, p.transport_license].forEach(addPii); }
  }
  // حسابات الدخول المربوطة
  if (hasTable('users')) {
    const us = db.prepare(`SELECT * FROM users WHERE username=? OR (COALESCE(party,'')<>'' AND party IN (?,?,?)) OR (COALESCE(employee,'')<>'' AND employee=?)`).all(c.code, c.party || '-', c.driver || '-', c.agent || '-', c.employee || '-');
    for (const u of us) { c.ids.push(u.id); c.usernames.push(u.username); addName(u.name); addEmail(u.email); addPhone(u.phone); }
  }
  if (c.driver && hasTable('drivers') && has('drivers', 'user_id')) {
    const uid = db.prepare('SELECT user_id FROM drivers WHERE code=?').get(c.driver);
    if (uid && uid.user_id) { c.ids.push(+uid.user_id); const u = db.prepare('SELECT * FROM users WHERE id=?').get(+uid.user_id); if (u) { c.usernames.push(u.username); addName(u.name); addEmail(u.email); addPhone(u.phone); } }
  }
  c.ids = [...new Set(c.ids)];
  c.usernames = [...new Set(c.usernames)];
  return c;
}

// ---------- 2) الموانع ----------
function blocked(kind, code) {
  const out = [];
  // 2026-12-17 (main): الاستعلام الذي يقع ليس «صفر موانع» — يرمي، ومن ينادي يُغلق (fail-closed).
  const q = (sql, ...a) => { const r = db.prepare(sql).get(...a); return (r && r.n) || 0; };
  const c = context(kind, code);
  const ops = (col, val) => q(`SELECT COUNT(*) n FROM operations WHERE "${col}"=? AND status IN ('${ACTIVE_OPS.join("','")}')`, val);
  if (c.driver) { const n = ops('driver', c.driver); if (n) out.push({ why: 'رحلة جارية كسواق', n }); }
  if (c.party) {
    const n1 = q(`SELECT COUNT(*) n FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE (f.client=? OR o.supplier_snap=? OR o.owner1_snap=? OR o.owner2_snap=?) AND o.status IN ('${ACTIVE_OPS.join("','")}')`, c.party, c.party, c.party, c.party);
    if (n1) out.push({ why: 'رحلة جارية على الطرف', n: n1, kind: 'trip', msg: 'على الطرف ' + n1 + ' رحلة جارية — يجب إغلاقها قبل حذف الحساب.' });
    // 2026-12-17 (main): custody ليس لها عمود party — الربط بالعملية. قبل ذلك كان الاستعلام يرمي و«صفر» كان يخفي العهدة.
    const n2 = q(`SELECT COUNT(*) n FROM custody cu JOIN operations o ON o.code=cu.operation
      WHERE (o.supplier_snap=? OR o.owner1_snap=? OR o.owner2_snap=? OR o.offer IN (SELECT code FROM offers WHERE client=?))
        AND COALESCE(cu.void,'')<>'نعم' AND (cu.review IS NULL OR cu.review='' OR cu.review='بانتظار الاعتماد')`, c.party, c.party, c.party, c.party);
    if (n2) out.push({ why: 'عهدة معلّقة', n: n2, kind: 'custody', msg: 'عليك عهدة معلّقة (' + n2 + ') لازم تتقفل وتتراجع الأول.' });
    if (hasTable('incidents')) { const n3 = q("SELECT COUNT(*) n FROM incidents WHERE (party=? OR owner=?) AND COALESCE(status,'') NOT IN ('مغلق','مقفول','منتهي','تم الحل','مغلق بدون حل')", c.party, c.party); if (n3) out.push({ why: 'نزاع مفتوح', n: n3, kind: 'dispute', msg: 'يوجد نزاع مفتوح (' + n3 + ') لازم يتقفل الأول.' }); }
    if (hasTable('shortages')) { const n4 = q(`SELECT COUNT(*) n FROM shortages s JOIN operations o ON o.code=s.operation
      WHERE (o.supplier_snap=? OR o.owner1_snap=? OR o.owner2_snap=? OR o.offer IN (SELECT code FROM offers WHERE client=?)) AND COALESCE(s.status,'') NOT IN ('مغلق','مقفول','منتهي')`, c.party, c.party, c.party, c.party); if (n4) out.push({ why: 'عجز بانتظار قرار', n: n4, kind: 'debt', msg: 'فيه عجز بانتظار قرار (' + n4 + ') لازم يتحدد ويتسدد الأول.' }); }
  }
  // 2026-12-15 (متطلب جوجل بلاي + قرار محمد): مستحقات مالية مفتوحة توقف الحذف — البيانات المالية نفسها لا تُمحى، لكن الحساب لا يُقفل وفيه مستحقات عليه أو له
  if (c.party) {
    const inv = (() => {
      try {
        return db.prepare("SELECT COUNT(*) n, COALESCE(SUM(COALESCE(total,0) - COALESCE((SELECT SUM(amount) FROM invoice_payments WHERE invoice_no=invoices.invoice_no),0)),0) amt FROM invoices WHERE party_code=? AND status='صادرة' AND (COALESCE(total,0) - COALESCE((SELECT SUM(amount) FROM invoice_payments WHERE invoice_no=invoices.invoice_no),0)) > 0.01").get(c.party) || { n: 0, amt: 0 };
      } catch (e) {   // 2026-12-17 (main): البديل أيضًا يرمي — لا «صفر» وهمي على مال
        const r2 = db.prepare("SELECT COUNT(*) n FROM invoices WHERE party_code=? AND status='صادرة'").get(c.party);
        return { n: (r2 && r2.n) || 0, amt: 0 }; }
    })();
    if (inv.n) {
      const amt = Math.round((+inv.amt || 0) * 100) / 100;
      out.push({ why: 'فواتير غير مسددة', n: inv.n, amount: amt, kind: 'debt', msg: 'عليك فواتير غير مسددة بمبلغ ' + amt.toLocaleString('en-US') + ' جنيه (' + inv.n + ' فاتورة). سدّدها الأول، وبعدها اطلب الحذف تاني.' });
    }
  }
  if (c.agent) { const nAg = q("SELECT COUNT(*) n FROM settlements WHERE agent_party=? AND COALESCE(status,'')<>'مخالصة'", c.agent); if (nAg) out.push({ why: 'مستحقات وكيل غير مخالصة', n: nAg }); }
  return out;
}

// ---------- 3) التنفيذ ----------
function plan(c) {
  return [

      ['action_geo', 'user_id', c.ids],   // 2026-12-14 (main): إحداثيات الإجراءات تُزال مع الحساب
      ['sessions', 'user_id', c.ids], ['registered_devices', 'user_id', c.ids], ['blocked_devices', 'user_id', c.ids],
      ['device_platforms', 'user_id', c.ids], ['push_tokens', 'user_id', c.ids], ['push_subs', 'user_id', c.ids],
      ['notifications', 'user_id', c.ids], ['alert_seen', 'user_id', c.ids], ['user_guide_state', 'user_id', c.ids],
      ['guide_events', 'user_id', c.ids], ['phone_verify', 'user_id', c.ids], ['saved_filters', 'user_id', c.ids],
      ['docstore_tokens', 'created_by', c.usernames], ['document_favorites', 'username', c.usernames],
      ['trip_chat', 'user_id', c.ids], ['trip_chat_read', 'user_id', c.ids], ['trip_chat_seen', 'user_id', c.ids],
      ['trip_chat_grants', 'user_id', c.ids], ['trip_chat_group_members', 'user_id', c.ids],
      ['test_creds', 'username', c.usernames],
      ['user_recovery_codes', 'user_id', c.ids],   // 2026-12-26 (ACCT-DELETE-LEAVES-USER): أكواد استرجاع الـ2FA (هاش + IP) كانت بتفضل بعد الحذف
      ['client_addresses', 'party_code', c.party], ['client_places', 'party_code', c.party],
      ['client_pay_methods', 'party_code', c.party], ['client_cargo_types', 'party_code', c.party],
      ['client_social_checks', 'party_code', c.party],
      ['driver_contacts', 'driver', c.driver], ['driver_contacts', 'party', c.party],
      ['tg_link_code', 'party_code', c.party],
      ['signup_docs', 'signup_id', c.signupIds], ['signup_requests', 'signup_id', c.signupIds],
  ];
}

function deleteAccount(kind, code, opts) {
  require('./actionlog').healthcheck();   // 2026-12-23: حذف بلا أثر ممنوع — السجل لازم يكتب
  opts = opts || {};
  const c = context(kind, code);
  // 2026-12-26 (ACCT-DELETE-LEAVES-USER): صف الطلب نفسه (user_id) بيدخل مجموعة المسح دايمًا —
  // الهوية المشتقة من الكود مش دليل إن الصف هيتلمس، والطلب شايل user_id فمافيش سبب يتخطاه.
  if (opts.userId != null && hasTable('users')) {
    const ru = db.prepare('SELECT * FROM users WHERE id=?').get(num(opts.userId));
    if (ru) {
      const s = (v) => String(v == null ? '' : v).trim();
      c.ids.push(+ru.id);
      if (s(ru.username)) c.usernames.push(s(ru.username));
      if (s(ru.name).length >= 3) { c.names.push(s(ru.name)); c.pii.add(s(ru.name)); }
      if (s(ru.phone).length >= 5) { c.phones.push(s(ru.phone)); c.pii.add(s(ru.phone)); }
      if (s(ru.email).includes('@')) { c.emails.push(s(ru.email)); c.pii.add(s(ru.email)); }
      c.ids = [...new Set(c.ids)]; c.usernames = [...new Set(c.usernames)];
    }
  }
  let blocks = [];
  try { blocks = blocked(kind, code); } catch (e) {
    // 2026-12-17 (main): فشل الفحص ≠ لا موانع — نرفض الحذف
    try { require('./actionlog').log({ action: 'account_delete_check_failed', entity: 'users', entity_id: String(c.code || code || ''), detail: String((e && e.message) || e).slice(0, 300), ok: 0, surface: 'job', ip: '-' }); } catch (e2) {}
    return { ok: false, check_failed: true, blocked: [{ why: 'تعذر التحقق', kind: 'check', msg: 'تعذر التحقق من الحساب الآن، حاول بعد قليل' }], kind, code: c.code };
  }
  if (blocks.length && !opts.force) return { ok: false, blocked: blocks, kind, code: c.code };
  const res = { ok: true, kind, code: c.code, deleted: {}, anonymized: {}, scrubbed: 0, audit_scrubbed: 0, files: 0, users: 0 };
  // 2026-12-19: علامة مائية على آخر id في جدولي اللقطات قبل أي حذف — كل اللي بعدها اتكتب جوه العملية دي.
  const WM = (() => { const g = (t) => { try { return db.prepare('SELECT COALESCE(MAX(id),0) m FROM "' + t + '"').get().m; } catch (e) { return 0; } }; return { deleted_rows: g('deleted_rows'), action_log: g('action_log') }; })();

  const pii = [...c.pii].filter(s => s.length >= 4 || /^[0-9+\- ]{6,}$/.test(s));   // أسماء من ٣ حروف بتلخبط نصوص تانية — بنسيبها للتعمية بالأعمدة

  D.tx(() => {
    // (أ) صفوف بتتمسح بالكامل
    const D1 = plan(c);
    for (const [t, col, vals] of D1) { const n = delRows(t, col, vals); if (n) res.deleted[t] = (res.deleted[t] || 0) + n; }
    if (c.signupIds.length) { const n = delWhere('signups', `id IN (${c.signupIds.map(() => '?').join(',')})`, c.signupIds); if (n) res.deleted.signups = n; }

    // مرفقاته الشخصية + ملفاتها (مرفقات النقل زي إثبات التسليم بتفضل: سجل مالي/تشغيلي)
    if (hasTable('attachments')) {
      const refs = [c.party, c.driver, c.agent, c.employee].filter(Boolean);
      for (const ref of refs) {
        const rows = db.prepare("SELECT id,stored FROM attachments WHERE ref_code=? AND entity IN ('parties','drivers','agents','employees','users')").all(ref);
        for (const r of rows) { if (r.stored) { try { require('./actionlog').purgeFileSafe(path.join(D.DATA_DIR, 'files', r.stored), 'حذف حساب: مرفق شخصي', { by: opts.by || 'system', role: 'system' }); res.files++; } catch (e) {} } db.prepare('DELETE FROM attachments WHERE id=?').run(r.id); res.deleted.attachments = (res.deleted.attachments || 0) + 1; }
      }
    }
    // مستندات رفعها هو ومش مربوطة بسجل مالي
    if (hasTable('documents')) {
      const rows = db.prepare("SELECT id,stored,orig_stored FROM documents WHERE uploaded_by IN (" + (c.usernames.length ? c.usernames.map(() => '?').join(',') : "''") + ") AND COALESCE(shipment_ref,'')=''").all(...c.usernames);
      for (const r of rows) { for (const s of [r.stored, r.orig_stored]) if (s) { try { require('./actionlog').purgeFileSafe(path.join(D.DATA_DIR, 'files', s), 'حذف حساب: مستند شخصي', { by: opts.by || 'system', role: 'system' }); res.files++; } catch (e) {} } try { db.prepare('DELETE FROM document_variants WHERE doc_id=?').run(r.id); } catch (e) { require('./procsafe').note('swallowed_write:document_variants', e, { where: 'account-delete.js:documents', doc_id: r.id }); } db.prepare('DELETE FROM documents WHERE id=?').run(r.id); res.deleted.documents = (res.deleted.documents || 0) + 1; }   // 2026-12-18: حذف variants مايتبلعش — حذف documents بعده بيفشل بصوت عالي لو فيه قيد
    }
    // طلبات لم تُحوَّل بعد إلى عميل
    if (hasTable('leads')) {
      const ph = c.phones, em = c.emails, nm = c.names; let n = 0;
      for (const [col, arr] of [['phone', ph], ['email', em], ['name', nm]]) {
        if (!arr.length || !has('leads', col)) continue;
        n += delWhere('leads', `(COALESCE(client,'')='') AND "${col}" IN (${arr.map(() => '?').join(',')})`, arr);
      }
      if (n) res.deleted.leads = n;
    }
    // نقاط تتبع رحلاته كسواق (بيانات موقع شخصية)
    if (c.driver && hasTable('track_points')) {
      const n = delWhere('track_points', "operation IN (SELECT code FROM operations WHERE driver=?)", [c.driver]);
      if (n) res.deleted.track_points = n;
    }

    // (ب) تعمية الهوية
    const name = TOMB(c.code);
    const A = [
      ['parties', 'code', c.party, { nulls: ['phone', 'phone2', 'address', 'national_id', 'tax_no', 'contact', 'notes', 'social', 'telegram_chat_id', 'commercial_reg', 'transport_license', 'acquired_by_user', 'approval_note'], set: { name, status: 'غير نشط' } }],
      ['drivers', 'code', c.driver, { nulls: ['national_id', 'phone', 'phone2', 'license_no', 'address', 'notes', 'face_ref_doc', 'approval_note', 'user_id'], set: { name, status: 'غير نشط' } }],
      ['agents', 'code', c.agent, { nulls: ['phone', 'notes'], set: { name } }],
      ['employees', 'code', c.employee, { nulls: ['phone', 'notes'], set: { name } }],
      ['interactions', 'party', c.party, { nulls: ['note', 'details'], set: {} }],
      ['incidents', 'party', c.party, { nulls: ['details'], set: {} }],
      ['tasks', 'party', c.party, { nulls: ['details'], set: {} }],
      ['comments', 'ref_code', c.party, { nulls: ['body'], set: {} }],
      ['rec_requests', 'client', c.party, { nulls: ['note', 'no_result_reason', 'no_choice_reason'], set: {} }],
    ];
    for (const [t, keyCol, key, o] of A) { if (!key) continue; const n = anon(t, keyCol, key, o); if (n) res.anonymized[t] = n; }
    // نسخ الاسم/اليوزر في جداول تانية
    for (const u of c.usernames) {
      const B = [['bol_decisions', 'username'], ['document_access', 'actor_name'], ['op_stage_events', 'by_user'], ['price_log', 'by'], ['supplier_quotes', 'requested_name'], ['document_fields', 'approved_by_name'], ['projects', 'created_by_name'], ['offer_prices', 'by_name'], ['trip_ratings', 'username'], ['driver_unlinks', 'by_user'], ['activities', 'created_by'], ['driver_moves', 'by'], ['supplier_change_requests', 'requested_by']];
      for (const [t, col] of B) { if (!hasTable(t) || !has(t, col)) continue; const n = db.prepare(`UPDATE "${t}" SET "${col}"=? WHERE "${col}"=?`).run('[محذوف]', u).changes; if (n) res.anonymized[t] = (res.anonymized[t] || 0) + n; }
    }
    if (c.party) { for (const [t, col] of [['price_log', 'party_name'], ['document_access', 'detail']]) { if (hasTable(t) && has(t, col)) { const n = db.prepare(`UPDATE "${t}" SET "${col}"=replace("${col}",?, '[محذوف]') WHERE "${col}" LIKE ?`).run(name, '%' + name + '%').changes; if (n) res.anonymized[t] = (res.anonymized[t] || 0) + n; } } }

    // (ج) تعمية النص الحر في جداول الاحتفاظ (المستند الصادر نفسه لا يُمس)
    const S = [['audit', 'detail'], ['action_log', 'before_json'], ['action_log', 'after_json'], ['action_log', 'detail'], ['deleted_rows', 'row_json'], ['operations', 'notes'], ['operations', 'agreed_note'], ['operations', 'approval_note'], ['operations', 'qty_review_note'], ['ledger', 'notes'], ['ledger', 'review_note'], ['expenses', 'details'], ['expenses', 'decision_note'], ['custody', 'notes'], ['custody', 'review_note'], ['rent_bills', 'notes'], ['bols', 'snapshot'], ['client_contracts', 'notes'], ['client_contracts', 'company'], ['supplier_quotes', 'note'], ['supplier_quotes', 'note_out'], ['supplier_quotes', 'decision_note'], ['shortages', 'details'], ['tax_payments', 'notes']];
    for (const [t, col] of S) { const _n = scrubText(t, col, pii); res.scrubbed += _n; if (t === 'audit') res.audit_scrubbed += _n; }
    res.redacted = redactSince(WM);

    // 2026-12-19 (أمر main): سطر تدقيق صريح إن التعمية حصلت — من غير أي PII.
    if (res.audit_scrubbed) {
      try { D.audit(opts.by || 'self', 'account_delete_audit_scrub', kind, c.code, { rows: res.audit_scrubbed, why: 'تعمية سجل التدقيق بسبب حذف حساب', at: D.now() }); } catch (e) { }
    }

    // (د) حسابات الدخول
    for (const id of c.ids) {
      if (!hasTable('users')) break;
      const sets = ['username=?'];
      const vals = ['deleted-' + id];
      for (const [c, v] of [['active', 0], ['closed_at', D.now()], ['anonymized_at', D.now()], ['must_change', 0], ['phone_verified', 0], ['email_verified', 0], ['totp_enabled', 0]]) if (has('users', c)) { sets.push(`"${c}"=?`); vals.push(v); }
      for (const f of ['name', 'email', 'phone', 'totp_secret', 'totp_recovery', 'totp_last', 'google_sub', 'prefs', 'last_login', 'hash', 'salt', 'party', 'employee']) if (has('users', f)) { sets.push(`"${f}"=${f === 'name' ? '?' : 'NULL'}`); if (f === 'name') vals.push(TOMB(c.code)); }
      db.prepare(`UPDATE users SET ${sets.join(',')} WHERE id=?`).run(...vals, id);
      try { require('./sessionkill').killAll(D, id, 'account_delete'); } catch (e) { }   // 2026-12-21: توكنات التحديث تُلغى مع الحساب
      res.users++;
    }

    // 2026-12-26 (ACCT-DELETE-LEAVES-USER): التحقق جوه الترانزاكشن — أي صف لسه فيه بيانات شخصية
    // = ROLLBACK كامل وفشل صريح (يروح لـerr في accountdel.executeOne)، مش «منفذ».
    const leftOver = [];
    for (const id of c.ids) { const vr = userResidue(id); if (!vr.ok) leftOver.push({ id: vr.id, left: vr.left }); }
    res.verified = c.ids.length;
    if (leftOver.length) throw Object.assign(new Error('صف المستخدم لسه فيه بيانات شخصية: ' + JSON.stringify(leftOver)), { status: 500, code: 'USER_LEFT', left: leftOver });

    try { D.audit(opts.by || 'self', 'account_delete', kind, c.code, { deleted: res.deleted, anonymized: res.anonymized, files: res.files, users: res.users, scrubbed: res.scrubbed, audit_scrubbed: res.audit_scrubbed, redacted: res.redacted || 0, blocked_forced: !!opts.force }); } catch (e) {}
  }, 'immediate');   // 2026-12-19: قفل الكتابة من أول الترانزاكشن — العلامة المائية (MAX(id)) بتتقرا والقفل ممسوك، فحذفين متزامنين ما بيمسحوش لقطات بعض

  res.left = {
    financial: ['operations', 'bols', 'ledger', 'custody', 'expenses', 'rent_bills', 'tax_payments', 'client_contracts'].filter(t => hasTable(t)).map(t => ({ table: t, rows: (() => { try { return db.prepare(`SELECT COUNT(*) n FROM "${t}"`).get().n; } catch (e) { return 0; } })() })),
    note: 'السجلات المالية فضلت بأكوادها ومبالغها، والاسم اتحول لـ' + TOMB(c.code) + '، وحُفظت ملفات الفواتير والعقود الصادرة كما هي.',
  };
  return res;
}


// 2026-12-19 (أمر main): `accountdel.js:154` و`portal.js:963` بينادوا `ADel.blockMessage(blocks)` وهي مكانتش موجودة
// ولا متصدّرة → TypeError على كل حذف محجوب (500 بدل 409 بالسبب). النص نفسه جاي من الـblocks (ar/en) مش نص جديد.
function blockMessage(blocks) {
  const out = [];
  for (const b of (Array.isArray(blocks) ? blocks : [])) {
    const t = String((b && (b.msg || b.why)) || '').trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out.join(' ');
}

module.exports = { deleteAccount, blocked, blockMessage, context, plan, TOMB, userResidue };
