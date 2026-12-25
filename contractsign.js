'use strict';
// contractsign.js — توقيع العميل على العقد (بند UJ-CT-03)
//
// القواعد اللي البند مبني عليها (أمر main 2026-12-20):
//   ١) النسخة الثابتة هي المرجع: التوقيع بيتم على snapshot للعقد لحظة الإرسال، والبصمة (hash) بتتحفظ.
//      لو العقد اتغيّر بعد كده، البصمة الحالية تختلف → التوقيع يترفض برسالة «العقد اتغيّر — اطلب نسخة جديدة».
//   ٢) الكود بيتبعت لحساب العميل نفسه بس (users.party = party_code) — مفيش إرسال لأي رقم/إيميل بيتكتب في الشاشة.
//   ٣) سجل كامل قابل للتصدير: الاسم · الوقت · IP · البصمة · إصدار العقد.
//   ٤) مفيش توقيع من غير كود.
//
// مفيش رقم في الكود: مدة صلاحية الكود من الإعدادات (contract_sign.code_ttl_min). من غيرها الشاشة بتقول «محتاج إعداد».
const crypto = require('node:crypto');
const D = require('./db');

const SIGNED_STATUS = 'موقّع';
const txt = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);
const nowISO = () => D.now();

function cfg() { const s = (D.getSettings() || {}).contract_sign || {}; return s && typeof s === 'object' ? s : {}; }
function ttlMin() { const v = +cfg().code_ttl_min; return v > 0 ? Math.round(v) : null; }
const needSetting = () => { const e = new Error('محتاج إعداد: مدة صلاحية كود التوقيع (contract_sign.code_ttl_min) — تتحدد من الإعدادات'); e.status = 400; e.code = 'NEED_SETTING'; return e; };

