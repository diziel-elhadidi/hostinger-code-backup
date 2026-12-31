'use strict';
// الإحالة — كل حساب عنده كود خاص به، والكود الذي جاء بالحساب يُحفظ على الحساب نفسه (users.ref_code + users.referrer_user)،
// لا في سجل منفصل يمكن أن يضيع. المكافأة تُسجل على **كل رحلة مقفولة** للمُحال — لا أول رحلة فقط (قرار محمد 2026-12-11، رسالة 94308912)،
// ومكافأة واحدة على النقلة مهما كان عدد المُحيلين (التفرّد على رقم النقلة). القيمة من الإعدادات لا من الشات.
// قرار محمد 2026-12-11 (94196502): النظام شغال الآن، ويُزال بعد أول عميل حقيقي. البند مسجّل بكود DEC-REF-TEMP في سجل القرارات.
const crypto = require('node:crypto');
const D = require('./db');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // من غير أحرف متشابهة
const PREFIX = { client: 'CLI', driver: 'DRV', supplier: 'SUP', agent: 'AGT' };
const GENERIC = 'الكود غير صحيح. تأكد منه مع من أحضره، أو اتركه فارغًا.';
const DEC_CODE = 'DEC-REF-TEMP';
const DEC_MSG = '94196502';
const SWEEP_EVERY_MS = 30 * 60 * 1000;

