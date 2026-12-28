'use strict';
// خدمة الأكواد الموحّدة. الآن: أكواد الإحالة للتسجيل (سائق، مالك/مورد، وكيل، موظف).
// الفكرة: الأدمن يصدر كود لدور ورقم موبايل، يبعته للمستخدم يدوي على واتساب، والسيرفر يتحقق منه وقت التسجيل.
//   - النظام هو الذي يولّد الكود. المستخدم لا يختار ولا يكتب كودًا من عنده أبدًا.
//   - الكود مربوط بالدور والرقم، ويتستخدم مرة واحدة، وله مدة صلاحية (إعداد referral_code_ttl_min).
//   - متسلسل لكل دور (DRV-0007-...) وفيه جزء عشوائي غير قابل للتخمين.
//   - التوليد والاستهلاك بيتموا داخل معاملة قاعدة بيانات (ذرّي) وبقيد UNIQUE يمنع التكرار.
// مهم: كود الإحالة يتحكم في مَن يسجّل، لكنه لا يثبت أن الرقم لصاحبه (هذا يحتاج SMS لاحقًا).
// الواجهة (issue / verify / consume) مقصودة أن تكون واحدة، حتى إذا ركّبنا SMS OTP نبدّل التنفيذ من غير أن نغيّر المنادين.
const crypto = require('node:crypto'); const D = require('./db');

// 2026-12-11: الجداول كانت ناقصة — issue/verify/consume كانوا بيرموا «no such table: referral_codes» فمفيش كود اشتغل فعلاً.
D.db.exec("CREATE TABLE IF NOT EXISTS code_seq (kind TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0)");
D.db.exec("CREATE TABLE IF NOT EXISTS referral_codes (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE NOT NULL, kind TEXT NOT NULL, phone TEXT, agent TEXT, status TEXT NOT NULL DEFAULT 'issued', issued_by TEXT, issued_at TEXT, expires_at TEXT, used_at TEXT, used_phone TEXT, note TEXT)");
D.db.exec("CREATE INDEX IF NOT EXISTS referral_codes_phone ON referral_codes(phone)");

const KINDS = { driver: 'DRV', supplier: 'SUP', agent: 'AGT' };   // الموظفين مالهمش تسجيل ذاتي نهائياً: بيتعملوا من مدير النظام بس   // نوع التسجيل ← بادئة الكود
const KIND_NAMES = { driver: 'سائق', supplier: 'مورد / مالك', agent: 'وكيل' };
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // من غير أحرف متشابهة (O/0 وI/1)
const DEFAULT_TTL = 60, DEFAULT_REQUIRED = ['driver', 'supplier', 'agent'];
const ST = { issued: 'صادر', used: 'مستخدم', revoked: 'ملغي' };   // «منتهي» يُحسب من تاريخ الانتهاء

const num = (v, d) => (Number.isFinite(+v) && +v > 0 ? Math.trunc(+v) : d);
const ttlMin = () => Math.min(10080, Math.max(5, num(D.getSettings().referral_code_ttl_min, DEFAULT_TTL)));
// الأنواع التي تحتاج التسجيل فيها كودًا. العميل (فرد وشركة) من غير كود.
function requiredKinds() { const s = D.getSettings().referral_required_kinds; const arr = Array.isArray(s) ? s : typeof s === 'string' ? s.split(',') : DEFAULT_REQUIRED; return arr.map((x) => String(x).trim()).filter((x) => KINDS[x]); }
const required = (kind) => requiredKinds().includes(kind);

const rand = () => { const b = crypto.randomBytes(6); let o = ''; for (let i = 0; i < 6; i++) o += ALPHABET[b[i] % 32]; return o; };
const norm = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');   // الكود بيتقبل بأي مسافات أو شرطات
const pretty = (c) => { const x = norm(c); return /^[A-Z]{3}\d{4,}[A-Z0-9]{6}$/.test(x) ? x.slice(0, 3) + '-' + x.slice(3, -6) + '-' + x.slice(-6) : x; };

