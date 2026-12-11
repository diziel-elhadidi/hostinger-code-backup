'use strict';
// الإحالة — كل حساب عنده كود خاص بيه، والكود اللي جاب الحساب بيتحفظ على الحساب نفسه (users.ref_code + users.referrer_user)،
// مش في سجل منفصل ممكن يضيع. المكافأة بتتسجل على **كل رحلة مقفولة** للمُحال — مش أول رحلة بس (قرار محمد 2026-12-11، رسالة 94308912)،
// ومكافأة واحدة على النقلة مهما كان عدد المُحيلين (التفرّد على رقم النقلة). القيمة من الإعدادات مش من الشات.
// قرار محمد 2026-12-11 (94196502): النظام شغال دلوقتي، وبيتشال بعد أول عميل حقيقي. البند مسجّل بكود DEC-REF-TEMP في سجل القرارات.
const crypto = require('node:crypto');
const D = require('./db');

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // من غير أحرف متشابهة
const PREFIX = { client: 'CLI', driver: 'DRV', supplier: 'SUP', agent: 'AGT' };
const GENERIC = 'الكود غير صحيح. اتأكد منه مع اللي جابه، أو سيبه فاضي.';
const DEC_CODE = 'DEC-REF-TEMP';
const DEC_MSG = '94196502';
const SWEEP_EVERY_MS = 30 * 60 * 1000;

const norm = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const rand = () => { const b = crypto.randomBytes(6); let o = ''; for (let i = 0; i < 6; i++) o += ALPHABET[b[i] % 32]; return o; };
const has = (tb, c) => { try { return D.db.prepare(`PRAGMA table_info(${tb})`).all().some((x) => x.name === c); } catch (e) { return false; } };
// حساب تيست؟ (أرقام التجربة 0100000xxx، أو طرف/سواق متعلّم، أو تسجيل is_test) — عشان التقرير ما يخلطش أرقام تجربة بأرقام حقيقية
const isTestPhone = (v) => /^0100000/.test(String(v || ''));
function isTestAccount(u) {
  try {
    if (!u) return false;
    if (isTestPhone(u.phone) || isTestPhone(u.username)) return true;
    if (u.party && typeof D.isTestRow === 'function' && (D.isTestRow('parties', u.party) || D.isTestRow('drivers', u.party))) return true;
    // TEST-FILTER: بيقرا is_test بقصد — ده اللي بيحدد إن الحساب تجريبي، مش فلتر على قايمة
    const s = D.db.prepare('SELECT is_test FROM signups WHERE user_id=? ORDER BY id DESC LIMIT 1').get(u.id);
    if (s && s.is_test) return true;
  } catch (e) { }
  return false;
}
const log = (action, code, userId, referrerUser, detail) => { try { D.db.prepare('INSERT INTO referral_log(at,action,code,user_id,referrer_user,detail) VALUES(?,?,?,?,?,?)').run(D.now(), action, code || null, userId || null, referrerUser || null, detail ? JSON.stringify(detail) : null); } catch (e) { } };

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
// 2026-12-11: القاعدة اتغيّرت من «أول رحلة» لـ«كل رحلة مقفولة»، فالتفرّد بقى على النقلة (trip) مش على الحساب.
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
  // TEST-FILTER: قراءة صف طرف واحد بالكود لتصنيف نوعه — مش قايمة ولا عدّاد
  if (role === 'agent') return 'agent';
  if (u && u.party) { try { const p = D.db.prepare('SELECT type FROM parties WHERE code=?').get(String(u.party)); if (p && String(p.type) === 'مورد') return 'supplier'; } catch (e) { } }
  return 'client';
}

// ---------- كود الحساب نفسه ----------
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
  } catch (e) { return 0; }
}

