'use strict';
/* ==========================================================================
   vaultgate.js — قفل خزنة الأسرار بتطبيق مصادقة خارجي (TOTP)
   - تسجيل مرة واحدة: QR + مفتاح يدوي، وبعد التأكيد الباب يتقفل نهائي
     (إعادة الفتح بس بنافذة من السيرفر عبر reset-vault-gate.js --open-enroll).
   - تحدي: كل قراءة/كتابة لسر تطلب كود. جلسة الكود ١٥ دقيقة.
   - ١٠ أكواد استرجاع، مخزّنة hashed، كل كود مرة واحدة.
   - ٥ محاولات غلط في ١٥ دقيقة → قفل ١٥ دقيقة، وكل محاولة فاشلة تتسجل (وقت + IP).
   - سر TOTP نفسه مشفّر بمفتاح تشفير الأسرار (secrets.js)، مش plain.
   - منع إعادة استخدام نفس الكود (lastStep).
   ========================================================================== */
const crypto = require('node:crypto');
const D = require('./db');
const SEC = require('./secrets');
const TOTP = require('./totp');

const SESSION_MIN = 15;                 // مدة جلسة الكود
const MAX_FAILS = 5;                    // محاولات غلط
const FAIL_WINDOW_MIN = 15;             // في النافذة دي
const LOCK_MIN = 15;                    // مدة القفل
const RECOVERY_COUNT = 10;

const K = {
  secret: 'vault_gate_secret',
  enabled: 'vault_gate_enabled',
  laststep: 'vault_gate_laststep',
  recovery: 'vault_gate_recovery',
  enrollUntil: 'vault_gate_enroll_until'
};

function getRaw(k) { try { const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(k); if (!r) return null; let v; try { v = JSON.parse(r.v); } catch (e) { v = r.v; } return v == null ? null : String(v); } catch (e) { return null; } }
function setRaw(k, v) { D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(String(v))); }
try { D.bump(); } catch (e) { /* الكاش مايوقفش الكتابة */ }
function delRaw(k) { try { D.db.prepare('DELETE FROM settings WHERE k=?').run(k); } catch (e) {} }
try { D.bump(); } catch (e) { /* الكاش مايوقفش الكتابة */ }   // SETTINGS-RAW-WRITES-11 (١ يناير ٢٠٢٧): كتابة خام لازم تلغي كاش الإعدادات، وإلا القيمة تفضل مخفية عن كل الشاشات

function ensure() {
  D.db.exec('CREATE TABLE IF NOT EXISTS vault_gate_sessions(token TEXT PRIMARY KEY, user_id INTEGER, created_at TEXT, expires_at TEXT)');
  D.db.exec('CREATE TABLE IF NOT EXISTS vault_gate_fails(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, ip TEXT, username TEXT, kind TEXT)');
  D.db.exec('CREATE TABLE IF NOT EXISTS vault_gate_audit(id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, username TEXT, ip TEXT, action TEXT, note TEXT)');
}
ensure();

const nowISO = () => new Date().toISOString();
const enrolled = () => getRaw(K.enabled) === '1';
function enrollWindowOpen() {
  // النافذة بتحترم الوقت في الحالتين — حتى قبل أول تسجيل. البوابة المش متسجّلة
  //   لا تبقى مفتوحة لأي أدمن داخل: التسجيل الأول يحتاج نافذة من السيرفر أيضًا.
  const u = getRaw(K.enrollUntil);
  return !!u && Date.now() < Date.parse(u);
}
function secretPlain() {
  const enc = getRaw(K.secret);
  if (!enc) return null;
  try { return SEC.decryptText(enc); } catch (e) { return null; }
}
function audit(username, ip, action, note) {
  try { D.db.prepare('INSERT INTO vault_gate_audit(at,username,ip,action,note) VALUES(?,?,?,?,?)').run(nowISO(), String(username || ''), String(ip || ''), String(action || ''), String(note || '').slice(0, 200) || null); } catch (e) {}
}

/* ---------- الحد والمحاولات ---------- */
function recentFails(ip, minutes) {
  const since = new Date(Date.now() - minutes * 60000).toISOString();
  try { return D.db.prepare('SELECT count(*) c FROM vault_gate_fails WHERE ip=? AND at>=?').get(String(ip || ''), since).c; } catch (e) { return 0; }
}
function lockedUntil(ip) {
  const since = new Date(Date.now() - FAIL_WINDOW_MIN * 60000).toISOString();
  let last5;
  try { last5 = D.db.prepare('SELECT at FROM vault_gate_fails WHERE ip=? AND at>=? ORDER BY id DESC LIMIT 1 OFFSET ?').get(String(ip || ''), since, MAX_FAILS - 1); } catch (e) { last5 = null; }
  if (!last5) return 0;
  const until = Date.parse(last5.at) + LOCK_MIN * 60000;
  return until > Date.now() ? until : 0;
}
function noteFail(ip, username, kind) {
  try { D.db.prepare('INSERT INTO vault_gate_fails(at,ip,username,kind) VALUES(?,?,?,?)').run(nowISO(), String(ip || ''), String(username || ''), String(kind || '')); } catch (e) {}
  audit(username, ip, 'fail', kind);
}
function clearFails(ip) { try { D.db.prepare('DELETE FROM vault_gate_fails WHERE ip=?').run(String(ip || '')); } catch (e) {} }