// منع التخمين: محاولات التحقق بتتحدد بالـ IP وبالرقم
const hits = new Map();
function limited(key, max, ms) { const now = Date.now(); let r = hits.get(key); if (!r || now - r.t > ms) { r = { n: 0, t: now }; hits.set(key, r); } r.n++; if (hits.size > 5000) for (const [k, v] of hits) if (now - v.t > 3600000) hits.delete(k); return r.n > max; }
const GENERIC = 'الكود غير صحيح أو منتهٍ أو غير مخصَّص لرقمك. اطلب كودًا جديدًا من الشركة.';

const row = (id) => D.db.prepare('SELECT * FROM referral_codes WHERE id=?').get(id);
const expired = (r) => r.status === 'issued' && new Date(r.expires_at).getTime() <= Date.now();
const view = (r) => ({ id: r.id, code: pretty(r.code), kind: r.kind, kind_name: KIND_NAMES[r.kind], phone: r.phone, agent: r.agent || '', status: r.status === 'issued' && expired(r) ? 'منتهي' : ST[r.status], status_key: r.status === 'issued' && expired(r) ? 'expired' : r.status, issued_by: r.issued_by, issued_at: r.issued_at, expires_at: r.expires_at, used_at: r.used_at || null, note: r.note || '' });

// ---- إصدار كود (للموظفين فقط، المنادي بيتأكد من الصلاحية) ----
function issue({ kind, phone, agent, by, note, bad }) {
  if (!KINDS[kind]) throw bad('اختار نوع الحساب');
  if (!phone) throw bad('رقم الهاتف غير صحيح. اكتبه ١١ رقمًا، مثال: 01XXXXXXXXX');
  if (D.db.prepare('SELECT 1 FROM users WHERE username=? OR phone=?').get(phone, phone)) throw bad('هذا الرقم له حساب بالفعل');
  const ttl = ttlMin(); const cap = Math.max(1, num(D.getSettings().referral_issue_max_per_hour, 20));
  const recent = D.db.prepare('SELECT COUNT(*) c FROM referral_codes WHERE issued_by=? AND issued_at>?').get(by, new Date(Date.now() - 3600000).toISOString()).c;
  if (recent >= cap) { const e = bad('وصلت للحد الأقصى لإصدار الأكواد في الساعة (' + cap + '). لو محتاج أكتر كلّم مدير النظام.'); e.capHit = true; if (typeof module.exports.onCap === 'function') module.exports.onCap(by, cap); throw e; }   // حماية من حساب موظف مخترق بيصدر أكواد بالجملة
  return D.tx(() => {
    D.db.prepare("UPDATE referral_codes SET status='revoked', note=COALESCE(note,'') || ' (اتبدّل بكود جديد)' WHERE phone=? AND kind=? AND status='issued'").run(phone, kind);
    for (let i = 0; i < 6; i++) {
      D.db.prepare('INSERT INTO code_seq(kind,n) VALUES(?,1) ON CONFLICT(kind) DO UPDATE SET n=n+1').run(kind);
      const n = D.db.prepare('SELECT n FROM code_seq WHERE kind=?').get(kind).n; const code = KINDS[kind] + String(n).padStart(4, '0') + rand();
      try {
        const r = D.db.prepare('INSERT INTO referral_codes(code,kind,phone,agent,status,issued_by,issued_at,expires_at,note) VALUES(?,?,?,?,?,?,?,?,?)').run(code, kind, phone, agent || null, 'issued', by, D.now(), new Date(Date.now() + ttl * 60000).toISOString(), note || null);
        D.audit(by, 'referral_issue', 'referral_codes', pretty(code), { kind, phone, ttl_min: ttl }); return row(Number(r.lastInsertRowid));
      } catch (e) { if (!/UNIQUE/i.test(String(e.message))) throw e; }   // تصادم نادر: نجرّب تاني
    }
    throw new Error('تعذر توليد كود، حاول تاني');
  });
}