function ensure() {
  D.db.exec(`CREATE TABLE IF NOT EXISTS contract_signatures(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL,
    contract_no TEXT, party_code TEXT,
    doc_version TEXT,
    snapshot TEXT NOT NULL, snapshot_hash TEXT NOT NULL,
    signer_name TEXT, signer_user TEXT,
    method TEXT NOT NULL DEFAULT 'otp',
    code_hash TEXT, code_sent_at TEXT, code_expires_at TEXT, code_used_at TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    signed_at TEXT, ip TEXT, ua TEXT,
    superseded_at TEXT, note TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS contract_signatures_c ON contract_signatures(contract_id, status)');
  D.db.exec('CREATE INDEX IF NOT EXISTS contract_signatures_h ON contract_signatures(snapshot_hash)');
  // أعمدة على العقد نفسه (إضافة فقط)
  for (const [c, t] of [['signed_at', 'TEXT'], ['signed_by', 'TEXT'], ['signature_id', 'INTEGER'], ['signed_hash', 'TEXT']]) {
    try { const have = new Set(D.db.prepare('PRAGMA table_info(client_contracts)').all().map((r) => r.name)); if (!have.has(c)) D.db.exec('ALTER TABLE client_contracts ADD COLUMN ' + c + ' ' + t); } catch (e) { try { console.error('contractsign:', e && e.message); } catch (x) { } }
  }
  return true;
}

function contractOf(id) { try { return D.db.prepare('SELECT * FROM client_contracts WHERE id=?').get(+id) || null; } catch (e) { return null; } }
// البصمة: كل حقول العقد ما عدا الأعمدة اللي بتتغير بفعل التوقيع نفسه
const VOLATILE = new Set(['signed_at', 'signed_by', 'signature_id', 'signed_hash']);
function snapshotOf(row) {
  const o = {};
  for (const k of Object.keys(row || {}).sort()) if (!VOLATILE.has(k)) o[k] = row[k];
  // بند CONTRACT-SNAPSHOT-LOCK (2026-12-25): العقد بيتطبع من قالب حيّ (contract_templates.terms_json).
  // من غير نسخة من بنود القالب في السناب شوت، تعديل القالب بيغيّر العقد الموقّع والبصمة ما بتتحركش.
  // بنحفظ نسخة كاملة وقت الإرسال — مش مرجع.
  try {
    const t = require('./ctrtpl').templateFor(row);
    if (t) o.__template = { id: t.id, name: t.name, terms: Array.isArray(t.terms) ? t.terms.slice() : [] };   // نسخة من البنود نفسها، مش مرجع
  } catch (e) { }
  return o;
}
function hashOf(snap) { return crypto.createHash('sha256').update(JSON.stringify(snap), 'utf8').digest('hex'); }
function currentHash(id) { const row = contractOf(id); return row ? hashOf(snapshotOf(row)) : null; }
function docVersion(row) { return [row && row.contract_no || ('CTR#' + (row && row.id)), row && row.price_at || '', row && row.price || '', row && row.valid_until || ''].join('|'); }

function isSigned(contractId) {
  try { const r = D.db.prepare("SELECT id FROM contract_signatures WHERE contract_id=? AND status='signed' ORDER BY id DESC LIMIT 1").get(+contractId); return !!r; } catch (e) { return false; }
}
// بوابة التعديل: العقد الموقّع ملف ثابت
function assertEditable(contractId) {
  if (!isSigned(contractId)) return true;
  const e = new Error('العقد موقّع — مفيش تعديل بعد التوقيع. أي تغيير لازم يكون بعقد/ملحق جديد.');
  e.status = 400; e.code = 'SIGNED_LOCKED';
  throw e;
}

// ---------- بدء التوقيع: نسخة ثابتة + كود على حساب العميل ----------
function start(contractId, u, meta) {
  ensure();
  const ttl = ttlMin();
  if (ttl == null) throw needSetting();
  const row = contractOf(contractId);
  if (!row) { const e = new Error('العقد غير موجود'); e.status = 404; throw e; }
  if (String(row.status) === 'مرفوض') { const e = new Error('العقد مرفوض — مفيش توقيع عليه'); e.status = 400; throw e; }
  if (isSigned(row.id)) { const e = new Error('العقد موقّع بالفعل'); e.status = 400; e.code = 'ALREADY_SIGNED'; throw e; }
  // المستخدم لازم يكون صاحب العقد (أو ستاف بيطلب النسخة للعميل)
  const party = String(u && u.party || '');
  const isOwner = party && party === String(row.party_code || '');
  const staff = ['admin', 'executive', 'sales', 'sales_mgr'].includes(String(u && u.role || ''));
  if (!isOwner && !staff) { const e = new Error('التوقيع من حساب العميل صاحب العقد بس'); e.status = 403; throw e; }

  const snap = snapshotOf(row), hash = hashOf(snap);
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const at = nowISO();
  const expires = new Date(Date.parse(at) + ttl * 60000).toISOString();
  const ins = D.db.prepare(`INSERT INTO contract_signatures(contract_id,contract_no,party_code,doc_version,snapshot,snapshot_hash,method,code_hash,code_sent_at,code_expires_at,status)
    VALUES(?,?,?,?,?,?,'otp',?,?,?,'pending')`).run(row.id, row.contract_no || null, row.party_code || null, docVersion(row), JSON.stringify(snap), hash, codeHash, at, expires);
  const sigId = ins.lastInsertRowid;

  // الكود يتبعت لحساب العميل نفسه بس
  let sent = 0, why = null;
  const ids = (() => { try { return D.db.prepare("SELECT id FROM users WHERE role='portal' AND active=1 AND party=?").all(String(row.party_code || '')).map((r) => r.id); } catch (e) { return []; } })();
  if (!ids.length) why = 'مفيش حساب بوابة نشط للعميل — الكود يتبعت لحساب العميل نفسه';
  else {
    try {
      const NT = require('./notify');
      sent = NT.notify(ids, { title: 'كود توقيع العقد', body: 'كود توقيع العقد ' + (row.contract_no || ('#' + row.id)) + ': ' + code + ' — صالح ' + ttl + ' دقيقة. متديهوش لحد.', url: '/contract-sign.html?c=' + row.id, tag: 'ctsign-' + row.id + '-' + sigId, kind: 'contract_sign', type: 'contract', ref_type: 'contract', ref_code: String(row.contract_no || row.id) }) || 0;
    } catch (e) { why = 'تعذر إرسال الكود'; }
  }
  D.audit((u && u.username) || 'system', 'contract_sign_start', 'client_contracts', String(row.id), { signature: Number(sigId), hash, ttl, sent });
  D.bump();
  return { ok: true, signature_id: Number(sigId), contract_id: row.id, contract_no: row.contract_no || null, hash, ttl_min: ttl, expires_at: expires, users: sent, warning: why };
}

// ---------- التوقيع ----------
function sign(contractId, body, u, meta) {
  ensure();
  const row = contractOf(contractId);
  if (!row) { const e = new Error('العقد غير موجود'); e.status = 404; throw e; }
  const b = body || {};
  const name = txt(b.full_name, 120);
  if (name.length < 3) { const e = new Error('اكتب اسمك الكامل زي ما هو في العقد'); e.status = 400; throw e; }
  const code = txt(b.code, 12).replace(/\D/g, '');
  if (code.length < 4) { const e = new Error('اكتب الكود اللي وصلك في التطبيق'); e.status = 400; throw e; }
  const party = String(u && u.party || '');
  if (!party || party !== String(row.party_code || '')) { const e = new Error('التوقيع من حساب العميل صاحب العقد بس'); e.status = 403; throw e; }
  const pend = D.db.prepare("SELECT * FROM contract_signatures WHERE contract_id=? AND status='pending' ORDER BY id DESC LIMIT 1").get(row.id);
  if (!pend) { const e = new Error('مفيش طلب توقيع مفتوح — اطلب كود جديد'); e.status = 400; e.code = 'NO_PENDING'; throw e; }
  const now = nowISO();
  if (pend.code_expires_at && now > pend.code_expires_at) {
    D.db.prepare("UPDATE contract_signatures SET status='expired' WHERE id=?").run(pend.id);
    const e = new Error('الكود انتهت صلاحيته — اطلب كود جديد'); e.status = 400; e.code = 'CODE_EXPIRED'; throw e;
  }
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  if (codeHash !== String(pend.code_hash || '')) { const e = new Error('الكود غلط'); e.status = 400; e.code = 'CODE_WRONG'; throw e; }
  // النسخة الثابتة هي المرجع: العقد الحالي لازم يطابق نفس البصمة
  const curHash = hashOf(snapshotOf(row));
  if (curHash !== String(pend.snapshot_hash)) {
    const e = new Error('العقد اتغيّر بعد ما الكود اتبعت — اطلب نسخة جديدة ووقّع عليها');
    e.status = 409; e.code = 'CONTRACT_CHANGED'; throw e;
  }
  const ip = (meta && meta.ip) || null, ua = txt(meta && meta.ua, 200) || null;
  D.tx(() => {
    D.db.prepare("UPDATE contract_signatures SET status='signed', signer_name=?, signer_user=?, signed_at=?, ip=?, ua=?, code_used_at=? WHERE id=?")
      .run(name, (u && u.username) || null, now, ip, ua, now, pend.id);
    D.db.prepare("UPDATE client_contracts SET status=?, signed_at=?, signed_by=?, signature_id=?, signed_hash=? WHERE id=?")
      .run(SIGNED_STATUS, now, (u && u.username) || null, pend.id, pend.snapshot_hash, row.id);
    D.audit((u && u.username) || 'system', 'contract_sign', 'client_contracts', String(row.id), { signature: Number(pend.id), hash: pend.snapshot_hash, name, ip });
  });
  D.bump();
  // UJ-CT-07: أرشفة النسخة الموقّعة فورًا (ملف + بصمة). فشل الأرشفة مبيوقفش التوقيع — بس بيتقال.
  let archive = null, archiveWhy = null;
  try { archive = require('./contractarchive').archiveSignature(pend.id, u); } catch (e) { archiveWhy = (e && e.message) || 'تعذر أرشفة النسخة الموقّعة'; }
  try { const NT = require('./notify'); const staff = NT.staff(['sales', 'admin']); if (staff.length) NT.notify(staff, { title: 'عقد اتوقّع', body: (row.contract_no || ('#' + row.id)) + ' — وقّعه ' + name + (archive && archive.file ? '. النسخة المؤرشفة: ' + archive.sha256.slice(0, 12) : ''), url: '/contract-sign.html?c=' + row.id, tag: 'ctsigned-' + row.id, kind: 'contract_sign', type: 'contract', ref_type: 'contract', ref_code: String(row.contract_no || row.id) }); } catch (e) { try { console.error('contractsign:', e && e.message); } catch (x) { } }
  return { ok: true, contract_id: row.id, contract_no: row.contract_no || null, signature_id: Number(pend.id), signed_at: now, name, hash: pend.snapshot_hash, archive, archive_warning: archiveWhy };
}

// ---------- السجل والتصدير ----------
function record(sigId) {
  ensure();
  const r = D.db.prepare('SELECT * FROM contract_signatures WHERE id=?').get(+sigId);
  if (!r) return null;
  let snap = null; try { snap = JSON.parse(r.snapshot || 'null'); } catch (e) { snap = null; }
  return Object.assign({}, r, { snapshot: snap });
}
function logOf(contractId) { ensure(); try { return D.db.prepare('SELECT id,contract_id,contract_no,doc_version,snapshot_hash,signer_name,signer_user,status,code_sent_at,code_expires_at,signed_at,ip,ua FROM contract_signatures WHERE contract_id=? ORDER BY id DESC').all(+contractId); } catch (e) { return []; } }
// تصدير للمحامي: كل التوقيعات أو مدى تاريخي، مع البصمة والإصدار والـIP
function exportLog(opts) {
  ensure();
  const o = opts || {};
  const where = [], args = [];
  if (o.from) { where.push('signed_at >= ?'); args.push(String(o.from)); }
  if (o.to) { where.push('signed_at <= ?'); args.push(String(o.to) + 'T23:59:59.999Z'); }
  const sql = 'SELECT id,contract_id,contract_no,doc_version,snapshot_hash,signer_name,signer_user,method,status,code_sent_at,signed_at,ip,ua FROM contract_signatures' + (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY id';
  const rows = (() => { try { return D.db.prepare(sql).all(...args); } catch (e) { return []; } })();
  const head = ['id', 'contract_id', 'contract_no', 'doc_version', 'snapshot_hash', 'signer_name', 'signer_user', 'method', 'status', 'code_sent_at', 'signed_at', 'ip', 'ua'];
  const csv = [head.join(',')].concat(rows.map((r) => head.map((k) => { const v = r[k] == null ? '' : String(r[k]); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(','))).join('\n');
  return { at: nowISO(), count: rows.length, rows, csv, note: 'سجل التوقيع: الاسم · الوقت · IP · بصمة النسخة · إصدار العقد. البصمة هي SHA-256 لنسخة العقد لحظة التوقيع.' };
}

// ---------- الصلاحيات ----------
const canStaff = (u) => !!u && ['admin', 'executive', 'sales', 'sales_mgr'].includes(String(u.role));
async function route(ctx) {
  const { req, res, url, p, method, u, send, readBody, bad, forbid, nf, ip } = ctx;
  if (!p || p[0] !== 'contract-sign') return false;
  const meta = { ip: ip || null, ua: String(req && req.headers && req.headers['user-agent'] || '').slice(0, 200) };
  if (method === 'GET') {
    if (p[1] === 'config') return send(res, 200, { ttl_min: ttlMin(), need_setting: ttlMin() == null, signed_status: SIGNED_STATUS }), true;
    if (p[1] === 'log') { const id = +url.searchParams.get('contract'); if (!id) throw bad('رقم العقد مطلوب'); const row = contractOf(id); if (!row) throw nf('العقد غير موجود'); const mine = String(u && u.party || '') === String(row.party_code || ''); if (!mine && !canStaff(u)) throw forbid('سجل التوقيع للعميل صاحب العقد أو للستاف'); return send(res, 200, { contract_id: id, signed: isSigned(id), current_hash: currentHash(id), rows: logOf(id) }), true; }
    if (p[1] === 'export') { if (!canStaff(u)) throw forbid('تصدير سجل التوقيع للإدارة والمبيعات'); const q = url.searchParams; return send(res, 200, exportLog({ from: q.get('from'), to: q.get('to') })), true; }
    if (p[1] === 'record') { const r = record(+url.searchParams.get('id')); if (!r) throw nf('التوقيع غير موجود'); const row = contractOf(r.contract_id); const mine = String(u && u.party || '') === String(row && row.party_code || ''); if (!mine && !canStaff(u)) throw forbid(); return send(res, 200, r), true; }
    // UJ-CT-07: أرشيف العقد الموقّع — قراءة للعميل صاحب العقد أو الستاف، والملف نفسه للتنزيل
    if (p[1] === 'archive') {
      const CA = require('./contractarchive');
      if (p[2] === 'file') {
        const f = CA.fileOf(+url.searchParams.get('id'));
        const mine = String(u && u.party || '') === String(f.row.party_code || '');
        if (!mine && !canStaff(u)) throw forbid('ملف الأرشيف للعميل صاحب العقد أو للستاف');
        const buf = f.buf;
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + f.name + '"', 'Content-Length': buf.length, 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
        res.end(buf); return true;
      }
      if (p[2] === 'verify') {
        const row = CA.rowOfId(+url.searchParams.get('id')); if (!row) throw nf('الأرشيف غير موجود');
        const mine = String(u && u.party || '') === String(row.party_code || '');
        if (!mine && !canStaff(u)) throw forbid();
        return send(res, 200, Object.assign({ ok: true, archive: CA.publicOf(row) }, CA.verify(row))), true;
      }
      const id = +url.searchParams.get('contract'); if (!id) throw bad('رقم العقد مطلوب');
      const row = contractOf(id); if (!row) throw nf('العقد غير موجود');
      const mine = String(u && u.party || '') === String(row.party_code || '');
      if (!mine && !canStaff(u)) throw forbid('أرشيف العقد للعميل صاحب العقد أو للستاف');
      return send(res, 200, Object.assign({ ok: true }, CA.summary(id))), true;
    }
    // UJ-CT-09: إشعار انتهاء العقد — المستحق والتنبيه
    if (p[1] === 'expiry') {
      const CE = require('./contractexpiry');
      if (!canStaff(u)) throw forbid('إشعارات انتهاء العقود للمبيعات والإدارة');
      if (p[2] === 'config') return send(res, 200, { lead_days: CE.leadDays(), need_setting: CE.leadDays() == null, kinds: CE.KINDS }), true;
      if (p[2] === 'due') return send(res, 200, CE.due()), true;
      if (p[2] === 'notices') return send(res, 200, { kind: url.searchParams.get('kind') || '', ref: url.searchParams.get('ref') || '', rows: CE.noticesOf(url.searchParams.get('kind') || '', url.searchParams.get('ref') || '') }), true;
      throw nf();
    }
    throw nf();
  }
  if (method !== 'POST') throw nf();
  const b = (await readBody(req)) || {};
  if (p[1] === 'start') {
    const r = start(b.contract_id, u, meta);
    return send(res, 200, r), true;
  }
  if (p[1] === 'sign') return send(res, 200, sign(b.contract_id, b, u, meta)), true;
  // UJ-CT-07: ترشيح الأرشيف للماضي — للستاف بس
  if (p[1] === 'archive' && p[2] === 'backfill') { if (!canStaff(u)) throw forbid('ترشيح أرشيف العقود للإدارة والمبيعات'); return send(res, 200, require('./contractarchive').backfill(u)), true; }
  // UJ-CT-09: ترشيح إشعارات الانتهاء بإيد (نفس اللي بيشتغل من التايمر)
  if (p[1] === 'expiry' && p[2] === 'sweep') { if (!canStaff(u)) throw forbid('إشعارات انتهاء العقود للمبيعات والإدارة'); return send(res, 200, require('./contractexpiry').sweep()), true; }
  throw nf();
}

ensure();
module.exports = { ensure, cfg, ttlMin, snapshotOf, hashOf, currentHash, isSigned, assertEditable, start, sign, record, logOf, exportLog, route, SIGNED_STATUS, canStaff };