/* ---------- الجلسات ---------- */
function newSession(userId) {
  const tok = crypto.randomBytes(32).toString('hex');
  const exp = new Date(Date.now() + SESSION_MIN * 60000).toISOString();
  D.db.prepare('INSERT INTO vault_gate_sessions(token,user_id,created_at,expires_at) VALUES(?,?,?,?)').run(D.th(tok), userId, nowISO(), exp);   /* VAULTGATE-RAW-TOKEN: هاش مش خام */
  try { D.db.prepare('DELETE FROM vault_gate_sessions WHERE expires_at<?').run(nowISO()); } catch (e) {}
  return { token: tok, expires_at: exp };
}
function sessionOf(token) {
  if (!token) return null;
  try {
    const t = String(token); if (D.isHashedToken(t)) return null;   /* القيمة المخزنة (هاش) مش مفتاح للبوابة */
    const r = D.db.prepare('SELECT token,user_id,expires_at FROM vault_gate_sessions WHERE token IN (?,?)').get(D.th(t), t);   /* قراءة مزدوجة: الجديد هاش والقديم الخام لسه شغال */
    if (!r) return null;
    if (Date.parse(r.expires_at) < Date.now()) { D.db.prepare('DELETE FROM vault_gate_sessions WHERE token=?').run(r.token); return null; }
    return r;
  } catch (e) { return null; }
}
function killSession(token) { try { const t = String(token || ''); if (!t) return; D.db.prepare('DELETE FROM vault_gate_sessions WHERE token IN (?,?)').run(D.th(t), t); } catch (e) {} }

/* ---------- التسجيل ---------- */
function enroll(username) {
  if (!enrollWindowOpen()) { const e = new Error('التسجيل مقفول. لازم نافذة من السيرفر.'); e.status = 403; throw e; }
  const secret = TOTP.newSecret();
  setRaw(K.secret, SEC.encryptText(secret));
  delRaw(K.enabled);
  delRaw(K.recovery);
  delRaw(K.laststep);
  //   رابط مختصر ليدخل في QR بحجم معقول (الإصدار ٤). والحقول الناقصة
  // (algorithm/digits/period) قيمها الافتراضية SHA1/6/30 وكل التطبيقات بتقبلها.
  const uri = 'otpauth://totp/Diziel:' + encodeURIComponent(String(username || 'owner')) + '?secret=' + secret;
  audit(username, '', 'enroll_start', null);
  // 2026-12-22 (أمر main): مفيش HTML خام في رد JSON. الشاشة بترسم الـQR من otpauth_uri بنفسها.
  return { secret, uri, otpauth_uri: uri };
}

function confirm(username, code, ip) {
  if (!enrollWindowOpen()) { const e = new Error('التسجيل مقفول.'); e.status = 403; throw e; }
  if (enrolled()) { const e = new Error('التسجيل مفعّل بالفعل.'); e.status = 409; throw e; }
  const secret = secretPlain();
  if (!secret) { const e = new Error('لا سر تسجيل. ابدأ التسجيل من جديد.'); e.status = 400; throw e; }
  const step = TOTP.verify(secret, code, null);
  if (step == null) { noteFail(ip, username, 'confirm'); const e = new Error('الكود خطأ. جرّب الكود الموجود في التطبيق الآن.'); e.status = 400; throw e; }
  setRaw(K.laststep, String(step));
  setRaw(K.enabled, '1');
  delRaw(K.enrollUntil);
  const codes = newRecovery();
  setRaw(K.recovery, JSON.stringify(codes.map(hashCode)));
  clearFails(ip);
  audit(username, ip, 'enroll_confirm', null);
  return { codes };                                   // تتعرض مرة واحدة بس
}

/* ---------- التحقق ---------- */
function verifyCode(username, code, ip) {
  const until = lockedUntil(ip);
  if (until) { const e = new Error('محاولات كتير. مقفول لحد ' + new Date(until).toLocaleTimeString('ar-EG')); e.status = 429; e.locked_until = until; throw e; }
  const secret = secretPlain();
  if (!secret) { const e = new Error('التسجيل غير مكتمل.'); e.status = 400; throw e; }
  const last = +(getRaw(K.laststep) || 0);
  const step = TOTP.verify(secret, code, last || null);
  if (step == null) { noteFail(ip, username, 'code'); const e = new Error('كود غير صحيح.'); e.status = 401; throw e; }
  setRaw(K.laststep, String(step));
  clearFails(ip);
  audit(username, ip, 'verify_ok', null);
  return true;
}