// ---- تحقق (بدون استهلاك). يرجع صف الكود أو يرمي نفس الرسالة العامة لأي سبب، حتى لا نكشف أي جزء صحيح ----
function verify({ code, phone, kind, ip, HttpErr, bad }) {
  if (limited('rc|' + (ip || '-'), 30, 600000) || limited('rp|' + phone, 10, 600000)) throw new HttpErr(429, 'محاولات كثيرة. حاول بعد شوية أو اطلب كود جديد من الشركة.');
  const c = norm(code); if (c.length < 10) throw bad(GENERIC);
  const r = D.db.prepare('SELECT * FROM referral_codes WHERE code=?').get(c);
  if (!r || r.status !== 'issued' || expired(r) || r.phone !== phone || r.kind !== kind) throw bad(GENERIC);
  return r;
}
// ---- استهلاك: يجب أن يُنادى داخل نفس معاملة إنشاء الحساب. UPDATE شرطي: إن استُخدم قبل ذلك فـchanges=0 ----
function consume(id, signupInfo) {
  const r = D.db.prepare("UPDATE referral_codes SET status='used', used_at=?, used_phone=? WHERE id=? AND status='issued' AND expires_at>?").run(D.now(), signupInfo && signupInfo.phone || null, id, D.now());
  if (!r.changes) { const e = new Error(GENERIC); e.codeUsed = true; throw e; }   // المنادي بيحوّلها لخطأ 400
}

// ---- إدارة (موظفين) ----
function list({ status } = {}) {
  const rows = D.db.prepare('SELECT * FROM referral_codes ORDER BY id DESC LIMIT 500').all().map(view);
  return status ? rows.filter((x) => x.status_key === status) : rows;
}
function revoke(id, by) {
  const r = row(id); if (!r) return null; if (r.status !== 'issued') return false;
  D.db.prepare("UPDATE referral_codes SET status='revoked' WHERE id=?").run(id); D.audit(by, 'referral_revoke', 'referral_codes', pretty(r.code), {}); return true;
}
// تجديد: نفس الكود بمدة جديدة (فقط إن لم يُستخدم ولم يُلغ بعد)
function renew(id, by) {
  const r = row(id); if (!r) return null; if (r.status !== 'issued') return false;
  D.db.prepare('UPDATE referral_codes SET expires_at=? WHERE id=?').run(new Date(Date.now() + ttlMin() * 60000).toISOString(), id); D.audit(by, 'referral_renew', 'referral_codes', pretty(r.code), {}); return true;
}
// نص واتساب جاهز يبعته الأدمن بإيده (من غير ما الكود يظهر في أي مكان قبل ما يتولّد)
function whatsappText(r, company) { return `السلام عليكم، ده كود التسجيل في ${company || 'ديزل'} كـ${KIND_NAMES[r.kind]}: ${pretty(r.code)}\nالكود لرقم ${r.phone} بس، ويتستخدم مرة واحدة، وصالح لحد ${new Date(r.expires_at).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' })}.`; }


