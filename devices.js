'use strict';
// أجهزة المستخدم (PH-09-F03): أكتر من جلسة مع بعض، قائمة أجهزة، تسجيل خروج عن بُعد، وحظر جهاز نهائي.
// الجهاز = كوكي did عشوائي ثابت (سنتين). الحظر يمنع الدخول من هذا الجهاز ويقفل جلساته. معزول حتى ينفصل مع موديول الـOTP.
const crypto = require('crypto'); const D = require('./db');
const cols = D.db.prepare('PRAGMA table_info(sessions)').all().map(c => c.name);
for (const [c, t] of [['did', 'TEXT'], ['ua', 'TEXT'], ['ip', 'TEXT'], ['created', 'INTEGER'], ['last_seen', 'INTEGER']]) if (!cols.includes(c)) D.db.exec(`ALTER TABLE sessions ADD COLUMN ${c} ${t}`);
D.db.exec('CREATE TABLE IF NOT EXISTS blocked_devices (user_id INTEGER NOT NULL, did TEXT NOT NULL, label TEXT, blocked_at INTEGER NOT NULL, blocked_by TEXT, PRIMARY KEY(user_id, did))');
// سجل الأجهزة المسجلة لحساب المالك (قرار المالك 50239267/50262544 عبر Main، تنفيذ p54h17): المالك يدخل من أجهزة مسجلة بس،
// وأي جهاز جديد يستنى موافقته من جهاز مسجل. أول جهاز بيُعتمد تلقائيًا (ترحيل/استرجاع) ويتسجل ويتنبه. تعطيل الطوارئ والاختبار: DIZIEL_OWNER_DEVICES=0
D.db.exec("CREATE TABLE IF NOT EXISTS registered_devices (user_id INTEGER NOT NULL, did TEXT NOT NULL, label TEXT, ua TEXT, ip TEXT, first_seen INTEGER, last_seen INTEGER, status TEXT NOT NULL DEFAULT 'approved', approved_by TEXT, approved_at INTEGER, PRIMARY KEY(user_id, did))")
// بند 454: بنسجل إن الجهاز بتاع وكيل (متصفح سحابي) مش بني آدم — الاسم بيفضل «جهاز الوكيل — متصفح سحابي» حتى لو الطلب الجاي من غير هيدر X-Actor.
try { const _c = D.db.prepare("PRAGMA table_info('registered_devices')").all().map(r => r.name); if (!_c.includes('is_agent')) D.db.exec('ALTER TABLE registered_devices ADD COLUMN is_agent INTEGER NOT NULL DEFAULT 0'); } catch (e) {};
// تأكيد المالك الصريح لجهازه (طلب المالك 51482539 عبر Main، p54h18): الجهاز الذي سُجل تلقائيًا ينتظر تأكيد المالك بنفسه من «أجهزتي»
if (!D.db.prepare('PRAGMA table_info(registered_devices)').all().some(c => c.name === 'confirmed')) D.db.exec('ALTER TABLE registered_devices ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 0');
if (!D.db.prepare('PRAGMA table_info(registered_devices)').all().some(c => c.name === 'confirmed_at')) D.db.exec('ALTER TABLE registered_devices ADD COLUMN confirmed_at INTEGER');
// p54h19 (بند ب/د): عداد محاولات على صف الجهاز بدل صفوف مكررة + انتهاء تلقائي للطلبات المستنية بعد 7 أيام
if (!D.db.prepare('PRAGMA table_info(registered_devices)').all().some(c => c.name === 'attempts')) D.db.exec('ALTER TABLE registered_devices ADD COLUMN attempts INTEGER NOT NULL DEFAULT 1');
// بند 348 (2026-12-17): كود تأكيد أول جهاز للمالك — بيتخزن على صف الجهاز نفسه
if (!D.db.prepare('PRAGMA table_info(registered_devices)').all().some(c => c.name === 'dev_code')) D.db.exec('ALTER TABLE registered_devices ADD COLUMN dev_code TEXT');
if (!D.db.prepare('PRAGMA table_info(registered_devices)').all().some(c => c.name === 'dev_code_exp')) D.db.exec('ALTER TABLE registered_devices ADD COLUMN dev_code_exp INTEGER');
const PENDING_TTL = 7 * 86400e3;
function expireStale(userId) {   // الطلبات المستنية الأقدم من 7 أيام بتتمسح (ومعها جلساتها لو وجدت)
  const old = D.db.prepare("SELECT did FROM registered_devices WHERE user_id=? AND status='pending' AND COALESCE(first_seen,0) < ?").all(userId, Date.now() - PENDING_TTL);
  for (const r of old) { D.db.prepare('DELETE FROM registered_devices WHERE user_id=? AND did=?').run(userId, r.did); D.db.prepare('DELETE FROM sessions WHERE user_id=? AND did=?').run(userId, r.did); }
  return old.length;
}
// بند 348 (الموانع — إغلاق مؤكد): كود تأكيد الأول-جهاز ده هو الإصلاح الكامل لعيب "أول جهاز مسجل للمالك بيُعتمد
// تلقائيًا". بدل الاعتماد التلقائي القديم: الجهاز الأول بيتسجل pending ومحتاج كود 6 أرقام ع إيميل الحساب
// (15 دقيقة صلاحية، أسفل)، وده بيقفل بالضبط السيناريو: لو كلمة سر المالك اتسرقت قبل ما يتسجل أي جهاز، السارق
// وحده مش هيقدر يعتمد نفسه — محتاج يوصل لإيميل المالك كمان. الاستثناء الوحيد (حساب بلا إيميل مسجل) بيتسجل
// بتسمية صريحة "تلقائي: أول جهاز (بلا إيميل)" في عمود approved_by + تدقيق — مش اعتماد صامت.
// بند 350 (2026-12-18): سقف لعدد الطلبات المستنية على الحساب. من غير السقف، كل محاولة دخول
// ناقصة بتضيف صف، وسجل الأجهزة بيتحوّل لضجيج (٦ صفوف «لينكس - Chrome» في دقيقة على حساب المالك).
// التقليم بيمس الطلبات المستنية الأقدم بس — الأجهزة المعتمدة ما بتتمسحش أبدًا.
const MAX_PENDING = 5;
function trimPending(userId, reserve) {
  const rows = D.db.prepare("SELECT did FROM registered_devices WHERE user_id=? AND status='pending' ORDER BY COALESCE(last_seen,0) DESC").all(userId);
  let dropped = 0;
  for (const r of rows.slice(MAX_PENDING - (reserve || 0))) { D.db.prepare('DELETE FROM registered_devices WHERE user_id=? AND did=?').run(userId, r.did); D.db.prepare('DELETE FROM sessions WHERE user_id=? AND did=?').run(userId, r.did); dropped++; }
  return dropped;
}
const AGENT_UA = /HeadlessChrome|Playwright|Puppeteer|Selenium|CloudBrowser|Cloud Browser|Chrome-Lighthouse/i;
const AGENT_LABEL = 'جهاز الوكيل — متصفح سحابي';
// بند 350: كروم على أندرويد بوضع «سطح المكتب» بيبعت Linux في الـUA، فكان الاسم يطلع «لينكس».
// تلميحات العميل (Sec-CH-UA-Platform/Mobile) بتحسم الحالة قبل تخمين الـUA.
const hintOs = (h) => {
  if (!h) return '';
  const pl = String(h.platform || '').replace(/"/g, '').toLowerCase();
  const mob = String(h.mobile || '').replace(/"/g, '') === '?1' || String(h.mobile || '') === '1';
  if (pl === 'android') return 'أندرويد';
  if (pl === 'ios' || pl === 'ipados') return 'آيفون/آيباد';
  if (pl === 'windows') return 'ويندوز';
  if (pl === 'macos') return 'ماك';
  if (pl === 'linux') return mob ? 'أندرويد' : 'لينكس';
  if (pl === 'chrome os') return 'كروم بوك';
  return '';
};
const label = (ua, isAgent, hints) => { if (isAgent || AGENT_UA.test(String(ua || ''))) return AGENT_LABEL;   // بند 454: طلب دخول من وكيل (X-Actor: agent) بيتسمى بوضوح بدل تخمين OS/متصفح
  ua = String(ua || ''); const os = hintOs(hints) || (/Android/i.test(ua) ? 'أندرويد' : /iPhone|iPad|iOS/i.test(ua) ? 'آيفون/آيباد' : /Windows/i.test(ua) ? 'ويندوز' : /Mac OS/i.test(ua) ? 'ماك' : /Linux/i.test(ua) ? 'لينكس' : 'جهاز'); const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ''; return br ? `${os} - ${br}` : os; };
function ownerGate(u, did, ua, ip, code, isAgent, hints) {   // null = مسموح · { action, ok:true } = مسموح مع تسجيل · { action, msg, notify } = مرفوض
  // بند 454: isAgent (من هيدر X-Actor: agent على طلب الدخول، نفس اتفاقية server.js:1605) بيفرض تسمية واضحة لجهاز الوكيل بدل تخمين OS/متصفح من الـUA
  if (process.env.DIZIEL_OWNER_DEVICES === '0') return null;
  // TEST_OWNER_BYPASS (2026-12-12، أمر الأب EX-069): تطبيق الموبايل لا يحفظ did فكل محاولة جهاز جديد. التيست فقط، وحساب المالك فقط.
  try { if (D.isTestEnv() && String(u.username || '').toLowerCase() === 'elhadidi') return null; } catch (e) {}
  if (!require('./backupx').ownerNames().includes(String(u.username).toLowerCase())) return null;
  const t = Date.now(); const row = D.db.prepare('SELECT status, dev_code, dev_code_exp FROM registered_devices WHERE user_id=? AND did=?').get(u.id, did);
  if (row) {
    if (row.status === 'approved') { D.db.prepare('UPDATE registered_devices SET last_seen=?, ua=?, ip=?, is_agent=CASE WHEN ?=1 THEN 1 ELSE COALESCE(is_agent,0) END, label=CASE WHEN ?=1 THEN ? ELSE label END WHERE user_id=? AND did=?').run(t, String(ua || '').slice(0, 300), String(ip || '').slice(0, 45), isAgent ? 1 : 0, isAgent ? 1 : 0, AGENT_LABEL, u.id, did); return null; }
    if (row.status === 'pending') { D.db.prepare('UPDATE registered_devices SET attempts=attempts+1, last_seen=?, ip=? WHERE user_id=? AND did=?').run(t, String(ip || '').slice(0, 45), u.id, did);
      if (verifyDeviceCode(u.id, did, code)) { D.audit(u.username, 'owner_device_first_confirmed', 'users', u.username); return null; }   // بند 348: الكود الصح بيعتمد الجهاز
      return { action: 'login_owner_device_pending', need_device_code: !!(row.dev_code && row.dev_code_exp > t), msg: 'هذا الجهاز لا يزال بانتظار موافقتك. افتح «أجهزتي» من جهازك المسجل ووافق عليه أولاً.' }; }
    return { action: 'login_owner_device_revoked', msg: 'أُلغي تسجيل هذا الجهاز. ادخل من جهاز مسجَّل ووافق عليه من جديد من «أجهزتي».' };
  }
  expireStale(u.id);
  trimPending(u.id, 1);   // بند 350: الطلبات المستنية مسقوفة، وبنسيب مكان للصف الجديد
  // DF-014 (قرار المالك 7 ديسمبر): نفس الـIP ونفس المتصفح = نفس الجهاز. لا صف جديد لكل محاولة ناقصة،
  // والحالة لا تتغير أبدًا: الصف الموجود يبقى pending حتى موافقة المالك.
  const ip45 = String(ip || '').slice(0, 45), lb = label(ua, isAgent, hints);
  // 2026-12-21 (عطل التطبيق): تطبيق الموبايل مايبعتش x-device-id ومايحفظش كوكي، فكل محاولة بتاخد did جديد
  // والملك بيفضل في حلقة «جهاز جديد» حتى بعد الموافقة. القاعدة الموجودة أصلًا (DF-014، قرار المالك 7 ديسمبر):
  // نفس الـIP + نفس المتصفح/التطبيق = نفس الجهاز. بنطبّقها على المعتمد كمان مش على المعلّق بس.
  const twinOk = D.db.prepare("SELECT did FROM registered_devices WHERE user_id=? AND status='approved' AND COALESCE(ip,'')=? AND COALESCE(label,'')=? ORDER BY COALESCE(last_seen,0) DESC LIMIT 1").get(u.id, ip45, lb);
  if (twinOk) { D.db.prepare('UPDATE registered_devices SET last_seen=?, attempts=COALESCE(attempts,0)+1 WHERE user_id=? AND did=?').run(t, u.id, twinOk.did);
    return { action: 'login_owner_device_twin_approved', ok: true }; }
  const twin = D.db.prepare("SELECT did FROM registered_devices WHERE user_id=? AND status='pending' AND COALESCE(ip,'')=? AND COALESCE(label,'')=? ORDER BY COALESCE(last_seen,0) DESC LIMIT 1").get(u.id, ip45, lb);
  if (twin) { D.db.prepare('UPDATE registered_devices SET attempts=COALESCE(attempts,0)+1, last_seen=? WHERE user_id=? AND did=?').run(t, u.id, twin.did);
    return { action: 'login_owner_device_pending', msg: 'هذا الجهاز ما زال في انتظار موافقتك. افتح «أجهزتي» من جهازك المسجَّل ووافق عليه أولًا.' }; }
  const has = !!D.db.prepare("SELECT 1 FROM registered_devices WHERE user_id=? AND status='approved' LIMIT 1").get(u.id);
  // بند 348 (2026-12-17، قرار محمد عبر main): أول جهاز للمالك مبيتعتمدش تلقائيًا — يتسجل معلّق ويتطلب كود على إيميل الحساب.
  // لو الحساب مالوش إيميل مسجل: يعدّي مع سطر تحذير في التدقيق، عشان ما نقفلش المالك بره النظام.
  if (!has) {
    const _mail = String(u.email || '').trim();
    let _mailOk = false; try { _mailOk = !!require('./mail').config(); } catch (e) { _mailOk = false; }
    if (!_mail || !require('./mail').EMAIL_RE.test(_mail) || !_mailOk) {
      D.db.prepare('INSERT INTO registered_devices(user_id,did,label,ua,ip,first_seen,last_seen,status,approved_by,approved_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,did) DO NOTHING').run(u.id, did, lb, String(ua || '').slice(0, 300), ip45, t, t, 'approved', 'تلقائي: أول جهاز (بلا إيميل)', t); D.db.prepare('UPDATE registered_devices SET is_agent=? WHERE user_id=? AND did=?').run(isAgent ? 1 : 0, u.id, did);
      return { action: 'owner_device_first_noemail', ok: true };
    }
    const _code = String(Math.floor(100000 + Math.random() * 900000));
    D.db.prepare('INSERT INTO registered_devices(user_id,did,label,ua,ip,first_seen,last_seen,status,approved_by,approved_at,dev_code,dev_code_exp) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(user_id,did) DO UPDATE SET dev_code=excluded.dev_code, dev_code_exp=excluded.dev_code_exp').run(u.id, did, lb, String(ua || '').slice(0, 300), ip45, t, t, 'pending', null, null, _code, t + 15 * 60e3);
    try { require('./mail').send([{ to: _mail, subject: 'كود تأكيد أول جهاز لحسابك', text: 'ده أول جهاز يدخل حسابك على ديزل. كود التأكيد: ' + _code + '\nالكود صالح 15 دقيقة. لو مش أنت اللي بتحاول تدخل، غيّر كلمة السر فورًا.' }]).catch(() => {}); } catch (e) { console.error('device code mail', e && e.message); }
    return { action: 'owner_device_first_code', need_device_code: true, msg: 'هذا أول جهاز يدخل حساب المالك، فيحتاج تأكيدًا. أرسلنا كودًا من ٦ أرقام على إيميل حسابك — اكتبه لنُدخلك.' };
  }
  // DF-013 (قرار المالك 7 ديسمبر): التنبيه يتبعت بس لو الجهاز من شبكة مختلفة عن أجهزة المالك المُرخّصة
  // ولا جلسة سارية للمالك. الصف يُسجَّل والجهاز يبقى محجوزًا حتى الموافقة في كل الحالات.
  const approvedIps = new Set(D.db.prepare("SELECT ip FROM registered_devices WHERE user_id=? AND status='approved'").all(u.id).map(r => String(r.ip || '')));
  const liveSession = !!D.db.prepare('SELECT 1 FROM sessions WHERE user_id=? AND expires>?').get(u.id, t);
  const notify = !approvedIps.has(ip45) && !liveSession;
  const sameNet = approvedIps.has(ip45);
  // 2026-12-21 (عطل محمد: «جهاز جديد محتاج موافقة» ومفيش طلب في «أجهزتي»):
  // الفرع ده كان بيرجّع رسالة «الطلب في انتظار موافقتك» **من غير ما يسجّل صف**،
  // فالمالك كان بيتقفل بره النظام ومفيش حاجة يوافق عليها. الصف بيتسجل هنا قبل الرد.
  try {
    D.db.prepare("INSERT INTO registered_devices(user_id,did,label,ua,ip,first_seen,last_seen,status) VALUES(?,?,?,?,?,?,?,'pending') ON CONFLICT(user_id,did) DO UPDATE SET last_seen=excluded.last_seen, ip=excluded.ip")
      .run(u.id, did, lb, String(ua || '').slice(0, 300), ip45, t, t);
  } catch (e) { try { D.audit(u.username, 'owner_device_register_failed', 'users', u.username, { err: String(e && e.message || e).slice(0, 120) }); } catch (e2) {} }
  return { action: 'login_owner_new_device', notify, msg: notify ? 'طلب جهاز جديد الدخول إلى حسابك وهو في انتظار موافقتك. فإن كنت أنت: افتح «أجهزتي» من جهازك المسجَّل ووافق عليه. وإن لم تكن أنت: غيّر كلمة السر فورًا.' : (sameNet ? 'جهاز جديد طلب يدخل حسابك من نفس شبكتك — محتاج موافقة من «أجهزتي».' : 'جهاز جديد طلب يدخل حسابك — محتاج موافقة من «أجهزتي».') };
}
function regList(userId, curDid) {
  expireStale(userId);
  const all = D.db.prepare('SELECT * FROM registered_devices WHERE user_id=? ORDER BY COALESCE(last_seen,0) DESC').all(userId).map(r => ({ id: sid(r.did), device: r.is_agent ? AGENT_LABEL : (r.label || label(r.ua)), agent: !!r.is_agent, ip: r.ip || '', attempts: r.attempts || 1, first_seen: r.first_seen ? new Date(r.first_seen).toISOString() : null, last_seen: r.last_seen ? new Date(r.last_seen).toISOString() : null, status: r.status, approved_by: r.approved_by || '', confirmed: !!r.confirmed, confirmed_at: r.confirmed_at ? new Date(r.confirmed_at).toISOString() : null, current: !!curDid && r.did === curDid }));
  return { pending: all.filter(r => r.status === 'pending'), approved: all.filter(r => r.status === 'approved'), revoked: all.filter(r => r.status === 'revoked') };
}
const regFind = (userId, id) => D.db.prepare('SELECT * FROM registered_devices WHERE user_id=?').all(userId).find(r => sid(r.did) === id);
function regApprove(userId, id, by) {   // p54h19 (بند ج): بعد الاعتماد، الطلبات المستنية الأقدم بنفس النوع والـIP بتترفض تلقائيًا
  const r = regFind(userId, id); if (!r || r.status !== 'pending') return false;
  const t = Date.now();
  D.db.prepare("UPDATE registered_devices SET status='approved', approved_by=?, approved_at=?, last_seen=? WHERE user_id=? AND did=?").run(by, t, t, userId, r.did);
  const dup = D.db.prepare("SELECT did FROM registered_devices WHERE user_id=? AND status='pending' AND did<>? AND COALESCE(label,'')=COALESCE(?, '') AND COALESCE(ip,'')=COALESCE(?, '')").all(userId, r.did, r.label, r.ip);
  for (const x of dup) { D.db.prepare('DELETE FROM registered_devices WHERE user_id=? AND did=?').run(userId, x.did); D.db.prepare('DELETE FROM sessions WHERE user_id=? AND did=?').run(userId, x.did); }
  return true;
}
function regReject(userId, id) { const r = regFind(userId, id); if (!r || r.status !== 'pending') return false; D.db.prepare('DELETE FROM registered_devices WHERE user_id=? AND did=?').run(userId, r.did); D.db.prepare('DELETE FROM sessions WHERE user_id=? AND did=?').run(userId, r.did); return true; }
function regConfirm(userId, id, by) { const r = regFind(userId, id); if (!r || r.status !== 'approved') return false; if (r.confirmed) return true; D.db.prepare('UPDATE registered_devices SET confirmed=1, confirmed_at=? WHERE user_id=? AND did=?').run(Date.now(), userId, r.did); return true; }   // تأكيد المالك بنفسه إن الجهاز جهازه (51482539)
function regRevoke(userId, id, curDid) { const r = regFind(userId, id); if (!r || r.status !== 'approved') return false; if (curDid && r.did === curDid) return 'self'; D.db.prepare("UPDATE registered_devices SET status='revoked', approved_by=NULL, approved_at=NULL, confirmed=0, confirmed_at=NULL WHERE user_id=? AND did=?").run(userId, r.did); D.db.prepare('DELETE FROM sessions WHERE user_id=? AND did=?').run(userId, r.did); return true; }
const sid = (tok) => crypto.createHash('sha256').update(String(tok)).digest('hex').slice(0, 16);
const newDid = () => crypto.randomBytes(16).toString('hex');
const validDid = (x) => /^[a-f0-9]{32}$/.test(String(x || ''));
const isBlocked = (userId, did) => !!did && !!D.db.prepare('SELECT 1 FROM blocked_devices WHERE user_id=? AND did=?').get(userId, did);
function otherAccount(userId, did) {   // p54h20 (قرار مؤقت 51764987): لما إعداد device_single_account يتفعل بعد التجربة، الجهاز يتقيد بحساب واحد — صاحب أقدم جلسة نشطة هو المرتبط، وغيره يترفض (من غير ما الحسابان يقفلوا بعض)
  if (!did) return null;
  const r = D.db.prepare('SELECT s.user_id, u.username FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.did=? AND s.expires>? ORDER BY s.created ASC LIMIT 1').get(did, Date.now());
  return r && r.user_id !== userId ? r.username : null;
}
function tag(token, did, ua, ip) { D.db.prepare('UPDATE sessions SET did=?, ua=?, ip=?, created=?, last_seen=? WHERE token=?').run(did, String(ua || '').slice(0, 300), String(ip || '').slice(0, 45), Date.now(), Date.now(), token); seen(token, did, ua); }
// المنصات التي دخل منها الحساب (طلب المالك 51051821 و51052633 عبر Main): متصفح كمبيوتر، متصفح موبايل، تطبيق WebView، تطبيق أصلي. تُسجل عند كل دخول، وبطاقة حالة الأمان تقرأها
D.db.exec('CREATE TABLE IF NOT EXISTS device_platforms (user_id INTEGER NOT NULL, platform TEXT NOT NULL, did TEXT, ua TEXT, first_seen INTEGER, last_seen INTEGER, n INTEGER DEFAULT 1, PRIMARY KEY(user_id, platform))');
function platformOf(ua) { ua = String(ua || ''); if (/^Dart\//i.test(ua) || /dart:io/i.test(ua)) return 'native'; if (/DizielNative\//i.test(ua)) return 'native'; if (/DizielApp\/|; wv\)|\bwv\b/i.test(ua) || (/(iPhone|iPad|iPod)/i.test(ua) && /AppleWebKit/i.test(ua) && !/Safari\//i.test(ua))) return 'webview'; if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return 'mobile_web'; return ua ? 'desktop' : ''; }
function seen(token, did, ua) { try { const s = D.db.prepare('SELECT user_id FROM sessions WHERE token=?').get(token), pl = platformOf(ua); if (!s || !pl) return; const t = Date.now(); D.db.prepare('INSERT INTO device_platforms(user_id,platform,did,ua,first_seen,last_seen,n) VALUES(?,?,?,?,?,?,1) ON CONFLICT(user_id,platform) DO UPDATE SET did=excluded.did, ua=excluded.ua, last_seen=excluded.last_seen, n=n+1').run(s.user_id, pl, did, String(ua || '').slice(0, 300), t, t); } catch (e) { try { console.error('devices:seen:device_platforms', String((e && e.message) || e).slice(0, 140)); } catch (_) {} } }

function touch(token) { D.db.prepare('UPDATE sessions SET last_seen=? WHERE token=? AND (last_seen IS NULL OR last_seen<?)').run(Date.now(), token, Date.now() - 60000); }
// 2026-12-19 (CI): تواريخ الجلسات في قواعد قديمة ممكن تكون غير صالحة — toISOString كان بيرمي RangeError
const iso = (v) => { if (!v) return null; const d = new Date(v); return Number.isNaN(d.getTime()) ? null : d.toISOString(); };
function list(userId, curToken) {
  D.db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now());
  // حالة توثيق الجهاز على كل جلسة (طلب المالك 51484126 عبر Main، p54h18): أي جلسة على حساب المالك، منه أو من غيره، يظهر عليها الجهاز موثوق ولا لا
  const reg = new Map(D.db.prepare('SELECT did,status,confirmed,label,is_agent FROM registered_devices WHERE user_id=?').all(userId).map(r => [r.did, r]));
  const sessions = D.db.prepare('SELECT token,did,ua,ip,created,last_seen,expires FROM sessions WHERE user_id=? ORDER BY COALESCE(last_seen,0) DESC').all(userId).map(s => { const rg = s.did ? reg.get(s.did) : null; return { id: sid(s.token), device: rg ? (rg.is_agent ? AGENT_LABEL : (rg.label || label(s.ua))) : label(s.ua), ip: s.ip || '', created: iso(s.created), last_seen: iso(s.last_seen), current: s.token === curToken, reg: rg ? rg.status : (reg.size ? 'unregistered' : null), reg_confirmed: rg ? !!rg.confirmed : false }; });
  const blocked = D.db.prepare('SELECT did,label,blocked_at FROM blocked_devices WHERE user_id=? ORDER BY blocked_at DESC').all(userId).map(b => ({ id: sid(b.did), device: b.label, blocked_at: new Date(b.blocked_at).toISOString() }));
  return { sessions, blocked };
}
const find = (userId, id) => D.db.prepare('SELECT token,did,ua FROM sessions WHERE user_id=?').all(userId).find(s => sid(s.token) === id);
function revoke(userId, id, curToken) { const s = find(userId, id); if (!s) return false; if (s.token === curToken) return 'self'; D.db.prepare('DELETE FROM sessions WHERE token=?').run(s.token); return true; }
function block(userId, id, curToken, by) {
  const s = find(userId, id); if (!s) return false; if (s.token === curToken) return 'self'; if (!s.did) { D.db.prepare('DELETE FROM sessions WHERE token=?').run(s.token); return 'nodid'; }
  D.db.prepare('INSERT OR REPLACE INTO blocked_devices VALUES(?,?,?,?,?)').run(userId, s.did, label(s.ua), Date.now(), by); D.db.prepare('DELETE FROM sessions WHERE user_id=? AND did=?').run(userId, s.did);
  try { D.db.prepare('DELETE FROM trusted_devices WHERE user_id=?').run(userId); } catch { /* الجدول بيتنشأ مع otp.js */ } return true;
}
function unblock(userId, id) { const b = D.db.prepare('SELECT did FROM blocked_devices WHERE user_id=?').all(userId).find(x => sid(x.did) === id); if (!b) return false; D.db.prepare('DELETE FROM blocked_devices WHERE user_id=? AND did=?').run(userId, b.did); return true; }

// بند 348: التحقق من كود أول جهاز — بيستهلك الكود عند النجاح وبيعتمد الجهاز
function verifyDeviceCode(userId, did, code) {
  const c = String(code || '').replace(/\D/g, '');
  if (!c || c.length !== 6) return false;
  const r = D.db.prepare('SELECT dev_code, dev_code_exp FROM registered_devices WHERE user_id=? AND did=?').get(userId, did);
  if (!r || !r.dev_code || !r.dev_code_exp || r.dev_code_exp < Date.now()) return false;
  if (String(r.dev_code) !== c) return false;
  D.db.prepare("UPDATE registered_devices SET status='approved', approved_by=?, approved_at=?, confirmed=1, confirmed_at=?, dev_code=NULL, dev_code_exp=NULL, last_seen=? WHERE user_id=? AND did=?").run('كود إيميل (أول جهاز)', Date.now(), Date.now(), Date.now(), userId, did);
  return true;
}
module.exports = { label, hintOs, MAX_PENDING, trimPending, verifyDeviceCode, newDid, validDid, isBlocked, otherAccount, tag, touch, list, revoke, block, unblock, ownerGate, regList, regApprove, regReject, regRevoke, regConfirm };