function newRecovery() {
  const codes = [];
  for (let i = 0; i < RECOVERY_COUNT; i++) {
    const r = crypto.randomBytes(5).toString('hex').toUpperCase();
    codes.push(r.slice(0, 5) + '-' + r.slice(5));
  }
  return codes;
}
const hashCode = (c) => crypto.createHash('sha256').update(String(c).replace(/[\s-]/g, '').toUpperCase()).digest('hex');

function useRecovery(username, code, ip) {
  const until = lockedUntil(ip);
  if (until) { const e = new Error('محاولات كتير. مقفول مؤقتًا.'); e.status = 429; e.locked_until = until; throw e; }
  let list = [];
  try { list = JSON.parse(getRaw(K.recovery) || '[]'); } catch (e) { list = []; }
  const h = hashCode(code);
  const idx = list.indexOf(h);
  if (idx < 0) { noteFail(ip, username, 'recovery'); const e = new Error('كود استرجاع غير صحيح أو مستخدم من قبل.'); e.status = 401; throw e; }
  list.splice(idx, 1);
  setRaw(K.recovery, JSON.stringify(list));
  clearFails(ip);
  audit(username, ip, 'recovery_ok', 'متبقي ' + list.length);
  return list.length;
}

function regenRecovery(username, ip) {
  const codes = newRecovery();
  setRaw(K.recovery, JSON.stringify(codes.map(hashCode)));
  audit(username, ip, 'recovery_regen', null);
  return codes;
}

function status(username, token, ip) {
  const s = sessionOf(token);
  const until = lockedUntil(ip);
  let remaining = 0;
  try { remaining = JSON.parse(getRaw(K.recovery) || '[]').length; } catch (e) { remaining = 0; }
  return {
    enrolled: enrolled(),
    unlocked: !!s,
    session_expires_at: s ? s.expires_at : null,
    enroll_open: enrollWindowOpen(),
    locked_until: until || null,
    fails_recent: recentFails(ip, FAIL_WINDOW_MIN),
    recovery_left: remaining
  };
}

/* ---------- الطوارئ (من السيرفر بس) ---------- */
function resetAll() {
  delRaw(K.secret); delRaw(K.enabled); delRaw(K.recovery); delRaw(K.laststep); delRaw(K.enrollUntil);
  try { D.wipeTable('vault_gate_sessions', { reason: 'تصفير جلسات بوابة الخزنة' }); } catch (e) {}
  try { D.wipeTable('vault_gate_fails', { reason: 'تصفير محاولات بوابة الخزنة' }); } catch (e) {}
  audit('system', '', 'reset', 'reset-vault-gate من السيرفر');
  return true;
}
function openEnroll(minutes) {
  setRaw(K.enrollUntil, new Date(Date.now() + (minutes || 15) * 60000).toISOString());
  audit('system', '', 'enroll_window', String(minutes || 15) + ' دقيقة');
  return getRaw(K.enrollUntil);
}

/* ==========================================================================
   مولّد QR — منقول من bol.js (نفس الكود المستخدم في بوالص الشحن) مع إضافة
   الإصدار ٤ بمستوى تصحيح L (بلوك واحد) عشان يستوعب رابط otpauth الكامل.
   ========================================================================== */
const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
{ let x = 1; for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]; }
const gmul = (a, b) => (a && b) ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0;
function rsDivisor(deg) { const res = new Array(deg).fill(0); res[deg - 1] = 1; let root = 1; for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { res[j] = gmul(res[j], root); if (j + 1 < deg) res[j] ^= res[j + 1]; } root = gmul(root, 2); } return res; }
function rsEcc(data, deg) { const div = rsDivisor(deg); const res = new Array(deg).fill(0); for (const b of data) { const f = b ^ res.shift(); res.push(0); if (f) for (let i = 0; i < deg; i++) res[i] ^= gmul(div[i], f); } return res; }

// [كلمات البيانات، كلمات التصحيح، سعة البايت، مستوى التصحيح (0=M, 1=L)]
const VERSIONS = {
  1: { data: 16, ecc: 10, cap: 14, lvl: 0 },
  2: { data: 26, ecc: 16, cap: 26, lvl: 0 },
  3: { data: 44, ecc: 26, cap: 42, lvl: 0 },
  4: { data: 80, ecc: 20, cap: 78, lvl: 1 }
};