// ===== تأكيد ملكية رقم الموبايل (مرحلة ١: توليد الكود هنا، والإرسال يدوي على واتساب الشركة) =====
// السواق يطلب كود من تطبيقه، الموظف يولّده ويبعته بإيده على واتساب، والسواق يكتبه فيتعلّم رقمه «متأكد».
// الكود نفسه لا يُخزَّن: الهاش فقط، والنص يظهر مرة واحدة للموظف وقت التوليد. لا قفل لأي حساب هنا.
const PV = { TTL_MIN: 24 * 60, MAX_TRIES: 5, COOLDOWN: 60 * 1000, MAX_REQ_HOUR: 3, GEN_CAP_HOUR: 60 };
D.db.exec(`CREATE TABLE IF NOT EXISTS phone_verify (user_id INTEGER PRIMARY KEY, phone TEXT NOT NULL, hash TEXT, expires INTEGER, attempts INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'requested', req_count INTEGER NOT NULL DEFAULT 1, req_window INTEGER NOT NULL, requested_at INTEGER NOT NULL, generated_at INTEGER, generated_by TEXT, sent_at INTEGER, sent_by TEXT, used_at INTEGER)`);
try { if (!D.db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'phone_verified')) D.db.exec('ALTER TABLE users ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0'); } catch {}
const pvHash = (u, phone, code) => crypto.createHash('sha256').update(u.id + '|' + phone + '|' + code + '|pv').digest('hex');
const pvMask = (p) => { const s = String(p || '').replace(/\D/g, ''); return s.length >= 7 ? s.slice(0, 3) + '*****' + s.slice(-3) : (s ? '*****' : ''); };
const pvPhone = (u) => { let p = u && u.phone; if (!p && u && u.id != null) { try { p = (D.db.prepare('SELECT phone FROM users WHERE id=?').get(u.id) || {}).phone; } catch (e) {} } return String(p || '').replace(/\D/g, ''); };
const pvRow = (id) => D.db.prepare('SELECT * FROM phone_verify WHERE user_id=?').get(id);
const pvVerified = (id) => !!((D.db.prepare('SELECT phone_verified FROM users WHERE id=?').get(id) || {}).phone_verified);
function pvState(u) {
  const phone = pvPhone(u); const r = pvRow(u.id); const verified = pvVerified(u.id);
  const st = r && r.status === 'ready' && r.expires && Date.now() > r.expires ? 'expired' : (r ? r.status : 'none');
  return { phone: pvMask(phone), has_phone: !!phone, verified, status: verified ? 'verified' : st, expires_at: r && r.expires ? new Date(r.expires).toISOString() : null, tries_left: r && r.status === 'ready' ? Math.max(0, PV.MAX_TRIES - (r.attempts || 0)) : PV.MAX_TRIES, requested_at: r && r.requested_at ? new Date(r.requested_at).toISOString() : null };
}
function pvRequest(u) {
  const phone = pvPhone(u);
  if (!phone || phone.length < 10) throw new Error('لا يوجد رقم هاتف مسجَّل على حسابك. تواصل مع الإدارة لتسجيله أولًا.');
  const st = pvState(u); if (st.verified) return { ok: true, already: true, state: st };
  const now = Date.now(); const r = pvRow(u.id);
  if (r && now - (r.requested_at || 0) < PV.COOLDOWN) return { ok: true, cooldown: Math.ceil((PV.COOLDOWN - (now - (r.requested_at || 0))) / 1000), state: st };
  if (r && now - (r.req_window || 0) < 3600000 && (r.req_count || 0) >= PV.MAX_REQ_HOUR) throw new Error('طلبت كود كتير في وقت قصير. استنى ساعة وجرّب تاني أو كلّم الإدارة.');
  const cnt = r && now - (r.req_window || 0) < 3600000 ? (r.req_count || 0) + 1 : 1;
  D.db.prepare("INSERT INTO phone_verify(user_id,phone,hash,expires,attempts,status,req_count,req_window,requested_at) VALUES(?,?,NULL,NULL,0,'requested',?,?,?) ON CONFLICT(user_id) DO UPDATE SET phone=excluded.phone, hash=NULL, expires=NULL, attempts=0, status='requested', req_count=excluded.req_count, req_window=excluded.req_window, requested_at=excluded.requested_at, generated_at=NULL, generated_by=NULL, sent_at=NULL, sent_by=NULL").run(u.id, phone, cnt, now, now);
  D.audit(u.username, 'phone_verify_request', 'users', u.username, { phone: pvMask(phone) });
  return { ok: true, cooldown: 0, state: pvState(u) };
}
function pvWhatsapp(u, phone, code, exp) {
  const t = new Date(exp).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' });
  return 'السلام عليكم ' + (u.name || '') + '،\nكود تأكيد رقم موبايلك في ديزل: ' + code + '\nاكتبه في تطبيق السواقين. الكود صالح لحد ' + t + '، ويُستخدم مرة واحدة.';
}
function pvGenerate(userId, by) {
  const u = D.db.prepare('SELECT id,username,name,phone,role,active,phone_verified FROM users WHERE id=?').get(+userId);
  if (!u || !u.active) throw new Error('الحساب غير موجود أو معطَّل');
  if (u.role !== 'driver') throw new Error('تأكيد الرقم لحسابات السائقين فقط الآن');
  const phone = pvPhone(u); if (!phone || phone.length < 10) throw new Error('لا يوجد رقم مسجَّل على هذا الحساب');
  if (u.phone_verified) throw new Error('رقم السواق متأكد بالفعل');
  const cap = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='phone_verify_code_gen' AND at>?").get(new Date(Date.now() - 3600000).toISOString()).c;
  if (cap >= PV.GEN_CAP_HOUR) throw new Error('عدد كبير من توليد الأكواد في ساعة. حاول بعد شوية.');
  const code = String(crypto.randomInt(100000, 1000000)); const now = Date.now(); const exp = now + PV.TTL_MIN * 60000;
  D.db.prepare("INSERT INTO phone_verify(user_id,phone,hash,expires,attempts,status,req_count,req_window,requested_at,generated_at,generated_by) VALUES(?,?,?,?,0,'ready',1,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET phone=excluded.phone, hash=excluded.hash, expires=excluded.expires, attempts=0, status='ready', generated_at=excluded.generated_at, generated_by=excluded.generated_by, sent_at=NULL, sent_by=NULL").run(u.id, phone, pvHash(u, phone, code), exp, now, now, now, by);
  D.audit(by, 'phone_verify_code_gen', 'users', u.username, { phone: pvMask(phone) });
  return { ok: true, user_id: u.id, name: u.name || u.username, phone, code, expires_at: new Date(exp).toISOString(), text: pvWhatsapp(u, phone, code, exp) };
}
function pvSent(userId, by) {
  const r = D.db.prepare('SELECT user_id,status FROM phone_verify WHERE user_id=?').get(+userId);
  if (!r || r.status !== 'ready') throw new Error('لا يوجد كود جاهز للإرسال على هذا الحساب');
  D.db.prepare('UPDATE phone_verify SET sent_at=?, sent_by=? WHERE user_id=?').run(Date.now(), by, +userId);
  D.audit(by, 'phone_verify_sent', 'users', String(userId), {});
  return { ok: true };
}
function pvConfirm(u, code) {
  const r = pvRow(u.id); const c = String(code || '').replace(/\D/g, '');
  if (!r || r.status !== 'ready' || !r.hash) throw new Error('لا يوجد كود فعّال. اطلب كودًا جديدًا من الشركة.');
  if (!r.expires || Date.now() > r.expires) throw new Error('الكود انتهت صلاحيته. اطلب كود جديد من الشركة.');
  if ((r.attempts || 0) >= PV.MAX_TRIES) throw new Error('محاولات كثيرة على هذا الكود. اطلب كودًا جديدًا.');
  if (c.length !== 6) throw new Error('اكتب الكود المكوَّن من ٦ أرقام.');
  const a = Buffer.from(pvHash(u, r.phone, c)), b = Buffer.from(r.hash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) { D.db.prepare('UPDATE phone_verify SET attempts=attempts+1 WHERE user_id=?').run(u.id); D.audit(u.username, 'phone_verify_fail', 'users', u.username, { tries: (r.attempts || 0) + 1 }); throw new Error('الكود غلط. راجع الرسالة وجرّب تاني، أو اطلب كود جديد من الشركة.'); }
  D.db.prepare("UPDATE phone_verify SET status='used', used_at=? WHERE user_id=?").run(Date.now(), u.id);
  D.db.prepare('UPDATE users SET phone_verified=1 WHERE id=?').run(u.id);
  D.audit(u.username, 'phone_verify_ok', 'users', u.username, { phone: pvMask(r.phone) });
  return { ok: true, verified: true };
}
function pvQueue() {
  const rows = D.db.prepare("SELECT u.id AS user_id, u.username, u.name, u.phone, COALESCE(u.phone_verified,0) AS verified, p.status, p.requested_at, p.expires, p.sent_at FROM users u LEFT JOIN phone_verify p ON p.user_id=u.id WHERE u.role='driver' AND u.active=1 ORDER BY (COALESCE(u.phone_verified,0)=0) DESC, p.requested_at DESC, u.username").all();
  const view = rows.map((r) => ({ user_id: r.user_id, username: r.username, name: r.name || r.username, phone: String(r.phone || ''), has_phone: !!String(r.phone || '').trim(), verified: !!r.verified, status: r.verified ? 'verified' : (r.status === 'ready' && r.expires && Date.now() > r.expires ? 'expired' : (r.status || 'none')), requested_at: r.requested_at ? new Date(r.requested_at).toISOString() : null, sent_at: r.sent_at ? new Date(r.sent_at).toISOString() : null }));
  return { rows: view, unverified: view.filter((x) => !x.verified).length, no_phone: view.filter((x) => !x.verified && !x.has_phone).length };
}

