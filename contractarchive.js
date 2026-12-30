'use strict';
// contractarchive.js — أرشفة العقد الموقّع (بند UJ-CT-07)
//
// القاعدة: العقد الموقّع ملف ثابت، ولازم تفضل منه نسخة مقروءة ومحفوظة بعد التوقيع —
// مش مجرد صف في قاعدة بيانات ممكن يتغيّر. الأرشيف هنا:
//   ١) ملف JSON بيتكتب على الديسك بره public_html (جوه DATA_DIR/contract-archive) باسم عشوائي-كافٍ،
//      وبصمة SHA-256 للملف نفسه + بصمة النسخة اللي اتوقّع عليها.
//   ٢) صف في contract_archive بيربط التوقيع بالملف، فتقدر تتحقق في أي وقت إن النسخة ما اتغيّرتش.
//   ٣) أي عقد اتوقّع قبل البند ده بيترشح بـbackfill — الأرشيف بيلحق الماضي.
// مفيش رقم في الكود: مفيش سقف حجم ولا مدة ولا عدد — مفيش حاجة هنا محتاجة إعداد.
// الأرشفة مش بتوقف التوقيع: لو الكتابة فشلت، التوقيع قايم والسجل بيقول إن الأرشيف ناقص.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const D = require('./db');

const STATUS_LABEL = {
  archived: { ar: 'مؤرشف', en: 'Archived' },
  missing: { ar: 'الملف مفقود', en: 'File missing' },
  tampered: { ar: 'البصمة مختلفة — الملف اتغيّر', en: 'Hash mismatch' },
};
const label = (k) => (STATUS_LABEL[k] || { ar: k, en: k });

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS contract_archive (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contract_id INTEGER NOT NULL,
    contract_no TEXT,
    party_code TEXT,
    signature_id INTEGER NOT NULL UNIQUE,
    snapshot_hash TEXT NOT NULL,
    doc_version TEXT,
    signer_name TEXT,
    signer_user TEXT,
    signed_at TEXT,
    file_name TEXT NOT NULL,
    file_sha256 TEXT NOT NULL,
    file_size INTEGER,
    created_at TEXT,
    created_by TEXT,
    verified_at TEXT,
    verify_status TEXT)`);
  D.db.exec('CREATE INDEX IF NOT EXISTS contract_archive_c ON contract_archive(contract_id)');
  ready = true;
}

function dir() {
  const d = path.join(D.DATA_DIR, 'contract-archive');
  try { fs.mkdirSync(d, { recursive: true, mode: 0o700 }); } catch (e) { console.error('contractarchive dir:', e && e.message); }
  return d;
}
const safe = (v) => String(v == null ? '' : v).replace(/[^A-Za-z0-9._-]+/g, '_').slice(0, 80) || 'contract';

// ترتيب ثابت للمفاتيح: نفس المحتوى = نفس البصمة دايمًا
function canonical(v) {
  if (v == null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
  return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
}
const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

const sigOf = (sigId) => { ensure(); try { return D.db.prepare('SELECT * FROM contract_signatures WHERE id=?').get(+sigId) || null; } catch (e) { return null; } };
const rowOfSig = (sigId) => { ensure(); try { return D.db.prepare('SELECT * FROM contract_archive WHERE signature_id=?').get(+sigId) || null; } catch (e) { require('./schemafail').warn(e, 'contractarchive.rowOfSig'); return null; } };
const rowOfId = (id) => { ensure(); try { return D.db.prepare('SELECT * FROM contract_archive WHERE id=?').get(+id) || null; } catch (e) { require('./schemafail').warn(e, 'contractarchive.rowOfId'); return null; } };
const listOfContract = (contractId) => { ensure(); try { return D.db.prepare('SELECT * FROM contract_archive WHERE contract_id=? ORDER BY id DESC').all(+contractId); } catch (e) { require('./schemafail').warn(e, 'contractarchive.listOfContract'); return []; } };

function contractRow(id) { try { return D.db.prepare('SELECT * FROM client_contracts WHERE id=?').get(+id) || null; } catch (e) { return null; } }

// محتوى الأرشيف: النسخة اللي اتوقّع عليها + مين وقّع وامتى ومن فين
function payloadOf(sig) {
  let snap = null; try { snap = JSON.parse(sig.snapshot || 'null'); } catch (e) { snap = null; }
  return {
    format: 'diesel-contract-archive',
    archived_at: D.now(),
    contract: snap,
    signature: {
      id: Number(sig.id), contract_id: Number(sig.contract_id), contract_no: sig.contract_no || null,
      party_code: sig.party_code || null, doc_version: sig.doc_version || null, snapshot_hash: sig.snapshot_hash,
      method: sig.method || null, signer_name: sig.signer_name || null, signer_user: sig.signer_user || null,
      signed_at: sig.signed_at || null, ip: sig.ip || null, ua: sig.ua || null,
    },
  };
}

// أرشفة توقيع واحد. آمنة للتكرار: نفس التوقيع مرتين = نفس الصف.
function archiveSignature(sigId, actor) {
  ensure();
  const have = rowOfSig(sigId);
  if (have) return Object.assign({ ok: true, existed: true }, publicOf(have));
  const sig = sigOf(sigId);
  if (!sig) { const e = new Error('التوقيع غير موجود'); e.status = 404; throw e; }
  if (String(sig.status) !== 'signed') { const e = new Error('التوقيع مش مكتمل — مفيش أرشيف لعقد مش موقّع'); e.status = 400; e.code = 'NOT_SIGNED'; throw e; }

  const payload = payloadOf(sig);
  const buf = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
  const hash = sha256(buf);
  const folder = path.join(dir(), safe(sig.contract_no || ('c' + sig.contract_id)));
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  const fileName = path.join(path.basename(folder), 'sig-' + sig.id + '-' + hash + '.json');
  const full = path.join(dir(), fileName);
  const tmp = full + '.part';
  fs.writeFileSync(tmp, buf, { mode: 0o600 });
  fs.renameSync(tmp, full);

  const at = D.now();
  let id;
  try {
    const ins = D.db.prepare(`INSERT INTO contract_archive(contract_id,contract_no,party_code,signature_id,snapshot_hash,doc_version,signer_name,signer_user,signed_at,file_name,file_sha256,file_size,created_at,created_by,verify_status)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,'archived')`)
      .run(Number(sig.contract_id), sig.contract_no || null, sig.party_code || null, Number(sig.id), String(sig.snapshot_hash),
        sig.doc_version || null, sig.signer_name || null, sig.signer_user || null, sig.signed_at || null,
        fileName, hash, buf.length, at, (actor && actor.username) || 'system');
    id = Number(ins.lastInsertRowid);
  } catch (e) {
    try { fs.rmSync(full, { force: true }); } catch (x) { }
    throw e;
  }
  try { D.audit((actor && actor.username) || 'system', 'contract_archive', 'client_contracts', String(sig.contract_id), { signature: Number(sig.id), file: fileName, sha256: hash, bytes: buf.length }); } catch (e) { console.error('contractarchive:', e && e.message); }
  try { D.bump(); } catch (e) { console.error('contractarchive:', e && e.message); }
  return Object.assign({ ok: true, existed: false }, publicOf(rowOfId(id)));
}

// التحقق: الملف موجود؟ بصمته زي ما اتسجلت؟ والنسخة اللي جواه هي اللي اتوقّع عليها؟
function verify(row) {
  ensure();
  if (!row) return { verified: false, status: 'missing', label: label('missing') };
  const full = path.join(dir(), row.file_name);
  let buf = null;
  try { buf = fs.readFileSync(full); } catch (e) { return { verified: false, status: 'missing', label: label('missing'), file: row.file_name }; }
  const h = sha256(buf);
  if (h !== String(row.file_sha256)) return { verified: false, status: 'tampered', label: label('tampered'), sha256: h, expected: row.file_sha256, file: row.file_name };
  let snapHash = null;
  try { const p = JSON.parse(buf.toString('utf8')); snapHash = p && p.signature && p.signature.snapshot_hash; } catch (e) { snapHash = null; }
  const same = String(snapHash || '') === String(row.snapshot_hash);
  const status = same ? 'archived' : 'tampered';
  try { D.db.prepare('UPDATE contract_archive SET verified_at=?, verify_status=? WHERE id=?').run(D.now(), status, row.id); } catch (e) { console.error('contractarchive:', e && e.message); }
  return { verified: same, status, label: label(status), sha256: h, expected: row.file_sha256, snapshot_hash: row.snapshot_hash, file: row.file_name };
}

function publicOf(row) {
  if (!row) return null;
  return {
    id: Number(row.id), contract_id: Number(row.contract_id), contract_no: row.contract_no || null,
    signature_id: Number(row.signature_id), snapshot_hash: row.snapshot_hash, doc_version: row.doc_version || null,
    signer_name: row.signer_name || null, signed_at: row.signed_at || null, file: row.file_name,
    sha256: row.file_sha256, bytes: row.file_size == null ? null : Number(row.file_size), archived_at: row.created_at,
    archived_by: row.created_by || null, verified_at: row.verified_at || null, verify_status: row.verify_status || null,
    status_label: label(row.verify_status || 'archived'),
  };
}

// الأرشيف بيلحق الماضي: كل توقيع مكتمل من غير أرشيف
function backfill(actor) {
  ensure();
  const rows = (() => { try { return D.db.prepare("SELECT id FROM contract_signatures WHERE status='signed' AND id NOT IN (SELECT signature_id FROM contract_archive) ORDER BY id").all(); } catch (e) { return []; } })();
  const done = [], failed = [];
  for (const r of rows) {
    try { archiveSignature(r.id, actor); done.push(Number(r.id)); } catch (e) { failed.push({ signature_id: Number(r.id), error: e && e.message }); }
  }
  return { ok: failed.length === 0, archived: done.length, failed, ids: done };
}

// قراءة ملف الأرشيف للتنزيل — نفس صلاحية السجل: صاحب العقد أو الستاف
function fileOf(id) {
  const row = rowOfId(id);
  if (!row) { const e = new Error('الأرشيف غير موجود'); e.status = 404; throw e; }
  const full = path.join(dir(), row.file_name);
  let buf = null;
  try { buf = fs.readFileSync(full); } catch (e) { const er = new Error('ملف الأرشيف مش موجود على الديسك'); er.status = 410; throw er; }
  return { row, buf, name: path.basename(row.file_name) };
}

function summary(contractId) {
  const rows = listOfContract(contractId);
  return { contract_id: Number(contractId), count: rows.length, rows: rows.map(publicOf), labels: STATUS_LABEL };
}

ensure();
module.exports = { ensure, dir, archiveSignature, verify, backfill, fileOf, rowOfId, rowOfSig, listOfContract, summary, publicOf, payloadOf, canonical, sha256, label, STATUS_LABEL };