const norm = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const rand = () => { const b = crypto.randomBytes(6); let o = ''; for (let i = 0; i < 6; i++) o += ALPHABET[b[i] % 32]; return o; };
const has = (tb, c) => { try { return D.db.prepare(`PRAGMA table_info(${tb})`).all().some((x) => x.name === c); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:18' }); return false; } };
// حساب تيست؟ (أرقام التجربة 0100000xxx، أو طرف/سائق متعلّم، أو تسجيل is_test) — حتى لا يخلط التقرير أرقام تجربة بأرقام حقيقية
const isTestPhone = (v) => /^0100000/.test(String(v || ''));
function isTestAccount(u) {
  try {
    if (!u) return false;
    if (isTestPhone(u.phone) || isTestPhone(u.username)) return true;
    if (u.party && typeof D.isTestRow === 'function' && (D.isTestRow('parties', u.party) || D.isTestRow('drivers', u.party))) return true;
    // الفلتر العادي بيخفي صفوف is_test — وده بالظبط اللي بندوّر عليه هنا، فبنقرا بwithTest
    const s = (typeof D.withTest === 'function' ? D.withTest : (fn) => fn())(() => D.db.prepare('SELECT is_test FROM signups WHERE user_id=? ORDER BY id DESC LIMIT 1').get(u.id));
    if (s && D.isTestVal(s.is_test)) return true;   // IS-TEST-TRUTHINESS: signups.is_test نص
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'referral.js:28' }); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:29' });} }
  return false;
}
const log = (action, code, userId, referrerUser, detail) => { try { D.db.prepare('INSERT INTO referral_log(at,action,code,user_id,referrer_user,detail) VALUES(?,?,?,?,?,?)').run(D.now(), action, code || null, userId || null, referrerUser || null, detail ? JSON.stringify(detail) : null); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'referral.js:31' }); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:32' });} } };

// ---------- بند UJ-RF-7: منع التحايل ----------
// الفحص بيمنع تسجيل المكافأة (الحالة blocked) ويسجّل السبب — مابيمسحش حساب ولا بيصرف فلوس.
// الأنماط المفحوصة: إحالة النفس · نفس رقم التليفون/الحساب/الإيميل · حلقة إحالة (A→B→A) · نفس IP التسجيل ·
// تكرار نفس الرقم في أكتر من حساب مُحال لنفس المُحيل · مكافأة على نفس الحساب.
const digits = (v) => { let s = String(v == null ? '' : v).replace(/[^\d]/g, ''); if (s.startsWith('0020')) s = '0' + s.slice(4); else if (s.startsWith('20') && s.length > 10) s = '0' + s.slice(2); return s; };
const signupOf = (uid) => { try { const r = D.db.prepare('SELECT id, phone, ip, src_channel, utm, heard_from, referrer, kind, is_test FROM signups WHERE 1=1' + D.noTest('signups') + ' AND user_id=? ORDER BY id DESC LIMIT 1').get(+uid); return r || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:39' }); return null; } };
const FRAUD_TEXT = {
  self: 'الحساب بيحيل نفسه',
  same_phone: 'نفس رقم تليفون المُحيل',
  same_account: 'نفس اسم الحساب',
  same_email: 'نفس الإيميل',
  cycle: 'حلقة إحالة متبادلة (كل واحد أحال التاني)',
  same_ip: 'نفس IP التسجيل',
  duplicate_phone: 'نفس الرقم مسجّل في حساب مُحال تاني لنفس المُحيل',
  same_referrer_referred: 'المُحيل والمُحال نفس الحساب',
};
function fraudReason(u, ref) {
  if (!u || !u.referrer_user) return null;
  if (+u.referrer_user === +u.id) return 'self';
  const r = ref || (() => { try { return D.db.prepare('SELECT id, username, name, phone, email, referrer_user, my_code FROM users WHERE id=?').get(+u.referrer_user); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:53' }); return null; } })();
  if (!r) return null;
  if (+r.id === +u.id) return 'same_referrer_referred';
  const up = digits(u.phone || u.username), rp = digits(r.phone);
  if (up && rp && up === rp) return 'same_phone';
  if (String(u.username || '').toLowerCase() && String(u.username).toLowerCase() === String(r.username || '').toLowerCase()) return 'same_account';
  if (u.email && r.email && String(u.email).toLowerCase() === String(r.email).toLowerCase()) return 'same_email';
  if (r.referrer_user && +r.referrer_user === +u.id) return 'cycle';
  const su = signupOf(u.id), sr = signupOf(r.id);
  if (su && sr && su.ip && sr.ip && String(su.ip) === String(sr.ip)) return 'same_ip';
  if (up) {
    try {
      const sibs = D.db.prepare('SELECT id, username, phone FROM users WHERE referrer_user=? AND id<>?').all(+r.id, +u.id) || [];
      for (const s2 of sibs) if (digits(s2.phone || s2.username) === up) return 'duplicate_phone';
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:67' }); }
  }
  return null;
}
function fraudScan() {
  let rows = [];
  try { rows = D.db.prepare('SELECT id, username, name, role, party, phone, email, ref_code, referrer_user, created_at, active FROM users WHERE referrer_user IS NOT NULL ORDER BY id').all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:73' }); rows = []; }
  const flagged = [];
  for (const u of rows) {
    const why = fraudReason(u);
    if (why) flagged.push({ user_id: u.id, username: u.username, name: u.name || null, referrer_user: u.referrer_user, code: u.ref_code || null, reason: why, text: FRAUD_TEXT[why] || why, joined: u.created_at || null });
  }
  let selfRewards = [];
  try { selfRewards = D.db.prepare('SELECT id, referrer_user, referred_user, trip, amount, status FROM rewards WHERE referrer_user=referred_user').all() || []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:80' }); selfRewards = []; }
  const blocked = (() => { try { return D.db.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM rewards WHERE status='blocked'").get(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:81' }); return { n: 0, s: 0 }; } })();
  return { checked: rows.length, flagged, self_rewards: selfRewards, blocked_rewards: { count: blocked.n || 0, value: r2(blocked.s || 0) },
    rule: 'أي حساب بيتحايل بيتوقف تسجيل مكافأته (blocked) — الحساب نفسه ما بيتقفلش، والقرار لمحمد.' };
}
// إشعار الإحالة (بند UJ-RF-11): للمُحيل عند انضمام حساب بكوده، وعند استحقاق مكافأة. الإشعار داخلي فقط — مفيش فلوس بتتحرك.
function notifyReferrer(uid, title, body, tag) {
  try { const NT = require('./notify'); if (!uid || !NT || !NT.notify) return 0;
    return NT.notify([+uid], { title, body, url: '/client/#/referral', tag, kind: 'referral', type: 'referral', ref_type: 'referral', ref_code: String(tag || '').slice(0, 40) }) || 0;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:89' }); return 0; }
}

// ---------- التجهيز ----------
function ensure() {
  for (const [c, t] of [['my_code', 'TEXT'], ['ref_code', 'TEXT'], ['referrer_user', 'INTEGER']]) if (!has('users', c)) D.db.exec(`ALTER TABLE users ADD COLUMN ${c} ${t}`);
  D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS users_my_code ON users(my_code) WHERE my_code IS NOT NULL');
  D.db.exec('CREATE INDEX IF NOT EXISTS users_referrer ON users(referrer_user)');
  D.db.exec('CREATE TABLE IF NOT EXISTS ref_seq (kind TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0)');
  ensureRewards();
  D.db.exec('CREATE TABLE IF NOT EXISTS referral_log (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, action TEXT, code TEXT, user_id INTEGER, referrer_user INTEGER, detail TEXT)');
  removalItem();
  backfill();
  return true;
}

// ---------- جدول المكافآت: صف لكل رحلة مقفولة ----------
// 2026-12-11: القاعدة تغيّرت من «أول رحلة» إلى «كل رحلة مقفولة»، فالتفرّد صار على النقلة (trip) لا على الحساب.
// الجدول القديم كان فيه referred_user UNIQUE — بنعيد بناءه مرة واحدة مع الحفاظ على الصفوف.
const REWARDS_DDL = `CREATE TABLE IF NOT EXISTS rewards (id INTEGER PRIMARY KEY AUTOINCREMENT, referrer_user INTEGER NOT NULL, referrer_name TEXT, code TEXT, referred_user INTEGER NOT NULL, referred_kind TEXT, referred_code TEXT, trip TEXT, amount REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'eligible', note TEXT, created_at TEXT, decided_at TEXT, decided_by TEXT, is_test INTEGER NOT NULL DEFAULT 0)`;
function ensureRewards() {
  const row = D.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='rewards'").get();
  const oldSql = String((row && row.sql) || '');
  if (oldSql && /referred_user[^,)]*UNIQUE/i.test(oldSql)) {
    const cols = D.db.prepare('PRAGMA table_info(rewards)').all().map((c) => c.name);
    const keep = ['id', 'referrer_user', 'referrer_name', 'code', 'referred_user', 'referred_kind', 'referred_code', 'trip', 'amount', 'status', 'note', 'created_at', 'decided_at', 'decided_by'].filter((c) => cols.includes(c));
    const isTest = cols.includes('is_test') ? 'COALESCE(is_test,0)' : '0';
    D.db.exec('ALTER TABLE rewards RENAME TO rewards_old_uniq');
    D.db.exec(REWARDS_DDL);
    D.db.exec(`INSERT OR IGNORE INTO rewards(${keep.join(',')},is_test) SELECT ${keep.join(',')},${isTest} FROM rewards_old_uniq`);
    D.db.exec('DROP TABLE rewards_old_uniq');
    log('rewards_migrated', null, null, null, { from: 'referred_user_unique', to: 'trip_unique' });
  }
  D.db.exec(REWARDS_DDL);
  D.db.exec('CREATE INDEX IF NOT EXISTS rewards_ref ON rewards(referrer_user)');
  D.db.exec('CREATE INDEX IF NOT EXISTS rewards_referred ON rewards(referred_user)');
  D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS rewards_trip ON rewards(trip) WHERE trip IS NOT NULL');
  if (!has('rewards', 'is_test')) D.db.exec('ALTER TABLE rewards ADD COLUMN is_test INTEGER NOT NULL DEFAULT 0');
}

// ---------- نوع الحساب (بادئة الكود) ----------
function kindOf(u) {
  const role = String((u && u.role) || '');
  if (role === 'driver') return 'driver';
  if (role === 'agent') return 'agent';
  if (u && u.party) { try { const p = D.db.prepare('SELECT type FROM parties WHERE 1=1' + D.noTest('parties') + ' AND code=?').get(String(u.party)); if (p && String(p.type) === 'مورد') return 'supplier'; } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'referral.js:75' }); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:134' });} } }
  return 'client';
}

// ---------- UJ-RF-1: كود لكل عميل (وبادئة حسب النوع) ----------
function myCode(uid) {
  const u = D.db.prepare('SELECT id, username, name, role, party, my_code FROM users WHERE id=?').get(+uid);
  if (!u) return null;
  if (u.my_code) return u.my_code;
  const kind = kindOf(u);
  for (let i = 0; i < 8; i++) {
    try {
      D.db.prepare('INSERT INTO ref_seq(kind,n) VALUES(?,1) ON CONFLICT(kind) DO UPDATE SET n=n+1').run(kind);
      const n = D.db.prepare('SELECT n FROM ref_seq WHERE kind=?').get(kind).n;
      const code = PREFIX[kind] + String(n).padStart(4, '0') + rand();
      const r = D.db.prepare('UPDATE users SET my_code=? WHERE id=? AND my_code IS NULL').run(code, u.id);
      if (r.changes) { log('code_issued', code, u.id, null, { kind }); return code; }
      const cur = D.db.prepare('SELECT my_code FROM users WHERE id=?').get(u.id);
      if (cur && cur.my_code) return cur.my_code;
    } catch (e) { if (!/UNIQUE/i.test(String(e.message))) throw e; }
  }
  return null;
}

function backfill() {
  try {
    const rows = D.db.prepare('SELECT id FROM users WHERE my_code IS NULL AND COALESCE(active,1)=1 LIMIT 2000').all();
    for (const r of rows) myCode(r.id);
    return rows.length;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:163' }); return 0; }
}

// ---------- ربط الكود بالحساب وقت التسجيل ----------
// يرمي خطأ 400 لو الكود غير موجود أو ليس من نوع التسجيل هذا — والحساب لا يُعمل لأن النداء داخل نفس المعاملة.
// ---------- UJ-RF-2: كود مُصدر من الشركة (بيوصل على واتساب) ----------
function attach(uid, o) {
  const bad = (o && o.bad) || ((m) => { const e = new Error(m); e.status = 400; return e; });
  const raw = String((o && o.code) || '').trim();
  if (!raw) return null;
  const c = norm(raw);
  // UJ-RF-7.1: حدود محاولات على كود الإحالة — من غيرها أي حد يجرّب أكواد على التسجيل ويخمّن أكواد غيره
  const RT = require('./rate');
  const _rk = 'refattach|' + String((o && o.ip) || '-') + '|' + String((o && o.phone) || '-');
  const _win = 15 * 60 * 1000;
  if (RT.failed(_rk, 8)) throw bad('محاولات كتير على كود الإحالة — استنى ربع ساعة وجرب تاني.');
  if (c.length < 4) { RT.hit(_rk, _win); throw bad(GENERIC); }
  const owner = D.db.prepare('SELECT id, username, name FROM users WHERE my_code=?').get(c);
  if (owner) {
    if (+owner.id === +uid) throw bad('لا يمكنك إحالة نفسك.');
    D.db.prepare('UPDATE users SET ref_code=?, referrer_user=? WHERE id=?').run(c, owner.id, +uid);
    RT.clear(_rk);
    log('attach', c, +uid, owner.id, { via: 'personal' });
    notifyReferrer(owner.id, 'حساب جديد دخل بكودك', 'حساب جديد اتسجل بكود الإحالة بتاعك. مكافأتك بتتحسب على كل نقلة مقفولة ليه.', 'ref-join-' + uid);
    return { code: c, referrer_user: owner.id, referrer_name: owner.name || owner.username, via: 'personal' };
  }
  // كود مُصدر من الشركة (مرة واحدة، مربوط بنوع التسجيل والرقم)
  const CD = require('./codes');
  let r;
  try { r = CD.verify({ code: c, phone: o.phone, kind: o.kind, ip: o.ip, HttpErr: o.HttpErr, bad }); }
  catch (e) { RT.hit(_rk, _win); throw e; }   // UJ-RF-7.1: الكود الغلط بيتحسب — ٨ محاولات في الربع ساعة وبعدها وقف
  RT.clear(_rk);
  CD.consume(r.id, { phone: o.phone });
  let ru = null;
  if (r.agent) { const a = D.db.prepare('SELECT user_id FROM agents WHERE code=?').get(r.agent); if (a && a.user_id) ru = a.user_id; }
  if (!ru) { const iu = D.db.prepare('SELECT id FROM users WHERE username=?').get(r.issued_by); if (iu) ru = iu.id; }
  D.db.prepare('UPDATE users SET ref_code=?, referrer_user=? WHERE id=?').run(c, ru || null, +uid);
  log('attach', c, +uid, ru, { via: 'issued', kind: r.kind, issued_by: r.issued_by, agent: r.agent || null });
  return { code: c, referrer_user: ru, referrer_name: null, via: 'issued' };
}

// ---------- شرط المكافأة: رحلة مكتملة ومقفولة ماليًا للمُحال (UJ-RF-4 · UJ-RF-4.1) ----------
// UJ-RF-4: مفيش مكافأة على حساب لسه ما خلّصش أول نقلة — الاستحقاق بيبدأ من النقلة المكتملة.
// UJ-RF-4.1: النقلة لازم تكون «مقفلة مالياً» (الحالة اللي بيحطها حارس الإقفال المالي: تحصيل كامل + تسوية المورد + إثبات تسليم).
function closedOps() {
  try { const K = require('./compute'); const c = K.computeAll(); return (c && c.R && c.R.operations) || []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:208' }); return []; }
}
function closedSnapshot() {
  try { const K = require('./compute'); const c = K.computeAll(); return { ops: (c && c.R && c.R.operations) || [], comp: c }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:211' }); return { ops: [], comp: null }; }
}
// بوابة الدفع (paygate.js) — فحص تاني على نفس النقلة، من غير أي رقم جديد: لو شايفة ناقص، المكافأة تتسجل blocked للمراجعة.
function payGateCheck(opCode, comp) {
  // ٢٢ ديسمبر ٢٠٢٦: كان الفشل (مفيش snapshot أو بوابة وقعت) بيرجّع ok:true — المكافأة تتسجل سليمة
  // من غير فحص. الـcaller بيعمل reason «للمراجعة» وpayblocked++ لما ok=false، فالفشل بقى يدخل
  // نفس المسار اللي التعليق فوق وعده: blocked للمراجعة، مش مدفوعة ومش مرفوضة نهائي.
  if (!comp) return { checked: false, ok: false, why: 'NO_SNAPSHOT' };
  try { const PG = require('./paygate'); const r = PG.check(String(opCode), comp); return { checked: true, ok: !!(r && r.ok !== false), missing: (r && r.missing) || 0, cur: (r && r.cur) || '', why: (r && r.why) || null }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:219' }); return { checked: false, ok: false, why: 'GATE_ERROR', error: String((e && e.message) || e).slice(0, 120) }; }
}
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const tripDate = (o) => String((o && (o.delivery_date || o.end_date || o.start_date)) || '');
// كل رحلات المُحال المقفولة ماليًا، والتي هو فيها العميل تأتي أولًا (حتى لو نفس النقلة فيها مُحال آخر،
// المكافأة الواحدة على النقلة تذهب لمُحيل العميل — العميل هو من يُكافأ من أحضره).
function closedTrips(ops, u) {
  const party = String((u && u.party) || '');
  if (!party) return [];
  const rows = (ops || []).filter((o) => o && o.status === 'مقفلة مالياً' && (o.client === party || o.driver === party || o.supplier === party || o._o1 === party || o._o2 === party));
  rows.sort((a, b) => ((a.client === party ? 0 : 1) - (b.client === party ? 0 : 1)) || tripDate(a).localeCompare(tripDate(b)) || String(a.code).localeCompare(String(b.code)));
  return rows.map((o) => ({ code: o.code, date: tripDate(o), as_client: o.client === party }));
}
function firstTrip(ops, u) { const t = closedTrips(ops, u); return t.length ? t[0].code : null; }

// ---------- تسجيل المكافأة (يُنادى من المؤقّت الدوري، لا من القراءة) ----------
function sweep(opsArg, compArg) {
  ensureRewardCols();
  const C = rcfg();
  const rows = D.db.prepare('SELECT id, username, name, role, party, phone, ref_code, referrer_user FROM users WHERE referrer_user IS NOT NULL AND COALESCE(active,1)=1').all();
  expireSweep();
  if (!rows.length) return { checked: 0, added: 0, value: C.referrer, referee: C.referee, enabled: C.enabled };
  const snap = opsArg ? { ops: opsArg, comp: compArg || null } : closedSnapshot();
  const ops = snap.ops, comp = snap.comp;
  let added = 0, trips = 0, capped = 0, payblocked = 0;
  for (const u of rows) {
    const ts = closedTrips(ops, u);
    if (!ts.length) continue;
    const ref = D.db.prepare('SELECT id, username, name FROM users WHERE id=?').get(u.referrer_user);
    if (!ref || +ref.id === +u.id) continue;
    const isTest = isTestAccount(u) ? 1 : 0;
    for (const t of ts) {
      trips++;
      // UJ-RF-3: ناحيتين — المُحيل والمُحال — كل واحدة بقيمتها، والاتنين على نفس النقلة
      // 2026-12-20 (دمج wp-price-ref): فحص التحايل بيمنع الصرف مش التسجيل — الصف بيتكتب blocked للمراجعة
      const fraud = fraudReason(u, ref);
      const pay = payGateCheck(t.code, comp);   // UJ-RF-4.1: مقفولة ماليًا + بوابة الدفع مش شايفة ناقص
      const status = fraud ? 'blocked' : (pay.ok ? 'eligible' : 'blocked');
      const note = fraud ? ('مرفوض: ' + (FRAUD_TEXT[fraud] || fraud))
        : (pay.ok ? null : ('النقلة مقفولة ماليًا بس بوابة الدفع شايفة ناقص ' + (pay.missing || 0) + ' ' + (pay.cur || '') + ' — للمراجعة'));
      const sides = [['referrer', ref, C.referrer], ['referee', u, C.referee]];
      for (const [side, who, rawValue] of sides) {
        if (!(rawValue > 0)) continue;   // القيمة صفر = الناحية دي مش مفعّلة (الرقم من الإعدادات)
        const cap = capAmount(rawValue, C.cap);
        if (cap.capped) capped++;
        const ins = D.db.prepare("INSERT OR IGNORE INTO rewards(referrer_user,referrer_name,code,referred_user,referred_kind,referred_code,trip,amount,status,note,created_at,is_test,side,beneficiary_user,expires_at,capped) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
          .run(ref.id, ref.name || ref.username, u.ref_code || null, u.id, kindOf(u), u.party || null, t.code, cap.amount, status, note, D.now(), isTest, side, who.id, expiresAt(C.days), cap.capped ? 1 : 0);
        if (ins.changes) {
          added++;
          if (!fraud && !pay.ok) payblocked++;   // UJ-RF-4.1: صف متوقف للمراجعة بسبب بوابة الدفع
          try { D.audit('system', fraud ? 'reward_blocked' : 'reward_eligible', 'rewards', String(ins.lastInsertRowid), { trip: t.code, side, value: cap.amount, capped: cap.capped, expires: expiresAt(C.days), fraud: fraud || null }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'referral.js:audit' }); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:269' });} }
          log(fraud ? 'reward_blocked' : 'reward_eligible', u.ref_code, u.id, ref.id, { trip: t.code, side, value: cap.amount, fraud: fraud || null });
          if (status === 'eligible') notifyReferrer(ref.id, 'مكافأة إحالة مستحقة', 'حساب دخل بكودك خلّص نقلة ' + t.code + ' — المكافأة ' + cap.amount + ' ج.م مستحقة.', 'ref-reward-' + t.code + '-' + side);
        }
      }
    }
  }
  return { checked: rows.length, added, trips, capped, payblocked, value: C.referrer, referee: C.referee, cap: C.cap, days: C.days, enabled: C.enabled };
}

// ---------- UJ-RF-3 · 5 · 6: مكافأة الناحيتين + سقف ومدة + صرف رصيد/خصم ----------
// كل الأرقام من الإعدادات: reward_referral_value (المُحيل) · reward_referee_value (المُحال) ·
// reward_cap_egp (سقف المكافأة الواحدة) · reward_expiry_days (مدة الصلاحية بالأيام) ·
// reward_payout_mode (credit = رصيد دائن على حساب الطرف، أو discount = خصم على أول فاتورة).
// مفيش رقم مكتوب في الكود، والقيمة صفر = الناحية مقفولة.
function rcfg() {
  const S = D.getSettings() || {};
  const num = (k) => { const v = +S[k]; return Number.isFinite(v) && v >= 0 ? r2(v) : 0; };
  return {
    enabled: S.rewards_enabled !== false,
    referrer: num('reward_referral_value'),
    referee: num('reward_referee_value'),
    cap: num('reward_cap_egp'),
    days: Math.round(num('reward_expiry_days')),
    payout: String(S.reward_payout_mode || 'credit') === 'discount' ? 'discount' : 'credit'
  };
}
function capAmount(amount, cap) {
  const a = r2(amount);
  if (!(cap > 0) || a <= cap) return { amount: a, capped: false };
  return { amount: r2(cap), capped: true };
}
function expiresAt(days) {
  if (!(days > 0)) return null;
  const d = new Date(Date.now() + days * 86400000);
  return d.toISOString().slice(0, 10);
}
function ensureRewardCols() {
  const cols = [['side', "TEXT NOT NULL DEFAULT 'referrer'"], ['beneficiary_user', 'INTEGER'], ['expires_at', 'TEXT'], ['redeemed_at', 'TEXT'], ['redeemed_by', 'TEXT'], ['redeemed_ref', 'TEXT'], ['payout_mode', 'TEXT'], ['capped', 'INTEGER NOT NULL DEFAULT 0']];
  const have = new Set(D.db.prepare('PRAGMA table_info(rewards)').all().map((c) => c.name));
  for (const [c, t] of cols) if (!have.has(c)) { try { D.db.exec('ALTER TABLE rewards ADD COLUMN ' + c + ' ' + t); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'referral.js:217' }); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:309' });} } }
  // التفرّد بقى على (النقلة + الناحية) — مكافأة للمُحيل ومكافأة للمُحال على نفس النقلة مسموحتين
  try {
    const idx = D.db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='rewards_trip'").get();
    if (idx && /UNIQUE/.test(String(idx.sql)) && !/side/.test(String(idx.sql))) {
      D.db.exec('DROP INDEX IF EXISTS rewards_trip');
      D.db.exec("CREATE UNIQUE INDEX IF NOT EXISTS rewards_trip_side ON rewards(trip, side) WHERE trip IS NOT NULL");
      log('rewards_index_migrated', null, null, null, { from: 'trip', to: 'trip+side' });
    }
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'referral.js:226' }); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:318' });} }
  try { D.db.exec("CREATE INDEX IF NOT EXISTS rewards_status ON rewards(status)"); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'referral.js:227' }); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:319' });} }
  try { D.db.exec("CREATE INDEX IF NOT EXISTS rewards_benef ON rewards(beneficiary_user)"); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'referral.js:228' }); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:320' });} }
}
function expireSweep() {
  ensureRewardCols();   // 2026-12-21: كانت بتشتغل قبل الترحيل فبترمي وترجع صفر
  const today = new Date().toISOString().slice(0, 10);
  try { return D.db.prepare("UPDATE rewards SET status='expired' WHERE status='eligible' AND expires_at IS NOT NULL AND expires_at<>'' AND expires_at < ?").run(today).changes; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:325' }); return 0; }
}
// صرف المكافأة: رصيد دائن على حساب الطرف (أو خصم على أول فاتورة = نفس القيد لكن بوسم مختلف).
// مفيش صرف كاش ومفيش تغيير حالة نصي من غير قيد: الصرف لازم ينتج صف في client_credits.
function redeem(id, u, opts) {
  ensureRewardCols();
  const o = opts || {};
  const r = D.db.prepare('SELECT * FROM rewards WHERE id=?').get(+id);
  if (!r) throw Object.assign(new Error('المكافأة غير موجودة'), { status: 404 });
  if (r.status === 'redeemed') throw Object.assign(new Error('المكافأة اتصرفت قبل كده (' + (r.redeemed_ref || '') + ')'), { status: 409 });
  if (r.status !== 'eligible') throw Object.assign(new Error('المكافأة مش مستحقة — حالتها: ' + r.status), { status: 409 });
  const today = new Date().toISOString().slice(0, 10);
  if (r.expires_at && String(r.expires_at) < today) {
    D.db.prepare("UPDATE rewards SET status='expired' WHERE id=? AND status='eligible'").run(r.id);
    throw Object.assign(new Error('المكافأة منتهية — انتهت في ' + r.expires_at), { status: 409 });
  }
  const C = rcfg();
  const cap = capAmount(r.amount, C.cap);
  const uid = +r.beneficiary_user || +r.referrer_user;
  const ben = D.db.prepare('SELECT id, username, name, party, role FROM users WHERE id=?').get(uid);
  const party = ben && ben.party ? String(ben.party).toUpperCase() : null;
  if (!party) throw Object.assign(new Error('المكافأة بتتصرف رصيد على حساب طرف — الحساب ده مش مربوط بطرف (' + ((ben && ben.username) || uid) + ')'), { status: 400 });
  const mode = o.mode === 'discount' ? 'discount' : C.payout;
  const ref = 'RW-' + r.id;
  const now = D.now(), who = (u && (u.username || u.name)) || 'system';
  // القيد المالي أولًا في نفس المعاملة: لو القيد فشل، المكافأة تفضل مستحقة (مفيش «مصروفة» بلا فلوس)
  let credit = null;
  D.tx(() => {
    const upd = D.db.prepare("UPDATE rewards SET status='redeemed', redeemed_at=?, redeemed_by=?, redeemed_ref=?, payout_mode=?, amount=?, capped=? WHERE id=? AND status='eligible'").run(now, who, ref, mode, cap.amount, cap.capped ? 1 : 0, r.id);
    if (!upd.changes) throw Object.assign(new Error('المكافأة اتصرفت أو اتغيرت حالتها — أعد التحميل'), { status: 409 });
    try {
      const INV = require('./invoices');
      credit = INV.addCredit({ party, amount: cap.amount, source: 'مكافأة إحالة', ref, user: { username: who }, note: 'مكافأة رقم ' + r.id + ' — ' + (mode === 'discount' ? 'خصم على أول فاتورة' : 'رصيد دائن') });
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:358' }); credit = null; }
    if (!credit) credit = require('./credits')(D).add({ party, amount: cap.amount, ref, bolNo: null });
    if (!credit) throw Object.assign(new Error('مفيش قيد رصيد اتعمل — المكافأة رجعت مستحقة'), { status: 500 });
  });
  try { D.audit(who, 'reward_redeem', 'rewards', String(r.id), { amount: cap.amount, party, mode, ref, capped: cap.capped }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'referral.js:269' }); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:362' });} }
  return { ok: true, id: r.id, status: 'redeemed', amount: cap.amount, capped: cap.capped, party, mode, ref, credit: credit || null };
}
function rewardsSummary() {
  ensureRewardCols();
  const C = rcfg();
  const rows = D.db.prepare('SELECT status, COALESCE(SUM(amount),0) s, COUNT(*) n FROM rewards GROUP BY status').all();
  const by = {}; for (const x of rows) by[x.status] = { amount: r2(x.s), count: +x.n };
  return { settings: C, by_status: by, total_eligible: (by.eligible || {}).amount || 0, total_redeemed: (by.redeemed || {}).amount || 0, total_paid_cash: (by.paid || {}).amount || 0, total_expired: (by.expired || {}).amount || 0 };
}

// ---------- UJ-RF-1.1: شاشة العميل — كوده ولينك المشاركة واللي جابهم (أسماء وأرقام مقنّعة) ومكافآته ----------
const maskName = (n) => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length ? p.slice(0, 2).join(' ') : 'حساب'; };
const maskPhone = (p) => { const s = String(p || '').replace(/\s+/g, ''); return s.length >= 6 ? s.slice(0, 4) + '****' + s.slice(-2) : ''; };
function shareLink(code, origin) {
  // UJ-RF-1: لينك المشاركة بيفتح تسجيل الموقع بالكود جاهز (?ref=) — الكود يتقرا في public/app.js ويروح مع طلب التسجيل.
  const base = String(origin || '').replace(/\/+$/, '') || 'https://test.diziel.app';
  return base + '/?ref=' + encodeURIComponent(String(code || '')) + '#signup';
}
function myView(uid, origin) {
  const u = D.db.prepare('SELECT id, username, name, role, party, phone, my_code FROM users WHERE id=?').get(+uid);
  if (!u) return null;
  const code = u.my_code || myCode(u.id);
  const kids = D.db.prepare('SELECT id, username, name, role, party, phone, created_at, active FROM users WHERE referrer_user=? ORDER BY id').all(u.id);
  const ops = closedOps();
  const accounts = kids.map((k) => {
    const ts = closedTrips(ops, k);
    const m = D.db.prepare("SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN status IN ('eligible','paid') THEN amount ELSE 0 END),0) s FROM rewards WHERE referred_user=?").get(k.id);
    return {
      name: maskName(k.name || k.username), phone: maskPhone(k.phone || k.username), joined: k.created_at || null,
      active: !!k.party, closed_trips: ts.length,
      last_trip: ts.length ? (ts[ts.length - 1].date || ts[ts.length - 1].code) : null,
      reward_count: m.n, reward_total: r2(m.s), test: isTestAccount(k),
    };
  });
  const money = D.db.prepare("SELECT COALESCE(SUM(CASE WHEN status='eligible' THEN amount ELSE 0 END),0) e, COALESCE(SUM(CASE WHEN status='paid' THEN amount ELSE 0 END),0) p, COUNT(*) n FROM rewards WHERE referrer_user=?").get(u.id);
  const S0 = D.getSettings() || {};
  const value = r2(+S0.reward_referral_value || 0);
  return {
    code, share_link: shareLink(code, origin),
    brought: accounts.length, active: accounts.filter((a) => a.active).length,
    closed_trips: accounts.reduce((a, x) => a + x.closed_trips, 0),
    rewards: { value, eligible: r2(money.e), paid: r2(money.p), count: money.n },
    accounts,
    rule: 'بتاخد ' + value + ' ج.م على كل رحلة مقفولة للعميل الذي أحضرته — لا أول رحلة فقط. ومكافأة واحدة على النقلة مهما كان عدد من أحضروه.',
  };
}

// ---------- بند UJ-RF-9: تقرير إحالات لكل قناة ----------
// القناة = المصدر المسجّل في signups (src_channel / utm.source / heard_from)، وطريقة وصول الكود
// (personal = كود شخصي من لينك المشاركة · issued = كود مصدر من الشركة/الوكيل) من referral_log.
const chanKey = (v) => { const s = String(v == null ? '' : v).trim(); return s ? s.slice(0, 40) : null; };
function channelOf(u) {
  const s = signupOf(u.id);
  let utm = null; try { utm = s && s.utm ? (typeof s.utm === 'string' ? JSON.parse(s.utm) : s.utm) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:416' }); utm = null; }
  const raw = (s && (s.src_channel || (utm && (utm.source || utm.medium)) || s.heard_from)) || null;
  let via = null;
  try { const l = D.db.prepare("SELECT detail FROM referral_log WHERE user_id=? AND action='attach' ORDER BY id DESC LIMIT 1").get(+u.id); if (l && l.detail) { try { via = (JSON.parse(l.detail) || {}).via || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:419' }); via = null; } } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:419' }); via = null; }
  return { channel: chanKey(raw) || 'غير مسجّل', via: via || 'غير مسجّل', utm_source: chanKey(utm && utm.source), kind: kindOf(u) };
}
function byChannel() {
  let rows = [];
  try { rows = D.db.prepare('SELECT id, username, name, role, party, phone, ref_code, referrer_user, created_at FROM users WHERE referrer_user IS NOT NULL ORDER BY id').all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:424' }); rows = []; }
  const ops = closedOps();
  const map = new Map();
  for (const u of rows) {
    const c = channelOf(u);
    const key = c.channel + '|' + c.via;
    if (!map.has(key)) map.set(key, { channel: c.channel, via: c.via, accounts: 0, test: 0, active: 0, trips: 0, reward_count: 0, reward_value: 0, blocked: 0 });
    const g = map.get(key);
    const test = isTestAccount(u);
    g.accounts++; if (test) g.test++;
    if (u.party && !test) g.active++;
    g.trips += closedTrips(ops, u).length;
    try {
      const m = D.db.prepare("SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN status IN ('eligible','paid') THEN amount ELSE 0 END),0) s, COALESCE(SUM(CASE WHEN status='blocked' THEN 1 ELSE 0 END),0) b FROM rewards WHERE referred_user=?").get(u.id);
      g.reward_count += m.n || 0; g.reward_value += +(m.s || 0); g.blocked += +(m.b || 0);
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:439' }); }
  }
  const rowsOut = [...map.values()].map((g) => Object.assign(g, { reward_value: r2(g.reward_value) })).sort((a, b) => b.accounts - a.accounts);
  return { rows: rowsOut, totals: rowsOut.reduce((a, x) => ({ accounts: a.accounts + x.accounts, test: a.test + x.test, active: a.active + x.active, trips: a.trips + x.trips, reward_count: a.reward_count + x.reward_count, reward_value: r2(a.reward_value + x.reward_value), blocked: a.blocked + x.blocked }), { accounts: 0, test: 0, active: 0, trips: 0, reward_count: 0, reward_value: 0, blocked: 0 }),
    note: 'القناة من signups.src_channel / utm.source / heard_from، وطريقة وصول الكود من referral_log (personal/issued). «غير مسجّل» = الحساب قديم قبل تسجيل القناة.' };
}

// ---------- تقرير المستقطبين ----------
function report() {
  const ops = closedOps();
  const refs = D.db.prepare(`SELECT u.id, u.name, u.username, u.my_code, u.role FROM users u
      WHERE u.id IN (SELECT referrer_user FROM users WHERE referrer_user IS NOT NULL)`).all();
  const out = refs.map((r) => {
    const kids = D.db.prepare('SELECT id, username, name, role, party, phone, ref_code, created_at, active FROM users WHERE referrer_user=? ORDER BY id').all(r.id);
    let active = 0, tripped = 0, realBrought = 0, testBrought = 0;
    const accounts = kids.map((k) => {
      const trips = closedTrips(ops, k);
      const trip = trips.length ? trips[0].code : null;
      const test = isTestAccount(k);
      if (test) testBrought++; else realBrought++;
      if (k.party && !test) active++;
      if (trip && !test) tripped++;
      const rw = D.db.prepare("SELECT COUNT(*) n, COALESCE(SUM(CASE WHEN status IN ('eligible','paid') THEN amount ELSE 0 END),0) s, COALESCE(SUM(CASE WHEN status='paid' THEN amount ELSE 0 END),0) p, MIN(is_test) t FROM rewards WHERE referred_user=?").get(k.id);
      return { account: k.username, name: k.name || '', kind: kindOf(k), party: k.party || null, joined: k.created_at, test, active: !!k.party, closed_trips: trips.length, first_trip: trip, rewards: { count: rw.n || 0, amount: r2(rw.s || 0), paid: r2(rw.p || 0), test: !!(rw.t) } };
    });
    const money = D.db.prepare("SELECT COALESCE(SUM(CASE WHEN status='eligible' THEN amount ELSE 0 END),0) e, COALESCE(SUM(CASE WHEN status='paid' THEN amount ELSE 0 END),0) p FROM rewards WHERE referrer_user=?").get(r.id);
    return { referrer: r.name || r.username, username: r.username, code: r.my_code || myCode(r.id), brought: realBrought, brought_test: testBrought, active, first_trip: tripped, trips: accounts.reduce((a, x) => a + x.closed_trips, 0), eligible_value: money.e, paid_value: money.p, accounts };
  }).sort((a, b) => (b.brought + b.brought_test) - (a.brought + a.brought_test));
  const totals = out.reduce((a, x) => ({ referrers: a.referrers + 1, brought: a.brought + x.brought, brought_test: a.brought_test + x.brought_test, active: a.active + x.active, first_trip: a.first_trip + x.first_trip, trips: a.trips + x.trips, eligible_value: Math.round((a.eligible_value + x.eligible_value) * 100) / 100, paid_value: Math.round((a.paid_value + x.paid_value) * 100) / 100 }), { referrers: 0, brought: 0, brought_test: 0, active: 0, first_trip: 0, trips: 0, eligible_value: 0, paid_value: 0 });
  return { referrers: out, totals, channels: byChannel(), fraud: fraudScan(), rule: 'المكافأة تُسجَّل على كل رحلة مقفولة للمُحال (لا أول رحلة فقط)، ومكافأة واحدة على النقلة. القيمة من إعدادات النظام (settings.reward_referral_value).', removal: removalItem() };
}

// ---------- بند الإزالة (بتاريخ، في سجل القرارات) ----------
function removalItem() {
  const title = 'نظام الإحالة مؤقت: شغال دلوقتي، وبيتشال بعد أول عميل حقيقي';
  const details = 'قرار محمد 2026-12-11: كود الإحالة شغال، والبيانات بتتحفظ على الحساب نفسه. أول عميل حقيقي يبدأ = يتشال النظام: الأكواد تتقفل، وصفوف الإحالة والمكافآت تتمسح من الحسابات (مش تتخفي). لحد ما يحصل ده: الداتا بتفضل، والمكافآت بتتسجل مستحقة ومش بتتصرف غير بقرار.';
  try {
    const cur = D.db.prepare('SELECT code, decided_on, status FROM sys_decisions WHERE code=?').get(DEC_CODE);
    if (!cur) {
      D.db.prepare('INSERT INTO sys_decisions(decided_on,msg_no,source,title,details,area,status,code,decider,lifecycle,entry_type,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)')
        .run('2026-12-11', DEC_MSG, 'تيليجرام', title, details, 'الإحالة', 'ساري', DEC_CODE, 'محمد', 'مفتوح', 'قرار', 'instinct', D.now());
      try { D.audit('system', 'referral_removal_item', 'sys_decisions', DEC_CODE, { msg_no: DEC_MSG }); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'referral.js:350' }); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:480' });} }
    }
    return { code: DEC_CODE, decided_on: '2026-12-11', msg_no: DEC_MSG, title, status: 'ساري', lifecycle: 'مفتوح', removed_after: 'أول عميل حقيقي' };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:483' }); return { code: DEC_CODE, decided_on: '2026-12-11', msg_no: DEC_MSG, title, error: e.message }; }
}

// ---------- المؤقّت: التنظيف يحدث هنا لا وقت القراءة ----------
let timer = null, first = null;
function start() {
  if (timer) return;
  const run = () => { try { sweep(); } catch (e) { try { console.error('referral sweep:', e.message); } catch (x) { require('./procsafe').note('swallowed_read', e, { where: 'referral.js:490' }); } } };
  first = setTimeout(run, 30000); if (first.unref) first.unref();
  timer = setInterval(run, SWEEP_EVERY_MS); if (timer.unref) timer.unref();
}

ensure();
start();

module.exports = { payGateCheck, ensure, myCode, attach, sweep, redeem, rewardsSummary, rcfg, capAmount, expiresAt, ensureRewardCols, expireSweep, report, removalItem, firstTrip, closedTrips, closedOps, closedSnapshot, payGateCheck, myView, shareLink, kindOf, isTestAccount, GENERIC, DEC_CODE, DEC_MSG, backfill, start, fraudScan, fraudReason, byChannel, channelOf, notifyReferrer, FRAUD_TEXT };