// ---------- ربط الكود بالحساب وقت التسجيل ----------
// بيرمي خطأ 400 لو الكود مش موجود أو مش من نوع التسجيل ده — والحساب ما بيتعملش لأن النداء جوه نفس المعاملة.
function attach(uid, o) {
  const bad = (o && o.bad) || ((m) => { const e = new Error(m); e.status = 400; return e; });
  const raw = String((o && o.code) || '').trim();
  if (!raw) return null;
  const c = norm(raw);
  if (c.length < 4) throw bad(GENERIC);
  const owner = D.db.prepare('SELECT id, username, name FROM users WHERE my_code=?').get(c);
  if (owner) {
    if (+owner.id === +uid) throw bad('مش ممكن تحيل نفسك.');
    D.db.prepare('UPDATE users SET ref_code=?, referrer_user=? WHERE id=?').run(c, owner.id, +uid);
    log('attach', c, +uid, owner.id, { via: 'personal' });
    return { code: c, referrer_user: owner.id, referrer_name: owner.name || owner.username, via: 'personal' };
  }
  // كود مُصدر من الشركة (مرة واحدة، مربوط بنوع التسجيل والرقم)
  const CD = require('./codes');
  const r = CD.verify({ code: c, phone: o.phone, kind: o.kind, ip: o.ip, HttpErr: o.HttpErr, bad });
  CD.consume(r.id, { phone: o.phone });
  let ru = null;
  if (r.agent) { const a = D.db.prepare('SELECT user_id FROM agents WHERE code=?').get(r.agent); if (a && a.user_id) ru = a.user_id; }
  if (!ru) { const iu = D.db.prepare('SELECT id FROM users WHERE username=?').get(r.issued_by); if (iu) ru = iu.id; }
  D.db.prepare('UPDATE users SET ref_code=?, referrer_user=? WHERE id=?').run(c, ru || null, +uid);
  log('attach', c, +uid, ru, { via: 'issued', kind: r.kind, issued_by: r.issued_by, agent: r.agent || null });
  return { code: c, referrer_user: ru, referrer_name: null, via: 'issued' };
}

// ---------- شرط المكافأة: كل رحلة مقفولة للمُحال ----------
function closedOps() {
  try { const K = require('./compute'); const c = K.computeAll(); return (c && c.R && c.R.operations) || []; } catch (e) { return []; }
}
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const tripDate = (o) => String((o && (o.delivery_date || o.end_date || o.start_date)) || '');
// كل رحلات المُحال المقفولة مالياً، واللي هو فيها العميل بتيجي الأول (عشان لو نفس النقلة فيها مُحال تاني،
// المكافأة الواحدة على النقلة تروح لمُحيل العميل — العميل هو اللي بيتكافأ اللي جابه).
function closedTrips(ops, u) {
  const party = String((u && u.party) || '');
  if (!party) return [];
  const rows = (ops || []).filter((o) => o && o.status === 'مقفلة مالياً' && (o.client === party || o.driver === party || o.supplier === party || o._o1 === party || o._o2 === party));
  rows.sort((a, b) => ((a.client === party ? 0 : 1) - (b.client === party ? 0 : 1)) || tripDate(a).localeCompare(tripDate(b)) || String(a.code).localeCompare(String(b.code)));
  return rows.map((o) => ({ code: o.code, date: tripDate(o), as_client: o.client === party }));
}
function firstTrip(ops, u) { const t = closedTrips(ops, u); return t.length ? t[0].code : null; }

