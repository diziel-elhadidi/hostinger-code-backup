'use strict';
// خدمة الأكواد الموحّدة. دلوقتي: أكواد الإحالة للتسجيل (سواق، مالك/مورد، وكيل، موظف).
// الفكرة: الأدمن يصدر كود لدور ورقم موبايل، يبعته للمستخدم يدوي على واتساب، والسيرفر يتحقق منه وقت التسجيل.
//   - النظام هو اللي يولّد الكود. المستخدم عمره ما يختار أو يكتب كود من عنده.
//   - الكود مربوط بالدور والرقم، ويتستخدم مرة واحدة، وله مدة صلاحية (إعداد referral_code_ttl_min).
//   - متسلسل لكل دور (DRV-0007-...) وفيه جزء عشوائي غير قابل للتخمين.
//   - التوليد والاستهلاك بيتموا داخل معاملة قاعدة بيانات (ذرّي) وبقيد UNIQUE يمنع التكرار.
// مهم: كود الإحالة بيتحكم في مين يسجّل، لكنه مش بيثبت إن الرقم بتاع صاحبه (ده محتاج SMS لاحقاً).
// الواجهة (issue / verify / consume) متقصودة تكون واحدة، عشان لما نركّب SMS OTP نبدّل التنفيذ من غير ما نغيّر المنادين.
const crypto = require('node:crypto'); const D = require('./db');

const KINDS = { driver: 'DRV', supplier: 'SUP', agent: 'AGT' };   // الموظفين مالهمش تسجيل ذاتي نهائياً: بيتعملوا من مدير النظام بس   // نوع التسجيل ← بادئة الكود
const KIND_NAMES = { driver: 'سائق', supplier: 'مورد / مالك', agent: 'وكيل' };
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // من غير أحرف متشابهة (O/0 وI/1)
const DEFAULT_TTL = 60, DEFAULT_REQUIRED = ['driver', 'supplier', 'agent'];
const ST = { issued: 'صادر', used: 'مستخدم', revoked: 'ملغي' };   // "منتهي" بيتحسب من تاريخ الانتهاء

const num = (v, d) => (Number.isFinite(+v) && +v > 0 ? Math.trunc(+v) : d);
const ttlMin = () => Math.min(10080, Math.max(5, num(D.getSettings().referral_code_ttl_min, DEFAULT_TTL)));
// الأنواع اللي التسجيل فيها بيحتاج كود. العميل (فرد وشركة) من غير كود.
function requiredKinds() { const s = D.getSettings().referral_required_kinds; const arr = Array.isArray(s) ? s : typeof s === 'string' ? s.split(',') : DEFAULT_REQUIRED; return arr.map((x) => String(x).trim()).filter((x) => KINDS[x]); }
const required = (kind) => requiredKinds().includes(kind);

const rand = () => { const b = crypto.randomBytes(6); let o = ''; for (let i = 0; i < 6; i++) o += ALPHABET[b[i] % 32]; return o; };
const norm = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');   // الكود بيتقبل بأي مسافات أو شرطات
const pretty = (c) => { const x = norm(c); return /^[A-Z]{3}\d{4,}[A-Z0-9]{6}$/.test(x) ? x.slice(0, 3) + '-' + x.slice(3, -6) + '-' + x.slice(-6) : x; };

// منع التخمين: محاولات التحقق بتتحدد بالـ IP وبالرقم
const hits = new Map();
function limited(key, max, ms) { const now = Date.now(); let r = hits.get(key); if (!r || now - r.t > ms) { r = { n: 0, t: now }; hits.set(key, r); } r.n++; if (hits.size > 5000) for (const [k, v] of hits) if (now - v.t > 3600000) hits.delete(k); return r.n > max; }
const GENERIC = 'الكود غير صحيح أو منتهي أو مش مخصص لرقمك. اطلب كود جديد من الشركة.';

const row = (id) => D.db.prepare('SELECT * FROM referral_codes WHERE id=?').get(id);
const expired = (r) => r.status === 'issued' && new Date(r.expires_at).getTime() <= Date.now();
const view = (r) => ({ id: r.id, code: pretty(r.code), kind: r.kind, kind_name: KIND_NAMES[r.kind], phone: r.phone, agent: r.agent || '', status: r.status === 'issued' && expired(r) ? 'منتهي' : ST[r.status], status_key: r.status === 'issued' && expired(r) ? 'expired' : r.status, issued_by: r.issued_by, issued_at: r.issued_at, expires_at: r.expires_at, used_at: r.used_at || null, note: r.note || '' });

// ---- إصدار كود (للموظفين فقط، المنادي بيتأكد من الصلاحية) ----
function issue({ kind, phone, agent, by, note, bad }) {
  if (!KINDS[kind]) throw bad('اختار نوع الحساب');
  if (!phone) throw bad('رقم الموبايل غير صحيح. اكتبه 11 رقم، مثال: 01012345678');
  if (D.db.prepare('SELECT 1 FROM users WHERE username=? OR phone=?').get(phone, phone)) throw bad('الرقم ده له حساب بالفعل');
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

// ---- تحقق (بدون استهلاك). بيرجّع صف الكود أو بيرمي نفس الرسالة العامة لأي سبب، عشان ما نكشفش أي جزء صح ----
function verify({ code, phone, kind, ip, HttpErr, bad }) {
  if (limited('rc|' + (ip || '-'), 30, 600000) || limited('rp|' + phone, 10, 600000)) throw new HttpErr(429, 'محاولات كثيرة. حاول بعد شوية أو اطلب كود جديد من الشركة.');
  const c = norm(code); if (c.length < 10) throw bad(GENERIC);
  const r = D.db.prepare('SELECT * FROM referral_codes WHERE code=?').get(c);
  if (!r || r.status !== 'issued' || expired(r) || r.phone !== phone || r.kind !== kind) throw bad(GENERIC);
  return r;
}
// ---- استهلاك: لازم يتنادى جوه نفس معاملة إنشاء الحساب. UPDATE شرطي: لو اتستخدم قبل كده يبقى changes=0 ----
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
// تجديد: نفس الكود بمدة جديدة (بس لو لسه ما اتستخدمش ولا اتلغى)
function renew(id, by) {
  const r = row(id); if (!r) return null; if (r.status !== 'issued') return false;
  D.db.prepare('UPDATE referral_codes SET expires_at=? WHERE id=?').run(new Date(Date.now() + ttlMin() * 60000).toISOString(), id); D.audit(by, 'referral_renew', 'referral_codes', pretty(r.code), {}); return true;
}
// نص واتساب جاهز يبعته الأدمن بإيده (من غير ما الكود يظهر في أي مكان قبل ما يتولّد)
function whatsappText(r, company) { return `السلام عليكم، ده كود التسجيل في ${company || 'ديزل'} كـ${KIND_NAMES[r.kind]}: ${pretty(r.code)}\nالكود لرقم ${r.phone} بس، ويتستخدم مرة واحدة، وصالح لحد ${new Date(r.expires_at).toLocaleString('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' })}.`; }

module.exports = { KINDS, KIND_NAMES, required, requiredKinds, ttlMin, issue, verify, consume, list, revoke, renew, view, whatsappText, pretty, norm, GENERIC, row };