// ===== القفل (قرار محمد 2026-12-06): الجداد مقفولين لحد التأكيد، والموجودين لهم مهلة 7 أيام من التفعيل =====
const PV_ACTIVATION = '2026-12-06';
try { if (!D.db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'pv_grace')) D.db.exec('ALTER TABLE users ADD COLUMN pv_grace TEXT'); } catch {}
try {
  const addD = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  D.db.prepare("UPDATE users SET pv_grace=? WHERE role='driver' AND COALESCE(phone_verified,0)=0 AND pv_grace IS NULL AND substr(created_at,1,10) < ?").run(addD(PV_ACTIVATION, 7), PV_ACTIVATION);   // الموجودين قبل التفعيل: 7 أيام
} catch {}
const pvToday = require('./cairoday').todayISO;   // PL-575: تاريخ القاهرة مش UTC
const pvGraceOf = (u) => { const r = D.db.prepare('SELECT pv_grace FROM users WHERE id=?').get(u.id); return r ? r.pv_grace : null; };
function pvLocked(u) {
  if (!u || u.role !== 'driver') return false;
  const r = D.db.prepare('SELECT phone_verified, pv_grace FROM users WHERE id=?').get(u.id); if (!r) return false;
  if (r.phone_verified) return false;
  if (!r.pv_grace) return true;          // حساب جديد: مقفول لحد ما يأكد
  return pvToday() > r.pv_grace;         // المهلة خلصت
}

module.exports = { KINDS, KIND_NAMES, required, requiredKinds, ttlMin, issue, verify, consume, list, revoke, renew, view, whatsappText, pretty, norm, GENERIC, row, PV, pvState, pvRequest, pvGenerate, pvSent, pvConfirm, pvQueue, pvMask, pvWhatsapp, pvLocked, pvGraceOf, PV_ACTIVATION };

// ---------- تشغيل مؤقّت الإحالة مع الإقلاع ----------
// referral.js بيسجّل مكافأة على كل رحلة مقفولة من مؤقّت كل ٣٠ دقيقة. الموديول ده كان
// بيتحمّل كسول (growth.js بيعمله require جوه مسار الشاشة)، فالمؤقّت ما كانش بيبدأ غير لما
// أحدهم يفتح مركز النمو — أي أن المكافآت لم تكن تُسجَّل وحدها. codes.js يُحمَّل مع الإقلاع
// السيرفر (server.js)، فبنبدأ المؤقّت من هنا. start() آمن لو اتندى أكتر من مرة.
try { require('./referral').start(); } catch (e) { try { console.error('referral start:', e.message); } catch (x) { } }