// ---------- تسجيل المكافأة (بيتنادى من المؤقّت الدوري، مش من القراءة) ----------
function sweep() {
  const S0 = D.getSettings() || {};
  const v = +S0.reward_referral_value;
  const value = Number.isFinite(v) && v >= 0 ? r2(v) : 0;
  const rows = D.db.prepare('SELECT id, username, name, role, party, phone, ref_code, referrer_user FROM users WHERE referrer_user IS NOT NULL AND COALESCE(active,1)=1').all();
  if (!rows.length) return { checked: 0, added: 0, value, enabled: S0.rewards_enabled !== false };
  const ops = closedOps();
  let added = 0, trips = 0;
  for (const u of rows) {
    const ts = closedTrips(ops, u);
    if (!ts.length) continue;
    const ref = D.db.prepare('SELECT id, username, name FROM users WHERE id=?').get(u.referrer_user);
    if (!ref || +ref.id === +u.id) continue;
    const isTest = isTestAccount(u) ? 1 : 0;
    for (const t of ts) {
      trips++;
      if (!(value > 0)) continue;   // القيمة صفر = مفيش تسجيل (الرقم من الإعدادات، والإدارة بتحطه)
      const ins = D.db.prepare("INSERT OR IGNORE INTO rewards(referrer_user,referrer_name,code,referred_user,referred_kind,referred_code,trip,amount,status,created_at,is_test) VALUES(?,?,?,?,?,?,?,?,'eligible',?,?)")
        .run(ref.id, ref.name || ref.username, u.ref_code || null, u.id, kindOf(u), u.party || null, t.code, value, D.now(), isTest);
      if (ins.changes) {
        added++;
        try { D.audit('system', 'reward_eligible', 'rewards', String(ins.lastInsertRowid), { trip: t.code, referrer: ref.username, value }); } catch (e) { }
        log('reward_eligible', u.ref_code, u.id, ref.id, { trip: t.code, value, as_client: t.as_client });
      }
    }
  }
  return { checked: rows.length, added, trips, value, enabled: S0.rewards_enabled !== false };
}

// ---------- شاشة العميل: كودي ولينك المشاركة واللي جبتهم ونشاطهم ومكافآتي ----------
const maskName = (n) => { const p = String(n || '').trim().split(/\s+/).filter(Boolean); return p.length ? p.slice(0, 2).join(' ') : 'حساب'; };
const maskPhone = (p) => { const s = String(p || '').replace(/\s+/g, ''); return s.length >= 6 ? s.slice(0, 4) + '****' + s.slice(-2) : ''; };
function shareLink(code, origin) {
  const base = String(origin || '').replace(/\/+$/, '') || 'https://test.diziel.app';
  return base + '/app/client/?ref=' + encodeURIComponent(String(code || ''));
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
    rule: 'بتاخد ' + value + ' ج.م على كل رحلة مقفولة للعميل اللي جبته — مش أول رحلة بس. ومكافأة واحدة على النقلة مهما كان عدد اللي جابوه.',
  };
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
  return { referrers: out, totals, rule: 'المكافأة بتتسجل على كل رحلة مقفولة للمُحال (مش أول رحلة بس)، ومكافأة واحدة على النقلة. القيمة من إعدادات النظام (settings.reward_referral_value).', removal: removalItem() };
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
      try { D.audit('system', 'referral_removal_item', 'sys_decisions', DEC_CODE, { msg_no: DEC_MSG }); } catch (e) { }
    }
    return { code: DEC_CODE, decided_on: '2026-12-11', msg_no: DEC_MSG, title, status: 'ساري', lifecycle: 'مفتوح', removed_after: 'أول عميل حقيقي' };
  } catch (e) { return { code: DEC_CODE, decided_on: '2026-12-11', msg_no: DEC_MSG, title, error: e.message }; }
}

// ---------- المؤقّت: التنظيف بيحصل هنا مش وقت القراءة ----------
let timer = null, first = null;
function start() {
  if (timer) return;
  const run = () => { try { sweep(); } catch (e) { try { console.error('referral sweep:', e.message); } catch (x) { } } };
  first = setTimeout(run, 30000); if (first.unref) first.unref();
  timer = setInterval(run, SWEEP_EVERY_MS); if (timer.unref) timer.unref();
}

ensure();
start();

module.exports = { ensure, myCode, attach, sweep, report, removalItem, firstTrip, closedTrips, myView, shareLink, kindOf, isTestAccount, GENERIC, DEC_CODE, DEC_MSG, backfill, start };