function formatBits(data5) {
  let d = data5 << 10;
  const g = 0b10100110111;
  for (let i = 14; i >= 10; i--) if ((d >> i) & 1) d ^= g << (i - 10);
  return ((data5 << 10) | d) ^ 0b101010000010010;
}

function matrix(text) {
  const bytes = Buffer.from(text, 'utf8');
  let v = null;
  for (const k of [1, 2, 3, 4]) if (bytes.length <= VERSIONS[k].cap) { v = k; break; }
  if (!v) throw new Error('qr: النص أطول من 78 بايت');
  const V = VERSIONS[v], size = 17 + 4 * v;

  const bits = [];
  const push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  push(0b0100, 4); push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  const capBits = V.data * 8;
  push(0, Math.min(4, capBits - bits.length));
  while (bits.length % 8) bits.push(0);
  const dataCw = [];
  for (let i = 0; i < bits.length; i += 8) dataCw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const pads = [0xec, 0x11]; let pi = 0;
  while (dataCw.length < V.data) dataCw.push(pads[pi++ % 2]);
  const ecc = rsEcc(dataCw, V.ecc);
  const all = dataCw.concat(ecc);

  const m = Array.from({ length: size }, () => new Array(size).fill(null));
  const setF = (r, c, val) => { m[r][c] = { t: 'F', v: val }; };
  const finder = (r, c) => { for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) { const rr = r + i, cc = c + j; if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue; const ii = Math.max(0, Math.min(6, i)), jj = Math.max(0, Math.min(6, j)); setF(rr, cc, (i < 0 || j < 0 || i > 6 || j > 6) ? 0 : (ii % 6 === 0 || jj % 6 === 0 || (ii >= 2 && ii <= 4 && jj >= 2 && jj <= 4)) ? 1 : 0); } };
  finder(0, 0); finder(0, size - 7); finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) { setF(6, i, i % 2 === 0 ? 1 : 0); setF(i, 6, i % 2 === 0 ? 1 : 0); }
  if (v >= 2) { const c = size - 7; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) setF(c + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1 ? 1 : 0); }
  setF(size - 8, 8, 1);
  const setR = (r, c) => { m[r][c] = { t: 'R', v: 0 }; };
  for (let i = 0; i <= 8; i++) { if (i !== 6) { setR(8, i); setR(i, 8); } }
  for (let i = 0; i < 8; i++) { setR(8, size - 1 - i); setR(size - 1 - i, 8); }

  let bitIdx = 0; const totalBits = all.length * 8;
  const bitAt = (k) => (all[k >> 3] >> (7 - (k & 7))) & 1;
  let upward = true;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col = 5;
    for (let i = 0; i < size; i++) {
      const r = upward ? size - 1 - i : i;
      for (const cc of [col, col - 1]) {
        if (m[r][cc] !== null) continue;
        let b = bitIdx < totalBits ? bitAt(bitIdx) : 0; bitIdx++;
        if ((r + cc) % 2 === 0) b ^= 1;                 // قناع 0
        m[r][cc] = { t: 'D', v: b };
      }
    }
    upward = !upward;
  }
  if (bitIdx < totalBits) throw new Error('qr: مساحة غير كافية (bitIdx=' + bitIdx + ' < ' + totalBits + ')');

  const fmt = formatBits((V.lvl << 3) | 0);              // مستوى + قناع 0
  const posA = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const posB = [[size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8], [size - 5, 8], [size - 6, 8], [size - 7, 8], [8, size - 8], [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4], [8, size - 3], [8, size - 2], [8, size - 1]];
  for (let i = 0; i < 15; i++) { m[posA[i][0]][posA[i][1]] = { t: 'F', v: (fmt >> (14 - i)) & 1 }; m[posB[i][0]][posB[i][1]] = { t: 'F', v: (fmt >> (14 - i)) & 1 }; }

  return m.map(row => row.map(cell => (cell && cell.v) ? 1 : 0));
}

function qrSvg(text, opts) {
  const o = opts || {};
  const scale = o.scale || 5, border = o.border == null ? 4 : o.border;
  const mm = matrix(text), n = mm.length, w = (n + border * 2) * scale;
  let rects = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (mm[r][c]) rects += '<rect x="' + (c + border) * scale + '" y="' + (r + border) * scale + '" width="' + scale + '" height="' + scale + '"/>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + w + '" viewBox="0 0 ' + w + ' ' + w + '"><rect width="' + w + '" height="' + w + '" fill="#fff"/><g fill="#000">' + rects + '</g></svg>';
}

module.exports = {
  status, enroll, confirm, verifyCode, useRecovery, regenRecovery, newSession, sessionOf, killSession,
  enrolled, enrollWindowOpen, lockedUntil, resetAll, openEnroll, audit, qrSvg, matrix, ensure
};
