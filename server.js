'use strict';
// ENV-FILE-LOAD (٢ يناير ٢٠٢٧، أمر main): التطبيق كان بيعتمد على البيئة الجاية من الاستضافة،
// وملف .env (TELEGRAM_BOT_TOKEN · MONITOR_CHAT_ID) **مش بيتقرا خالص** — فتنبيهات غرفة التحكم
// كانت ميتة على برود. لودر صغير من غير أي مكتبة، وبيحط **المفاتيح الناقصة بس**:
// أي متغير جاي من الاستضافة بيفضل زي ما هو ومش بيتغيّر. فشل القراءة مسكوت عنه بهدوء (مفيش ملف = عادي).
(function envFile() {
  try {
    const _p = require('node:path').join(__dirname, '.env');
    if (!require('node:fs').existsSync(_p)) return;
    const _t = require('node:fs').readFileSync(_p, 'utf8');
    for (const _line of _t.split(/\r?\n/)) {
      const _m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(_line);
      if (!_m) continue;
      if (process.env[_m[1]] !== undefined) continue;   // بيئة الاستضافة بتكسب دايمًا
      let _v = _m[2].trim();
      if ((_v.startsWith('"') && _v.endsWith('"')) || (_v.startsWith("'") && _v.endsWith("'"))) _v = _v.slice(1, -1);
      if (_v !== '') process.env[_m[1]] = _v;
    }
  } catch (e) { /* مفيش .env أو مش مقروء — مش خطأ */ }
})();
const APPR = require('./approval');   // APPROVAL-DEFAULT-1227: الاسم AP محجوز لـrequire('./approve') في السطر ٣٧
function ssoKeyPath() {   // 2026-12-11: مسار مفتاح البوابة — HOME غير مضمون في بيئة الاستضافة
  const os = require('node:os');
  const cands = [process.env.DIZIEL_SSO_KEY, path.join(os.homedir(), 'ops-shared', 'sso.key'), '/home/u203575446/ops-shared/sso.key'];
  for (const c of cands) { try { if (c && fs.existsSync(c)) return c; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6' });} }
  throw new Error('sso key missing');
}

require('./envload');   // .env المحلي فوق متغيرات البيئة قبل أي require تاني
// ٢٣ ديسمبر ٢٠٢٦ (قرار محمد ٩:٤٢ص): صفحة /terms/ بتعرض نسبة عمولة الوكيل من الإعدادات —
// القيمة بتتسجّل هنا مرة واحدة عند البوت، والاستبدال نفسه في legaladdr.fill (كل مسار قانوني بيعدّي منه).
try { require('./legaladdr').setAgentPctProvider(() => require('./pricelayer').agentCommission('single').ar); } catch (e) { console.error('agent pct provider: ' + (e && e.message)); }
const http = require('node:http'); const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');
// موديولات اختيارية (نقطة التوسعة أدناه في api): إن لم يوجد الملف = null. وأي خطأ آخر داخل الموديول نفسه يوقف التشغيل حتى لا يُخفى
const optReq = (f) => { try { return require(f); } catch (e) { if (e && e.code === 'MODULE_NOT_FOUND' && String(e.message).startsWith(`Cannot find module '${f}'`)) return null; throw e; } };
const EXT_BOL = optReq('./bol.js'), EXT_PLACEPROF = optReq('./placeprofiles.js'), EXT_DEFICIT = optReq('./deficit.js');
const EXT_INV = optReq('./invoices.js');
// 2026-12-20: التقارير والمؤشرات · الطاقة الاستيعابية · خدمة العملاء · الالتزام بالإجراءات
const EXT_KPI = optReq('./kpi.js'), EXT_CAPACITY = optReq('./capacity.js'), EXT_CSDESK = optReq('./csdesk.js'), EXT_SOP = optReq('./sop.js');
// 2026-12-20: التحصيل · تغيير/إلغاء العربية (UJ-RP-3 · UJ-OPS-12 · UJ-PAY-01-3 · UJ-TRUCK-16)
const EXT_COLLECT = optReq('./collect.js'), EXT_OPTRUCK = optReq('./optruck.js');
const EXT_MEV = optReq('./moneyevents.js');   // UJ-MONEY-EV-01: سجل أحداث الفلوس
const EXT_CN = optReq('./creditnotes.js');   // UJ-CP-6.1: إشعار دائن للعميل
const EXT_DR = optReq('./depositreceipts.js');
const EXT_PR = optReq('./paymentreceipts.js');   // 2026-12-23: إيصالات الدفع (PR-YYYY-NNNNNN)   // UJ-DEP-29: إيصال الديبوزيت (مستند مش حركة فلوس)
const EXT_DEBT = optReq('./debtplans.js');   // UJ-INSTALL: خطط التزام الأقساط (مش موديول تقسيط العملاء في installments.js)
const EXT_PDEM = optReq('./paydemand.js');   // UJ-PAY-02: مطالبات الدفع
// 2026-12-21 (دفعة الميزات السبعة): رفع طلبات بالجملة · تذكير سداد متدرّج · مؤشر أسعار الخطوط ·
// انحراف السولار · عمر الإطارات · باقات اشتراك العميل · تتبع البالتات والمرتجع
const EXT_CTICKETS = optReq('./collecttickets.js'), EXT_BULK = optReq('./bulkorders.js'), EXT_PAYREM = optReq('./payremind.js'), EXT_RIDX = optReq('./routeindex.js'),
  EXT_FUELDEV = optReq('./fueldev.js'), EXT_TIRES = optReq('./tires.js'), EXT_CPLANS = optReq('./clientplans.js'), EXT_PALLETS = optReq('./pallets.js');
const TILEDARK = optReq('./tiledark.js');   // 2026-12-12 (test): بلاطات خريطة غامقة بالعربي — كاش على الديسك + حد للطلبات. تيست فقط، الرجوع: شيل السطرين   // 2026-12-12: الفواتير والتحصيل وسقف الائتمان
const TRV = require('./taskreview');   // المراجعة على المهام (2026-12-14)
const SEO = require('./seo'); const { sendErr } = require('./httperr');
const { msgPage } = require('./htmlmsg');   // صفحات رسائل بلغة الزائر (بند تدقيق النصوص ٣)   // بند تدقيق النصوص ٣: رد خطأ بالعربي والإنجليزي
const M = require('./meta'); const D = require('./db'); const PERM = require('./permissions'); const RL = require('./roles'); const K = require('./compute'); const X = require('./sheet-export'); const EX = require('./extras'); const AS = require('./assist'); const PT = require('./portal'); const TR = require('./track'); const OB = require('./onboard'); const AP = require('./approve'); const DR = require('./driver'); const PR = require('./pricing'); const CLM = require('./claims'); const QT = require('./quotes'); const PL = require('./pricelog'); const NT = require('./notify'); const ID = require('./identity'); const AG = require('./agent'); const SQ = require('./salesquotes'); const PG = require('./partnergrants'); const PLC = require('./places'); const CH = require('./chain'); const CG = require('./cargo'); const LS = require('./list');

/* 2026-12-15 (عيب ops_claimed_at): فحص أعمدة وقت التشغيل — أي عمود في meta غير موجود في البيانات يُسجل في api-errors.log */
setTimeout(() => { try {
  const fs = require('node:fs'), px = require('node:path'); const miss = [];
  for (const e of Object.keys(M.entities || {})) {
    const def = M.entities[e]; if (!def || def.system) continue;
    let cols; try { cols = new Set(D.db.prepare('PRAGMA table_info("' + e + '")').all().map((r) => r.name)); } catch (err) { require('./procsafe').note('swallowed_read', err, { where: 'server.js:44' }); continue; }
    if (!cols.size) continue;
    for (const f of (def.fields || [])) { if (!f || !f.k || f.computed) continue; if (!cols.has(f.k)) miss.push(e + '.' + f.k); }
  }
  if (miss.length) { const line = JSON.stringify({ at: new Date().toISOString(), kind: 'schema_missing_columns', count: miss.length, columns: miss.slice(0, 100) }) + '\n'; try { fs.appendFileSync(px.join(D.DATA_DIR, 'api-errors.log'), line, { mode: 0o600 }); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'server.js:48' }); } console.error('SCHEMA_MISSING ' + miss.length + ': ' + miss.slice(0, 10).join(', ')); }
} catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:49' }); } }, 20000).unref();
// 2026-12-13: لوج بداية العملية — سطر واحد لكل إقلاع، بره public_html، بيدور عند 1MB. عمره ما بيوقف التشغيل.
try { const _slp = require("node:path").join(require("node:os").homedir(), "ops-data", "startup.log");
  try { const _st = require("node:fs").statSync(_slp); if (_st.size > 1048576) require("node:fs").renameSync(_slp, _slp + ".1"); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:52' });}
  let _sens = {}; try { const _c = require("node:crypto"), _fs = require("node:fs");
    for (const _f of ["approve.js","compute.js","db.js","portal.js","agent.js","doccenter.js","otp.js","twofa.js","chat.js","moneyroles.js","scope.js"]) {
      try { _sens[_f] = _c.createHash("md5").update(_fs.readFileSync(require("node:path").join(__dirname, _f))).digest("hex").slice(0, 12); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:55' });}
    } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:56' });}
  const _line = JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ppid: process.ppid, cwd: process.cwd(),
    node: process.version, mem_free_mb: Math.round(require("node:os").freemem() / 1048576),
    uptime_s: Math.round(require("node:os").uptime()), argv: process.argv.slice(0, 4),
    pm2: process.env.PM2_HOME || process.env.pm_id || "", app_instance: process.env.NODE_APP_INSTANCE || "",
    lsn_startup: process.env.LSNODE_STARTUP_FILE || "", hb: process.env.DIZIEL_HB || "", sensitive: _sens });
  require("node:fs").appendFileSync(_slp, _line + "\n"); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:62' });}
const wrapMod = (m) => { const w = {}; for (const k of Object.keys(m)) { const v = m[k]; w[k] = typeof v === 'function' ? function (...a) { try { return v.apply(null, a); } catch (e) { if (e && e.status && !(e instanceof HttpErr)) throw new HttpErr(e.status, e.message); throw e; } } : v; } return w; };   // build batch 01: أخطاء الموديولات ترجع بكودها الصحيح وليس 500
const PAY = wrapMod(require('./payments')(D)); const DVM = wrapMod(require('./devmap')(D));
require('./acquire'); require('./drvidentity'); require('./archive'); require('./drvgate'); require('./metrics');   // معايير القياس: أعمدة assigned_at/assigned_by/km_loaded/km_empty   // 2026-12-08: أعمدة الأرشيف (is_archived) قبل أي قراءة   // تحميل مبكر: كود السائق واسم المستخدم — عمودين + trigger للسواق الجديد + backfill للموجودين (قرار محمد 2026-12-07)
require('./secrets');
try { require('./opsagents').start(); } catch (e) { console.error('opsagents.start', e.message); }   // 2026-12-18: دورة وكلاء التشغيل كل ١٠ دقايق (مفتاح إيقاف لكل وكيل)   // خزنة الأسرار: تحميل مبكر + hydrate على process.env
// 2026-12-21 (أمر محمد): روستر الأقسام والخطوط — ٥ بلاكات بتنفيذي لكل بلوك ووكيل لكل قسم.
// كلهم بيتسجلوا على نفس آلية opsagents (نفس الاقتراحات ومفتاح الإيقاف والسقوف)، ومقفولين افتراضيًا.
try { const _R = require('./ops/agent_roster').registerAll(); console.log('agent_roster: ' + _R.created + ' وكيل مسجل، ' + _R.stopped.length + ' قسم واقف'); } catch (e) { console.error('agent_roster', e && e.message); }
require('./codes');   // تحميل مبكر: يجهّز جدول phone_verify وعمود users.phone_verified عند كل تشغيل (وليس عند أول فتح) // build batch 01 (main 03:05) // h55: فلترة/بحث/فلاتر محفوظة
try { require('./axleload').ensure(); } catch (e) { console.error('axleload.ensure', e.message); }
try { require('./credit-holds').ensure(); } catch (e) { console.error('credit-holds.ensure', e.message); }
try { require('./ownerrecovery').ensure(); } catch (e) { console.error('ownerrecovery.ensure', e.message); }
try { require('./legal').warnIfMissing(); } catch (e) { console.error('legal.enforceState', e.message); }   // 2026-12-15: تحذير واضح في اللوج لو مفتاح الإجبار القانوني غايب
try { require('./combination').ensure(); } catch (e) { console.error('combination.ensure', e.message); }   // 2026-12-15: تشكيلة الرحلة (قاطرة + مقطورة)
try { require('./opsarchive').ensure(); } catch (e) { console.error('opsarchive.ensure', e.message); }   // 2026-12-29 (UJ-CORE-02)
try { require('./afterhours').ensure(); } catch (e) { console.error('afterhours.ensure', e.message); }   // 2026-12-29 (AFTER-HOURS-MONITOR-1229)
try { require('./scaleint').ensure(); } catch (e) { console.error('scaleint.ensure', e.message); }   // 2026-12-29 (SCALE-INTEGRATION-1229)
try { require('./unloadplan').ensure(); } catch (e) { console.error('unloadplan.ensure', e.message); }   // 2026-12-29 (UNLOAD-PLAN-1229)
try { require('./loadplan').ensure(); } catch (e) { console.error('loadplan.ensure', e.message); }   // 2026-12-29 (LOAD-PLAN-1229)
try { require('./carrierspecialty').ensure(); } catch (e) { console.error('carrierspecialty.ensure', e.message); }   // 2026-12-29 (CARRIER-SPECIALTY-1229)
try { require('./paytermsmatch').ensure(); } catch (e) { console.error('paytermsmatch.ensure', e.message); }   // 2026-12-29 (MATCH-PAY-TERMS-1229)
try { require('./periodlock').ensure(); } catch (e) { console.error('periodlock.ensure', e.message); }
try { require('./creditnotes').ensure(); } catch (e) { console.error('creditnotes.ensure', e.message); }   // CREDIT-NOTES-SILENT-SKIP (بند 73): جدول credit_notes على أي قاعدة — كان مش موجود على برود
try { const _fx = require('./fxcenter').ensure(); if (_fx.failed && _fx.failed.length) console.error('fxcenter.ensure: ' + _fx.failed.join(' | ')); } catch (e) { console.error('fxcenter.ensure', e.message); }   // FX-CENTER-VIEWS-MISSING (بند 37): الـviews على أي قاعدة موجودة، مش على الجديدة بس   // 2026-12-19 (مراجعة أمنية — بند ٤): ensure() مكانش بيتنادى خالص، فجدول الأقفال والترجرز ماكانوش موجودين وقفل الفترات مش شغال
// 2026-12-15 17:54 (main، رسالة «ضيف TM.ensure() وقت البوت» + مراجعة مستقلة): الجداول التي كانت تُنشأ كسولًا تُوجد وقت البوت.
// جدول جديد على برود (truck_managers): أي فشل في إنشائه = البوت لا يقلع، والترانزاكشن يرجّع كل شيء.
// جداول موجودة أصلًا: التسامح صريح — سطر لوج ونكمل، وليس exit.
{ const _newEns = [['truck_managers', () => require('./truckmanagers').ensure()]];
  const _oldEns = [['driver_stage_events', () => require('./driver-stage-events').ensureSchema(D.db)], ['weighmatch', () => require('./weighmatch').ensure()]];
  try {
    D.tx(() => {
      for (const [_nn, _nf] of _newEns) _nf();
      for (const [_on, _of] of _oldEns) { try { _of(); } catch (e) { console.error('BOOT ENSURE TOLERATED [' + _on + ']: ' + (e && e.message ? e.message : e)); } }
    });
  } catch (e) {
    console.error('BOOT ENSURE FAILED [truck_managers]: ' + (e && e.message ? e.message : e));
    process.exit(1);
  } }
CG.seedIfEmpty(); const RC = require('./recommend'); SQ.init(); LS.ensureTable();   // h55: جدول الفلاتر المحفوظة
const PORT = +process.env.PORT || 3000; const PUB = path.join(__dirname, 'public');
const SECURE = process.env.COOKIE_SECURE !== '0'; const SESSION_DAYS = 30, SESSION_DAYS_KNOWN = 365;   /* 2026-12-21 (قرار محمد عبر main): جهاز جديد ٣٠ يوم · جهاز معروف ٣٦٥ يوم — مفيش خروج تلقائي وهو شغال */   /* 2026-12-12 (main): جهاز معروف = 90 يوم · جهاز جديد = 14 · نفس فحوصات الصلاحية بدون تغيير */
const NUMT = D.NUM;

class HttpErr extends Error {   // UJ-AUTH-05 (2026-12-22): كانت بتاكل التفاصيل الإضافية (need_verify · pv_locked · need_device_code · need2fa) فالشاشة ما كانتش تعرف تعرض الطلب الصح
  constructor(code, msg, extra, en) { super(msg); this.status = code; if (extra && typeof extra === 'object') this.extra = extra; if (en) this.en = String(en); }
}
const SK = require('./statuskeys');   // STATE-KEY (١ يناير ٢٠٢٧): مقارنات الحالة بمفتاح مش بنص عربي
const bad = (m) => new HttpErr(400, m), forbid = (m = 'غير مسموح لك بهذه العملية') => new HttpErr(403, m), nf = (m = 'غير موجود') => new HttpErr(404, m);
// 2026-12-15 (قاعدة محمد عبر main): 404 للوجود، 403 للصلاحية — والرسالة توجيهية: تقول الصلاحية بالاسم والخطوة الجاية
const PERM_NAMES = {
  'portal/collections': { ar: 'الحسابات والأسعار', en: 'Accounts and prices' },
  'portal/statement': { ar: 'الحسابات والأسعار', en: 'Accounts and prices' },
  'portal/credit-limit': { ar: 'الحسابات والأسعار', en: 'Accounts and prices' },
  'portal/payments': { ar: 'الحسابات', en: 'Accounts' },
  'portal/dues': { ar: 'الحسابات', en: 'Accounts' },
  'portal/team': { ar: 'إدارة موظفي المؤسسة', en: 'Managing company staff' },
  'portal/fuel': { ar: 'محفظة الوقود', en: 'Fuel wallet' },
  'portal/quotes': { ar: 'عروض الأسعار', en: 'Price quotes' },
  'agent': { ar: 'تطبيق الوكيل', en: 'Agent app' },
  'driver': { ar: 'تطبيق السائق', en: 'Driver app' },
  'docs': { ar: 'المستندات', en: 'Documents' },
  'chat': { ar: 'المحادثات', en: 'Chat' },
  'staff': { ar: 'شاشات الموظفين', en: 'Staff screens' },
  'admin': { ar: 'شاشات الإدارة', en: 'Admin screens' }
};
const ROLE_AR = { portal: 'بوابة', driver: 'سائق', agent: 'وكيل', applicant: 'متقدم', reviewer: 'مراجع', admin: 'مدير النظام', executive: 'تنفيذي' };
const ROLE_EN = { portal: 'Portal', driver: 'Driver', agent: 'Agent', applicant: 'Applicant', reviewer: 'Reviewer', admin: 'System admin', executive: 'Executive' };
function permErr(p, role) {
  const k2 = String((p && p[0]) || '') + '/' + String((p && p[1]) || '');
  const hit = PERM_NAMES[k2] || PERM_NAMES[String((p && p[0]) || '')] || null;
  const r = ROLE_AR[String(role || '')] || 'حسابك';
  const re = ROLE_EN[String(role || '')] || 'your account';
  const ar = hit
    ? ('هذه الشاشة تحتاج صلاحية «' + hit.ar + '». نوع حسابك الحالي «' + r + '» — كلّم مسؤول الحساب لو محتاجها.')
    : ('هذه الشاشة غير متاحة لنوع حسابك «' + r + '». كلّم مسؤول الحساب لو محتاجها.');
  const en = hit
    ? ('This screen needs the "' + hit.en + '" permission. Your account type is ' + re + '. Ask your account admin if you need it.')
    : ('This screen is not available for your account type (' + re + '). Ask your account admin if you need it.');
  const e = forbid(ar); e.code = 'FORBIDDEN'; e.en = en;
  e.extra = { error_params: hit ? { permission: hit.ar, permission_en: hit.en, role: r } : { role: r } };
  return e;
}

// ---------- helpers ----------
// من برود 2026-12-07: عدادات شاشة المهام
const AUTO_CREATORS = new Set(['system','instinct','النظام','EM-097']);
const isAutoCreated = (v) => { const s = String(v || '').trim(); return AUTO_CREATORS.has(s) || /وكيل/.test(s) || /instinct/i.test(s) || /^agent/i.test(s) || /مولّد آلي/.test(s) || /^main$/i.test(s) || /^النظام/.test(s); };   // 2026-12-19 (قرار المستخدم): main وكيل، وأي «النظام …» منشئ آلي
function humanSet() { try { const st = new Set(['المالك']); for (const r of D.db.prepare('SELECT username, name FROM users').all()) { if (r.username) st.add(String(r.username).trim().toLowerCase()); if (r.name) st.add(String(r.name).trim()); } return st; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:149' }); return new Set(['المالك']); } }
const isHumanCreated = (v, set) => { const s = String(v || '').trim(); if (!s) return false; if (isAutoCreated(s)) return false; const st = set || humanSet(); return s === 'المالك' || st.has(s.toLowerCase()) || st.has(s); };   // بشري = المالك أو اسم مستخدم حقيقي — غير كده «محتاج مراجعة»
let _awLogged = false;
function awLogOnce(e) { if (_awLogged) return; _awLogged = true; try { console.error('adminwatch:', (e && e.message) || e); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'server.js:152' });} }
const lists = () => Object.assign({}, M.FIXED, D.getSettings().lists, { std_body: CG.stdBodyNames(), truck_types_i18n: require('./meta').truckTypesI18n((D.getSettings().lists || {}).truck_types || []), axle_cfg: (() => { try { return require('./axleload').optionNames(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:153' }); return []; } })() });   // 2026-12-15: تكوينات المحاور من جدولها   // h53b: الأنواع القياسية من جدول أنواع المقطورات (مصدر واحد)
function optsOf(f) { return Array.isArray(f.opts) ? f.opts : (f.opts ? lists()[f.opts] : null); }
function parseCookies(h) { const o = {}; (h || '').split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return o; }
function sessUser(t) {
  if (!t) return null;
  const _s = D.sessionRow(t); if (!_s) return null; // IS-TEST-SESSION-SURVIVES (١ يناير ٢٠٢٧): فلتر العلامات بيخفي صف is_test، فـsessUser كان بيرجّع null
  // وأي حساب تيست بياخد 401 بعد أول طلب (5b9e79652 شال اللف). اللف هنا على استعلام المستخدم بس.
  const _rq = () => D.db.prepare('SELECT u.id,u.created_at,u.username,u.name,u.role,u.employee,u.active,u.totp_enabled,u.party,u.perms,u.must_change,u.terms_need,u.prefs,u.hr_officer,u.it_officer,u.email_verified,u.phone_verified,p.id AS p_id,p.status AS p_status,d.id AS d_id,d.status AS d_status FROM users u LEFT JOIN parties p ON p.code=u.party LEFT JOIN drivers d ON d.user_id=u.id WHERE u.id=?').get(_s.user_id);
  const r = (typeof D.withTest === 'function' ? D.withTest(_rq) : _rq()); if (r) r.expires = _s.expires;
  if (!r || !r.active) return null;
  { const exp = typeof r.expires === 'number' ? r.expires : Date.parse(r.expires); if (!(exp > Date.now())) return null; }   // 2026-12-11: expires كان ممكن يكون نص -> المقارنة بترجع NaN والجلسة تعيش للأبد
  if ((r.p_id && r.p_status !== 'نشط') || (r.d_id && r.d_status !== 'نشط')) return null;   // 2026-12-10: وقف الحساب = وقف الدخول (whitelist)
  r.token = _s.token || t; return r;
}
// 2026-12-13: سبب رفض الجلسة — لكي يفرّق التطبيق بين «الجلسة باطلة» و«401 عابر».
function sessWhy(t) {
  if (!t) return 'none';
  let r; try { const _s2 = D.sessionRow(t); r = _s2 ? (typeof D.withTest === 'function' ? D.withTest(() => D.db.prepare('SELECT u.active,p.id AS p_id,p.status AS p_status,d.id AS d_id,d.status AS d_status FROM users u LEFT JOIN parties p ON p.code=u.party LEFT JOIN drivers d ON d.user_id=u.id WHERE u.id=?').get(_s2.user_id)) : D.db.prepare('SELECT u.active,p.id AS p_id,p.status AS p_status,d.id AS d_id,d.status AS d_status FROM users u LEFT JOIN parties p ON p.code=u.party LEFT JOIN drivers d ON d.user_id=u.id WHERE u.id=?').get(_s2.user_id)) : null; if (r) r.expires = _s2.expires; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:167' }); return 'unknown'; }
  if (!r) return 'revoked';
  if (!r.active) return 'inactive';
  const exp = typeof r.expires === 'number' ? r.expires : Date.parse(r.expires);
  if (!(exp > Date.now())) return 'expired';
  if ((r.p_id && r.p_status !== 'نشط') || (r.d_id && r.d_status !== 'نشط')) return 'account_stopped';
  return 'ok';
}
// area: منطقة التطبيق الطالبة (من ترويسة X-App-Area أو مسار مخصص للحسابات الخارجية). الخارجية تفضّل csid، وغيرها يفضّل sid مع الرجوع إلى الآخر إن لم يوجد الأول
// 2026-12-15 (SELFCHECK): فحص ذاتي عند الإقلاع — لو دالة حرجة ناقصة، يبان في اللوج فورًا
// ليس بديلًا عن الاختبارات: هذا يمنع نوع العيب الذي أوقف المصادقة ٢٨ ثانية (ROLES.normalizeRole ليست دالة).
function selfCheck() {
  const need = [['roles', 'normalizeRole'], ['roles', 'view'], ['meta', 'truckSpecs'], ['notify', 'notify']];
  const bad = [];
  for (const [mod, fn] of need) {
    try { const m = require('./' + mod); if (typeof m[fn] !== 'function') bad.push(mod + '.' + fn); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:182' }); bad.push(mod + '.' + fn + ' (require فشل)'); }
  }
  if (bad.length) { try { console.error('[SELFCHECK] دوال حرجة ناقصة: ' + bad.join(' · ')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:184' });} }
  return bad;
}
selfCheck();
function getUser(req, area) {
  // ٢١ ديسمبر ٢٠٢٦: الطلب الواحد بيسأل عن المستخدم ٣ مرات (api، حارس idor، perm-shadow) — كل مرة كانت بتعمل استعلامي جلسة.
  // النتيجة بتتخزن على الطلب نفسه، والاستعلامات بتتشارك: من ١٢ استعلام لـ٤ لكل طلب API.
  // SESSION-MIX-META-35 (١ يناير ٢٠٢٧): أول نداء لـgetUser في الطلب كان من غير area، فالنتيجة (جلسة الستاف) كانت
  //   بتتخزن على الطلب وكل النداءات بعده — بما فيها اللي بتمرّر area — بتاخد الكاش. فـ/api/meta كان بيرجّع حساب
  //   الستاف لمستخدم البوابة لما الكوكيتين (sid وcsid) موجودين. الحل: لو مفيش area صريحة، نقراها من الهيدر هنا.
  if (req && req._dzUser !== undefined) return req._dzUser;
  if (area === undefined && req) { try { area = String(req.headers['x-app-area'] || '').toLowerCase(); } catch (e) { area = ''; } }
  const ck = parseCookies(req.headers.cookie);
  const _bt = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();   // 2026-12-13: توكن وصول للموبايل (auth/refresh)
  const _sess = (t) => { if (!t) return null; if (!req._dzSess) req._dzSess = Object.create(null); if (t in req._dzSess) return req._dzSess[t]; return (req._dzSess[t] = sessUser(t)); };
  const a = _sess(ck.sid) || (_bt ? _sess(_bt) : null), b = _sess(ck.csid);
  // D38 (2026-12-09): النطاق يُحدد من الجلسة نفسها وليس من هيدر العميل. كوكي csid = حساب بوابة، sid = حساب ستاف.
  // إن وُجد الاثنان على المتصفح نفسه فالأضيق (حساب البوابة) هو الذي يأخذ الأولوية — والهيدر لم يعد يوسّع الصلاحية أبدًا.
  const extA = a && EXT_ROLES_CK.includes(a.role) ? a : null, extB = b && EXT_ROLES_CK.includes(b.role) ? b : null;
  // SESSION-SURFACE-CROSSTALK (٣١ ديسمبر ٢٠٢٦): جلسة البوابة (csid) كانت بتاخد الأولوية على جلسة الموظف (sid)
  //   **بغض النظر عن السطح** — فبمجرد ما سواق/عميل يدخل على نفس المتصفح، شاشة الموظف بتقلب على حسابه
  //   (طلب تشغيلي بيرجع ٤٠٣، و/api/meta بيرجّع حساب السواق). الفصل بين الكوكيز حصل، بس الأولوية هي اللي كانت بتكسر.
  //   القاعدة: **السطح هو اللي بيحدد الجلسة** — مسارات/مناطق الأطراف تاخد csid، وغيرها تاخد sid،
  //   والرجوع للتاني بس لو الأول مش موجود (زي ما كان).
  const _staffSess = a && !EXT_ROLES_CK.includes(a.role) ? a : null;
  const _extSess = extB || extA;
  const _areaExt = ['client', 'supplier', 'driver', 'agent', 'portal'].includes(String(area || '').toLowerCase());
  // CHAT-AREA-SESSION (٢ يناير ٢٠٢٧): صفحة محادثة الرحلة (public/chat.js) بتبعت x-app-area: chat،
  //   و«chat» مش من مناطق الأطراف (_areaExt) — فالسيرفر كان بياخد جلسة الموظف (sid) لو موجودة
  //   على نفس المتصفح، والمحادثة بترجع ٤٠٣ «ليس لديك صلاحية» لعميل هو طرف فعلي في النقلة.
  //   المقاس على تيست: نفس الطلب بـarea=chat ⇒ 403، وبـarea=client ⇒ 200، و/api/meta بـarea=chat
  //   بيرجّع حساب الموظف. المحادثة سطح أطراف دايمًا ⇒ /api/chat ياخد جلسة الطرف (csid) الأول.
  const _pathExt = /^\/(api\/)?(portal|driver|agent|me|chat|app\/(partner|client))([\/?#]|$)/.test(String((req && req.url) || ''));
  const r = (_areaExt || _pathExt) ? (_extSess || _staffSess) : (_staffSess || _extSess);
  if (!r) { req._dzUser = null; return null; } const _dzTA = _dzProf() && req._dzT0 ? process.hrtime.bigint() : null; try { require('./devices').touch(r.token); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:209' }); /* لا يعطل الطلب */ } const _u = SC.norm(r); if (_dzTA) { req._dzAuthMs = _dzMs(req._dzT0); req._dzTouchMs = _dzMs(_dzTA); } try { const _st = require('./db').reqCtx.getStore(); if (_st && _u) { _st.user = _u.username || _u.name || null; _st.role = _u.role || null; _st.uid = _u.id != null ? _u.id : null; _st.demo = !!r.demo; _st.token = r.token; const _rh = String(req.headers['x-edit-reason'] || ''); _st.reason = /[\u0080-\u00ff]/.test(_rh) ? Buffer.from(_rh, 'latin1').toString('utf8') : _rh; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:209' });} req._dzUser = _u; return _u;   // مدير القسم: دوره بيتحوّل لدور قسمه + علامة lead
}
// h58: ضغط ردود JSON الكبيرة (meta حوالي 250KB بتيجي مع كل شاشة) — نفس فكرة ضغط الملفات الثابتة
const META_CACHE = new Map();   // h58: /api/meta جاهز ومضغوط لكل مستخدم/دور لحد ما نسخة البيانات تتغير
const dropMeta = (uid) => { for (const k of META_CACHE.keys()) if (k.startsWith(String(uid) + '|')) META_CACHE.delete(k); };   // h59: تفعيل/إيقاف التحقق بخطوتين لا يزيد نسخة البيانات، فلازم نمسح كاش المستخدم بأنفسنا
const gzSend = (s) => { try { return require('zlib').gzipSync(s, { level: 1 }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:214' }); return null; } };
const send = (res, status, body, headers = {}) => {
  if (res.headersSent || res.writableEnded) { try { return res.end(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:216' }); return; } }
  if (status === 429) { try { require('./ratelog').note(res.req && res.req.url, body); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:217' }); } headers = Object.assign({ 'Retry-After': '60' }, headers); if (typeof body === 'object' && body) { if (!body.code) body.code = 'RATE_LIMITED'; if (!body.error_en) body.error_en = 'Too many requests. Wait a minute and try again.'; if (!body.error) body.error = 'محاولات كثيرة. انتظر دقيقة وحاول مرة أخرى.'; } }   // EX-135 (2026-12-12): لا يُكتب الهيدر مرتين — هذا ما كان يوقف العملية كلها
  const isStr = typeof body === 'string';
  // 2026-12-30 (قرار محمد): لو مفيش ترجمة مطابقة، مايتحطش error_en خالص — النص العام بيكذب والعربي أدق (عقد errtext.js: بلا ترجمة = بلا error_en).
  if (!isStr && body && typeof body === 'object' && body.error && !body.error_en) { try { const _t = require('./errtext').en(body.error) || (require('./imgsrc').EN || {})[body.error]; if (_t) body.error_en = _t; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:220' }); } }   // error_en (2026-12-15 — قرار محمد): نسخة إنجليزية جنب كل رسالة خطأ للمستخدم
  const s = isStr ? body : JSON.stringify(body);
  const ae = (res.req && res.req.headers && res.req.headers['accept-encoding']) || '';
  if (!isStr && s.length > 1200 && /\bgzip\b/.test(ae) && !headers['Content-Encoding']) {
    const buf = gzSend(s);
    if (buf) { res.writeHead(status, Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding', 'Content-Length': buf.length }, headers)); return res.end(buf); }
  }
  res.writeHead(status, Object.assign({ 'Content-Type': isStr ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, headers)); res.end(s);
};
function readBody(req, limit = 2e6) {
  // 2026-12-25 (أمر محمد · 253497027): أي نداء بلا req كان بيرمي TypeError ويطلع 500.
  // الطلب الناقص عيب في النداء = 400، مش 500. الحارس هنا عشان يغطي كل الموديولات مرة واحدة.
  // ترتيب مهم: الكاش _rb الأول — كتير من التيستات بتمرر بديل بسيط { _rb: Promise } من غير req حقيقي.
  if (req && req._rb !== undefined) return req._rb;
  if (!req || typeof req.on !== 'function') { const e = new Error('readBody: الطلب (req) ناقص — نداء داخلي غلط'); e.status = 400; e.code = 'READBODY_NO_REQ'; throw e; } return (req._rb = new Promise((ok, no) => { let n = 0, over = false; const ch = [];
  req.on('data', c => { n += c.length; if (over) { if (n > limit * 2) req.destroy(); return; } if (n > limit) { over = true; ch.length = 0; { const _e = new HttpErr(413, require('./uploadlimits').message(limit)); _e.code = 'BODY_TOO_LARGE'; _e.en = 'The upload is larger than allowed (' + Math.round(limit / 1048576) + ' MB per request).'; no(_e); } } else ch.push(c); });   // UI-152: الرسالة بتقول الحد الحقيقي، وقطع الاتصال بقى عند ضعف الحد مش +8 ميجا — عشان الرد يوصل للمتصفح   // نكمل قراءة الطلب لكي يصل الرد إلى المتصفح بدل قطع الاتصال
  req.on('end', () => { if (over) return; try { ok(ch.length ? JSON.parse(Buffer.concat(ch).toString('utf8')) : {}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:236' }); no(bad('JSON غير صالح')); } }); req.on('error', no); })); }   // UJ-PORTAL-35: الجسم بيتقرا مرة واحدة وبيتخزن على الطلب

// عنوان الزائر الحقيقي: خلف بروكسي الاستضافة عنوان الاتصال يكون داخلياً، فنأخذ آخر عنوان أضافه البروكسي
function clientIp(req) {
  const ra = String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  if (/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cd])/.test(ra)) { const xf = String(req.headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean).pop(); if (xf && xf.length <= 45) return xf; }
  return ra || '-';
}
// 475: كود الموافقة على الاتفاق — بيتبعت بالإيميل لحسابات البوابة الفعالة بتاعة عميل العرض، لحظة «تم الاتفاق».
// بيتنادى من غير await (fire-and-forget) عشان ما يأخرش ولا يوقف حفظ العرض نفسه لو الإيميل اتأخر أو فشل.
// OFFER-ACCEPT-CODE-SILENT (٢ يناير ٢٠٢٧، أمر main): كان بيرجع صامت (`if (!clientCode || !ML.config()) return;`).
//   لو البريد مش متظبط، الكود ماكانش بيتصدر أصلًا والعميل يقف ومحدش عارف. القاعدة دلوقتي:
//   **الكود بيصدر في كل الأحوال**، والإرسال محاولة منفصلة، والنتيجة بترجع للموظف في نفس الرد عشان يبعته بنفسه.
//   حالة الإرسال بتتحسب **بالتزامن** قبل الرد — عشان الشاشة تقول «اتبعت» ولا «ماتبعتش» بثقة.
function mailReady(clientCode) {
  try {
    const ML = require('./mail');
    if (!ML.config()) return { ok: false, reason: 'mail_not_configured' };
    if (!clientCode) return { ok: false, reason: 'no_client' };
    const tos = D.db.prepare("SELECT email FROM users WHERE role='portal' AND active=1 AND party=? AND email IS NOT NULL AND email<>''").all(clientCode).map(r => r.email).filter(e => ML.EMAIL_RE.test(e));
    if (!tos.length) return { ok: false, reason: 'no_client_email' };
    return { ok: true, reason: null, tos: tos, ML: ML };
  } catch (e) { return { ok: false, reason: 'mail_error' }; }
}
function issueAgreementCode(offerCode, price) {   // sync — لازم الكود يكون جاهز قبل ما الرد يتبعت
  try { return require('./agreementcode').issue(offerCode, price); }
  catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'server.js:issueAgreementCode' }); } catch (_) { } return null; }
}
async function sendAgreementCodeMail(offerCode, clientCode, code, price, expiresInMin) {
  const st = mailReady(clientCode);
  if (!st.ok) {
    try { D.audit('system', 'agreement_code_not_sent', 'offers', String(offerCode), { reason: st.reason }); } catch (e) { }
    try { console.warn('[agreement-code] الكود ما اتبعتش — ' + st.reason + ' · عرض ' + offerCode + ' — ابعته للموظف يدويًا'); } catch (e) { }
    return { sent: false, reason: st.reason };
  }
  try {
    const mm = st.ML.render('كود الموافقة على الاتفاق — ' + offerCode, ['كود الموافقة: ' + code, 'الكود صالح ' + expiresInMin + ' دقايق ويُستخدم مرة واحدة.', 'لو مش متوقع الرسالة دي تجاهلها.']);
    await st.ML.send(st.tos.map(to => ({ to, subject: 'كود الموافقة على الاتفاق', text: mm.text, html: mm.html })));
    try { D.audit('system', 'agreement_code_sent', 'offers', String(offerCode), { to: st.tos.length }); } catch (e) { }
    return { sent: true, reason: null };
  } catch (e) {
    try { D.audit('system', 'agreement_code_send_failed', 'offers', String(offerCode), { err: String((e && e.message) || e).slice(0, 120) }); } catch (_) { }
    return { sent: false, reason: 'send_failed' };
  }
}
// منع تخمين كلمات المرور: القفل على (العنوان + اسم المستخدم) حتى لا يقفل خطأ مستخدم واحد الدخول على الباقين، مع حد أعلى للعنوان كله
// ملف كلمة مرور الأدمن الأولى (admin-initial-password.txt) بيمسح نفسه أول دخول ناجح،
// وبيسجل الحدث في audit بدون الباسورد. (main 2026-12-18)
function clearInitialPassword(userId) {
  try {
    const pf = path.join(D.DATA_DIR, 'admin-initial-password.txt');
    if (!fs.existsSync(pf)) return false;
    const row = D.db.prepare('SELECT username FROM users WHERE id=?').get(userId) || {};
    fs.unlinkSync(pf);
    try { D.audit(row.username || String(userId), 'admin_initial_password_removed', 'users', row.username || String(userId), { file: 'admin-initial-password.txt' }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:266' });}
    return true;
  } catch (e) { try { console.error('clearInitialPassword:', e && e.message); } catch (_) { require('./procsafe').note('swallowed_read', _, { where: 'server.js:268' });} return false; }
}
function newSession(userId, ckName, days) { try { clearInitialPassword(userId); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:270' });} const DYS = days || SESSION_DAYS; const tok = crypto.randomBytes(32).toString('hex'); D.db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(D.th(tok), userId, Date.now() + DYS * 86400000);   /* M17: هاش مش خام */ D.db.prepare("DELETE FROM sessions WHERE (typeof(expires)='integer' AND expires<?) OR (typeof(expires)='text' AND julianday(expires) < julianday('now'))").run(Date.now());   /* 2026-12-11: النص ماكانش بيتشال أبدًا */ return `${ckName || 'sid'}=${tok}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${DYS * 86400}${SECURE ? '; Secure' : ''}`; }
// عيب 51797458: حسابات العملاء/الموردين/السائقين/الوكلاء صارت في كوكي csid منفصلة عن sid الخاص بالموظفين، حتى لا يمسح فتح حساب عميل على المتصفح نفسه جلسة المالك/الموظف
const EXT_ROLES_CK = [OB.ROLE, PT.ROLE, DR.ROLE, AG.ROLE];
// DEF-185 (2 Jan 2027): الحماية على الصفحة مش حماية — الحماية على الـAPI.
//   الصفحة /dashboard كانت 401 للعميل، و/api/dashboard بيرجّع 200 بالبيانات. دالة واحدة تستخدمها الراوتات.
function requireRole(u, ...roles) {
  if (!u) throw new HttpErr(401, 'سجّل الدخول الأول.', { code: 'AUTH_REQUIRED' });
  if (!roles.length) return u;
  if (!roles.includes(String(u.role))) throw new HttpErr(403, 'مش من صلاحياتك.', { code: 'FORBIDDEN_ROLE' });
  return u;
}
// حارس الستاف: نفس شرط صفحة /dashboard بالحرف — أي دور خارج EXT_ROLES_CK.
function requireStaff(u) { requireRole(u); if (EXT_ROLES_CK.includes(String(u.role))) throw new HttpErr(403, 'مش من صلاحياتك.', { code: 'FORBIDDEN_ROLE' }); return u; }
// DEF-185 (٢ يناير ٢٠٢٧ — أمر محمد النهائي): بوابة اللوحة من مصدر الأدوار الحقيقي (roles.js)، مش قايمة مكتوبة بإيد هنا.
//   requireStaff بتطرد أدوار البوابة (portal/driver/agent) بس؛ أي دور غير معروف (applicant مثلًا) بيعدّي منها
//   لأنها قايمة «ممنوع» مش قايمة «مسموح». هنا: الدور لازم يكون معروف في roles.js وكمان مش دور بوابة.
function requireDashboard(u) {
  requireStaff(u);
  const _v = RL.view(u) || {};
  if (RL.isUnknown(u) || RL.EXT.includes(RL.clean(_v.role))) throw new HttpErr(403, 'مش من صلاحياتك.', { code: 'FORBIDDEN_ROLE' });
  return u;
}
const ckNameFor = (uid) => { const r = D.db.prepare('SELECT role FROM users WHERE id=?').get(uid); return r && EXT_ROLES_CK.includes(r.role) ? 'csid' : 'sid'; };
const fails = new Map();
const rateMap = new Map();   // مفتاح → { n, t } نافذة دقيقة
function rateHit(k, max) { const now = Date.now(); let r = rateMap.get(k); if (!r || now - r.t >= 60000) { r = { n: 0, t: now }; rateMap.set(k, r); if (rateMap.size > 5000) for (const [kk, v] of rateMap) if (now - v.t >= 60000) rateMap.delete(kk); } r.n++; return r.n > max; }
// main 2026-12-17: نافذة القفل بقت ساعة بدل 15 دقيقة (نمط 8 محاولات/ساعة يتقفل؛ المحاولة كل 30 دقيقة كانت بتهرب من العدّاد).
const FAIL_WINDOW_MS = 60 * 60000;
const failed = (k, max) => { const r = fails.get(k); return !!r && r.n >= max && Date.now() - r.t < FAIL_WINDOW_MS; };
// 2026-12-15 (قرار محمد): مصر ورا CGNAT — آلاف على نفس الـIP. ٦٠ كان بيقفل شبكة كاملة.
const IP_FAIL_MAX = 200;   // حد الـIP لوحده في ١٥ دقيقة
function throttled(ip, un) { return failed(ip + '|' + un, 8) || failed(ip, IP_FAIL_MAX); }
// 2026-12-22 (أمر main): حد محاولات لكل IP على تأكيد رقم الموبايل — ٥ محاولات / ١٥ دقيقة.
// الكود ٦ أرقام، فمن غير حد الشبكة الواحدة تقدر تخمّن بلا سقف. الرفض بيتسجل في التدقيق.
const PV_IP_HITS = new Map(), PV_IP_MAX = 5, PV_IP_WIN = 15 * 60000;
function pvIpRecent(ip) { const now = Date.now(); const a = (PV_IP_HITS.get(String(ip)) || []).filter((t) => now - t < PV_IP_WIN); PV_IP_HITS.set(String(ip), a); return a; }
function pvIpBlocked(ip) { return pvIpRecent(ip).length >= PV_IP_MAX; }
function pvIpNote(ip) { const a = pvIpRecent(ip); a.push(Date.now()); PV_IP_HITS.set(String(ip), a); }
// عدّاد أرقام فقط للـ429 — لا نسجل كل محاولة، بل نسجل حدوثها وقيمة العدّاد وقتها
function note429(ip, un, why) {
  try {
    const fs2 = require('node:fs'), path2 = require('node:path');
    const f = path2.join(D.DATA_DIR, 'login-429.log');
    const u = fails.get(ip + '|' + un) || { n: 0 }, a = fails.get(ip) || { n: 0 };
    fs2.appendFileSync(f, JSON.stringify({ at: new Date().toISOString(), why, user: String(un || '').slice(0, 40), ip_fails: a.n || 0, user_fails: u.n || 0 }) + '\n');
  } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:296' });}
}
// 2026-12-17 (بند 123): كود طوارئ للدخول لما قناة الإيميل تقع — من متغير بيئة، مقارنة ثابتة الزمن، مسجّل في التدقيق، ومحدود المحاولات
// دليل الإغلاق الكامل (ملف:سطر، بعد إعادة فتح 2026-12-17 لغياب مرجع متحقق):
//   - server.js:209-223 (هنا): _emgOK — كود الطوارئ من DIZIEL_EMERGENCY_CODE (16+ حرف)، timingSafeEqual، rate-limit 8 محاولات، تدقيق نجاح/فشل.
//   - server.js:1495 و1519: الموظف العادي من غير إيميل بيتوقف برسالة واضحة (مش استثناء) — الأدمن والتنفيذي مش فوق البوابة (بند 150).
//   - server.js:1910 + server.js:2120 (secAlertsFor) + public/app.js:1444: شريط «تنبيهات أمان» أحمر في لوحة تحكم الأدمن —
//     بيغطي: إيميل مش مظبوط · موظفين من غير إيميل/توثيق · أدمن من غير تطبيق توثيق · نسخة احتياطية قديمة/غير منزّلة · ملاذ الطوارئ (breakglass) شغال.
const _emgOK = (u, code, ip) => {
  try {
    const c = String(process.env.DIZIEL_EMERGENCY_CODE || '');
    if (c.length < 16) return false;                        // مقفول تمامًا لو المتغير مش مضبوط أو أقصر من 16
    if (failed('emg|' + ip, 8) || failed('emg|' + u.username, 8)) return false;
    const a = Buffer.from(String(code || '')), z = Buffer.from(c);
    if (a.length !== z.length || !require('node:crypto').timingSafeEqual(a, z)) {
      noteFail(ip, 'emg:' + u.username);
      try { D.audit(u.username, 'login_emergency_fail', 'users', u.username, { ip }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:312' });}
      return false;
    }
    try { D.audit(u.username, 'login_emergency_ok', 'users', u.username, { ip }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:315' });}
    return true;
  } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:317' }); return false; }
};
function noteFail(ip, un) { for (const k of [ip + '|' + un, ip]) { const r = fails.get(k) || { n: 0, t: 0 }; if (Date.now() - r.t > FAIL_WINDOW_MS) r.n = 0; r.n++; r.t = Date.now(); fails.set(k, r); } if (fails.size > 5000) for (const [k, v] of fails) if (Date.now() - v.t > FAIL_WINDOW_MS) fails.delete(k); }
// main 2026-12-17: نسجل UA والمسار والمنطقة على المحاولة الفاشلة أيضًا، وليس على النجاح فقط.
function failDetail(req, reason) { const h = (req && req.headers) || {}; return { reason, ua: String(h['user-agent'] || '').slice(0, 200), path: '/api/login', area: String(h['x-app-area'] || '').slice(0, 20) }; }

// ---------- field-level visibility / validation ----------
const SC = require('./scope'); const HR = require('./hr');
const canSeeFin = (u) => (M.PRICING || M.FINANCE).includes(u.role);   // 2026-12-07: الأسعار للمدير المالي والسيلز، وليس للمحاسب
const finSee = (u, f) => canSeeFin(u) || (!!f.see && f.see.includes(u.role));   // حقل مالي يراه دور إضافي (أسعار المورد للأوبريشن)
// D25 (قرار Main 2026-12-09): أي دور يقرر بلاغ عجز يجب أن يقرأ المبالغ التي يقررها. قراءة فقط — ومسار الكتابة (finSee) لم يتغير.
const shortageDecider = (u) => !!u && (u.role === 'admin' || u.role === 'accountant');
const finRead = (u, f) => finSee(u, f) || (!!f.decideRead && shortageDecider(u));
function visibleRow(e, row, u) {
  const def = M.entities[e]; const out = {};
  for (const f of def.fields) { if (f.hidden || (f.fin && !finRead(u, f)) || (f.not && f.not.includes(u.role))) continue; out[f.k] = row[f.k] ?? null; }
  if (e === 'operations') { const AK = ['owner_ok', 'owner_ok_at', 'owner_ok_by', 'owner_ok_note', 'driver_ok', 'driver_ok_at', 'driver_ok_by', 'driver_ok_note']; for (const k of AK) if (!(k in out)) out[k] = row[k] ?? null; }   // أعمدة موافقة المالك/قبول السواق: قراءة فقط — ليست في meta.js حتى لا تكون قابلة للكتابة من راوت التعديل العام
  // TRIP-LAST-SEEN-AGE (٢٥ ديسمبر ٢٠٢٦): كارت النقلة بيعرف الموقع متوقف من كام دقيقة (مصدر: truck_positions)
  if (e === 'operations') { try { Object.assign(out, require('./lastseen').ageOf(row.truck)); } catch (er) { require('./procsafe').note('swallowed_read', er, { where: 'server.js:335' }); out.last_seen_age_min = null; out.last_seen_stale = null; } }
  if (e === 'offers' && row.pay_schedule) out.pay_schedule = row.pay_schedule;   // 2026-12-11 (EX-000057): جدول السداد يوصل للشاشة
  // 2026-12-22 (أمر محمد 222124503 عبر main): الرقم القومي ما يوصلش كامل لغير الأدمن/الـHR — التقنيع هنا
  // بيغطي القايمة والطباعة والواجهة كلها من نقطة واحدة، من غير أي لمس لـpublic/app.js.
  if ('national_id' in out) out.national_id = require('./nidguard').forDisplay(out.national_id, u);
  if (row.nid_placeholder) out.nid_placeholder = 1;   // علم الرقم القومي المؤقت لازم يوصل للشاشة (2026-12-09)
  out.id = row.id; if (D.isTestVal(row.is_test)) out.is_test = 1; if (def.rowScoped) out.created_by = row.created_by || null; if (e === 'tasks') { if (out.status === 'منفذ') out.status = 'مكتملة'; out.scope = String(out.kind || '') === 'وظيفة دور' ? 'فريق AI' : 'شغل'; }
  return out;
}
// تفضيلات العرض لكل مستخدم (اللغة والثيم): عرض بس، ما بتغيّرش أي بيانات
const PREFS = { lang: ['ar', 'en'], theme: ['light', 'dark', 'system'] };
function prefsOf(u) { let p = {}; try { p = JSON.parse(u.prefs || '{}') || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:346' });} const o = {}; for (const [k, ok] of Object.entries(PREFS)) if (ok.includes(p[k])) o[k] = p[k]; return o; }
// منطقة الحساب الصح: client/supplier/driver للخارجيين، والموظف والوكيل staff/agent. بنرفض بس لو الترويسة معروفة ومختلفة؛ الفاضي أو المجهول يعدّي
// ١ يناير ٢٠٢٧ (قرار محمد — OWNER-HAS-NO-APP-AREA، الخيار ١): `owner` منطقة معروفة بتطبيق.
//   المالك (PARTY_OWNER_INDIV) كان بيتحسب supplier فيدخل بوابة المورد — ومكانه الطبيعي تطبيق الشريك.
const KNOWN_AREAS = ['client', 'supplier', 'driver', 'staff', 'agent', 'owner'];
function acctArea(u) {
  if (u.role === PT.ROLE) { const pa = D.getRow('parties', u.party || ''); const k = pa ? PT.kindOf(pa) : 'client';
    // 2026-12-15 (عطل حقيقي): حساب طرف نوعه «مورد» وله سجل وكيل كان يُحسب supplier فقط، فكان يأخذ 403 على /api/agent/*
    let isAg = false; try { isAg = !!D.db.prepare('SELECT 1 AS x FROM agents WHERE own_party=? OR code=? OR user_id=? LIMIT 1').get(String(u.party || ''), String(u.party || ''), u.id); } catch (e) { isAg = false; }
    if (isAg) return { home: 'agent', ok: ['agent', 'supplier', 'partner'] };
    // ١ يناير ٢٠٢٧ (OWNER-HAS-NO-APP-AREA): المالك منطقة مستقلة — بيدخل تطبيق الشريك، مش بوابة المورد.
    // ok فيها supplier كمان: تطبيق الشريك بيبعت المنطقة دي للمالكين الحاليين — مانكسرش اللي شغال.
    if (k === 'owner') return { home: 'owner', ok: ['owner', 'supplier', 'partner'] };
    return { home: k !== 'client' ? 'supplier' : 'client', ok: [k !== 'client' ? 'supplier' : 'client'] }; }
  if (u.role === DR.ROLE) return { home: 'partner', ok: ['partner', 'driver', 'supplier'] };
  if (u.role === OB.ROLE) { const kk = OB.kindOfUser(u); const k = ['driver', 'agent', 'supplier', 'staff'].includes(kk) ? kk : 'client'; return k === 'driver' ? { home: 'partner', ok: ['partner', 'driver', 'supplier'] } : { home: k, ok: k === 'agent' ? ['agent', 'supplier'] : k === 'staff' ? ['staff', 'agent'] : [k] }; }   // متقدّم الطلب: منطقته حسب نوع تسجيله؛ ومتقدّم الوكيل يقدر يشوف حالة طلبه من تطبيق الموردين
  if (u.role === AG.ROLE) return { home: 'agent', ok: ['agent', 'staff'] };
  // APP-AREA-MISMATCH-04 (١ يناير ٢٠٢٧): حساب دوره مش من أدوار التطبيقات الخارجية، لكن نوعه المعلن على الحساب
  //   (perms.kind) سائق/وكيل/مورد/عميل — كان بيتحسب «موظف» فياخد ٤٠٣ على تطبيقه الصح («app»:"staff").
  //   النوع المعلن بيحكم قبل السقوط لـstaff. حساب الموظف الحقيقي perms.kind فاضي ⇒ زي ما هو.
  const _k = OB.kindOfUser(u);
  if (['driver', 'agent', 'supplier', 'client'].includes(_k)) return _k === 'driver' ? { home: 'partner', ok: ['partner', 'driver', 'supplier'] } : { home: _k, ok: _k === 'agent' ? ['agent', 'supplier'] : [_k] };
  return { home: 'staff', ok: ['staff', 'agent'] };
}
function wrongApp(req, u) {
  const area = String(req.headers['x-app-area'] || '').toLowerCase(); if (!KNOWN_AREAS.includes(area)) return null;
  // AREA-DEFAULT-SUPPLIER-14 (١ يناير ٢٠٢٧، أمر محمد): تطبيق الشريك بيبعت supplier افتراضيًا — supplier و partner نفس التطبيق (٤ أدوار جوّاه)
  const ok = new Set(acctArea(u).ok);
  if (area === 'supplier') ok.add('partner');
  if (area === 'partner') ok.add('supplier');
  const a = acctArea(u); return ok.has(area) ? null : { error: 'هذا الحساب ليس على هذا التطبيق. افتح التطبيق الصحيح.', wrong_app: true, app: a.home };
}
function metaFor(u) {
  const mapCfg = (S0) => ({ tile_url: S0.tile_url || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', tile_attribution: S0.tile_attribution || '© OpenStreetMap', tile_max_zoom: +S0.tile_max_zoom || 19 });   // p54h46
  if ([PT.ROLE, DR.ROLE, OB.ROLE, AG.ROLE].includes(u.role)) {   // حسابات خارجية: أقل قدر من البيانات
    const S0 = D.getSettings(); const base = { entities: {}, settings: { company_name: S0.company_name, emergency_whatsapp: S0.emergency_whatsapp || '', contact_whatsapp_url: (S0.contact && S0.contact.whatsapp_url) || S0.contact_whatsapp_url || '' }, features: EX.FEATURES, map: mapCfg(S0) }; base.settings.brand_name = S0.brand_name || S0.company_name; const _NT = require('./notifytext'); const _nm = _NT.cleanName(u.name || u.username); const _nc = (String(u.name || '').match(/[A-Z]{2,4}(?:-[A-Z0-9]{1,6}){1,3}/) || [null])[0];
    const usr = { username: u.username, name: _nm, name_code: _nc, role: u.role, must_change: !!u.must_change, prefs: prefsOf(u), email: u.email || '', email_verified: !!u.email_verified, twofa_info: EX.FEATURES.twofa ? require('./otp').info(u.id) : null };   // UI-154: الإيميل وحالة التحقق بخطوتين لشاشة بيانات الحساب (الوكيل وغيرهم)
    // META-TRUCK-TYPES (٢٩ ديسمبر ٢٠٢٦): تطبيق العميل بيقرا الأنواع من /api/meta — كانت ناقصة.
    if (u.role === PT.ROLE) { try { const _S = D.getSettings(); const _ctt = require('./clienttrucktypes').clientTruckTypes((_S.lists && _S.lists.truck_types && _S.lists.truck_types.length) ? _S.lists.truck_types : (M.DEFAULT_LISTS.truck_types || [])); base.lists = Object.assign({}, base.lists || {}, { truck_types: _ctt }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:375' }); } }
    if (u.role === PT.ROLE) { const pa = D.getRow('parties', u.party || ''); const kind = pa ? PT.kindOf(pa) : 'client'; return Object.assign(base, { portal: true, app: kind === 'client' ? 'client' : 'supplier', /* crtypes-consume */ lists: Object.assign({}, base.lists || {}, kind === 'client' ? { client_report_types: (D.getSettings().lists || {}).client_report_types || M.DEFAULT_LISTS.client_report_types } : { incident_types: (D.getSettings().lists || {}).incident_types || [] })   /* ٢٩ ديسمبر ٢٠٢٦: دمج مش استبدال — ده كان بيمسح truck_types اللي فوقه */, user: Object.assign(usr, { role_name: 'حساب طرف', party: u.party, kind }) }); }
    if (u.role === DR.ROLE) return Object.assign(base, { driver: true, app: 'driver', user: Object.assign(usr, { role_name: 'سائق', driver: u.party, phone_verified: !!u.phone_verified, phone_masked: require('./codes').pvState(u).phone, pv_locked: require('./codes').pvLocked(u), pv_grace: require('./codes').pvGraceOf(u) }) });
    if (u.role === AG.ROLE) return Object.assign(base, { agent: true, app: 'agent', user: Object.assign(usr, { role_name: 'وكيل ديزل', agent: u.party }) });
    const kind = OB.kindOfUser(u); return Object.assign(base, { applicant: true, app: kind, user: Object.assign(usr, { role_name: 'حساب تحت المراجعة', kind }) });
  }
  if (u.role === PG.ROLE) return PG.meta(u, prefsOf(u), optsOf);   // شريك الشركة: الشاشات والأعلام من منح المالك فقط (قرار 50289457/50300692، p54h18)
  const L = lists(); const S = D.getSettings(); const ents = {};
  for (const [k, def] of Object.entries(M.entities)) {
    if (!PERM.can(u, 'screen:' + k + ':view', { method: 'GET' })) continue;   // PERM-SINGLE-SOURCE: نفس شرط H12 (role_full + منحة صريحة) — من الجدول الواحد
    ents[k] = { title: def.title, groups: def.groups || {}, hiddenGroups: def.hiddenGroups || [], badge_status: def.badge_status || {}, defaultSort: def.defaultSort || 'code', system: !!def.system,
      can: { create: def.create.includes(RL.gateRole(u)), update: def.update.includes(RL.gateRole(u)), del: def.del.includes(RL.gateRole(u)) },   // H12
      fields: def.fields.filter(f => !f.hidden && !(f.fin && !finRead(u, f)) && !(f.not && f.not.includes(u.role))).map(f => ({ k: f.k, l: f.l, t: f.t, computed: !!f.computed, req: !!f.req, reqNew: !!f.reqNew, auto: !!f.auto, group: f.group || null, filter: f.filter || null, badge: f.badge || null, badBad: !!f.badBad, ref: f.ref || null, free: !!f.free, refTypes: f.refTypes || null, refRoles: f.refRoles || null, def: f.def ?? null, hint: f.hint || null, cur: f.cur || null, lock: !!f.lockAfterCreate, imm: !!f.imm, noform: !!f.noform, fin: !!f.fin, opts: optsOf(f), dep: f.dep || null, w: f.w || null,
        editable: !f.computed && !f.auto && (f.edit || def.editDefault || def.update).includes(u.role) })) };
  }
  const confSet = !['admin', 'executive', 'accountant'].includes(u.role);   // الإعدادات الحساسة (عمولة ديزل، الضرائب المستقطعة، حدود الائتمان) لا تُرسل لغير الإدارة والحسابات
  const staffMeta = { app: 'staff', map: (() => { const S1 = D.getSettings(); return { tile_url: S1.tile_url || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', tile_attribution: S1.tile_attribution || '© OpenStreetMap', tile_max_zoom: +S1.tile_max_zoom || 19 }; })(), entities: ents, user: { twofa_info: EX.FEATURES.twofa ? require('./otp').info(u.id) : null, prefs: prefsOf(u), username: u.username, name: require('./notifytext').cleanName(u.name || u.username), name_code: (String(u.name || '').match(/[A-Z]{2,4}(?:-[A-Z0-9]{1,6}){1,3}/) || [null])[0], role: u.role, is_owner: require('./backupx').ownerNames().includes(String(u.username).toLowerCase()), role_name: require('./backupx').ownerNames().includes(String(u.username).toLowerCase()) ? 'المالك' : M.ROLES[u.role_full || u.role], role_full: u.role_full || u.role, lead: !!u.lead, dept: M.DEPTS[u.role] || null, approves: SC.approves(u), money_boss: SC.moneyBoss(u), acct_approve: SC.acctApprove(u), party_sides: SC.partySides(u), employee: u.employee || null, profile: require('./profile').of(u), manager: EX.isMgr(u), finance: EX.isFin(u), money: M.MONEY.includes(u.role), pw_min: require('./password').isStaffRole(u.role) ? require('./password').STAFF_MIN : require('./password').USER_MIN, sees_prices: canSeeFin(u), rating_tabs: require('./rating').tabs(u), quotes: QT.caps(u), sees_supplier: QT.seeS(u), price_log: PL.sides(u), sales_quotes: SQ.caps(u), hr: HR.caps(u), twofa: !!u.totp_enabled, must_change: !!u.must_change, phone_verified: !!u.phone_verified, it_perms: u.role === 'admin' ? require('./itperms').mapFor(u) : null }, roles: M.ROLES, roles_disabled: require('./salesflag').disabledRoles(), roles_hidden: require('./salesflag').hiddenRoles(), sales_enabled: require('./salesflag').enabled(),
    settings: { insurance_approval: S.insurance_approval || { ok: false }, vehicle_required_docs: S.vehicle_required_docs || { '*': ['ترخيص'] }, quote_commission_pct: M.quoteMarkup(S), dzl_comm_pct: S.dzl_comm_pct, agent_commission_pct: require('./pricelayer').agentCommission('single').pct, insurance_pct: require('./pricelayer').ownerInsuranceCfg().pct, insurance_base: require('./pricelayer').ownerInsuranceCfg().base, terms_version: S.terms_version || '', terms_version_date: S.terms_version_date || '', admin_fee_pct: S.admin_fee_pct, client_markup_pct: require('./pricelayer').clientMarkupPct(), insurance_reserve_pct: require('./pricelayer').insuranceReservePct(), insurance_mode: require('./pricelayer').insuranceMode(), insurance_fixed_amount: require('./pricelayer').insuranceFixedAmount(), diesel_commission_pct: require('./pricelayer').dieselCommissionPct(), commission_pct: (require('./pricelayer').settingsCommissionPct() != null ? require('./pricelayer').settingsCommissionPct() : require('./ratedefaults').DEFAULT_COMM_PCT), commission_base: require('./pricelayer').commissionBaseCfg(), driver_pct: require('./pricelayer').driverPct(), commission_bases: require('./pricelayer').COMMISSION_BASES, price_component_bearers: (() => { try { return require('./clientprice').settingsBearers(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:392' }); return {}; } })(), component_bearer_opts: ['العميل', 'المالك', 'ديزل'], paper_bol_fee: (() => { try { return require('./bolfee').defaultFee(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:392' }); return S.paper_bol_fee; } })(), quote_cancel_minutes: S.quote_cancel_minutes, pricing_factor: S.pricing_factor != null ? S.pricing_factor : 1, gps_required_on_pod: S.gps_required_on_pod === true, truck_type_factor: S.truck_type_factor || {}, base_currency: M.BASE_CUR, vat_rate: S.vat_rate, wht_client_rate: S.wht_client_rate || 0, wht_supplier_rate: S.wht_supplier_rate || 0, alert_days: S.alert_days, credit_warn: S.credit_warn, idle_days: S.idle_days, password_policy: (() => { try { return require('./pwpolicy').cfg(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:392' }); return { partner: 8, staff: 16 }; } })(), company_name: S.company_name, brand_name: S.brand_name || S.company_name, emergency_whatsapp: S.emergency_whatsapp || '', sos_phone: S.sos_phone || '', require_2fa: !!S.require_2fa, drvgate_enabled: !!S.drvgate_enabled, drvgate_drivers: S.drvgate_drivers || [], google_client_id: S.google_client_id || '', company_address: S.company_address || '', company_tax_id: S.company_tax_id || '', company_cr: S.company_cr || '', company_hours: S.company_hours || '', waybill_terms: S.waybill_terms || '', agreement_terms: S.agreement_terms || '', quote_valid_days: S.quote_valid_days ?? 15, eta_factor: S.eta_factor, unit_weight_ton: S.unit_weight_ton, det_rate_unit: S.det_rate_unit || '', det_free_hours_load: S.det_free_hours_load || '', det_free_hours_unload: S.det_free_hours_unload || '', det_rate_amount: S.det_rate_amount, det_rate_bearer: S.det_rate_bearer || '', det_block_hours: S.det_block_hours || 6, det_round: S.det_round || 'block', truck_type_min_tons: (S.truck_type_min_tons && typeof S.truck_type_min_tons === 'object') ? S.truck_type_min_tons : M.TRUCK_MIN_TONS_DEFAULT, otp_breakglass_until: S.otp_breakglass_until || '', otp_channel: S.otp_channel || 'email', ai_staff_block: Array.isArray(S.ai_staff_block) ? S.ai_staff_block : require('./aistaff').DEFAULT_BLOCK, gl_approve_limit: S.gl_approve_limit, install_ledger_mode: require('./installmode').get(), install_ledger_modes: require('./installmode').MODES, installments_per_entity: (() => { try { return require('./installments').cfg().perEntity === true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:392' }); return false; } })() },   // بند 500: عشان شاشة الإعدادات تقدر تعرض القيمة المحفوظة فعلاً، مش الافتراضي بس
    features: EX.FEATURES, attach: { entities: M.ATTACH_ENTITIES, kinds: M.FIXED.attach_kinds }, lists: L, party_prefix: M.PARTY_TYPES,
    fin_test_key: (() => { try { return require('./fintestkey').status(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:394' }); return { active: false }; } })(),   // بند 433: شريط أحمر لكل الموظفين وقت ما يكون المفتاح المؤقت (ساعة) شغال على بيئة التيست — على البرود دايمًا active:false
    is_test_env: (() => { try { return !!require('./fintestkey').ON(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:395' }); return false; } })() };
  if (confSet) for (const k of ['quote_commission_pct', 'dzl_comm_pct', 'admin_fee_pct', 'commission_pct', 'commission_base', 'price_component_bearers', 'agent_commission_pct', 'insurance_pct', 'insurance_base', 'wht_client_rate', 'wht_supplier_rate', 'credit_warn', 'idle_days', 'quote_cancel_minutes', 'require_2fa']) delete staffMeta.settings[k];
  staffMeta.ext_gates = require('./extgates').list();   // ٢١ ديسمبر ٢٠٢٦: حالة مفاتيح الميزات الخارجية التسع (الشاشة بتعرضها)
  return staffMeta;
}
// أرقام عربية (٠-٩) وفواصل عربية تُقبل في أي خانة رقمية
const normNum = (v) => String(v).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/٫/g, '.').replace(/[,٬\s]/g, '');
function coerce(f, v) {
  if (v === '' || v === undefined || v === null) return null;
  if (NUMT.has(f.t)) {
    let n;
    if (typeof v === 'number') n = v;
    else { const raw = normNum(v); const pc = raw.endsWith('%'); const t = pc ? raw.slice(0, -1) : raw; if (!/^-?(\d+\.?\d*|\.\d+)$/.test(t)) throw bad(`${f.l}: يجب أن يكون رقمًا`); n = parseFloat(t); if (pc) { if (f.t !== 'pct') throw bad(`${f.l}: يجب أن يكون رقمًا`); n = n / 100; } }
    if (!Number.isFinite(n)) throw bad(`${f.l}: يجب أن يكون رقمًا`);
    if (n < 0) throw bad(`${f.l}: لا يقبل سالب`);
    if (f.t === 'pct' && n > 1) throw bad(`${f.l}: النسبة بين 0 و 100%`);
    if (f.t === 'rating' && (n < 1 || n > 5)) throw bad(`${f.l}: من 1 إلى 5`);
    if (f.t === 'int') return Math.trunc(n);
    return n;
  }
  if (f.t === 'date') { const s = String(v).trim(); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw bad(`${f.l}: تاريخ غير صحيح`); return s; }
  const s = String(v).trim(); if (f.len && s && s.length !== f.len) throw bad(`${f.l}: يجب أن يكون ${f.len} رقمًا`); return s || null;
}
function checkRef(e, f, code, comp, u, opts) {
  if (!code) return;
  // 2026-12-15 (إصلاح 500 على POST /api/operations): المرجع قد يكون جدولًا وليس كيانًا (مثل places)،
  // فـ comp.R[ref] بيبقى undefined والكود كان بيفشل بـ.find على undefined. المرجع الغير-كيان بيتقرا من جدوله.
  const rows = comp.R[f.ref];
  let r = Array.isArray(rows) ? rows.find(x => x.code === code) : null;
  // 2026-12-21 (بلاغ فورم النزاعات): الصف قد يكون موجودًا في القاعدة ومش محمّل في الموديل
  //   (موديل مقيّد/مقسّم لموظف) — كان بيرجع «غير موجود» على نقلة حقيقية. بنقرا الصف من جدوله الأول،
  //   وبعدها فحص الرؤية تحت هو اللي يقرر. الصف اللي مش في القاعدة فعلًا بيفضل «غير موجود».
  if (!r) { try { r = D.db.prepare('SELECT * FROM "' + String(f.ref).replace(/"/g, '') + '" WHERE code=?').get(code); } catch (err) { require('./procsafe').note('swallowed_read', err, { where: 'server.js:427' }); r = null; } }
  if (!r) { let ar = null; try { ar = D.db.prepare('SELECT is_archived FROM "' + f.ref + '" WHERE code=?').get(code); } catch (err) { require('./procsafe').note('swallowed_read', err, { where: 'server.js:428' }); } throw bad(ar && ar.is_archived ? `${f.l}: الكود ${code} مؤرشف — غير صالح للربط. أرجعه من الأرشيف أولًا.` : `${f.l}: الكود ${code} غير موجود`); }   // 2026-12-08: رسالة واضحة بدل «غير موجود» لما الصف يكون مؤرشف
  const _see = SC.safeSee(f.ref, r, u, comp);   // ٢٢ ديسمبر ٢٠٢٦: الفشل = مفيش رؤية (كان _see = true في catch)
  // ٢٥ ديسمبر ٢٠٢٦ (UJ-DISP-LINK-01): ربط النزاع بالنقلة كان بيرفض نقلة موجودة (OP-2026-129001) لأن
  //   فحص الرؤية بيرجّع false على موظف نطاقه مقسّم، فكانت بترجع «غير موجود» على صف موجود.
  //   الاستثناء **ضيّق ومقصود**: كيان النزاعات (incidents) وحقل النقلة بس — الوجود في القاعدة كفاية،
  //   والرؤية تتسجل في التدقيق (ref_link_out_of_scope) بدل ما ترفض. باقي الكيانات والليدجر زي ما هي.
  const _incOp = (e === 'incidents' && f.k === 'operation');
  if (!_see && _incOp) { try { D.audit(u && u.username, 'ref_link_out_of_scope', 'incidents', code, { field: f.k, ref: f.ref }); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'server.js:435' });} }
  if (!_see && !_incOp && !(e === 'ledger' && f.k === 'offer' && M.FINANCE.includes(u.role))) throw bad(`${f.l}: الكود ${code} غير موجود`);   // الحسابات بتسجّل دفعات على أمر الشغل من غير ما تشوف العروض   // سجل خارج شغل المستخدم = غير موجود بالنسبة له
  const blk = AP.refBlocked(e, f, r); if (blk && !(e === 'offers' && f.k === 'client' && r.approval === AP.PENDING)) throw bad(`${f.l}: ${code} ${blk}`);   // عرض لعميل لسه معلّق (عميل محتمل اتسجّل وقت أول عرض): العرض بيتسجّل معلّق معاه
  const _selfParty = !!(opts && opts.selfParty && e === 'offers' && f.k === 'client' && String(opts.selfParty) === String(code));   // WP-01: الوكيل بيطلب على طرفه هو (نوعه مورد) — الشروط بتتحدد في partyroles
  if (f.refTypes && !f.refTypes.includes(r.type) && !_selfParty) throw bad(`${f.l}: الكود ${code} نوعه (${r.type}) ولا يناسب هذا الحقل`);
  if (f.refRoles && !f.refRoles.includes(r.role)) throw bad(`${f.l}: ${r.name} وظيفته (${r.role}) ولا تناسب هذا الحقل`);
}
// خانة المقطورة تقبل كود المقطورة أو رقم لوحتها (بأي شكل كتابة)
function trailerRef(v, comp) { if (comp.maps.trl.get(v)) return v; const k = ID.plateKey(v); const hit = k ? comp.R.trailers.filter(t => ID.plateKey(t.plate) === k) : []; if (hit.length === 1) return hit[0].code; throw bad(`لا توجد مقطورة مسجّلة بالرقم (${v}). إن كانت مقطورة جديدة فسجّلها من زر (إضافة مقطورة).`); }
// شاحنة كاملة: مقطورة جديدة تتسجل مع القاطرة في نفس الحفظ، تاخد كود مقطورة تلقائي وتتربط بنفس القاطرة. المورد مورد القاطرة، والمالك مالكها لو ما اتكتبش غيره
const NEW_TRAILER = ['plate', 'type', 'tons', 'axles', 'chassis', 'year', 'len_m', 'width_m', 'height_m', 'license_exp', 'insurance_exp', 'owner', 'notes'];
function newTrailerFor(b, u, truck, opts) {
  const nt = b.new_trailer; if (!nt || typeof nt !== 'object') return null;
  if (!PERM.can(u, 'screen:trailers:create', { path: 'raw' })) throw forbid('تسجيل المقطورات لقسم الموردين والأسطول والإدارة');   // PERM-SINGLE-SOURCE
  if (b.trailer) throw bad('اختر مقطورة مسجّلة أو سجّل مقطورة جديدة، وليس الاثنين معًا');
  const inp = { supplier: truck.supplier, owner: truck.supplier || truck.owner1 || null };   // OWNER-ONE-FIELD: العمود الأساسي الأول for (const k of NEW_TRAILER) if (nt[k] != null && nt[k] !== '') inp[k] = nt[k];
  return prepare('trailers', inp, u, null, opts || {}).out;
}
// اعتماد الكمية الفعلية بعد التحميل: مدير التشغيل، مدير الحسابات، والإدارة
const qtyBoss = (u, o) => SC.canApprove(u, 'operations', o) || SC.moneyBoss(u);
const TONS_MAX = 200;   // سقف منطقي لحمولة الرحلة الواحدة (طن) — نفس سقف حمولة الشاحنة
D.db.exec('CREATE TABLE IF NOT EXISTS sys_flags (k TEXT PRIMARY KEY, v TEXT, by_user TEXT, at TEXT, note TEXT)');
const lockdownRow = () => D.db.prepare("SELECT * FROM sys_flags WHERE k='lockdown'").get();
const lockdownOn = () => { const r = lockdownRow(); return !!(r && r.v === '1'); };   // PH-14-F16: الإغلاق الطارئ، افتراضيًا مطفي. المالك (admin) فقط يشغّله ولا يُقفل
const isLockOwner = (u) => { try { return !!u && require('./backupx').isOwner(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:459' }); return false; } };
// بوابة الدخول السريع للاختبار — مقفولة نهائيًا في برود ومحدودة بمضيف تيست (2026-12-09)
const FAST_LOGIN = () => process.env.DIZIEL_TEST_FAST_LOGIN === '1'
  && String(process.env.NODE_ENV || '').toLowerCase() !== 'production'
  && /test\.diziel\.app/i.test(String(process.env.LSNODE_ROOT || '') + ' ' + String(process.env.DATA_DIR || ''));
// LOGIN-BLOCKS-ON-MAIL-FAILURE (٢٥ ديسمبر ٢٠٢٦): مسار الدخول ما يستناش إرسال كود الإيميل من غير سقف.
// قبل كده كان `await CH.send(...)` جوّه /api/login — لو سيرفر الإيميل علّق، طلب الدخول علّق معاه
// وبعده /api/meta، والتطبيق قعد واقف لحد إعادة التشغيل. دلوقتي الإرسال بيتنافس مع مؤقت:
// عدّى السقف ⇒ الدخول بيرد 503 بدل ما يعلّق، والإرسال بيكمل في الخلفية (الكود يبقى صالح لو وصل).
const LOGIN_SEND_TIMEOUT_MS = (() => { const n = Number(process.env.DIZIEL_LOGIN_SEND_TIMEOUT_MS); return Number.isFinite(n) && n >= 200 ? Math.floor(n) : 5000; })();
function boundedSend(fn, ms) {
  let t = null;
  const cap = new Promise((resolve) => { t = setTimeout(() => resolve({ timedOut: true }), ms); if (t && t.unref) t.unref(); });
  const run = Promise.resolve().then(fn).then((ok) => ({ ok: !!ok })).catch(() => ({ ok: false }));
  return Promise.race([run, cap]).then((r) => { if (t) clearTimeout(t); return r; });
}
const STEPUP_ON = () => !FAST_LOGIN() || process.env.DIZIEL_TEST_STEPUP === '1';   // PH-14-F05: في الاختبار المحلي السريع بيتخطى إلا لو DIZIEL_TEST_STEPUP=1
const stepup = (u, b) => { if (!STEPUP_ON()) return; try { reauth(u, b); } catch (e) { const x = new HttpErr(400, (b && b.account_password) ? 'كلمة المرور غير صحيحة. هذا الإجراء حساس ويحتاج كلمة مرور حسابك.' : 'هذا الإجراء حساس: اكتب كلمة مرور حسابك للتأكيد.'); x.extra = { need_stepup: true }; throw x; } };
const reauth = (u, b) => { const row = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id); if (!row || !row.hash || !D.checkPw(String((b || {}).account_password || ''), row.salt, row.hash)) throw bad('اكتب كلمة مرور حسابك لتأكيد الإجراء الحساس'); };   // إعادة إدخال كلمة المرور قبل الإجراءات الحساسة (قرار المالك 51150381 عبر Main)
const ownerShield = require('./ownershield').shield;   // قرار المالك 50786816 · UJ-ADMIN-01: مصدر واحد (ownershield.js) — الحارس كان محلي وهنا بس، فمسار اعتماد الإيميل كان بيعدي من غيره
const qtyAsk = (u, code, qty, unit) => NT.safe(() => NT.notify(NT.staff(['operations', 'acc_mgr', 'admin', 'executive']).filter(id => id !== u.id), { title: 'كمية فعلية بانتظار الاعتماد', body: `${u.name || u.username} سجّل ${qty} ${unit} على النقلة ${code} بعد التحميل. اعتمدها أو ارفضها.`, url: '/staff/#/operations/' + code, tag: 'qty-' + code + '-pending' , type: 'trip'}));
// يرجع الكائن المُنقّى للحفظ
function creditGate(u, out, b, bad, opts) {   // credit-gate (2026-12-10): بوابة واحدة للحد الائتماني — المفتوح + قيمة الالتزام الجديد
  // قرار محمد 2026-12-25 (عبر main): الحد الافتراضي صفر والبوابة شغالة عند صفر — اتشال الـreturn اللي
  // كان بيعطّل البوابة كلها (CREDIT-GATE-IS-DOC-NOT-GATE). الكاش/عند التسليم مابيتقفلش (evaluate)،
  // والتجاوز بيتطلب له سبب مكتوب، وCREDIT_GATE_MODE=warn/off لسه بيوقفها لو احتجنا.
  opts = opts || {};
  let client = out && out.client ? out.client : null; let ofRow = null;
  if (!client && out && out.offer) { try { ofRow = D.getRow('offers', out.offer); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:487' });} client = ofRow && ofRow.client; }
  if (!client) return;
  const CG = require('./credit-gate');
  let ev = null;
  try { ev = CG.evaluate(client, ofRow ? CG.tripValue(out, ofRow) : CG.orderValue(out), { payTerms: out.pay_terms || (ofRow && ofRow.pay_terms) }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:491' }); ev = null; }
  // ٢٦ ديسمبر ٢٠٢٦ (fail-closed): `if (!ev) return;` كانت بتعدّي الطلب في السكوت لو حساب الحد وقع.
  // الحساب اللي ما اتحسبش = مش عارف ⇒ ٤٠٩، زي createguard.js وoffers-accept.js. وضع off بس هو اللي بيعدّي.
  if (!ev) {
    let _m0 = 'block'; try { _m0 = require('./credit-gate').mode(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:495' });}
    if (_m0 !== 'off') {
      const _e0 = new Error('بوابة الائتمان مش قادرة تحسب الحد للعميل ' + String(client) + ' — الطلب متوقف لحد ما الحساب يتظبط.');
      _e0.status = 409; _e0.code = 'CREDIT_GATE_UNREADABLE';
      try { D.audit((u && u.username) || 'system', 'credit_gate_unreadable', 'parties', String(client), { code: _e0.code }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:499' });}
      throw _e0;
    }
    return;
  }
  // ٢٥ ديسمبر ٢٠٢٦ ١٠:٤٩م (قرار محمد «منع مش تحذير»): ok:false ⇒ ٤٠٩ بالكود. وضع off بس هو اللي بيوقف المنع.
  // ١ يناير ٢٠٢٧ (CREDIT-LIMIT-PER-CLIENT-DEFAULT-ZERO): المنع بياخد قراره من collect.blockReason
  //   — نفس دالة مسار العرض (سطر ١٤٣١) — مش من ev.ok لوحده. ev.ok بيفضل true فوق الحد (اللي بيتغيّر
  //   هو over)، فالنقلة الجديدة كانت بتعدّي فوق الحد من الباب ده بينما العرض بيتمنع. قاعدة واحدة للاتنين.
  let _blk = { blocked: false, why: '' };
  try {
    _blk = require('./collect').blockReason(client, ofRow ? CG.tripValue(out, ofRow) : CG.orderValue(out), { payTerms: out.pay_terms || (ofRow && ofRow.pay_terms) });
  } catch (e) {
    require('./procsafe').note('swallowed_read', e, { where: 'server.js:creditGate.blockReason' });
    _blk = { blocked: true, why: 'تعذر حساب حد الائتمان — النقلة موقوفة احتياطيًا.' };
  }
  if (ev.ok === false || (_blk && _blk.blocked)) {
    let _m = 'block'; try { _m = require('./credit-gate').mode(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:506' });}
    if (_m !== 'off') {
      const _why = (ev.ok === false ? (ev.msg || '') : '') || (_blk && _blk.why) || 'تجاوز حد الائتمان';
      const _e = new Error(_why); _e.status = 409; _e.code = ev.code || 'CREDIT_LIMIT'; throw _e;
    }
  }
  if (ev.info === true) { try { D.audit(u && u.username || 'system', 'credit_info', 'parties', client, { open: ev.open, after: ev.after, limit: ev.limit, days: ev.credit_days || null, at: D.now() }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:509' });} return; }
  if (ev.warn !== true) return;         // صفر ائتمان أو مش أول التزام ⇒ مفيش أي حاجة
  try { D.audit(u && u.username || 'system', 'credit_warn', 'parties', client, { open: ev.open, order: ev.order, after: ev.after, limit: ev.limit, first: true, at: D.now() }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:511' });}
  return;
}
// 2026-12-11 (قرار محمد 94444938): مكان التحميل والتفريغ إجباريان في الطلب اليدوي (offers) — وليس في طلبات البوابة
function reqPlaces(e, out) {
  if (e !== 'offers') return;
  const a = String(out.from_place == null ? '' : out.from_place).trim();
  const b = String(out.to_place == null ? '' : out.to_place).trim();
  if (!a) throw bad('مكان التحميل مطلوب');
  if (!b) throw bad('مكان التفريغ مطلوب');
}
// 2026-12-22 (UJ-UNIT-01): «وحدة الحساب» في الفورم بتيجي من قايمة calc_units (طرق الحساب)،
// وخانة unit في السيرفر قايمتها price_units (طن/كيلو/متر/م3/لتر/عربية/بالتة). calc وunit حاجتين مختلفين:
// calc بيحدد أساس الكمية (وزن/عدد/مقطوع)، وunit بيحدد وحدة سعر الوحدة (unit_price). القيمة بتتحوّل بدل رفض ٤٠٠.
const UNIT_BY_CALC = { 'بالوزن (طن)': 'طن', 'بالعدد': 'عربية', 'بالنقلة (مبلغ مقطوع)': 'عربية', 'إيجار يومي': 'عربية', 'إيجار شهري': 'عربية' };
// DEF-337 (٣١ ديسمبر ٢٠٢٦، أمر main): «وحدة الحساب لازم تطابق طريقة الحساب» — calc:'بالعدد' + unit:'طن' مش منطقي.
// الوحدات المقبولة لكل طريقة حساب: الوزن يقبل طن أو كيلو، وأي طريقة «بالعدد/إيجار/مقطوع» أساسها عربية (لكل شاحنة).
const UNIT_OK_BY_CALC = { 'بالوزن (طن)': ['طن', 'كيلو'], 'بالعدد': ['عربية'], 'بالنقلة (مبلغ مقطوع)': ['عربية'], 'إيجار يومي': ['عربية'], 'إيجار شهري': ['عربية'] };
// UJ-UNIT-01: خريطة التحويل المنطقي بين وحدة معروفة وطريقة حساب. «بالته» و«بالتة» بيتوحّدوا
//   بـ_unitNorm (ة→ه) فالمفتاح واحد. غياب التحويل = الرفض ٤٠٠.
// كل طريقة حساب ليها وحدة أساسية (UNIT_BY_CALC) — أي وحدة **معروفة** ومش متوافقة بتتحوّل لها.
//   «كيلو» مع الوزن متوافق أصلًا فمش بيتحوّل (بيفضل كيلو زي ما هو).
const convertUnitFor = (calcKey, unit, allowed) => {
  const canon = UNIT_BY_CALC[calcKey];
  if (!canon) return null;
  const n = _unitNorm(unit);
  if (_unitNorm(canon) === n) return null;
  const known = Array.isArray(allowed) && allowed.some((x) => _unitNorm(x) === n);
  if (!known) return null;
  const okList = UNIT_OK_BY_CALC[calcKey] || [];
  if (okList.some((x) => _unitNorm(x) === n)) return null;   // متوافقة أصلًا
  // «كيلو» وحدة وزن صريحة: مالهاش تحويل منطقي لطريقة مش وزن ⇒ تفضل ٤٠٠ (مش تحويل صامت).
  if (n === _unitNorm('كيلو')) return null;
  return canon;
};
const _unitNorm = (v) => String(v == null ? '' : v).trim().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/\s+/g, ' ');
const unitFromCalc = (v) => { const s0 = _unitNorm(v); for (const k of Object.keys(UNIT_BY_CALC)) { if (s0 === _unitNorm(k)) return UNIT_BY_CALC[k]; } return null; };
const calcKeyOf = (v) => { const s0 = _unitNorm(v); return Object.keys(UNIT_OK_BY_CALC).find((k) => _unitNorm(k) === s0) || null; };
function prepare(e, input, u, existing, opts = {}) {
  let creditWarn = null;   // 2026-12-23: سبب بوابة الائتمان في وضع off/warn — بيرجع مع الرد ومش بيتحفظ
  // 2026-12-11 (قرار محمد): ربط تليجرام يُعمل من بوت الموردين بكود تحقق على الرقم فقط — أي محاولة كتابة من الفورم/الـAPI تُرفض وتُسجل
  if (e === 'parties' && input && Object.prototype.hasOwnProperty.call(input, 'telegram_chat_id')) {
    const nv = String(input.telegram_chat_id == null ? '' : input.telegram_chat_id), ov = String((existing && existing.telegram_chat_id) || '');
    if (nv !== ov) { try { D.audit((u && u.username) || 'system', 'party_tg_link_blocked', 'parties', (existing && existing.code) || '', { chat: nv.slice(0, 40) }); } catch (err) { require('./procsafe').note('swallowed_write', err, { where: 'server.js:537' });} throw bad('ربط تليجرام يتم من بوت الموردين بكود تحقق على الرقم — وليس من الفورم أو الـAPI.'); }
  }
  const def = M.entities[e]; const comp = K.computeAll(); const out = {}; const L = lists(); let after = null;
  // UJ-UNIT-01: قيمة «وحدة الحساب» الجاية من الفورم (طريقة حساب) بتتحوّل لوحدة قياس صحيحة، مش ٤٠٠ على كل طلب.
  if (e === 'offers' && input && input.unit != null && String(input.unit).trim() !== '') {
    const _uf = def.fields.find((f) => f.k === 'unit');
    // UNIT-DEAD-OPTIONS-01 (قرار main ١ يناير ٢٠٢٧): قايمة **التحقق** لازم تفضل كاملة (price_units)
    //   حتى بعد ما شيلنا الوحدات الميتة من قايمة الاختيار — وإلا «بالتة» تبقى «وحدة مش معروفة»
    //   وتتحوّل صامتًا (اللي اتمنع) بدل ما تترفض ٤٠٠ زي أي وحدة معروفة مش متوافقة.
    const _allowed = (M.DEFAULT_LISTS && Array.isArray(M.DEFAULT_LISTS.price_units) && M.DEFAULT_LISTS.price_units.length)
      ? M.DEFAULT_LISTS.price_units.slice()
      : (_uf ? optsOf(_uf) : []);
    const _uv = String(input.unit).trim();
    if (_allowed.length && !_allowed.includes(_uv)) {
      // DEF-337: «بالته» (ه) من قايمة الشاشة مقابل «بالتة» (ة) في price_units — نفس الوحدة بحرف مختلف.
      // بنطابق بالشكل المطبَّع (ة=ه، أ=ا) قبل أي رفض، فالفرق الإملائي مايقفلش طلب عميل.
      let _fx = unitFromCalc(_uv);
      if (!_fx) { const _hit = _allowed.find((x) => _unitNorm(x) === _unitNorm(_uv)); if (_hit) _fx = _hit; }
      if (_fx) {
        // بند AUDIT-NO-CODE (2026-12-25): السطر كان بيتكتب قبل إنشاء الطلب فعمود code فاضي،
        // والتحويل مش مربوط بأي طلب — لو غلط مكنتش تعرف على أنهي طلب حصل.
        // بنأجّله لـafter(code) اللي بيتنفّذ جوه نفس المعاملة بعد ما الطلب ياخد كوده.
        const _norm = { got: _uv, stored: _fx };
        const _prevAfterUnit = after;
        after = (code) => { if (_prevAfterUnit) _prevAfterUnit(code); try { D.audit((u && u.username) || 'system', 'offer_unit_normalized', 'offers', String(code || ''), _norm); } catch (e3) { require('./procsafe').note('swallowed_write', e3, { where: 'server.js:556' });} };
        input = Object.assign({}, input, { unit: _fx });
      }
    }
    // DEF-337: بعد تصحيح الإملاء، نتأكد إن الوحدة متوافقة مع طريقة الحساب الفعلية (الجديدة أو المخزّنة).
    {
      const _calcNow = String((input.calc != null ? input.calc : (existing && existing.calc)) || '').trim();
      const _ck = calcKeyOf(_calcNow);
      const _u2 = String(input.unit == null ? '' : input.unit).trim();
      if (_ck && _u2) {
        const _okList = UNIT_OK_BY_CALC[_ck] || [];
        if (!_okList.some((x) => _unitNorm(x) === _unitNorm(_u2))) {
          // UJ-UNIT-01 (قرار main ١ يناير ٢٠٢٧ — اختيار «أ»): وحدة قياس معروفة (من price_units) ومش متوافقة
          //   مع طريقة الحساب ⇒ رفض صريح بالوحدات المسموحة. ممنوع تصحيح صامت يغيّر وحدة صح اختارها المستخدم.
          //   الوحدة المش معروفة خالص تفضل على DEF-337 (تحويل للوحدة الأساسية + سطر audit).
          // UJ-UNIT-01 (قرار main ١ يناير ٢٠٢٧): وحدة معروفة + طريقة حساب معروفة ⇒ **حوّل**، مش ٤٠٠.
          //   الـ٤٠٠ تفضل بس لما مفيش تحويل منطقي. التحويل بيتسجل في التدقيق بكود الطلب.
          const _conv = convertUnitFor(_ck, _u2, _allowed);
          if (_conv) {
            const _rec3 = { got: _u2, stored: _conv, calc: _calcNow, why: 'unit_converted' };
            const _prev3 = after;
            after = (code) => { if (_prev3) _prev3(code); try { D.audit((u && u.username) || 'system', 'offer_unit_calc_fixed', 'offers', String(code || ''), _rec3); } catch (e6) {} };
            input = Object.assign({}, input, { unit: _conv });
          } else {
            const _knownUnit = _allowed.some((x) => _unitNorm(x) === _unitNorm(_u2));
            if (_knownUnit) throw bad('وحدة الحساب «' + _u2 + '» مش متوافقة مع طريقة الحساب «' + _calcNow + '» ومفيش تحويل منطقي لها. المسموح مع الطريقة دي: ' + _okList.join(' · ') + '.');
            const _canonU = UNIT_BY_CALC[_ck];
            const _prev2 = after; const _rec2 = { got: _u2, stored: _canonU, why: 'calc_mismatch', calc: _calcNow };
            after = (code) => { if (_prev2) _prev2(code); try { D.audit((u && u.username) || 'system', 'offer_unit_calc_fixed', 'offers', String(code || ''), _rec2); } catch (e4) {} };
            input = Object.assign({}, input, { unit: _canonU });
          }
        }
      }
    }
  }   // after(code): يُنفَّذ داخل نفس معاملة الحفظ
  // بند CARGO-FREE-TEXT (2026-12-25): نص البضاعة حر، فـ«بضاعة عامة» و«بضائع عامة» كانوا نوعين بحرف واحد.
  // بنوحّد الكتابة المعروفة للنوع الرسمي، والنص اللي مش معروف بيفضل زي ما هو (حر)، والتوحيد بيتسجل بكود الطلب.
  if (e === 'offers' && input && input.cargo != null && String(input.cargo).trim() !== '') {
    const _rawCargo = String(input.cargo).trim();
    const _hitCargo = require('./cargotypes').canonOf(_rawCargo);
    if (!_hitCargo) {
      // نص حر مش معياري: بيعدّي زي ما هو — من غير تخمين نوع — وبيتسجل عشان الخريطة تكبر بالدليل
      const _un = { cargo: _rawCargo.slice(0, 120) };
      const _prevAfterUn = after;
      after = (code) => { if (_prevAfterUn) _prevAfterUn(code); try { D.audit((u && u.username) || 'system', 'cargo_unmatched', 'offers', String(code || ''), _un); } catch (e5) { require('./procsafe').note('swallowed_write', e5, { where: 'server.js:585' }); } };
    }
    if (_hitCargo && _hitCargo.code !== _rawCargo) {
      // التدقيق بيتسجل بس لو النص اللي اتكتب مش اللافتة الرسمية (بديل معروف أو شكل مختلف) —
      // تحويل اللافتة الرسمية لكود هو المسار العادي، مش تغيير محتاج أثر.
      const _isCanonLabel = require('./cargotypes').normAr(_hitCargo.ar) === require('./cargotypes').normAr(_rawCargo);
      // قرار محمد ٢٥ ديسمبر: التخزين **كود** النوع، واللافتة العربية للعرض بس
      const _cargoNote = { got: _rawCargo, stored: _hitCargo.code, label: _hitCargo.ar };
      const _prevAfterCargo = after;
      if (!_isCanonLabel) after = (code) => { if (_prevAfterCargo) _prevAfterCargo(code); try { D.audit((u && u.username) || 'system', 'offer_cargo_normalized', 'offers', String(code || ''), _cargoNote); } catch (e4) { require('./procsafe').note('swallowed_write', e4, { where: 'server.js:594' }); } };
      else if (_prevAfterCargo) after = _prevAfterCargo;
      input = Object.assign({}, input, { cargo: _hitCargo.code });
    }
  }
  const nz = (v) => v != null && v !== '' && Number(v) !== 0; const sameNum = (a, b2) => (a == null || a === '') ? (b2 == null || b2 === '') : (b2 != null && b2 !== '' && +a === +b2);
  // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ١:٥٦ص): المحاسب المسؤول (scope.moneyBoss) بيعدّل سعر النقلة والنسب قبل أول دفعة.
  //   البوابة كانت بترفضه هنا قبل أي كتابة: حقول المال fin:true ورؤيتها للمدير المالي والسيلز بس (server.js:307)،
  //   فالمحاسب كان بياخد 403 «لا تملك صلاحية تعديل البيانات المالية» على نولون العميل — رغم إن مسار قفل السعر
  //   (server.js:683-699) بيعتبره صاحب الصلاحية قبل الدفعة. التوسيع محصور: الحقول دي، وmoneyBoss، وقبل أول دفعة.
  //   بعد أول دفعة القايمة المسمّاة في paygateauth [3,159] زي ما هي، وأي دور تاني (محاسب عادي/تنفيذي) زي ما كان.
  const MB_PRICE_FIELDS = { offers: ['price', 'unit_price'], operations: ['c_rate', 's_rate', 'agreed_price', 'unit_price'] };
  const mbPriceEdit = (f) => {
    try {
      const keys = MB_PRICE_FIELDS[e]; if (!keys || !f || !f.fin || !keys.includes(f.k)) return false;
      if (!SC.moneyBoss(u)) return false;
      const TSP = require('./tripsplit');
      // MONEYBOSS-AFTER-PAYMENT (١ يناير ٢٠٢٧، أمر main): كان محصور قبل أول دفعة. المحاسب المسؤول هو
      //   صاحب الصلاحية على السعر — بعد أول دفعة كمان، والسبب (لو اتبعت) بيتسجل في سجل التعديل.
      //   الحصر قبل الدفعة كان بيمنع اللي المفروض يعدّل، فالليدج يقف والناس تدور على طريق ملتو.
      //   (لو محمد عايزه محصور تاني، يرجع بسطر واحد هنا.)
      if (e === 'offers' && existing) {
        const ops = (() => { try { return D.db.prepare('SELECT code FROM operations WHERE offer=?').all(String(existing.code)).map((r) => r.code); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'server.js:613' }); return []; } })();
        if (ops.some((c) => TSP.hasFirstPayment(c))) return false;
      }
      return true;
    } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'server.js:617' }); return false; }
  };
  for (const f of def.fields) {
    if (f.computed || f.auto || f.noform) continue;
    if (!(f.k in input)) continue;
    // 2026-12-30 (قرار محمد 313616668): المكتب يسعّر — c_rate/s_rate على النقلة مسموحين لدور التشغيل،
    //   وكل كتابة من المكتب على سعر بيتسجل price_on_behalf في التدقيق (السعر اللي حدده المكتب ≠ اللي حدده المالك).
    const _opsPrice = (() => {
      try {
        if (e !== 'operations') return false;
        if (!['operations', 'ops_mgr'].includes(String(u.role || ''))) return false;
        if (!['c_rate', 's_rate'].includes(String(f.k || ''))) return false;
        const _changed = !existing || String(existing[f.k] ?? '') !== String(input[f.k] ?? '');
        if (_changed) { try { D.audit(u.username, 'price_on_behalf', 'operations', String((existing && existing.code) || ''), { field: f.k, before: existing ? (existing[f.k] ?? null) : null, after: input[f.k] ?? null, by_role: u.role }); } catch (x) { require('./procsafe').note('swallowed_write', x, { where: 'server.js:630' });} }
        return true;
      } catch (x) { require('./procsafe').note('swallowed_write', x, { where: 'server.js:632' }); return false; }
    })();
    if (!mbPriceEdit(f) && !_opsPrice && !require('./fieldgate').canWriteField(f, u, def, existing, opts)) {   // PORTAL-FAKE-SALES-ROLE: قايمة صريحة (allowFields) بدل رول مزوّر
      const _opsConv = (e === 'offers' && u.role === 'operations' && f.k === 'status' && String(input[f.k] || '') === 'تم الاتفاق');   // EX-092: مدير التشغيل يحوّل طلب معتمد لأمر شغل (المسار الضيق فوق بيمنع أي حقل تاني)
      // PRICE-ON-BEHALF-FIN-GATE (٣٠/١٢/٢٠٢٦): _opsPrice كان بيفتح بوابة mbPriceEdit بس، وبعدها بوابه f.fin
    //   كانت بترمي ٤٠٣ «لا تملك صلاحية تعديل البيانات المالية» لدور التشغيل (c_rate عنده fin:true). الاستثناء بيمشي هنا كمان
    //   — والكتابة مسجّلة price_on_behalf في التدقيق فوق.
    if (!_opsPrice && !_opsConv && ((f.fin && !finSee(u, f)) || (f.not && f.not.includes(u.role)))) throw forbid('لا تملك صلاحية تعديل البيانات المالية');   // حقل لا يراه المستخدم: الرفض واحد مهما كانت القيمة (لا يُستدل منه على القيمة المخزنة)
      if (!_opsConv && existing && String(existing[f.k] ?? '') !== String(input[f.k] ?? '')) throw forbid(`لا تملك صلاحية تعديل: ${f.l}`); if (!_opsConv) continue; }
    if (existing && f.lockAfterCreate && String(existing[f.k] ?? '') !== String(input[f.k] ?? '')) throw bad(`${f.l}: لا يمكن تغييره بعد الإنشاء${e === 'trucks' ? ' (استخدم طلب تغيير المورد)' : ''}`);
    if (existing && f.imm && String(existing[f.k] ?? '') !== String(input[f.k] ?? '')) throw bad(`${f.l}: لا يمكن تغييره بعد الإنشاء`);
    let v = coerce(f, input[f.k]); if (v !== null && f.t === 'ref' && f.ref === 'trailers') v = trailerRef(v, comp); out[f.k] = v;
    if (v !== null && f.t === 'select') { const o = optsOf(f); const _dyn = (f.opts === 'axle_cfg' && v) ? (() => { try { return !!D.db.prepare('SELECT 1 FROM axle_configs WHERE code=? AND active=1').get(String(v)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:644' }); return false; } })() : false; if (o && !o.includes(v) && !_dyn) { if (!f.free || v.length > 40) throw bad(`${f.l}: القيمة (${v}) ليست من القائمة`); const ls = D.getSettings().lists; D.setSetting('lists', Object.assign({}, ls, { [f.opts]: (ls[f.opts] || []).concat([v]) })); } }   // free (الوسم): القيمة الجديدة بتتضاف للقائمة
    if (v !== null && f.t === 'ref' && !(existing && String(existing[f.k] ?? '') === String(v))) checkRef(e, f, v, comp, u, opts);   // المرجع اللي ما اتغيّرش مش بيتفحص تاني
  }
    // UJ-CUSTODY-CAP: سقف عهدة التشغيل = الأقل بين ٦٠٪ من أجرة النقلة والمتحصّل المعتمد (قرار محمد 2026-12-22)
    // PAY-METHOD-LIST (سيناريو ٦، قرار محمد ٢٢ ديسمبر ٢٠٢٦): وسيلة السداد من القايمة — مش أي نص.
    // الحقل في meta معرّف text مش select، فتحقق القوايم العام (سطر 474) ماكانش بيشتغل عليه.
    if (e === 'offers' && 'pay_method' in out) require('./paymethod').assert(out.pay_method);
    // TRUCK-TYPE (قرار main ٢٢ ديسمبر ٢٠٢٦): نوع الشاحنة نوع معروف — و«تريلا» قيمة صحيحة (كود trailer).
    if (e === 'offers' && 'truck_type' in out) require('./trucktype').assert(out.truck_type, { previous: existing ? existing.truck_type : null });   // صارم على الإنشاء · متسامح مع النوع المخزّن عند التعديل
    if (e === 'custody') {
      // كان !existing بس: العهدة بتتسقّف وهي بتتعمل، وبعدين تتعدّل بـPUT لأي مبلغ — نفس السقف بيتلف من الباب الخلفي.
      const _eff = (k) => (k in out ? out[k] : (existing ? existing[k] : null));
      const _touched = !existing || ['amount', 'operation', 'side'].some((k) => k in out && String(out[k] ?? '') !== String(existing[k] ?? ''));
      if (_touched) require('./custodycap').assert({ amount: _eff('amount'), operation: _eff('operation'), side: _eff('side') }, u, { comp: comp });
    }
  {   // 2026-12-07 (قرار محمد): حد الائتمان وأيام السماح يحددهما مدير النظام فقط — بحراسة على السيرفر وليس في الواجهة فقط
    if (e === 'parties' && existing) {
      for (const k of ['credit_limit', 'credit_days']) {
        if (!(k in input)) continue;
        const oldV = existing[k] == null ? null : Number(existing[k]);
        const newV = input[k] === '' || input[k] == null ? null : Number(String(input[k]).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,\s]/g, ''));
        if (String(oldV) === String(newV)) continue;
        if (!PERM.can(u, 'settings:credit_limit')) throw forbid(k === 'credit_limit' ? 'حد الائتمان يُحدده مدير النظام فقط' : 'أيام السماح للسداد يُحددها مدير النظام فقط');   // PERM-SINGLE-SOURCE
        D.audit(u.username, 'credit_change', 'parties', existing.code, { field: k, from: oldV, to: newV, at: D.now() });
      }
    }
  }
  // CRM-LEAD-AUTOASSIGN-NON-SALES (٣١ ديسمبر ٢٠٢٦): الليد كان بيتسند للي أنشأه مهما كان دوره —
  //   فموظف أوبريشن أو محاسب بيفتح ليد بيبقى هو «مسؤول المبيعات» بتاعه. الإسناد التلقائي بقى
  //   لموظف المبيعات بس (دور sales/sales_mgr + سجل الموظف دوره «سيلز»)؛ غير كده الليد بيفضل بلا مسؤول
  //   لحد ما حد يسنده بدراية.
  if (e === 'leads' && !existing && !out.sales_emp && u && u.employee) {
    let _isSalesEmp = false;
    try {
      const _em = (K.computeAll().maps.emp || new Map()).get(String(u.employee));
      _isSalesEmp = ['sales', 'sales_mgr'].includes(String(u.role || '')) && !!_em && String(_em.role || '') === 'سيلز';
    } catch (err) { require('./procsafe').note('swallowed_read', err, { where: 'server.js:680' }); _isSalesEmp = false; }
    if (_isSalesEmp) out.sales_emp = u.employee;
  }
  if (!existing && ['drivers', 'parties'].includes(e)) {   // تتبع المستقطب: المصدر لا يُترك فارغًا، والمستخدم الذي سجّل يُسجل تلقائيًا
    if (!String(out.acquired_source || '').trim()) out.acquired_source = 'مباشر';
    if (!String(out.acquired_at || '').trim()) out.acquired_at = K.todayISO();
    if (u && u.username) out.acquired_by_user = u.username;
  }   // موظف السيلز ليس إجباريًا: إن كان فارغًا يأخذ موظف المستخدم الذي يسجل
  ID.canonize(e, out);   // شكل واحد للوحات والموبايلات قبل الحفظ
  if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(out.email)) throw bad('الإيميل: الشكل غير صحيح (مثال: name@company.com)');
  const full = Object.assign({}, existing || {}, out);
  // OFFER-BASIS (قرار محمد ٢٥٧٨٩٦٤٤٤ · ٢٦ ديسمبر): أساس السعر بيتشتق من وحدة الحساب وقت ما السعر يتحدد.
  // مفيش افتراضي ومفيش عمود جديد: طن ⇒ للطن · بالتة ⇒ للبالتة · عربية ⇒ للنقلة.
  // الوحدة الفاضية أو كيلو/متر/م3/لتر مع سعر ⇒ العرض يقف برسالة (أساسهم يتحدد في جلسة التسعير).
  if (e === 'offers' && +full.price > 0) {
    const _ou = String(full.unit || '').trim();
    const _b = (() => { try { return require('./pricelayer').unitBasis(_ou); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:696' }); return ''; } })();
    if (!_b) throw bad(_ou ? ('الوحدة «' + _ou + '» مالهاش أساس سعر — العرض يتسعّر بوحدة طن أو بالتة أو عربية.') : 'حدد وحدة الحساب (طن / بالتة / عربية) قبل تسعير العرض.');
  }
  // 2026-12-31 (قرار محمد 319276076 «ضيف»): عربية حالتها «موقوف» (وقف وثائق) ما تتسندش على نقلة.
  // الفحص قبل أي بوابة تانية في مسار الإسناد، والرسالة واحدة: «العربية موقوفة — راجع الوثائق»،
  // والرفض بيتسجل في التدقيق بسبب. العربية اللي عليها نقلة شغالة واتوقفت بعد الإسناد ما بتتقفلش (truckgate.js).
  if (e === 'operations' && String(full.truck || '').trim()) {
    try { require('./truckgate').assertAssign(full.truck, existing ? existing.truck : null, { user: u && u.username, op: (existing && existing.code) || null }); }
    catch (_tg) { if (_tg && _tg.status === 400) throw bad(_tg.message); throw _tg; }
  }
  // 2026-12-17 (أمر محمد عبر Main): لا إسناد سائق لأي نقلة إلا إذا وُجد الثلاثة متحققين معًا —
  // رخصة قيادة بتاريخ انتهاء ساري + رقم قومي ١٤ رقم سليم + صورة وجه معتمدة من الأدمن.
  // البوابة على مسار الحفظ نفسه (وليس الشاشة)، فترفض أي أحد ينادي الحفظ من خارج الشاشة،
  // ومستقلة عن مفتاح drvgate (المفتاح بقى للعرض بس). الرسالة بتقول الناقص بالاسم. التفاصيل في assigngate.js
  if (e === 'operations' && String(full.driver || '').trim() && (!existing || String(existing.driver || '') !== String(full.driver))) {
    try { require('./assigngate').assertAssign(full.driver, { today: K.todayISO() }); }
    catch (_ag) { if (_ag && _ag.status === 400) throw bad(_ag.message); throw _ag; }
  }
  // 2026-12-20 (أمر main): عربية برخصة منتهية أو غير مسجلة ما تتسندش على نقلة — البوابة على مسار الحفظ نفسه.
  // مابتلمسش نقلة شغالة على نفس العربية: الفحص بيتم بس لما العربية تتغيّر أو النقلة جديدة (truckAssignIssues).
  if (e === 'operations' && String(full.truck || '').trim()) {
    const _tl = require('./licgate').truckAssignIssues(full.truck, existing ? existing.truck : null, K.todayISO());
    if (_tl.length) throw bad(truckAssignMsg(_tl));
  }
  // 2026-12-09: نقطة التحميل ونقطة التفريغ ما يبقوش نفس المكان (في الطلب والنقلة)
  // WIZARD-DRAFT-PLACES (٢٩ ديسمبر ٢٠٢٦، أمر main): معالج الطلب بيحفظ خطوة بخطوة، والمسودة لازم تنحفظ قبل ما
  // الأماكن تتحدد (المكان في خطوة ٢). الشرط بيتطبق على العرض الجاهز مش على المسودة.
  const _draftOffer = e === 'offers' && String(full.status || '').trim() === 'مسودة';
  if (e === 'offers' && !_draftOffer && !String(full.from_place || '').trim()) throw bad('مكان التحميل مطلوب — اكتبه قبل الحفظ');
  if (e === 'offers' && !_draftOffer && !String(full.to_place || '').trim()) throw bad('مكان التفريغ مطلوب — اكتبه قبل الحفظ');
  if ((e === 'offers' || e === 'operations') && String(full.from_place || '').trim() && String(full.from_place || '').trim() === String(full.to_place || '').trim()) throw bad('نقطة التحميل ونقطة التفريغ ما ينفعش يكونوا نفس المكان.');
  // BOL-CLIENT-FROM-OFFER (٣١ ديسمبر ٢٠٢٦، أمر main): عرض من غير عميل ما يتحولش لنقلة.
  // البوليصة بتاعة العميل، وعرض بلا عميل = بوليصة بلا صاحب (بوليصتين كده على برود) — الرفض عند المصدر.
  if (e === 'operations' && String(full.offer || '').trim()) {
    const _of = comp.maps.off.get(String(full.offer).trim());
    if (!_of) throw bad('كود العرض «' + String(full.offer).trim() + '» مش موجود');
    if (!String(_of.client || '').trim()) throw bad('العرض ' + _of.code + ' بدون عميل — حدّد العميل على العرض أولًا، ثم حوّله إلى شحنة. البوليصة تخص العميل ولا يمكن إصدارها بلا مالك.');
  }
  if (e === 'trucks' && ('tare_tons' in out || 'payload_tons' in out)) {   // 2026-12-14: مصدر وتاريخ إدخال الوزن/الحمولة
    if ('tare_tons' in out) { const v = out.tare_tons; out.tare_src = (v == null || v === '') ? null : 'admin'; out.tare_at = out.tare_src ? D.now() : null; }
    if ('payload_tons' in out) { const v = out.payload_tons; out.payload_src = (v == null || v === '') ? null : 'admin'; out.payload_at = out.payload_src ? D.now() : null; }
  }
  // 2026-12-09: نسبة السماح في مطابقة كمية التحميل والتفريغ — كسر أكبر من صفر وأقل من 0.1، على كل مسارات حفظ الطلب
  if (e === 'offers' && full.weigh_tol != null && String(full.weigh_tol).trim() !== '') { const wt = Number(full.weigh_tol); if (!(wt > 0) || wt > 0.1) throw bad('نسبة السماح في مطابقة كمية التحميل والتفريغ يجب أن تكون كسر أكبر من صفر وأقل من 0.1 (0.003 = ٠٫٣٪ = ٩٠ كيلو على ٣٠ طن)'); }
  if (!existing) for (const f of def.fields) if (!f.computed && !f.auto && !f.noform && !(f.k in out) && f.def !== undefined && f.def !== null && ((f.edit || def.editDefault || def.create).includes(u.role) || !require('./fieldgate').canWriteField(f, u, def, existing, opts))) { out[f.k] = f.def === 'today' ? K.todayISO() : f.def; full[f.k] = out[f.k]; }   // UJ-PORTAL-FIELDS-01: حقل مطلوب له افتراضي والدور مش بيكتبه (زي «تاريخ العرض» من البوابة) بياخد افتراضيه بدل ما الإنشاء يقع بـ«مطلوب»
  // WIZ-DRAFT-REQ (٢٩ ديسمبر ٢٠٢٦): مسودة المعالج بتتحفظ قبل ما خطوة ١ تكمّل (تاريخ التسليم وغيره)، فالتحقق
  // الإجباري بيتأجل لحد الإرسال الفعلي. نفس منطق _draftOffer اللي فوق في مكان التحميل/التفريغ.
  for (const f of def.fields) if ((f.req || (f.reqNew && !existing)) && !f.computed && !f.auto && !f.noform && !_draftOffer && (full[f.k] === null || full[f.k] === undefined || full[f.k] === '')) throw bad(`${f.l}: مطلوب`);   // reqNew: مطلوب عند الإنشاء بس (السجلات القديمة تتصلح بالتدريج)
  ID.check(e, full, existing, comp, bad);   // ممنوع تكرار الموبايلات واللوحات والأرقام القومية وأسماء الشركات
  // بند 10: السائق مايمسكش رحلتين نشطين في نفس الوقت — رفض من السيرفر على كل مسارات الحفظ (إنشاء/تعديل/إسناد جماعي)
  // 2026-12-09 (I1): تأمين البضاعة — مبلغ التأمين مرفوض من غير شركة تأمين مسجلة على النقلة
  if (e === 'operations' && full.ins_price != null && +full.ins_price > 0) { const ic = String((full.ins_company != null ? full.ins_company : (existing ? existing.ins_company : '')) || '').trim(); if (!ic) throw bad('تأمين البضاعة: اكتب شركة التأمين (ins_company) قبل مبلغ التأمين — المبلغ لا يدخل الفاتورة بدونها'); }
  if (e === 'operations' && full.driver && K.ACTIVE.has(full.status)) {
    const other = comp.R.operations.find(o => o.driver === full.driver && K.ACTIVE.has(o.status) && (!existing || o.code !== existing.code));
    if (other) throw bad(`السائق ماسك رحلة نشطة: ${other.code} (${other.truck}) — اقفلها أو أسند لسائق آخر.`);   // سطرين بس على الموبايل، والتفاصيل في تفاصيل العملية
  }
  // VAT-BASE-OWNER-GUARD (٢٩ ديسمبر ٢٠٢٦، قرار محمد 300117696): وعاء الضريبة بيتغيّر من المبيعات/المدير المالي/admin بس
  if (e === 'operations' && 'vat_base_mode' in out) {
    const _vbmNew = String(out.vat_base_mode == null ? '' : out.vat_base_mode).trim();
    const _vbmOld = String((existing && existing.vat_base_mode) || '').trim();
    if (_vbmNew !== _vbmOld && !PERM.can(u, 'settings:tax_base')) throw forbid('وعاء الضريبة بيتغيّر من المبيعات أو المدير المالي أو مدير النظام بس');   // PERM-SINGLE-SOURCE
  }
  // ---- business rules ----
  // المقطورة: بتتربط بقاطرة واحدة. لو مربوطة بقاطرة تانية فاضية بتتنقل، ولو القاطرة التانية في رحلة جارية ممنوع.
  if (e === 'trucks' && ('type' in out) && String(out.type || '') !== String((existing && existing.type) || '')) {
    const _tg2 = require('./truckunit').typeGuard(out.type);
    if (!_tg2.ok) throw bad(_tg2.message);
  }
  if (e === 'trucks' && 'trailer' in out && out.trailer && (!existing || existing.trailer !== out.trailer)) {
    const other = comp.R.trucks.find(t => t.trailer === out.trailer && (!existing || t.code !== existing.code));
    if (other) { if (comp.R.operations.some(o => o.truck === other.code && ['جاري التنفيذ', 'تم التحميل', 'في الطريق'].includes(o.status))) throw bad(`المقطورة مربوطة بالقاطرة ${other.code} (${other.head_plate}) وهي في رحلة جارية`);
      const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.update('trucks', other.code, { trailer: null }, u.username); D.audit(u.username, 'trailer_move', 'trailers', out.trailer, { from: other.code, to: code }); }; }
  }
  // طريقة الحساب والكمية المتفق عليها: بتتاخد من العرض (أمر الشغل) وقت فتح النقلة. تغيير العرض بعدين لا يغيّر النقلات القديمة
  // DWELL-FEE-NOT-INVOICED (٢٥ ديسمبر ٢٠٢٦ — قرار محمد): نظام العطلة بيتثبت على النقلة وقت إنشائها.
  //   المفتاح مقفول/قبل التحويل → c_det (القديم) · مفتوح → dwell_fee (الجديد). التثبيت مقصود:
  //   لو رجعنا نسخة قديمة أو المفتاح اتغير، النقلة تفضل على النظام اللي بدأت بيه.
  if (e === 'operations' && !existing) { let _dwOn = false; try { _dwOn = require('./invoices').dwellInvoiceOn(); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:773' }); _dwOn = false; } out.dwell_system = full.dwell_system = _dwOn ? 'dwell_fee' : 'c_det'; }
  if (e === 'operations' && !existing) { const of9 = comp.maps.off.get(full.offer); if (of9) { if (!full.c_cur && of9.currency !== M.BASE_CUR) out.c_cur = full.c_cur = of9.currency; if (!full.s_cur && of9.s_currency !== M.BASE_CUR) out.s_cur = full.s_cur = of9.s_currency; if (!full.k_cur && of9.comm_currency !== K.curOf(full.c_cur)) out.k_cur = full.k_cur = of9.comm_currency; } }   // العملات من العرض (الفاضي = جنيه)
  // BOL-GATE-READS-OFFER-NOT-TRIP (٣٠/١٢/٢٠٢٦): القيمة المعلنة للبضاعة كانت بتفضل فاضية على النقلة المولودة من عرض
  //   (bol.js:507 بياخد trip.declared_value بس)، وبوابة البوليصة (bol.js:849) بتقف عليها. بننسخها من العرض وقت الإنشاء
  //   لو الحقل فاضي — ومش بنلمس قيمة كتبها حد.
  if (e === 'operations' && !existing && (full.declared_value == null || full.declared_value === '')) {
    try { const _ofv = comp.maps.off.get(full.offer); const _cv = _ofv ? _ofv.cargo_value : null;
      if (_cv != null && _cv !== '') { out.declared_value = full.declared_value = _cv; } } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'server.js:780' });}
  }
  // BOL-RECEIVER-FROM-OFFER (٣٠/١٢/٢٠٢٦): نفس عيب القيمة المعلنة — المستلم اللي بيتكتب على العرض
  //   عمره ما بيوصل للنقلة، وبوابة البوليصة (bol.js:160) بترفض الإصدار: «اسم المستلم مطلوب» + «رقم موبايل المستلم مطلوب».
  //   بننسخ الاسم والرقم من العرض وقت الإنشاء لو فاضيين — ومش بنلمس قيمة موجودة.
  if (e === 'operations' && !existing) {
    try { const _ofr = comp.maps.off.get(full.offer);
      if (_ofr) {
        if ((full.receiver_name == null || full.receiver_name === '') && _ofr.receiver_name) { out.receiver_name = full.receiver_name = _ofr.receiver_name; }
        if ((full.receiver_phone == null || full.receiver_phone === '') && _ofr.receiver_phone) { out.receiver_phone = full.receiver_phone = _ofr.receiver_phone; }
        if ((full.receiver_address == null || full.receiver_address === '') && _ofr.receiver_address) { out.receiver_address = full.receiver_address = _ofr.receiver_address; }
      } } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'server.js:791' });}
  }
  if (e === 'operations' && !existing) { const of0 = comp.maps.off.get(full.offer); if (of0) {
    // BOL-DECLARED-VALUE-NO-WRITER (٣٠/١٢/٢٠٢٦): القيمة المعلنة للبضاعة بتتنقل من العرض للنقلة أول مرة — وبعدها بتتكتب من المكتب/السيلز
    if ((full.declared_value == null || String(full.declared_value).trim() === '') && of0.cargo_value != null && String(of0.cargo_value).trim() !== '') { out.declared_value = full.declared_value = Number(of0.cargo_value); }
    if (of0.has_custody === 'نعم' && !('has_custody' in input)) out.has_custody = full.has_custody = 'نعم';
    if (of0.custody_hint != null && full.custody_hint == null) out.custody_hint = full.custody_hint = of0.custody_hint;
    if (of0.need_waybill === 'نعم' && !('need_waybill' in input)) out.need_waybill = full.need_waybill = 'نعم';
    if (full.need_waybill === 'نعم' && !full.paper_waybill_status) out.paper_waybill_status = full.paper_waybill_status = 'غير مطلوبة';   // ٢٥ ديسمبر (قرار محمد): رسم البوليصة الورقية ميتحصّلش تلقائيًا — الافتراضي «غير مطلوبة» والعميل هو اللي يطلب توصيل الورق
    if (of0.calc) { if (!full.calc) out.calc = full.calc = of0.calc; if (K.calcBasis(full) && !nz(full.qty_plan) && nz(of0.qty_plan) && full.calc === of0.calc) out.qty_plan = full.qty_plan = +of0.qty_plan; if (!full.bill_cycle && of0.bill_cycle && full.calc === of0.calc) out.bill_cycle = full.bill_cycle = of0.bill_cycle; }
  } }
  if (e === 'operations' && !existing && full.calc) { const of0 = comp.maps.off.get(full.offer) || {}; const basis = K.calcBasis(full); const tk = comp.maps.trk.get(full.truck); const q = tk ? QT.acceptedFor(full.offer, tk.supplier) : null; const none = (v) => v == null || v === ''; const viaClient = !!q && q.accepted_via === 'العميل' && q.client_price != null; let sr = null, cr = null;
    if (basis && !nz(full.qty_plan)) throw bad(`الكمية المتفق عليها قبل التحميل: مطلوبة مع طريقة الحساب (${full.calc}). اكتبها في العرض أو على النقلة.`);
    // نولون المورد من عرضه المقبول: عرض بالطن يُحسب بالوزن، وعرض للنقلة كلها يبقى مبلغًا مقطوعًا للمورد حتى لو كان العميل يُحاسب بالكمية
    const rt = QT.opRates(of0, q, full.calc, full.qty_plan);
    if (none(full.s_rate) && rt.s_rate != null) { sr = rt.s_rate; out.s_rate = full.s_rate = sr; if (rt.s_lump && !full.s_calc) out.s_calc = full.s_calc = M.CALC_LUMP; }
    // نولون العميل: سعر الوحدة من العرض (أو سعر الشاحنة ÷ الكمية)، وللمبلغ المقطوع سعر الشاحنة نفسه
    if (none(full.c_rate)) { cr = rt.c_rate; if (cr != null) out.c_rate = full.c_rate = cr; }
    if (sr != null || cr != null) { const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); if (sr != null) D.audit(u.username, 'quote_rate', 'operations', code, { quote: q.code, supplier: q.supplier, s_rate: sr, c_rate: viaClient && cr != null ? cr : undefined }); if (cr != null && !(viaClient && sr != null)) D.audit(u.username, 'offer_rate', 'operations', code, { offer: of0.code, price: +of0.price || null, c_rate: cr }); }; }
  }
  // 2026-12-10: نقلة بدون طريقة حساب (calc فارغ) = الوحدة غير معروفة. لا تعبئة تلقائية للنولون:
  // كانت بتحط سعر الشاحنة (أو سعر الشاحنة ÷ الوزن) في خانة سعر الوحدة، والعمود المحسوب بيضربه في الكمية فيطلع إجمالي وهمي (OP-2026-904 طلع 523,320 على عرض 17,444).
  // النولون يُسجل فقط لما تصبح الوحدة معروفة، أو لما يكتبه المستخدم بنفسه — ووقتها الحماية تحت ترفض الإجمالي في خانة الوحدة.
  if (e === 'operations' && !existing && !full.calc && ((full.s_rate == null || full.s_rate === '') || (full.c_rate == null || full.c_rate === ''))) { const tk = comp.maps.trk.get(full.truck); const q = tk ? QT.acceptedFor(full.offer, tk.supplier) : null; const of0 = comp.maps.off.get(full.offer); QT.unitGuard(full, of0, q, bad); }
  // بند العطلات: شروطه وسعر يومه (للعميل وللمورد) بتتاخد من العرض وقت فتح النقلة، وتغيير العرض بعدين لا يغيّر النقلات القديمة
  if (e === 'operations' && !existing) { const of0 = comp.maps.off.get(full.offer); if (of0 && K.detHas(of0)) { for (const [k, v] of [['det_on', of0.det_on || M.DET_PLACES[0]], ['det_free_load', of0.det_free_load], ['det_free_unload', of0.det_free_unload], ['det_free_load_s', of0.det_free_load_s], ['det_free_unload_s', of0.det_free_unload_s], ['c_det_rate', of0.det_rate], ['s_det_rate', of0.det_rate_s]]) if ((full[k] == null || full[k] === '') && v != null && v !== '') out[k] = full[k] = v; } }
  if (e === 'offers' || e === 'operations') { for (const k of ['det_free_load', 'det_free_unload', 'det_free_load_s', 'det_free_unload_s']) if (k in out && out[k] != null) { const n = +out[k]; if (!(n >= 0 && n <= 30) || Math.round(n * 2) !== n * 2) throw bad(`${def.fields.find(f => f.k === k).l}: اكتب عدد الأيام (صفر إلى 30، ويُقبل نصف يوم)`); }
    if (e === 'offers' && (nz(full.det_rate) || nz(full.det_rate_s) || nz(full.det_free_load) || nz(full.det_free_unload)) && !full.det_on) { out.det_on = full.det_on = M.DET_PLACES[0]; } }
  // العطلة بالساعات: نوع العربية ما يتمسحش وفيه ساعات، وأي تغيير في النوع أو أماكن العطلة على عطلة معتمدة يرجّعها للاعتماد
  // نوع العربية يُؤخذ من الشاحنة. التعديل اليدوي (أو مسحه) يحتاج سببًا، ويُسجل من/إلى/السبب/المستخدم
  if (e === 'operations' && (!existing || ['c_rate', 'qty_plan', 'calc', 'c_cur', 'offer'].some((k) => k in out && String(out[k] ?? '') !== String(existing[k] ?? '')) || ('c_vat' in out && (out.c_vat || '') !== (existing.c_vat || '')))) QT.priceGuard(full, comp.maps.off.get(full.offer), D.getSettings(), bad);
  // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد 257578153): قفل النقلة يبدأ من **أول دفعة مسجلة**، مش من «مقفلة مالياً».
  //   قبل الدفعة: الأدمن أو المحاسب المسؤول (scope.moneyBoss) بسبب مكتوب.
  //   بعد الدفعة: الـallowlist المسمّاة في paygateauth [3,159] بسبب مكتوب، وكل تعديل بيتسجل op_locked_edit.
  if (e === 'operations' && existing) {
    const _priceChg = ['c_rate', 'agreed_price', 's_rate'].filter((k) => k in out && String(out[k] ?? '') !== String(existing[k] ?? '') && !(out[k] !== null && existing[k] !== null && out[k] !== '' && existing[k] !== '' && +out[k] === +existing[k]));
    if (_priceChg.length) {
      const _why2 = String(input.price_override || '').trim();
      // ٢٦ ديسمبر ٢٠٢٦ (مراجعة كلود — بند ٢): فشل قراءة الدفعات = «فيه دفعة» مش «مفيش» — القفل مايتفتحش بالجهل.
      let _paid2 = true; try { _paid2 = require('./tripsplit').hasFirstPayment(existing.code); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:830' }); _paid2 = true; }
      if (_paid2) {
        const _allow = (() => { try { return require('./paygateauth').allowedIds(); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:832' }); return []; } })();
        if (!_allow.includes(Number(u && u.id))) throw forbid('النقلة عليها دفعة مسجلة: تعديل السعر أو النسب بعد القبض لمحمد أو المصرّح له في pay_gate_mode_authorized بس.');
        D.requireEditReason({ reason: _why2 }, { message: 'النقلة عليها دفعة مسجلة. للتعديل اكتب سبب (٥ أحرف على الأقل) في price_override.' });   // EDIT-REASON-ONE-GATE
        const _prev2 = after; after = (code) => { if (_prev2) _prev2(code); D.audit(u.username, 'op_locked_edit', 'operations', existing.code, { fields: _priceChg, reason: _why2.slice(0, 300), why: 'first_payment' }); };
      } else {
        if (!require('./scope').moneyBoss(u)) throw forbid('تعديل سعر نقلة قبل أول دفعة للأدمن أو المحاسب المسؤول بس.');
        // MONEYBOSS-REASON-NOT-A-GATE (١ يناير ٢٠٢٧، أمر main): **قبل** أول دفعة تعديل السعر مش بيغيّر دفتر —
        //   هو بيحدد اللي هيتحصّل. فالسبب هنا للتتبع مش للمنع: التعديل بيمشي، والسبب (لو اتبعت) بيتسجل
        //   في op_price_edit. **بعد** الدفعة القاعدة زي ما هي: allowlist + سبب إجباري (فرع فوق).
        // السبب بيتسجل لما يتبعت بس — مفيش سطر بسبب مخترع
        if (_why2.length >= 5) { const _prev3 = after; after = (code) => { if (_prev3) _prev3(code); D.audit(u.username, 'op_price_edit', 'operations', existing.code, { fields: _priceChg, reason: _why2.slice(0, 300) }); }; }
      }
    }
  }
  // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد): نسب التوزيع بتتجمّد على النقلة ساعة اتفاق السعر — على مسار الحفظ نفسه.
  //   قبل «مقفلة مالياً»: الصف بيتكتب/بيتحدّث. بعده: الصف مايتغيّرش (والـLOCKED_FIELDS فوق بتفضل زي ما هي).
  if (e === 'operations') {
    const _prevFR = after; const _lockedFR = !!(existing && String(existing.status || '') === 'مقفلة مالياً');
    after = (code) => { if (_prevFR) _prevFR(code);
      try { require('./tripsplit').freezeRates(code, { by: u && u.username, locked: _lockedFR }); }
      catch (e2) { try { require('./procsafe').note('swallowed_write', e2, { where: 'server.js:freezeRates' }); } catch (e3) { require('./procsafe').note('swallowed_read', e3, { where: 'server.js:849' });} } };
  }
  if (e === 'operations' && existing && 'det_kind' in out && (out.det_kind || '') !== (existing.det_kind || '')) { const why = String(full.det_kind_reason || '').trim(); if (!why || why === String(existing.det_kind_reason || '').trim()) throw bad('اكتب سبب تعديل نوع العربية يدوي (خانة «سبب تعديل نوع العربية يدوي»)');
    out.det_kind_reason = why.slice(0, 300); const kFrom = existing.det_kind || null, kTo = out.det_kind || null; const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.audit(u.username, 'det_kind_manual', 'operations', code, { from: kFrom, to: kTo, reason: why.slice(0, 300), truck_type: (comp.maps.trk.get(existing.truck) || {}).type || null }); }; }
  if (e === 'operations' && existing && K.detHoursRec(existing)) {
    const chg = ['det_kind', 'det_on', 'truck', 'from_place_id', 'to_place_id'].filter(k => k in out && (out[k] || '') !== (existing[k] || ''));
    if (chg.length && existing.det_review === M.DET_OK) { Object.assign(out, { det_review: M.DET_WAIT, det_review_by: null, det_review_at: null }, { det_hours_amt: null, det_hours_c_amt: null, det_hours_nights: null, det_hours_cfg: null, det_hours_s_cur: null, det_hours_c_cur: null, det_client: null, det_client_by: null, det_client_at: null, det_client_note: null });
      const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.audit(u.username, 'detention_reopen', 'operations', code, { changed: Object.fromEntries(chg.map(k => [k, { from: existing[k] ?? null, to: out[k] ?? null }])), amount_was: existing.det_hours_amt ?? null }); NT.safe(() => NT.notify(NT.staff(['operations', 'admin', 'executive']), { title: 'عطلة رجعت للاعتماد', body: `اتغيّر ${chg.map(k => ({ det_kind: 'نوع العربية', det_on: 'أماكن العطلة', truck: 'الشاحنة', from_place_id: 'مكان التحميل', to_place_id: 'مكان التعتيق' })[k]).join(' و')} على النقلة ${code}، فالعطلة بالساعات رجعت تنتظر الاعتماد.`, url: '/staff/#/operations/' + code, tag: 'det-' + code + '-back' , type: 'trip'})); }; } }
  if (e === 'operations' && !existing && !full.trailer_code) { const tk = comp.maps.trk.get(full.truck); if (tk && tk.trailer) out.trailer_code = full.trailer_code = tk.trailer; }
  if (e === 'trucks' || e === 'trailers') {
    for (const [k, l, mx] of [['len_m', 'طول التحميل', 30], ['width_m', 'العرض', 6], ['height_m', 'الارتفاع', 6]]) if (k in out && out[k] != null && !(+out[k] > 0 && +out[k] <= mx)) throw bad(`${l}: اكتب رقم بالمتر أكبر من صفر ولا يزيد عن ${mx}`);
    const pk = e === 'trucks' ? 'head_plate' : 'plate';
    if (pk in out && out[pk] != null && !(/[a-zA-Zء-ي]/.test(out[pk]) && /\d/.test(out[pk]))) throw bad(`${def.fields.find(f => f.k === pk).l}: يجب أن تحتوي على حروف وأرقام (مثال: ن ق ل 4521)`);
    const maxYr = new Date().getFullYear() + 1;
    if ('year' in out && out.year != null && (out.year < 1970 || out.year > maxYr)) throw bad(`سنة الصنع: يجب أن تكون بين 1970 و ${maxYr}`);
    if ('tons' in out && out.tons != null && !(out.tons > 0 && out.tons <= 200)) throw bad('الحمولة (طن): يجب أن تكون أكبر من صفر ولا تزيد عن 200');
    if ('axles' in out && out.axles != null && (out.axles < 1 || out.axles > 20)) throw bad('عدد المحاور: يجب أن يكون بين 1 و 20');
  }
  if (e === 'drivers') {
    if ('national_id' in out && out.national_id != null && !/^[23]\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\d{7}$/.test(out.national_id)) throw bad('الرقم القومي: يجب 14 رقم صحيح (يبدأ بـ 2 أو 3 وتاريخ ميلاد سليم)');
    for (const pk of ['phone', 'phone2']) if (pk in out && out[pk] != null && !/^(01[0125]\d{8}|\d{7,15})$/.test(out[pk])) throw bad(`${def.fields.find(f => f.k === pk).l}: رقم التليفون غير صحيح (مثال: 01XXXXXXXXX)`);
  }
  if (e === 'parties') {
    for (const pk of ['phone', 'phone2']) if (pk in out && out[pk] != null && !/^(01[0125]\d{8}|\d{7,15})$/.test(out[pk])) throw bad(`${def.fields.find(f => f.k === pk).l}: رقم التليفون غير صحيح (مثال: 01XXXXXXXXX)`);
    if ('tax_no' in out && out.tax_no != null) { const tx = String(out.tax_no).replace(/[-\s]/g, ''); if (!/^\d{9}$/.test(tx)) throw bad('رقم التسجيل الضريبي: يجب أن يكون 9 أرقام'); out.tax_no = tx; }
    if ('credit_days' in out && out.credit_days != null && (out.credit_days < 0 || out.credit_days > 365)) throw bad('مدة السداد: يجب أن تكون بين 0 و 365 يوم');
    // PH-19-F19: نوع العميل (شركة / فرد / مقاول) بيتحدد صريح. العميل الجديد الافتراضي «شركة» والباطن «مقاول»، فلا يتحسب فرد بضريبة شركة بالغلط
    if (!existing && String(full.type || '').startsWith('عميل') && !full.tax_class) out.tax_class = full.tax_class = full.type === 'عميل باطن' ? 'مقاول' : 'شركة';
    if ('tax_class' in out && out.tax_class != null && !M.FIXED.tax_classes.includes(out.tax_class)) throw bad('نوع العميل يجب أن يكون شركة أو فرد أو مقاول');
    // تقسيم الموردين (م٢): التصنيف للموردين فقط، إجباري عند الإنشاء، وتغيير تصنيف مورد عليه حركات مالية للإدارة فقط
    if (String(full.type || '') !== 'مورد') { if (full.supplier_class != null || 'supplier_class' in out) { out.supplier_class = full.supplier_class = null; } }
    else {
      const cls = full.supplier_class == null ? '' : String(full.supplier_class).trim();
      if (cls && !M.FIXED.supplier_classes.includes(cls)) throw bad('تصنيف المورد لازم يكون «عام» أو «فرد» أو «خدمة»');
      if (!existing && !cls) throw bad('اختار تصنيف المورد: «عام» أو «فرد» أو «خدمة» — التصنيف إجباري عند إنشاء مورد جديد');   // UJ-VENDOR-06: الرسالة كانت بتقول خيارين والقايمة ٣
      if (existing && cls && existing.supplier_class && cls !== existing.supplier_class) {
        const moved = (comp.R.ledger || []).some(r => !r._void && r.party === existing.code) || (comp.R.operations || []).some(o => o.supplier === existing.code);
        if (moved && !PERM.can(u, 'supplier:classify')) throw forbid('تغيير تصنيف مورد عليه حركات مالية للإدارة فقط');   // PERM-SINGLE-SOURCE
        const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.audit(u.username, 'supplier_class', 'parties', code, { from: existing.supplier_class, to: cls }); };
      }
    }
  }
  if (e === 'trucks') {
    { try { if (full.head_plate) { const _ps = require('./identity').plateShape(full.head_plate); out.plate_needs_review = _ps.needs_review ? 'نعم' : 'لا'; if (_ps.needs_review) D.audit(u && u.username, 'truck_plate_review', 'trucks', existing ? existing.code : (out.code || ''), { plate: String(full.head_plate), letters: _ps.letters, digits: _ps.digits, other: _ps.other }); } } catch (e0) { require('./procsafe').note('swallowed_write', e0, { where: 'server.js:892' });} }
    for (const k of ['head_plate']) { const dup = comp.R.trucks.find(t => t.head_plate && full[k] && t.head_plate.replace(/\s/g, '') === String(full[k]).replace(/\s/g, '') && (!existing || t.code !== existing.code)); if (dup) throw bad(`لوحة الرأس موجودة بالفعل (${dup.code})`); }
    if (full.owner1 && full.owner1 === full.owner2) throw bad('المالك 1 والمالك 2 يجب أن يكونوا مختلفين');
    // 2026-12-15 (قاعدة محمد): ممنوع تسجيل عربية على مالك من غير تليفون + بطاقة رقم قومي + تطابق اسم الرخصة
    { const _OG = require('./ownergate'); const _g = _OG.checkPayload(full);
      if (_g.enforce && !_g.ok) throw bad('ممنوع تسجيل العربية: ' + _g.violations.map((x) => x.ar).join(' · ') + ' — القاعدة: تليفون المالك + بطاقة الرقم القومي + اسم الرخصة مطابق لاسم البطاقة.');
      if (!_g.ok) { try { D.audit(u && u.username, 'owner_gate_violation', 'trucks', existing ? existing.code : (out.code || full.code || ''), { violations: _g.violations.map((x) => x.code), enforced: _g.enforce, create: !existing }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:898' }); } } }
  }
  // 2026-12-19: نوع الطرف إجباري — صف بنوع NULL بيوقّع computeAll كله
  if (e === 'parties' && !String(full.type || '').trim()) throw bad('نوع الطرف إجباري — اختر النوع قبل الحفظ');
  if (e === 'parties' && !existing && full.type && !(full.type in M.PARTY_TYPES)) throw bad('نوع الطرف غير صحيح');
  if (e === 'parties' && !SC.partyTypeOk(u, full.type)) throw forbid(u.role === 'sales' ? 'المبيعات تسجّل العملاء فقط. الموردين والملاك من قسم الموردين والأسطول.' : 'قسم الموردين والأسطول يسجّل الموردين والملاك والبروكر فقط. العملاء من قسم المبيعات.');
  if (e === 'leads') {
    if (full.stage === 'تم الفوز' && !full.client) throw bad('اختر مرحلة (تم الفوز) بعد ما تسجّل العميل المحتمل');
    if (existing && existing.client && full.stage !== 'تم الفوز') throw bad('هذا العميل المحتمل تم تحويله لعميل بالفعل');
    if (full.stage === 'مفقودة' && String(full.reason || '').trim().length < 4) throw bad('اكتب سبب الخسارة بوضوح (مثلًا: الرقم خطأ، أو لا نحتاج نقلًا، أو السعر مرتفع)');
    if (!existing && !full.source) throw bad('اختار مصدر العميل المحتمل');
  }
  if (e === 'interactions') {
    if (input.lead && u.role === 'accountant') throw forbid('المحاسب يسجل التواصل مع العملاء فقط');
    if (!!full.party === !!full.lead) throw bad('اختر عميلاً واحداً أو عميلاً محتملاً واحداً (وليس الاثنين)');
    if (full.lead && u.role === 'accountant') throw forbid('المحاسب يسجل التواصل مع العملاء فقط');
    if (full.next_date && full.date && full.next_date < full.date) throw bad('موعد المتابعة لا يسبق تاريخ التواصل');
    if (!existing) out.by = u.name || u.username;
  }
  if (e === 'offers' && ['مرفوض', 'ملغي'].includes(full.status) && !full.reason) throw bad('اكتب سبب الرفض / الإلغاء');
  // UJ-HAZ-02 (قرار محمد 2026-12-22): «الإعلان مسموح · التنفيذ مقفول» — عرض فيه إقرار مواد خطرة
  // مايعدّيش من «جديد» لمرحلة التسعير/الإسناد قبل ما موظف يحط تفويض الحمولة (تصريح كتابي متشاف بعين).
  if (e === 'offers') {
    const _hz = String(full.hazardous || '') === 'نعم';
    const _permit = String(full.permit_cargo_auth || '').trim() === 'نعم';
    const _stNow = String(full.status || '').trim();
    const _stWas = String((existing && existing.status) || 'جديد').trim();
    const _movesOn = !!_stNow && _stNow !== _stWas && !['مسودة', 'جديد', 'مرفوض', 'ملغي'].includes(_stNow);
    if (_hz && !_permit && _movesOn) {
      try { D.audit(u.username, 'hazard_permit_block', 'offers', (existing && existing.code) || '', { from: _stWas, to: _stNow, hazardous: 'نعم', permit_cargo_auth: full.permit_cargo_auth || null }); } catch (err) { require('./procsafe').note('swallowed_write', err, { where: 'server.js:927' });}
      throw bad('بضاعة خطرة — التصريح الكتابي مطلوب قبل التسعير');
    }
  }
  if (e === 'offers' && existing && ['مرفوض', 'ملغي'].includes(full.status) && !['مرفوض', 'ملغي'].includes(existing.status)) { const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); QT.onOfferClosed(code, u.name || u.username); }; }
  // ---- عرض لفرصة (عميل محتمل): العرض بيتسجّل على الفرصة من غير تحويل إجباري. الفرصة بتروح (تم إرسال العرض)، والتحويل لعميل بزر في كارتها وقت ما تحب ----
  if (e === 'offers') {
    const ld = full.lead ? comp.maps.lead.get(full.lead) : null;
    if (ld && !existing && ld.stage === 'مفقودة') throw bad('العميل المحتمل مصنّف (مفقودة)، غيّر المرحلة الأول');
    if (ld && ld.client) { if (!full.client) out.client = full.client = ld.client; else if (full.client !== ld.client && (!existing || 'client' in out)) throw bad(`العميل المحتمل ${ld.code} اتحول للعميل ${ld.client}، فالعرض يجب أن يكون على نفس العميل`); }
    if (!full.client && !full.lead) throw bad('العميل: مطلوب (أو اختار العميل المحتمل لو العرض لفرصة)');
    if (!full.client && full.status === 'تم الاتفاق') throw bad('العرض ما زال على عميل محتمل. حوّله إلى عميل أولًا بزر (تحويل إلى عميل) في كارت العميل المحتمل، وبعدها يتحول العرض إلى أمر شغل.');
    const ST = M.FIXED.lead_stages, sent = ST.indexOf('تم إرسال العرض');
    if (ld && !ld.client && !existing && ST.indexOf(ld.stage) < sent) { const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.update('leads', ld.code, { stage: ST[sent] }, u.username); D.audit(u.username, 'lead_stage', 'leads', ld.code, { from: ld.stage, to: ST[sent], offer: code }); }; }
  }
  if (e === 'offers' && existing && existing.status === 'تم الاتفاق' && full.status !== 'تم الاتفاق') { if (comp.R.operations.some(o => o.offer === existing.code)) throw bad('لا يمكن تغيير حالة عرض عليه عمليات منفذة'); }
  // ---- طريقة الحساب في عرض العميل: بالكمية (وزن / عدد / إيجار يومي / شهري) لازم معاها الكمية المتفق عليها قبل التحميل. سعر الشاحنة = سعر الوحدة × الكمية ----
  if (e === 'offers' && full.calc) {
    if (!K.calcBasis(full)) { for (const k of ['unit_price', 'qty_plan']) if (full[k] != null && full[k] !== '') out[k] = full[k] = null; }   // مبلغ مقطوع: لا سعر وحدة ولا كمية
    else { const weight = full.calc === M.CALCS[0];
      if (weight) { if ('qty_plan' in out && nz(out.qty_plan)) { if (!sameNum(full.tons, out.qty_plan)) out.tons = full.tons = out.qty_plan; } else if (nz(full.tons) && ('tons' in out || !nz(full.qty_plan)) && !sameNum(full.qty_plan, full.tons)) out.qty_plan = full.qty_plan = full.tons; }   // في الحساب بالوزن: الكمية المتفق عليها هي الحمولة المطلوبة
      if (!nz(full.qty_plan)) throw bad(`الكمية المتفق عليها للشاحنة: مطلوبة مع طريقة الحساب (${full.calc}). اكتب ${weight ? 'الحمولة بالطن' : full.calc === M.CALCS[1] ? 'العدد' : full.calc === M.CALCS[2] ? 'عدد الأيام' : 'عدد الشهور'} المتوقعة قبل التحميل.`);
      const chg = !existing || existing.calc !== full.calc || !sameNum(full.qty_plan, existing.qty_plan) || ('unit_price' in out && !sameNum(out.unit_price, existing.unit_price)) || String((existing&&existing.unit)||'') !== String(full.unit||'');   // 2026-12-13: تغيير الوحدة بيعيد حساب السعر
      const priceIn = 'price' in out && (!existing || !sameNum(out.price, existing.price));
      if (nz(full.unit_price) && chg) { const _S=(() => { try { return D.getSettings(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:951' }); return {}; } })(); const _q = M.qtyInUnit(full, full.unit, _S); const bq = (_q == null || !(_q > 0)) ? M.billableQty(full, _S) : _q; const pr = K.round2(+full.unit_price * +bq); if (!sameNum(full.price, pr)) out.price = full.price = pr; }   // 2026-12-07: الكمية المحتسبة بتحترم الحد الأدنى للفوترة لنوع العربية   // سعر الشاحنة = سعر الوحدة × الكمية المتفق عليها
      else if (nz(full.price) && (priceIn || !nz(full.unit_price))) { const _S2=(() => { try { return D.getSettings(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:952' }); return {}; } })(); const _q2=M.qtyInUnit(full, full.unit, _S2); const _den=(_q2==null||!(_q2>0))?(+full.qty_plan):_q2; const up = K.round2(+full.price / +_den); if (!sameNum(full.unit_price, up)) out.unit_price = full.unit_price = up; }   // اتكتب سعر الشاحنة بس: سعر الوحدة = السعر ÷ الكمية
    }
  }
  // OPS-CUR-RAW-FIELD (٢٩ ديسمبر ٢٠٢٦): عمود العملة كان بيتقبل اسم الحقل نفسه ('s_cur') بدل العملة،
  // فالشاشة تطبع «16400 s_cur». الكتابة الجديدة بترفض القيمة دي من أي كيان.
  { const _CK = ['c_cur', 's_cur', 'k_cur', 'currency', 's_currency', 'comm_currency'];
    for (const _k of _CK) if (_k in out && _CK.includes(String(out[_k] == null ? '' : out[_k]).trim())) throw bad('عملة غير صالحة في «' + _k + '» — اكتب اسم العملة (مثال: جنيه) مش اسم الحقل'); }
  if (e === 'offers' && !full.currency && u.role !== 'operations') out.currency = full.currency = M.BASE_CUR;   // EX-092b: تحويل مدير التشغيل (المسار الضيق في PUT) لا يكتب currency — مدير التشغيل لا يلمس حقلًا ماليًا ولا حتى القيمة الافتراضية // 2026-12-07: العملة لا تبقى فارغة أبدًا — الافتراضي جنيه
  if (e === 'offers') { if (M.RENT_CALCS.includes(full.calc)) { if (full.calc === M.RENT_CALCS[1] && !full.bill_cycle) out.bill_cycle = full.bill_cycle = M.CYCLE_MONTH; } else if (full.bill_cycle) out.bill_cycle = full.bill_cycle = null; }   // الإيجار الشهري يُفوتر كل شهر ما لم يُحدد غير ذلك. وغير الإيجار: لا فوترة دورية
  if (e === 'offers') {
    if (existing && 'client' in out && out.client !== existing.client && comp.R.operations.some(o => o.offer === existing.code)) throw bad('لا يمكن تغيير عميل عرض عليه عمليات منفذة (الحسابات مرتبطة بالعميل)');
    if (existing && ['currency', 's_currency', 'comm_currency'].some(k => k in out && K.curOf(out[k]) !== K.curOf(existing[k])) && comp.R.operations.some(o => o.offer === existing.code && o.status !== 'ملغاة')) throw bad('على العرض نقلات مفتوحة بعملته. تتغيّر العملة من النقلة نفسها (للحسابات) إن لم يكن عليها دفعات بعد.');
    // ---- سجل التفاوض: كل سعر نسخة محفوظة (من، متى، السعر، السبب، وسيلة التواصل). السعر القديم لا يُمسح ----
    const reason = String(out.price_reason || '').trim().slice(0, 300), channel = out.price_channel || null;
    // PRICE-REASON-NOT-SAVED (بند ٢٩ ديسمبر ٢٠٢٦): السبب كان بيتصفّر على صف العرض (null) والسيستم بيرجّعه فاضي
    // في الشاشة/التصدير. السجل الكامل فضل في offer_prices، والسبب الأخير بيتحفظ على العرض نفسه كمان.
    if (reason) { out.price_reason = full.price_reason = reason; } else { delete out.price_reason; delete full.price_reason; }
    if (channel) { out.price_channel = full.price_channel = channel; } else { delete out.price_channel; delete full.price_channel; }
    const priceChanged = existing ? ('price' in out && !sameNum(out.price, existing.price)) : nz(out.price);
    // PRICE-REASON-NOT-SAVED (أمر محمد ١ يناير ٢٠٢٧): تغيير سعر من غير سبب كان بيتحفظ بـnull في صمت.
    //   دلوقتي التغيير من غير سبب يترفض برسالة — السبب هو اللي بيشرح للعميل والمراجع ليه الرقم اتغيّر.
    // ١ يناير ٢٠٢٧ (تصحيح): الشرط على **تغيير** سعر عرض موجود — أول سعر على عرض جديد مش «تغيير» ومابيتطلبش سبب.
    if (existing && priceChanged && !reason) throw bad('تغيير سعر العرض لازم يكون معاه سبب — اكتب «سبب تعديل السعر».');
    // بند 408 (الموانع — شرط ثابت): أول سعر يتبعته الستاف للعميل («عرض السعر») مينفعش قبل ما العميل يأكّد
    // بيانات طلبه بنفسه (data_confirmed_at — portal.js: requests/:code/confirm-data). اختياري بإعداد
    // data_confirm_enforce (افتراضيًا false) عشان الطلبات الشغالة دلوقتي ما تتوقفش فجأة.
    if (existing && priceChanged && !nz(existing.price) && (() => { try { return require('./flags').flagOn(D.getSettings().data_confirm_enforce); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:974' }); return false; } })() && !existing.data_confirmed_at) {
      throw bad('العميل لم يؤكد بيانات الطلب بعد — لا يمكن إرسال سعر قبل ذلك (بند ٤٠٨).');
    }
    if (existing && String(existing.approval_note || '').includes('قبول تحت التكلفة') && (priceChanged || ('tons' in input) || ('qty_plan' in input))) {   // 2026-12-10 (قرار محمد): سبب القبول تحت التكلفة ما يتمسحش، والتعديل بيتضاف بعده بتاريخه وسببه
      const _cd = D.now().slice(0, 10);
      const _what = [priceChanged ? 'السعر' : null, ('tons' in input) ? 'الحمولة' : null, ('qty_plan' in input) ? 'الكمية' : null].filter(Boolean).join(' و ');
      if (_what) out.approval_note = String(existing.approval_note || '') + '\n[' + _cd + '] اتغيّر بعد القبول: ' + _what + (reason ? (' — ' + reason) : '');
    }
    const agreedNow = full.status === 'تم الاتفاق' && (!existing || existing.status !== 'تم الاتفاق');
    if (existing && priceChanged) {
      const _hadPrice = nz(existing.price) || (() => { try { return !!D.db.prepare('SELECT 1 FROM offer_prices WHERE offer=? AND price>0 LIMIT 1').get(existing.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:984' }); return false; } })();
      if (_hadPrice && !reason) throw bad('اكتب سبب تعديل السعر. كل سعر يُسجل في سجل التفاوض.');
      if (existing.status === 'تم الاتفاق' && !EX.isMgr(u)) throw forbid('السعر بعد الاتفاق تعدّله الإدارة فقط');
      if (!nz(out.price) && comp.R.operations.some(o => o.offer === existing.code)) throw bad('لا يمكن مسح سعر عرض عليه عمليات منفذة');
      // بند 492 (2026-12-17): حارس القاع على أي تعديل سعر يدوي — التنفيذي/المالك بس وبسبب مكتوب، والسبب بيتسجل في offer_prices والتدقيق
      if (nz(out.price)) {
        const _g = require('./salesquotes').manualPriceGuard({ client: full.client || existing.client, calc: full.calc || existing.calc, unit: full.unit || existing.unit, currency: full.currency || existing.currency, lines: [{ to: full.to_place || existing.to_place, from: full.from_place || existing.from_place, price: +out.price, currency: full.currency || existing.currency, truck: existing.truck || null }] }, +out.price, u, reason);
        if (!_g.ok) throw (_g.code === 'REASON_REQUIRED' ? bad(_g.message) : forbid(_g.message));
        if (_g.override) D.audit(u.username, 'price_below_floor', 'offers', existing.code, { price: +out.price, floor: _g.floor, code: _g.code, reason: String(reason || '').trim().slice(0, 300) });
      }
    }
    // بند ٤٩٢ (قرار Main ١٨ ديسمبر ٢٠٢٦): البوابة على الإنشاء كمان — أول سعر على عرض جديد مسار فلوس، وكان بيمر من غير أي فحص قاع
    if (!existing && nz(out.price)) {
      const _gc = require('./salesquotes').manualPriceGuard({ client: full.client, calc: full.calc, unit: full.unit, currency: full.currency, lines: [{ to: full.to_place, from: full.from_place, price: +out.price, currency: full.currency, truck: full.truck_type || null }] }, +out.price, u, reason);
      if (!_gc.ok) throw (_gc.code === 'REASON_REQUIRED' ? bad(_gc.message) : forbid(_gc.message));
      if (_gc.override) D.audit(u.username, 'price_below_floor', 'offers', String(out.code || ''), { price: +out.price, floor: _gc.floor, code: _gc.code, reason: String(reason || '').trim().slice(0, 300), on: 'create' });
    }
    if ((priceChanged && nz(full.price)) || (agreedNow && nz(full.price))) { const entry = { price: +full.price, side: 'عرض ديزل', channel, reason: reason || (agreedNow ? 'السعر النهائي المتفق عليه' : (existing ? '' : 'السعر الأول')), final: agreedNow ? 1 : 0 }; const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); logPrice(code, entry, u); }; }
    // 475: لحظة «تم الاتفاق» بس — كود موافقة بالإيميل لعميل العرض (مش بيقفل ولا يمنع حاجة تانية، تسجيل في سجل التأكيدات بس عند التحقق)
    if (agreedNow) { const prevAfter4 = after; const clientCode = full.client, finalPrice = nz(full.price) ? +full.price : null;
      after = (code) => { if (prevAfter4) prevAfter4(code);
        // الكود بيصدر في كل الأحوال (sync) — والإرسال محاولة. الحالة بترجع في نفس الرد للموظف.
        const _ag = issueAgreementCode(code, finalPrice);
        const _st = mailReady(clientCode);
        if (_ag && _ag.code) { out.agreement_code = _ag.code; out.agreement_code_expires_min = _ag.expires_in_min; out.agreement_code_sent = !!_st.ok; out.agreement_code_reason = _st.reason; }
        else { out.agreement_code_sent = false; out.agreement_code_reason = 'issue_failed'; }
        sendAgreementCodeMail(code, clientCode, _ag && _ag.code, finalPrice, _ag && _ag.expires_in_min).catch(() => { });
      }; }
  }
  if (e === 'operations') {
    {   // 2026-12-14: مكان التحميل والتنزيل مطلوبان على النقلة الجديدة، والمسافة تُحسب من جدول مسافات الطرق
      if (!existing && (!full.from_place_id || !full.to_place_id)) throw bad('مكان التحميل ومكان التنزيل مطلوبان في أي نقلة جديدة — بدونهما لا تُحسب المسافة ولا السعر. النقلات القديمة غير متأثرة.');
      if (full.from_place_id && full.to_place_id && (full.distance_km == null || full.distance_km === '')) {
        const a = full.from_place_id, b = full.to_place_id;
        const pair = D.db.prepare('SELECT km FROM place_distances WHERE (a_code=? AND b_code=?) OR (a_code=? AND b_code=?) ORDER BY km LIMIT 1').get(a, b, b, a);
        if (pair && +pair.km > 0) out.distance_km = full.distance_km = +pair.km;
      }
    }
    const of_ = full.offer ? comp.maps.off.get(full.offer) : null; if (full.offer && !of_) throw bad('كود العرض غير موجود');
    if (!existing && of_ && of_.status !== 'تم الاتفاق') throw bad('العرض يجب أن يكون في حالة (تم الاتفاق) قبل فتح عملية تنفيذ');
    if (!existing && of_ && of_.exec_code) out.exec_code = of_.exec_code;   // العملية بتاخد رقم التنفيذ المحجوز على العرض
    // TRIP-AGREED-PRICE-NOT-COPIED-FROM-OFFER (أمر main ١ يناير ٢٠٢٧): النقلة بتاخد السعر المتفق عليه من العرض.
    if (!existing && of_ && Number(of_.price) > 0 && !(Number(full.c_rate) > 0) && !(Number(full.agreed_price) > 0)) {
      // OP-CREATE-500 (٢ يناير ٢٠٢٧): كان بيكتب price وprice_source كمان — عمودين مش موجودين على
      // operations، فـD.insert كان بيرفض الصف كله وكل نقلة من عرض «تم الاتفاق» تفشل. السعر بيتخزن
      // في عمود واحد موجود (agreed_price) كنسخة وقت الإنشاء.
      out.agreed_price = full.agreed_price = Number(of_.price);
    }
    if (!existing && of_) { // UJ-PAY-01-3 (2026-12-22): إعداد «إيقاف الخدمة عند التأخر» كان مكتوب في collect.js ومش متنادي من أي مسار،
    // فمالوش أثر. الحارس بيتنادى هنا عند فتح عملية جديدة للعميل: block = يرمي 400 بالسبب، warn = يسجل في التدقيق، off = مفيش فحص.
    // 2026-12-25 (أمر محمد · رسالة 253497027): الراوت بيلف النداء بـguardOrThrow — فشل قراءة الحالة
    // وقت الطلب = 409 (مش كائن بيتبلع). مفيش عميل = 400. الحالات بتوصل بكودها عبر e.status.
    if (!existing && of_ && EXT_COLLECT && typeof EXT_COLLECT.guardOrThrow === 'function') EXT_COLLECT.guardOrThrow(String(of_.client || ''), u, input);
    const cl = comp.maps.par.get(of_.client); if (cl && !AP.isApproved(cl)) throw bad(cl.approval === AP.NO ? `العميل ${cl.name} (${cl.code}) مرفوض من الإدارة، ولا يمكن بدء التشغيل` : `العميل ${cl.name} (${cl.code}) غير معتمد بعد. أكمل بياناته (الرقم القومي / السجل التجاري، الرقم الضريبي، العنوان، المسؤول) وتعتمده الإدارة قبل التشغيل.`); }   // اعتماد العميل: بعد الموافقة على عرض السعر وقبل التشغيل
    const mine = comp.R.operations.filter(o => o.offer === full.offer && (!existing || o.code !== existing.code)).length;
    if (!existing && of_ && of_.trucks_needed && mine >= of_.trucks_needed) throw bad(`العرض ${of_.code} طلب ${of_.trucks_needed} شاحنة وتم فتح ${mine} عمليات بالفعل`);
    if (!existing && !full.status) out.status = full.status = 'جاري التنفيذ';   // أي عملية جديدة تبدأ من أول مرحلة مهما كان دور من سجّلها
    const act = ['جاري التنفيذ', 'تم التحميل', 'في الطريق']; const isAct = act.includes(full.status);
    const ex = existing ? comp.maps.ops.get(existing.code) : null;   // السجل الحالي بقيمه المحسوبة (المورد، الدفعات، التسوية)
    if (['defer_reason', 'defer_at'].some(k => k in out)) { out.defer_by = full.defer_by = u.name || u.username; D.audit(u.username, 'op_defer_approve', 'operations', existing ? existing.code : '', { reason: full.defer_reason || '', at: full.defer_at || '' }); }   // الاعتماد الآجل: يُسجل من اعتمده ومتى
    if (['spay_defer_reason', 'spay_defer_at'].some(k => k in out)) { out.spay_defer_by = full.spay_defer_by = u.name || u.username; D.audit(u.username, 'op_spay_defer_approve', 'operations', existing ? existing.code : '', { reason: full.spay_defer_reason || '', at: full.spay_defer_at || '' }); }   // الأجل على تسوية المورد: يُسجل من اعتمده ومتى
    if (existing && existing.approval === AP.NO && 'status' in out && out.status !== existing.status) throw bad('العملية مرفوضة من الإدارة ولا تتحرك');
    if (isAct && comp.R.operations.some(o => o.truck === full.truck && act.includes(o.status) && (!existing || o.code !== existing.code))) throw bad(`الشاحنة ${full.truck} في عملية جارية أخرى`);
    const t = comp.maps.trk.get(full.truck), d = comp.maps.drv.get(full.driver);
    const moved = !existing || full.truck !== existing.truck || full.driver !== existing.driver;   // فحص الشاحنة والسائق عند الإنشاء أو التغيير فقط، لا عند كل تعديل
    // 2026-12-15 (قرار محمد: «احنا مش هنحرك عربيات حد»): العمليات ممنوعة من إسناد عربية عليها مالك.
    // المفتاح مقفول افتراضيًا لأن فتحه بيقفل الإسناد على كل عربية ليها مالك لحد ما الملاك يسندوا بنفسهم.
    const _OAO = (() => { try { return String(process.env.OWNER_ASSIGN_ONLY || '') === '1' || String((D.getSettings() || {}).owner_assign_only || '') === '1'; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1036' }); return String(process.env.OWNER_ASSIGN_ONLY || '') === '1'; } })();
    if (moved && _OAO && ['operations', 'ops_mgr'].indexOf(String(u.role || '')) >= 0) {
      const _OA = require('./opsaccept');
      const _own = (t) => !!t && _OA.sidesOf(t).length > 0;
      // 2026-12-30 (قرار محمد 313575789): المكتب والمالك الاتنين يسندوا — المكتب بيساعد مش بيستولي.
      //   البوابة القديمة كانت بتمنع المكتب تمامًا (وبتمنع الإنشاء من المكتب على أي عربية بمالك).
      //   دلوقتي المكتب مسموح، وكل إسناد من المكتب على عربية عليها مالك بيتسجل في التدقيق بالنيابة.
      if (_own(_OA.truckOf(full.truck)) || _own(existing ? _OA.truckOf(existing.truck) : null)) {
        try { D.audit(u.username, 'assign_on_behalf', 'operations', String(full.code || (existing && existing.code) || ''), { truck: full.truck, by_role: u.role, owner_truck: true, note: 'المكتب أسند بالنيابة عن المالك — قرار محمد 313575789' }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1044' });}
      }
    }
    if (moved) {
      if (existing && !act.includes(existing.status)) throw bad('لا يمكن تغيير الشاحنة أو السائق بعد انتهاء الرحلة');
      if (ex && t && t.supplier !== ex.supplier && (ex._slinked > 0 || ex._settled)) throw bad('النقلة عليها دفعات أو تسوية للمورد الحالي، ولا تُنقل لمورد آخر');
      const sp = t ? comp.maps.par.get(t.supplier) : null; if (sp && !AP.isApproved(sp)) throw bad(`مورد الشاحنة (${sp.code}) غير معتمد من الإدارة بعد`);
      if (full.truck && (!existing || full.truck !== existing.truck)) { out.assigned_at = full.assigned_at = D.now(); out.assigned_by = full.assigned_by = u.username; }   // معايير القياس: وقت ومين عيّن العربية
      // UJ-TRUCK-08: حفظ الإسناد بيختم الوقت والمسؤول كمان لما العربية متسجلة والسواق هو اللي بيتسند، ولما الحقول تبقى فاضية أصلًا
      { const _as = require('./metrics').assignStamp(existing, full, u, D.now()); if (_as) Object.assign(out, _as, full); }
    }
    if (moved && (full.driver || full.truck)) { const _pA = after; after = (code) => { if (_pA) _pA(code); try { require('./stages').ensureAssigned(code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1055' });} }; }   // مرحلة الإسناد (٤) — قرار محمد 2026-12-14: تُسجل أول ما يصبح على النقلة عربية وسائق
    if (t && ['في صيانة', 'خارج الخدمة'].includes(t.status) && isAct && moved) throw bad(`الشاحنة ${t.code} حالتها «${t.status}» ولا يمكن إسنادها لنقلة. غيّر حالتها إلى «متاحة» أولًا أو اختر شاحنة أخرى.`);   // PH-06-F11
    // DRIVER-ONLY-CHANGE-NOT-BLOCKED-BY-TRUCK-INSURANCE (١ يناير ٢٠٢٧، قرار محمد عبر main):
    //   تغيير السواق لوحده على نقلة جارية **مايتقفلش** بسبب نقص تأمين العربية — العربية أصلًا شغالة،
    //   وتغيير السواق مش بيزوّد الخطر، والقفل بيجمّد الأوبريشن. بيتسجل تحذير في التدقيق وبس.
    //   القفل بيفضل لما العربية نفسها تتغيّر (أو إنشاء نقلة).
    const _truckChanged = !existing || String(full.truck || '') !== String(existing.truck || '');
    const _driverOnly = !!existing && !_truckChanged && String(full.driver || '') !== String(existing.driver || '');
    if (isAct && moved && _driverOnly) { try { D.audit(u.username, 'driver_swap_license_skipped', 'operations', String(existing && existing.code || ''), { truck: full.truck || null, driver: full.driver || null, prev_driver: existing && existing.driver || null }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:driver-swap-audit' }); } }
    if (isAct && moved && !_driverOnly) { const _LG = require('./licgate'), _imp = !!(existing && _LG.isImported(existing.source)); if (_imp) _LG.noteImportedSkip(u.username, existing && existing.code, existing && existing.source); try { const _lr = _imp ? null : _LG.assert({ truck: full.truck, driver: full.driver, client: full.client }); if (_lr && _lr.waived && _lr.waived.length) { const _pw = after; after = (code) => { if (_pw) _pw(code); D.audit(u.username, 'op_license_allow', 'operations', code, { waived: _lr.waived, truck: full.truck || null, driver: full.driver || null }); }; } } catch (e) { if (e && e.status === 403) throw forbid(e.message); if (e && e.status === 400) throw bad(e.message); throw e; } }   // LICGATE: رد 400 بالسبب وليس 500 + تسجيل أي سماح مؤقت
    // بند 9 (باتش 25 — دليل ملف:سطر، توثيق بس من غير تعديل سلوك): «قفل التسليم وأمر الشغل» مقفول فعليًا
    // على طبقتين هنا في server.js: (أ) قفل التسليم نفسه — تأكيد «تم التسليم» ممنوع قبل موافقة مالك
    // العربية وقبول السائق (opsaccept.stateOf، سطر 681)، قبل رفع إثبات تسليم (POD) وتسجيل الكمية الفعلية
    // (سطر 685-689، تخطي للسوبر أدمن بس وبسبب مكتوب مسجّل)، وقبل صورة تحميل موثّقة (سطر 687). الحسابات
    // بس أو مدير النظام بسبب مكتوب هم اللي يقدروا يأكّدوا التسليم (سطر 683). (ب) قفل أمر الشغل (العملية)
    // نفسه بعد القفل المالي — السطر التالي: الأسعار والكميات والتواريخ وطريقة الحساب (LOCKED_FIELDS) ما
    // تتعدّلش إلا لمدير النظام بسبب مكتوب (٥ أحرف على الأقل) بيتسجل في التدقيق (op_locked_edit).
    // PH-07-F14: بعد القفل المالي الأسعار والكميات لا تتعدل، إلا لمدير النظام بسبب مكتوب (5 أحرف على الأقل) يُسجل في التدقيق
    if (existing && existing.status === 'مقفلة مالياً') {
      const LOCKED_FIELDS = ['c_rate', 'c_overnight', 'c_det_rate', 'c_det', 'c_road', 'c_vat_amt', 'c_office', 'c_short', 'ins_price', 'ins_cost', 'commission', 's_rate', 's_overnight', 's_det_rate', 's_det', 's_road', 's_tip', 's_office', 's_short', 'other_costs', 'tons', 'qty_plan', 'start_date', 'delivery_date', 'calc', 'c_vat', 'c_calc', 's_calc', 'capital'];   // PH-07-F14: التواريخ والكمية المتفق عليها وطريقة الحساب والضريبة بقت مقفولة مع الأسعار بعد القفل المالي
      const chg = LOCKED_FIELDS.filter(f => f in out && String(out[f] ?? '') !== String(existing[f] ?? '') && !(out[f] !== null && existing[f] !== null && out[f] !== '' && existing[f] !== '' && +out[f] === +existing[f]));
      if (chg.length) { const why = String(input.price_override || '').trim();
        // PERM-SINGLE-SOURCE: نفس شرط الحظر، بس من المصدر الواحد (permissions.js:206 ops:locked_edit = admin)
        if (!PERM.can(u, 'ops:locked_edit')) throw forbid('النقلة مقفلة مالياً: الأسعار والكميات ما تتعدّلش. الحسابات تفتحها الأول لو فيه تصحيح، أو مدير النظام يعدّل بسبب مكتوب.');   // PERM-SINGLE-SOURCE
        if (why.length < 5) throw bad('النقلة مقفلة ماليًا. للتعديل (' + chg.map(f => (M.entities.operations.fields.find(x => x.k === f) || {}).l || f).join('، ') + ') اكتب سبب التعديل (5 أحرف على الأقل) في (price_override).');
        const prevB = after; after = (code) => { if (prevB) prevB(code); D.audit(u.username, 'op_locked_edit', 'operations', existing.code, { fields: chg, reason: why.slice(0, 300) }); }; } }
    // من يحرّك الرحلة: البدء (تحميل / في الطريق) لمدير النظام أو السائق من تطبيقه. التسليم والقفل المالي للحسابات أو السائق. الإلغاء للإدارة.
    if ('status' in out && (!existing || out.status !== existing.status)) { const to = out.status, r = u.role;
      if (existing && to !== 'ملغاة' && String(to) !== String(existing.status || '') && !AP.isApproved(existing)) {   // 2026-12-11 (EX-000029): بوابة الاعتماد الأول قبل أي بوابة تانية
        let _left = null; try { const _dw = AP.DUALW(existing); _left = _dw && _dw.left && _dw.left.length ? _dw.left : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1076' });}
        const _L = { exec: 'المدير التنفيذي', admin: 'الأدمن' };
        const _who = _left ? _left.map((x) => _L[x] || x).join(' و ') : null;
        throw bad(_who ? `النقلة ${existing.code} في انتظار اعتماد ${_who} — لا يمكن بدء التنفيذ قبل اكتمال الاعتماد.` : `النقلة ${existing.code} ما زالت تنتظر اعتماد الإدارة، ولن تتحرك قبله.`); }
      if (existing && ['تم التحميل', 'في الطريق'].includes(to)) { const _oa = require('./opsaccept'); const _st = _oa.stateOf(existing); if (_st !== 'accepted') throw forbid(_st === 'pending_owner' ? 'الرحلة مستنية موافقة مالك الشاحنة — مالك العربية يوافق من بوابته وبعدها السواق يقبل.' : _st === 'pending_driver' ? 'الرحلة تنتظر قبول السائق من تطبيق السواق — العميل والمالك وافقا بالفعل.' : 'الرحلة ' + _oa.label(_st) + ' — لا يمكن البدء.'); }   // موافقة المالك وقبول السواق قبل البدء (قرار محمد 2026-12-07)
      if (existing && ['تم التحميل', 'في الطريق'].includes(to) && !PERM.can(u, 'ops:start')) throw forbid('بدء الرحلة وتحريكها للسائق من تطبيقه أو لمدير النظام فقط');   // PERM-SINGLE-SOURCE
      // 2026-12-16 (main): نفس بوابة القبول على التسليم — قرار محمد 2026-12-07 «مافيش طرف سلب يتفك ولا بضاعة تنزل إلا وصاحب العربية واخد حقه».
      // سابقًا كانت البوابة على بدء الرحلة فقط، فكان التسليم المباشر يتخطى موافقة المالك وقبول السواق بالكامل.
      if (existing && to === 'تم التسليم') { const _oa2 = require('./opsaccept'); const _st2 = _oa2.stateOf(existing); if (_st2 !== 'accepted') throw forbid(_st2 === 'pending_owner' ? 'لا يمكن تأكيد التسليم قبل موافقة مالك الشاحنة — مالك العربية يوافق من بوابته، وبعدها يقبل السائق الرحلة. اطلب من المالك الموافقة أولًا.' : _st2 === 'pending_driver' ? 'لا يمكن تأكيد التسليم قبل قبول السائق للرحلة من تطبيقه — الرحلة ما زالت على السواق.' : 'لا يمكن تأكيد التسليم: ' + _oa2.label(_st2) + '.'); }
      if (existing && to === 'تم التحميل') { const _cp = require('./stages').clientPriceOk(existing.code); if (!_cp.ok) throw bad(_cp.why); }   // بند 494: حاجز سعر العميل عند المصدر
      if (existing && to === 'تم التحميل') { require('./paygate').guard(existing.code, u, input); }   // بند 495: مفيش تحميل بضاعة قبل تحصيل مستحق الوصول (الوضع من load_pay_gate_mode: warn يسجل / block يمنع / off)
      if (existing && to === 'تم التحميل') { const _lp = require('./loadphotos').count(existing.code); if (!_lp) throw bad('لا تحميل بدون صورة: ارفع صورة الشحنة أثناء التحميل (زرار «صورة التحميل» أو صور مرحلة التحميل) ثم سجّل المرحلة.'); }   // 2026-12-13 (محمد) · DRIVER-PHOTO-TWO-PATHS-SILENT: البوابة بتقرا المسارين
      if (existing && to === 'تم التسليم' && r !== 'accountant' && !(r === 'admin' && String(input.deliver_override || '').trim().length >= 5)) throw forbid(r === 'admin' ? 'تأكيد التسليم من مدير النظام محتاج سبب مكتوب (5 أحرف على الأقل) في (deliver_override)' : 'تأكيد التسليم يتم من السائق في تطبيقه أو من الحسابات');   // PH-07-F19: السوبر أدمن يتخطى بسبب مكتوب ومسجّل
      if (existing && to === 'تم التسليم' && r === 'admin') { const prevA = after; const why0 = String(input.deliver_override).trim(); after = (code) => { if (prevA) prevA(code); D.audit(u.username, 'op_admin_deliver', 'operations', existing.code, { from: existing.status, reason: why0.slice(0, 300) }); }; }
      if (existing && to === 'تم التسليم') {   // PH-07-F11: التسليم من الحسابات بإثبات تسليم وكمية فعلية، أو بسبب تجاوز مكتوب (5 أحرف على الأقل) يُسجل في التدقيق
        const dm = []; if (!(ex && ex._pod > 0)) dm.push('إثبات تسليم مرفوع (POD)'); if (K.calcBasis(full) && ex && ex.qty_status === M.QTY_NONE && !('tons' in out && out.tons > 0)) dm.push('الكمية الفعلية المسلّمة');
        if (dm.length) { const why = String(input.deliver_override || '').trim();
          if (!FIN_CLOSE_SUPER.includes(r)) throw forbid('لا يمكن تأكيد التسليم قبل: ' + dm.join(' + ') + '. تجاوز هذا الشرط للسوبر أدمن فقط.');   // p76 (قرار محمد 2026-12-04): تخطي توثيق التسليم للسوبر أدمن فقط
          if (why.length < 5) throw bad('لا يمكن تأكيد التسليم قبل: ' + dm.join(' + ') + '. ارفع المستند وسجّل الكمية، أو اكتب سبب التجاوز (5 أحرف على الأقل) في (deliver_override).');
          const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.audit(u.username, 'op_deliver_override', 'operations', existing.code, { missing: dm, reason: why.slice(0, 300) }); }; } }
      if (to === 'مقفلة مالياً' && !FIN_CLOSE_ROLES.includes(r)) throw forbid('القفل المالي للحسابات أو الإدارة فقط');   // UJ-CLOSE-06-1 (2026-12-22): كان بيسمح لدور operations يقفل ماليًا من الـAPI
      if (existing && (to === 'مقفلة مالياً' || existing.status === 'مقفلة مالياً')) stepup(u, input);   // PH-14-F05: القفل المالي وإعادة الفتح
      if (to === 'مقفلة مالياً' && ex && ex._periodic && (ex._rent_wait || ex._rent_due)) throw bad(ex._rent_wait ? 'على النقلة فاتورة إيجار بانتظار اعتماد الحسابات. تتعتمد أو تترفض قبل القفل المالي.' : 'هناك فترة إيجار انتهت ولم تُفوتر بعد. سجّل فاتورتها قبل القفل المالي.');
      if (to === 'مقفلة مالياً' && ex) { const pm = K.pendingMsg(ex); if (pm) throw bad(pm); }   // قرار المالك 55366279: لا قفل/إصدار فاتورة وأي بند بانتظار اعتماد — والرسالة تسمي كل بند ومن ينتظره
      if (to === 'مقفلة مالياً' && ex && ex._qty_need && !('tons' in out)) throw bad(ex._qty_wait ? 'الكمية الفعلية بانتظار الاعتماد. تتعتمد أو تترفض قبل القفل المالي.' : 'الكمية الفعلية بعد التحميل لم تُسجل ولم تُعتمد بعد. سجّلها واعتمدها قبل القفل المالي.');
      if (to === 'مقفلة مالياً' && ex) {   // UJ-DISP-11-12: نزاع مالي مفتوح على النقلة بيمنع القفل المالي (مش استثناء ولا تجاوز — يتقفل النزاع الأول)
        const _dsp = require('./stages').openFinancialDispute(ex.code);
        if (_dsp) throw bad('على النقلة نزاع مالي مفتوح (' + _dsp.code + ') — يجب أن يتحل أو يتقفل قبل القفل المالي.'); }
      if (to === 'مقفلة مالياً') {   // الشروط الثلاثة لكل الأدوار — غير مربوطة بالدور
        // حارس إثبات التسليم — تاريخ قطع 2026-12-10: بعده لا قفل مالي بدون إثبات، وقبله بقرار مكتوب من المالك فقط
        if (ex) POD.guardClose(ex, bad);
        const miss = finCloseMissing(ex, full);
        if (miss.length) { const why = String(input.fin_close_override || '').trim();
          if (!(FIN_CLOSE_SUPER.includes(r) && why.length >= 5)) throw bad('لا يمكن القفل المالي قبل: ' + miss.join(' + ') + (FIN_CLOSE_SUPER.includes(r) ? ' — أو اكتب سبب التجاوز (5 أحرف على الأقل) في (fin_close_override).' : '.'));
          D.audit(u.username, 'op_fin_close_override', 'operations', existing ? existing.code : '', { missing: miss, reason: why.slice(0, 300) }); } }
      if (existing && to === 'ملغاة' && !EX.isMgr(u)) throw forbid('إلغاء الرحلة للإدارة فقط');
      if (existing && to === 'جاري التنفيذ' && r !== 'admin' && !(String(existing.status || '') === '' && AP.isApproved(existing))) throw forbid('إرجاع الرحلة لأول مرحلة لمدير النظام فقط');   // 2026-12-11 (EX-000028): نقلة معتمدة حالتها فارغة = بداية وليست رجوعًا
      if (!existing && to !== 'جاري التنفيذ') throw bad('العملية الجديدة تبدأ بحالة (جاري التنفيذ)'); }
    // REFERRAL-RETURN (٣١ ديسمبر ٢٠٢٦، قرار محمد عبر main): نقلة العميل اللي جاي بإحالة بتولّد عائد إحالة
    // لحظة القفل المالي — ٥٪ من صافي ديزل. الحركة واحدة لكل (نقلة + مستفيد)، فإعادة النداء أو إعادة فتح
    // النقلة وقفلها تاني مش بتضاعف. أي فشل بيتسجل ومابيوقفش القفل (القفل مالوش علاقة بالعائد).
    // CANCEL-REVERSES-WALLET (١ يناير ٢٠٢٧، أمر main): النقلة لما تتلغي، أي دفع من محفظة العميل عليها
    //   بيتعمل له حركة عكسية (in) والأصل يتعلّم reversed — الرصيد يرجع بالظبط، والأثرين في التدقيق.
    if (String(full.status || '') === 'ملغاة' && (!existing || String(existing.status || '') !== 'ملغاة')) {
      const _prvCN = after;
      after = (code) => { if (_prvCN) _prvCN(code); try { require('./clientwallet').reverseForOperation(u, code, 'إلغاء النقلة ' + code); } catch (e2) { require('./procsafe').note('wallet_reverse_fail', e2, { where: 'server.js:cancel-operation' }); } };
    }
    if (String(full.status || '') === 'مقفلة مالياً' && (!existing || String(existing.status || '') !== 'مقفلة مالياً')) {
      // CLOSEDOCS-WIRED (١ يناير ٢٠٢٧، أمر main): closedocs.assertClose كان مبني ومصدّر وليه **صفر نداءات**،
      //   فنقلة بناقص مستند إجباري كانت بتتقفل من غير ما حد يسأل. البوابة warn افتراضيًا (قرار محمد ٢٥ ديسمبر،
      //   warngate.js:19) فالتوصيل بيسجّل الحالة؛ وبتمنع فعلاً لما closedocs_gate_mode = block.
      if (existing) { const _cd = require('./closedocs').assertClose(String(existing.code || '')); if (_cd && _cd.would_block) require('./procsafe').note('closedocs_would_block', new Error(String(_cd.why || 'مستندات ناقصة')), { where: 'server.js:close-operation', op: String(existing.code || '') }); }
      const _prvPR = after;
      after = (code) => { if (_prvPR) _prvPR(code); try { require('./partnerreturn').post(code, { by: u && u.username }); } catch (e2) { try { require('./procsafe').note('swallowed_write', e2, { where: 'server.js:partnerreturn' }); } catch (e3) { require('./procsafe').note('swallowed_read', e3, { where: 'server.js:1119' }); } } };
    }
    // الطلب الذي بدأه العميل من تطبيقه: يجب أن يوافق العميل على كل سيارة قبل بدء الرحلة. وتغيير السيارة أو السائق يرجعه إلى موافقته.
    const byClient = of_ && of_.source === 'تطبيق';
    // UJ-DEP-27-1 (2026-12-22): الشرط كان محصور في النقلة الجاية من تطبيق العميل،
    // فالنقلة العادية كانت بتفضل بدون حالة انتظار والراوت بيرفضها بـ«هذه الرحلة لا تحتاج موافقتك».
    // دلوقتي: أي نقلة عليها عربية وسواق بتدخل انتظار موافقة العميل.
    if (!existing && (byClient || (full.truck && full.driver))) out.client_ok = full.client_ok = 'بانتظار موافقة العميل';
    if (existing && (full.truck !== existing.truck || full.driver !== existing.driver)) { out.client_ok = full.client_ok = 'بانتظار موافقة العميل'; out.client_ok_at = null; out.client_ok_note = null; }   // UJ-DEP-27-1: مش مشروطة بـexisting.client_ok — الفاضي كان بيفضل فاضي للأبد
    // 2026-12-19 (مراجعة أمنية — بند ٢٣): تغيير السواق أو العربية كان بيسيب قبول السواق وموافقة المالك القديمين
    //   على العربية/السواق الجديد. أي تغيير في أي منهما يرجّع الموافقتين لـ«بانتظار»، والعميل كمان.
    // TRUCK-CHANGE-NEEDS-REASON (٢٠٢٦-١٢-٣٠، قرار محمد 313726452): نفس البوابة على مسار المكتب — بسبب مسجّل بس.
    if (existing && (String(full.truck || '') !== String(existing.truck || '') || String(full.driver || '') !== String(existing.driver || '')) && String((input && (input.change_reason || input.reason)) || '').trim().length < 3) throw bad('تغيير العربية أو السواق ممنوع إلا بسبب مسجّل (عطل · حادث · عربية خرجت من الخدمة). اكتب السبب.');
    if (existing && (String(full.truck || '') !== String(existing.truck || '') || String(full.driver || '') !== String(existing.driver || ''))) {
      out.driver_ok = null; out.driver_ok_at = null; out.driver_ok_by = null; out.driver_ok_note = null;
      out.owner_ok = null; out.owner_ok_at = null; out.owner_ok_by = null; out.owner_ok_note = null;
      { out.client_ok = 'بانتظار موافقة العميل'; out.client_ok_at = null; out.client_ok_note = null; }   // UJ-DEP-27-1: أي تغيير عربية/سواق يرجّع الطلب للانتظار مهما كانت الحالة
      try { D.audit(u && u.username, 'op_assignment_reset_approvals', 'operations', existing.code, { from_truck: existing.truck || null, to_truck: full.truck || null, from_driver: existing.driver || null, to_driver: full.driver || null }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1136' });}
    }
    // UJ-DEP-27-1: بعد الحفظ — توليد طلب الموافقة (مسودة، مفيش إرسال آلي).
    // الإرسال بزرار: POST /api/client-approvals/<id>/send
    { const _pCA = after; after = (code) => { if (_pCA) _pCA(code); try { require('./clientapprove').afterAssign(code, u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1140' }); } }; }
    // إصلاح 2026-12-09: موافقة العميل تمنع بدء الرحلة (تحميل/في الطريق) فقط — بعد تحرك البضاعة لا يمكن قفل البوليصة والتسليم على موافقة ما زالت معلقة
    if (full.client_ok && full.client_ok !== 'موافق' && 'status' in out && existing && out.status !== existing.status && ['تم التحميل', 'في الطريق'].includes(out.status)) throw bad(full.client_ok === 'مرفوض' ? 'العميل رفض السيارة. غيّر السيارة أو السائق وأرسلها لموافقته مرة أخرى.' : 'الرحلة في انتظار موافقة العميل على السيارة ولن تتحرك قبلها.');
    if (full.client_ok === 'مرفوض' && 'status' in out && existing && out.status !== existing.status && out.status === 'تم التسليم') throw bad('العميل رفض السيارة — لا يمكن تأكيد تسليم الرحلة. غيّر السيارة أو السائق وأرسلها لموافقته مرة أخرى.');
    if (['تم التسليم', 'مقفلة مالياً'].includes(full.status) && !full.delivery_date && !(existing && existing.status === 'مقفلة مالياً')) out.delivery_date = full.delivery_date = K.todayISO();
    // إصلاح 2026-12-09: وزن الرحلة لو فاضي وقت التسليم/القفل ياخد الوزن المتفق عليه من العرض بدل رفض صامت
    if (['تم التسليم', 'مقفلة مالياً'].includes(full.status) && !('tons' in out) && !nz(full.tons) && of_ && nz(of_.tons) && +of_.tons > 0) out.tons = full.tons = +of_.tons;
    // تاريخ التسليم: لا يسبق تاريخ بداية التشغيل، ومطلوب على «تم التسليم». والفحص على التغيير فقط حتى تبقى الصفوف القديمة تُفتح وتُعدل
    { const ddChg = 'delivery_date' in out && String(out.delivery_date || '').slice(0, 10) !== String((existing && existing.delivery_date) || '').slice(0, 10);
      const sdChg = 'start_date' in out && String(out.start_date || '').slice(0, 10) !== String((existing && existing.start_date) || '').slice(0, 10);
      const stTo = 'status' in out && out.status !== (existing && existing.status);
      if (ddChg || sdChg || (stTo && ['تم التسليم', 'مقفلة مالياً'].includes(full.status))) {
        const dd = String(full.delivery_date || '').slice(0, 10), sd = String(full.start_date || '').slice(0, 10);
        if (dd && !/^\d{4}-\d{2}-\d{2}$/.test(dd)) throw bad('تاريخ التسليم غير صحيح (يوم/شهر/سنة)');
        if (['تم التسليم', 'مقفلة مالياً'].includes(full.status) && !dd) throw bad('رحلة «تم التسليم» يجب أن يكون عليها تاريخ تسليم صحيح');
        if (dd && sd && dd < sd) throw bad(`تاريخ التسليم (${dd}) قبل تاريخ بداية التشغيل (${sd}). صحّح تاريخ التسليم.`);
      } }
    if ('tons' in out && out.tons !== null && !(+out.tons > 0 && +out.tons <= TONS_MAX)) throw bad(`الوزن / العدد لازم يكون أكبر من صفر ولا يزيد عن ${TONS_MAX} طن (سيبه فاضي بس لو النولون مبلغ مقطوع)`);
    if (full.calc !== M.CALC_LUMP && ['تم التسليم', 'مقفلة مالياً'].includes(full.status) && ('tons' in out || ('status' in out && out.status !== (existing && existing.status))) && !(nz(full.tons) && +full.tons > 0)) throw bad('الوزن / الكمية الفعلية مطلوبان على الرحلة التي تم تسليمها — سجّلهما قبل التسليم أو القفل المالي.');
    if ('qty_plan' in out && out.qty_plan !== null && !(out.qty_plan > 0)) throw bad('الكمية المتفق عليها يجب أن تكون أكبر من صفر');
    if (existing && K.calcBasis(full) && !nz(full.qty_plan)) throw bad(`الكمية المتفق عليها قبل التحميل: مطلوبة مع طريقة الحساب (${full.calc})`);
    if (full.s_calc && !K.calcBasis(full)) { out.s_calc = full.s_calc = null; }
    // الإيجار بفاتورة شهرية: الكمية تُسجل في فواتير الإيجار (وليس في خانة الوزن)، والمورد بالطريقة نفسها، والطريقة لا تتغير وعليها فواتير
    if (M.RENT_CALCS.includes(full.calc)) { if (full.calc === M.RENT_CALCS[1] && !full.bill_cycle) out.bill_cycle = full.bill_cycle = M.CYCLE_MONTH; } else if (full.bill_cycle) out.bill_cycle = full.bill_cycle = null;
    if (ex && (ex._rent_all || []).some(b => !b._void && !b._no) && ((full.calc || '') !== (existing.calc || '') || !K.isPeriodic(full))) throw bad('على النقلة فواتير إيجار. الغِها أولاً قبل تغيير طريقة الحساب أو الفوترة.');
    if (K.isPeriodic(full)) { if (full.s_calc) out.s_calc = full.s_calc = null; if ('tons' in out && out.tons != null && (!existing || !sameNum(out.tons, existing.tons))) throw bad('هذه النقلة إيجار بفاتورة شهرية: تُسجل الكمية في (فواتير الإيجار) على النقلة، وليس في خانة الوزن.'); }   // حساب المورد المقطوع له معنى مع حساب العميل بالكمية فقط
    // الكمية الفعلية بعد التحميل (في الحساب بالكمية): إن سجلها غير صاحب الاعتماد تنتظر اعتماد مدير التشغيل أو مدير الحسابات أو الإدارة، ولا تدخل الفاتورة قبلها
    if (K.calcBasis(full) && !K.isPeriodic(full) && 'tons' in out && (existing ? !sameNum(out.tons, existing.tons) : out.tons != null)) { const boss = qtyBoss(u, ex || full), who = u.name || u.username;
      if (ex && ex._qty_ok && K.calcBasis(existing) && !boss) throw forbid('الكمية الفعلية معتمدة. تعديلها لمدير التشغيل أو مدير الحسابات أو الإدارة.');
      Object.assign(out, out.tons == null ? { qty_review: null, qty_by: null, qty_at: null, qty_review_by: null, qty_review_at: null, qty_review_note: null } : { qty_review: boss ? M.QTY_OK : M.QTY_WAIT, qty_by: who, qty_at: D.now(), qty_review_by: boss ? who : null, qty_review_at: boss ? K.todayISO() : null, qty_review_note: null }); Object.assign(full, out); }
    // تصنيف العميل ونسبة الضريبة يتثبتوا على النقلة وقت إنشائها
    const cp = of_ ? comp.maps.par.get(of_.client) : null;
    if (!existing) { if (!full.c_class) out.c_class = full.c_class = K.classOf(cp) || null; if (full.c_vat_rate == null) out.c_vat_rate = full.c_vat_rate = +comp.S.vat_rate; }
    const tc = full.c_class || K.classOf(cp); const flex = K.FLEX_CLASSES.includes(tc);
    // ضريبة القيمة المضافة: اختيارية لكل العملاء، والحسابات هي التي تؤكدها بعد الفاتورة النهائية (الكمية الفعلية معتمدة). وتُحسب على إجمالي الفاتورة
    if ('c_vat' in out && (out.c_vat || '') !== ((existing && existing.c_vat) || '')) {
      // 2026-12-25 (بند VAT-PER-BOL-QUESTION — قرار محمد: «مانقدر نفتحه ونلغيه على أي طلب»):
      // السويتش على الطلب نفسه. المقفولة ماليًا ممنوعة، وكل تغيير بيتسجل: مين · امتى · قبل/بعد.
      const _vsw = require('./vatswitch').checkChange({ existing, to: out.c_vat, user: u });
      if (!_vsw.ok) throw bad(_vsw.msg);
      { const _prevAfter = after; after = (code) => { if (_prevAfter) _prevAfter(code); try { D.audit(u.username, 'vat_switch_change', 'operations', code, _vsw.record); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1180' });} }; }
      if (out.c_vat === 'نعم') { if (full.c_rate == null || full.c_rate === '') throw bad('سجّل سعر العميل (النولون) قبل تأكيد الضريبة');
        if (K.calcBasis(full) && !K.isPeriodic(full) && !(ex && ex._qty_ok && !('tons' in out))) throw bad('الضريبة تُؤكد بعد الفاتورة النهائية: الكمية الفعلية بعد التحميل يجب أن تُسجل وتُعتمد أولًا.');
        { const pm = ex && K.pendingMsg(ex); if (pm) throw bad(pm); }   // فحص موحّد لكل البنود المعلّقة قبل تأكيد الضريبة (الفاتورة النهائية)
        out.c_vat_by = u.name || u.username; out.c_vat_at = existing ? K.todayISO() : full.start_date; }
      else { out.c_vat_by = out.c_vat === 'لا' ? (u.name || u.username) : null; out.c_vat_at = null; }
      Object.assign(full, out); }
    // العملات: لا تتغير وعلى النقلة أموال (دفعات / عُهد / فواتير إيجار معتمدة). والعمولة بعملة مختلفة عن حساب العميل = مبلغ وليس نسبة
    { const cu = (r, k) => K.curOf(r && r[k]); const kOf = (r) => K.curOf((r && r.k_cur) || (r && r.c_cur));
      if (existing && (cu(full, 'c_cur') !== cu(existing, 'c_cur') || cu(full, 's_cur') !== cu(existing, 's_cur') || kOf(full) !== kOf(existing))) {
        if (ex && (ex._clinked > 0 || ex._klinked > 0 || ex._slinked > 0 || ex._others > 0)) throw bad('على النقلة دفعات مسجلة. الغِ قيود الدفعات أولاً قبل تغيير العملة.');
        if (ex && (nz(ex.c_custody) || nz(ex.s_custody))) throw bad('على النقلة عُهد سارية. الغِها أولاً قبل تغيير العملة.');
        if (ex && ex._bills.length) throw bad('على النقلة فواتير إيجار معتمدة. الغِها أولاً قبل تغيير العملة.'); }
      if (kOf(full) !== cu(full, 'c_cur') && nz(full.commission_pct)) throw bad('عملة العمولة مختلفة عن عملة حساب العميل: اكتب العمولة مبلغًا (وليس نسبة من النولون).'); }
    const setsComm = (('commission' in out) && nz(out.commission)) || (('commission_pct' in out) && nz(out.commission_pct));
    if (setsComm && tc === 'شركة') throw bad('العميل (شركة): العمولة من ضمن النولون. اكتب النولون شامل العمولة وسيب خانات العمولة فاضية. العمولة المنفصلة للمقاول والمكتب والفرد.');
    if (existing && 'c_class' in out && tc === 'شركة' && (nz(full.commission) || nz(full.commission_pct))) throw bad('النقلة عليها عمولة منفصلة. شيل العمولة الأول قبل تحويل التصنيف إلى شركة.');
    if (nz(full.commission) && nz(full.commission_pct)) throw bad('اكتب العمولة مبلغًا أو نسبة من النولون، وليس الاثنين معًا');
    // الإلغاء بسبب، ولا إلغاء وعلى النقلة فلوس
    // 2026-12-09: حالة الرحلة لازم تكون واحدة من الستة — الحالة الفاضية كانت بتتخزن وتلغي حالة النقلة
    if ('status' in out && !['جاري التنفيذ', 'تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً', 'ملغاة'].includes(String(out.status || '').trim())) throw bad('اختار حالة صحيحة للرحلة');
    if (full.status === 'ملغاة' && (!existing || existing.status !== 'ملغاة')) {
      // UJ-LOAD-34: شروط إلغاء النقلة في الطريق — في opcancel.js عشان تتختبر لوحدها
      const _oc = require('./opcancel').check(full, ex);
      if (!_oc.ok) throw bad(_oc.msg);
    }
    // بعد اعتماد التسوية حساب المورد يتقفل
    if (ex && ex._settled) {
      const LOCK = ['tons', 'qty_plan', 's_rate', 's_overnight', 's_det_rate', 'det_free_load', 'det_free_unload', 'det_free_load_s', 'det_free_unload_s', 's_road', 's_tip', 's_office'];
      if (['det_on', 'calc', 's_calc'].some(k => k in out && (out[k] || '') !== (existing[k] || ''))) throw bad('النقلة معتمدة للصرف وحساب المورد اتقفل. لو هناك تصحيح، الإدارة تلغي اعتماد التسوية أولاً.');
      if (LOCK.some(k => k in out && !sameNum(out[k], existing[k]))) throw bad('النقلة معتمدة للصرف وحساب المورد اتقفل. لو هناك تصحيح، الإدارة تلغي اعتماد التسوية أولاً.');
      if ('status' in out && !K.FIN_OP.has(out.status)) throw bad('النقلة معتمدة للصرف ولا ترجع لحالة قبل التسليم');
    }
    if (t && (!existing || full.truck !== existing.truck)) { out.supplier_snap = t.supplier || null; out.owner1_snap = t.owner1 || null; out.owner2_snap = t.owner2 || null; }   // تثبيت مورد وملاك الشاحنة على العملية
    // 2026-12-11 (EX-000048): حارس «الإجمالي في خانة الوحدة». الحدود من الإعدادات (unit_rate_max / trip_total_max)
    // ليس من الكود، والرسالة تذكر الرقم المرفوض واسم الحقل.
    if (full.status !== 'ملغاة' && (full.c_rate != null || full.s_rate != null)) {
      const _qG = K.calcBasis(full) ? (+full.qty_plan || +full.tons || 1) : 1;
      const _st = D.getSettings(); const _maxRate = +_st.unit_rate_max || 5000000; const _maxTrip = +_st.trip_total_max || 50000000;
      const _fmt = (v) => Number(v).toLocaleString('en-US');
      const _probe = (key, label) => {
        const rate = +full[key]; if (!rate || rate <= 0) return;
        if (rate > _maxRate) throw bad(label + ': الرقم ' + _fmt(rate) + ' أكبر من حد سعر الوحدة (' + _fmt(_maxRate) + '). إن كان هذا إجمالي النقلة فاكتبه في الإجمالي وليس في خانة سعر الوحدة.');
        const tot = rate * _qG;
        if (tot > _maxTrip) throw bad(label + ': ' + _fmt(rate) + ' × ' + _fmt(_qG) + ' = ' + _fmt(tot) + ' — أكبر من حد إجمالي النقلة (' + _fmt(_maxTrip) + '). راجع الرقم.');
        const ap = +full.agreed_price;
        if (ap > 0 && _qG > 1 && Math.abs(tot - ap) > Math.max(ap * 0.01, 1)) throw bad(label + ': ' + _fmt(rate) + ' × ' + _fmt(_qG) + ' = ' + _fmt(tot) + ' مختلف عن السعر المتفق عليه ' + _fmt(ap) + '.');
      };
      _probe('c_rate', 'سعر العميل للوحدة'); _probe('s_rate', 'نولون المورد للوحدة');
      // 2026-12-11 (EX-000048 · قرار الأب): الحد النسبي — إجمالي النقلة مقابل سعر الشاحنة في العرض.
      // المرجع ناقص = الحارس يسيب، وبيسجّل لما الرقم كبير.
      const _off = full.offer ? ((comp.R.offers || []).find((x) => x.code === full.offer) || null) : null;
      const _refPrice = _off ? +_off.price || 0 : 0;
      const _factor = +_st.unit_rate_max_factor || 10;
      const _tot = (+full.c_rate || 0) * _qG + (+full.c_overnight || 0) + (+full.c_road || 0);
      if (_tot > 0) {
        if (!(_refPrice > 0)) {
          if (_tot > 1000000) { try { D.audit((u && u.username) || 'system', 'unit_guard_skip', 'operations', String(full.code || ''), { reason: 'العرض بلا سعر شاحنة', offer: full.offer || null, trip_total: _tot, qty: _qG }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1237' });} }
        } else if (_tot > _refPrice * _factor) {
          throw bad('إجمالي النقلة ' + _fmt(_tot) + ' (' + _fmt(full.c_rate) + ' × ' + _fmt(_qG) + ') أكبر من ' + _factor + ' أضعاف سعر الشاحنة في العرض ' + _fmt(_refPrice) + '. الرقم في خانة سعر الوحدة يبدو إجماليًا وليس سعر وحدة — راجعه.');
        }
      }
    }
    // حماية من السرقة أو الخسارة غير المقصودة: لا يُسمح بتمرير نقلة تكلفتها أعلى من سعر العميل إلا بموافقة مسؤول المال (admin / acc_mgr)
    if (full.status !== 'ملغاة' && full.c_rate != null && full.s_rate != null && K.curOf(full.c_cur) === K.curOf(full.s_cur) && (!full.s_calc || full.s_calc === full.calc)) {
      const qtyC = K.calcBasis(full) ? (+full.qty_plan || +full.tons || 1) : 1;
      const cTot = (+full.c_rate || 0) * qtyC + (+full.c_overnight || 0) + (+full.c_road || 0) + (+full.commission || 0);
      const sTot = (+full.s_rate || 0) * qtyC + (+full.s_overnight || 0) + (+full.s_road || 0) + (+full.other_costs || 0);   // 2026-12-17: الإكرامية مش تكلفة على الشركة
      if (sTot > cTot && cTot > 0) {
        if (!SC.moneyBoss(u)) throw forbid('تحذير حماية: تكلفة المالك والعمليات أعلى من سعر العميل (خسارة). اعتماد أي نقلة بخسارة يتطلب مدير الحسابات أو مدير النظام.');
        const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.audit(u.username, 'loss_override', 'operations', code, { client_est: cTot, supplier_est: sTot }); };
      }
    }
  }
  if (e === 'ledger') {
    if (existing && existing.void === 'نعم') throw bad('القيد ملغى ولا يُعدَّل');
    if (!existing) { out.review = full.review = 'بانتظار الاعتماد'; }   // PH-10-F03: أي قيد يدوي جديد بانتظار اعتماد شخص تاني (مدير الحسابات أو الأدمن) قبل ما يترحّل
    const p = comp.maps.par.get(full.party); const isCl = full.type === 'فاتورة عميل' || M.PAY_C.includes(full.type); const isInv = ['فاتورة عميل', 'فاتورة مورد'].includes(full.type); const isWht = M.WHT_TYPES.includes(full.type);
    // ضريبة المستحق اليدوي تتثبت عند التسجيل: الافتراضي للعميل الشركة أو الفرد فقط، وبدون ضريبة للمورد والمقاول والمكتب
    if (!existing && isInv && full.vat_rate == null) out.vat_rate = full.vat_rate = 0;   // الضريبة على المستحق اليدوي اختيارية لكل العملاء: بتتكتب نسبتها صراحةً لو مطلوبة
    if (!isInv && nz(full.vat_rate)) throw bad('الضريبة للمستحقات اليدوية فقط، وليست للدفعات');
    if (p && isCl && !p.type.startsWith('عميل')) throw bad('هذا النوع من الحركات للعملاء فقط'); if (p && !isCl && p.type.startsWith('عميل')) throw bad('هذا النوع من الحركات للموردين/البروكر/الملاك فقط');
    if (['تحصيل من عميل', 'سداد لمورد'].includes(full.type) && !full.method) throw bad('اختر طريقة الدفع');
    // الخصم الضريبي: المبلغ يتكتب، أو يتحسب من (المبلغ الخاضع × النسبة). قيد غير نقدي فمفيش طريقة دفع
    if (isWht) { if (full.method) throw bad('الخصم الضريبي قيد غير نقدي: سيب طريقة الدفع فاضية');
      if (nz(full.wht_rate) && !(+full.wht_rate > 0 && +full.wht_rate < 1)) throw bad('نسبة الخصم الضريبي: اكتب نسبة أقل من 100%');
      if (nz(full.wht_base) && !(+full.wht_base > 0)) throw bad('المبلغ الخاضع للخصم يجب أن يكون أكبر من صفر');
      if ((full.net == null || full.net === '') && nz(full.wht_base) && nz(full.wht_rate)) out.net = full.net = K.mul(full.wht_base, full.wht_rate);
      if (nz(full.wht_base) && +full.net > +full.wht_base) throw bad('مبلغ الخصم أكبر من المبلغ الخاضع له'); }
    else if (nz(full.wht_base) || nz(full.wht_rate)) throw bad('المبلغ الخاضع ونسبة الخصم لقيود الخصم الضريبي فقط');
    if (!(+full.net > 0)) throw bad('المبلغ يجب أن يكون أكبر من صفر (لتصحيح قيد: الغِه بسبب وسجّل قيد جديد)');
    if (full.operation && ['فاتورة عميل', 'فاتورة مورد'].includes(full.type) && !(existing && existing.merged)) { const o = comp.maps.ops.get(full.operation); if (o && (full.party === o.client || full.party === o.supplier)) throw bad('مستحق النقلة يُحسب تلقائيًا من بيانات العملية (النولون والإضافات والخصومات). سجّل هنا الدفعات فقط.'); }
    // العملة: الحركة المربوطة بنقلة بتاخد عملة حساب الطرف عليها (العميل: عملة حسابه أو عملة العمولة لو مختلفة. المورد: عملة حسابه). غير المربوطة: أي عملة من القائمة (الفاضي = جنيه)
    if (!existing && full.operation) { const o9 = comp.maps.ops.get(full.operation); if (o9) { const mine = isCl ? [o9.c_cur, ...(o9._kx ? [o9.k_cur] : [])] : full.party === o9.supplier ? [o9.s_cur] : null;
        if (mine) { if (!full.currency) { if (mine[0] !== M.BASE_CUR) out.currency = full.currency = mine[0]; } else if (!mine.includes(K.curOf(full.currency))) throw bad(`النقلة ${o9.code} حسابها مع هذا الطرف بعملة (${mine.join(' / ')}). سجّل الحركة بنفس العملة.`); } } }
    if (full.operation) { const o = comp.maps.ops.get(full.operation); if (!o) throw bad('كود العملية غير موجود'); const cl = o.client, sp = o.supplier; if (isCl && full.party !== cl) throw bad(`العملية ${o.code} تخص العميل ${cl}`); if (!isCl && ![sp, o._o1, o._o2, o.broker].includes(full.party)) throw bad(`الطرف ${full.party} ليس من أطراف العملية ${o.code}`);
      if (!existing && o.status === 'ملغاة') throw bad(`العملية ${o.code} ملغاة ولا تُسجَّل عليها حركات`);
      // DELIVERY-GATE-REQUIRES-FULL-SETTLEMENT-BEFORE-POD (٣٠/١٢/٢٠٢٦): كان التحصيل من العميل ممنوع **كله** قبل POD،
      //   والـPOD بعد التسليم (١٣)، والتسليم ممنوع قبل القفل بالكامل ⇒ دورة مقفولة مستحيل تخلص، ومخالفة لسياسة محمد
      //   (١٠٪ عربون · ٥٠٪ بعد التحميل · ٤٠٪ قبل التفريغ) اللي بتقتضي تحصيل قبل التسليم. بقى: مسموح لحد **المستحق قبل التسليم**
      //   (عربون + بعد التحميل) بدون POD، وأي تحصيل فوق النسبة دي (شريحة «قبل التفريغ») لسه محتاج POD.
      if (!existing && isCl && !o._pod) {
        // DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS (٣٠/١٢/٢٠٢٦): السقف بقى ١٠٠٪ من مستحق العميل (كان ٦٠٪ = عربون + بعد
        //   التحميل، ومحسوب على client_price قبل الإداري). سياسة محمد: ١٠٪ + ٥٠٪ + ٤٠٪ كلها قبل التفريغ، والـPOD للقفل النهائي.
        const _cap = Math.round(((require('./paygate').clientTotalDue(o)) + Number.EPSILON) * 100) / 100;
        // مصدر واحد للتحصيل: ليدجر معتمد + bol_payments (كان هنا ليدجر بس، فدفعة مسجلة في bol_payments ماكانتش بتتخصم من السقف)
        let _paid = 0;
        try { _paid = Number(require('./paygate').paidFor(comp, o.code).collected) || 0; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1287' }); _paid = 0; }
        const _new = _paid + (Number(full.net) || 0);
        if (_new > _cap + 0.009) throw bad('العملية ' + o.code + ' بدون إثبات تسليم (POD): التحصيل قبل التسليم مسموح لحد ' + _cap.toLocaleString('en-US') + ' (عربون + بعد التحميل)، والمتحصل ' + _paid.toLocaleString('en-US') + ' — أي مبلغ فوق المستحق يحتاج تصحيح أو POD.');
      }
      // دفعات المورد على النقلة مسموحة من أول ما السيارة تتضاف (دفعة مقدمة / تحت الحساب / آخر دفعة): قبل اعتماد التسوية بتبان في كشفه رصيد مدين لحد ما فاتورته تتعتمد
      if (full.offer && full.offer !== o.offer) throw bad(`النقلة ${o.code} تابعة لأمر الشغل ${o.offer || '—'} وليس ${full.offer}`);
      if (!full.offer && o.offer) out.offer = full.offer = o.offer; }
    // الدفعة على أمر الشغل كله: للعميل صاحب الأمر، أو لمورد/مالك على نقلة من نقلاته
    if (full.offer && (!existing || full.offer !== existing.offer)) { const f = comp.maps.off.get(full.offer); if (!f) throw bad('كود أمر الشغل غير موجود');
      if (!full.operation && f.status !== 'تم الاتفاق') throw bad(`العرض ${f.code} ليس أمر شغل (حالته ${f.status || '—'})`);
      if (isCl && full.party !== f.client) throw bad(`أمر الشغل ${f.code} يخص العميل ${f.client}`);
      if (!isCl && !full.operation && !comp.R.operations.some(o => o.offer === f.code && [o.supplier, o._o1, o._o2, o.broker].includes(full.party))) throw bad(`الطرف ${full.party} ليس على أي نقلة في أمر الشغل ${f.code}. أضف السيارة أولًا، ثم سجّل الدفعة.`);
      if (!existing && !full.operation && isCl && !full.currency && f.currency !== M.BASE_CUR) out.currency = full.currency = f.currency; }
    // 2026-12-19 (قرار محمد، بند ٢): منع صرف مستحقات المورد قبل إثبات التسليم — على مسار الدفتر نفسه كمان، مش التسوية بس
    if (full.type === 'سداد لمورد' && full.operation) {
      const _po = comp.maps.ops.get(full.operation);
      // SUPPLIER-PREPOD-FAILOPEN (2026-12-25): كان بيرجّع blocked:false لو الفحص رمى ⇒ البوابة بتفتح عند العطل.
      // دلوقتي الفشل = موقوف + سبب واضح + سطر تدقيق (prepodgate.check).
      const _blk = require('./prepodgate').check(_po, u);
      if (_blk.blocked) {
        const why2 = String(input.spay_prepod_override || '').trim();
        const isBoss = (() => { try { return SC.moneyBoss(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1308' }); return false; } })();
        if (!(isBoss && why2.length >= 5)) throw bad(_blk.why + (isBoss ? ' لو ده صرف استثنائي، اكتب سببًا (٥ حروف على الأقل) في (spay_prepod_override) وبيتسجل في التدقيق.' : ''));
        const prevA = after; after = (code) => { if (prevA) prevA(code); D.audit(u.username, 'supplier_prepod_override', 'ledger', code, { operation: _po && _po.code, amount: Number(full.net) || 0, reason: why2.slice(0, 300) }); };
      }
    }
    // حماية من دفع زيادة للمورد (PH-19-F16): إجمالي السداد على النقلة ما يعدّيش مستحق المورد المسعّر إلا بسبب مكتوب من المسؤول المالي ومسجل في التدقيق
    if (full.type === 'سداد لمورد' && full.operation) { const _ol = comp.maps.ops.get(full.operation);
      if (_ol && [_ol._o1, _ol._o2].filter(Boolean).includes(full.party)) {
        const _paid = (comp.R.ledger || []).filter((r) => r.operation === full.operation && r.party === full.party && r.type === 'سداد لمورد' && !r._void && String(r.void || '') !== 'نعم' && (!existing || r.code !== existing.code)).reduce((a, r) => a + (+r.net || 0), 0);
        try { require('./ownerlock').guardPayout(full.operation, full.net, u, input, _paid); }
        catch (_e) { if (_e && _e.status === 400) throw bad(_e.message); throw _e; }
      } }   // حارس حق صاحب العربية: مفيش صرف قبل القفل ولا أكبر من المقفول (ownerlock)
    if (full.type === 'سداد لمورد' && full.operation) { const o = comp.maps.ops.get(full.operation);
      if (o && full.party === o.supplier && K.curOf(full.currency || o.s_cur) === K.curOf(o.s_cur) && Number(o.sinv || 0) > 0) {
        const prev = existing && existing.type === 'سداد لمورد' && existing.operation === full.operation && existing.party === full.party ? (Number(existing.net) || 0) : 0;
        const amt = Number(full.net) || 0; const over = (Number(o.samt || 0) - prev + amt) - Number(o.sinv || 0);
        if (over > 0.01) { const why = String(input.spay_override || '').trim();
          if (!(SC.moneyBoss(u) && why.length >= 5)) throw bad(`السداد هيعدّي مستحق المورد على النقلة ${o.code}: المستحق ${o.sinv}، المسدد قبل الدفعة ${o.samt}، الدفعة ${amt}.` + (SC.moneyBoss(u) ? ' إن كان هذا صحيحًا (دفعة مقدمة زائدة أو تصحيح)، فاكتب سببًا في (spay_override) — 5 أحرف على الأقل، ويُسجل في سجل التدقيق.' : ' راجع المبلغ مع المسؤول المالي.'));
          const prevAfter = after; after = (code) => { if (prevAfter) prevAfter(code); D.audit(u.username, 'supplier_overpay_override', 'ledger', code, { operation: o.code, payable: o.sinv, paid_before: o.samt, amount: amt, reason: why.slice(0, 300) }); };
        } } }
    // أمر-٢٨٠/أ (قرار محمد): شكوى مفتوحة على النقلة توقف صرف مستحق الناقل.
    // المستحق نفسه (sinv) ما بيتغيّرش — مسار الصرف هو اللي يرفض، والاستثناء بصلاحية شخصية + سبب مكتوب مسجّل.
    if (full.type === 'سداد لمورد' && full.operation) {
      const _ch = require('./claimhold').guardPay({ op: full.operation, amount: Number(full.net) || 0, u, input });
      if (!_ch.ok) throw bad(_ch.message);
      if (_ch.log) { const _prevCh = after; after = (code) => { if (_prevCh) _prevCh(code); _ch.log(code); }; }
    }
  }
  // 2026-12-19 (قرار محمد، بند ٥) · ٢٥ ديسمبر ٢٠٢٦ (قرار محمد ٥:١٢ م — «منع فوق الحد»):
  // إيقاف الطلبات الجديدة على العروض — إنشاء وتعديل، بنفس البوابة ونفس الحقول.
  // كان متعشّش جوّه فرع (ledger) فكان بيتنفّذ على قيود الدفتر بس؛ تعديل طلب عميل متأخر كان بيعدّي
  // ويتحفظ عادي (COLLECT-BLOCKREASON-MISSING). دلوقتي بيتحقق قبل الحفظ، بره أي فرع مشروط.
  if (e === 'offers' && full.client) {
    // (أ) إيقاف الخدمة للمتأخرين (collect.guard): block = رفض · warn = تدقيق وبس · off = مفيش فحص.
    try { require('./collect').guardOrThrow(String(full.client), u, input || {}); }
    catch (_se) {
      if (_se && _se.code === 'SERVICE_STOP') throw bad('العميل ' + full.client + ' موقوف عن الطلبات الجديدة: ' + String(_se.message || '').replace(/^الخدمة موقوفة للعميل\s+\S+\s*:\s*/, ''));
      throw _se;   // COLLECT_UNAVAILABLE (409) وCOLLECT_NO_CLIENT (400) زي ما هما — fail-closed
    }
    // (ب) بوابة الائتمان: الوضع من credit_gate_mode (block افتراضي · warn · off) — ائتمان صفر = مفيش بوابة.
    // 2026-12-23 (أمر main): مفيش try صامت — الخطأ بيتسجل، وفشل الحساب بيمنع في وضع block.
    const _cgMode = (() => { try { return require('./collect').creditMode(); } catch (er) { require('./procsafe').note('swallowed_read', er, { where: 'server.js:1349' }); return 'block'; } })();
    let _cb = { blocked: false, why: '', limit: null, open: null, after: null, error: false };
    try { _cb = Object.assign({ error: false }, require('./collect').blockReason(full.client, require('./credit-gate').orderValue(full), { payTerms: full.pay_terms })); }   // ٢٦ ديسمبر ٢٠٢٦: طريقة السداد لازم تتمرر — من غيرها الكاش كان بيتحسب آجل
    catch (er) {
      const _m = String((er && er.message) || er);
      try { D.audit((u && u.username) || 'system', 'credit_gate_error', 'offers', full.client, { msg: _m.slice(0, 200), mode: _cgMode }); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'server.js:1354' });}
      console.error('[credit_gate_error] ' + full.client + ': ' + _m);
      _cb = { blocked: _cgMode === 'block', why: 'تعذر حساب حد الائتمان للعميل ' + full.client + ' — ' + _m.slice(0, 120), limit: null, open: null, after: null, error: true };
    }
    // ٢٥ ديسمبر ٢٠٢٦ (قرار محمد): سطر التدقيق بيفرّق بين تحذير (credit_warn) ومعلومة (credit_info
    // لعميل آجل بأيام متفق عليها). عميل ائتمانه صفر بيرجع فاضي خالص — مفيش سطر ولا تحذير.
    const _cbTxt = _cb.why || _cb.note || '';
    if (_cbTxt) {
      const _cbAct = _cb.error ? 'credit_gate_error' : (_cb.kind === 'info' ? 'credit_info' : 'credit_warn');
      try { D.audit((u && u.username) || 'system', _cbAct, 'offers', full.client, { mode: _cgMode, why: String(_cbTxt).slice(0, 300), limit: _cb.limit, open: _cb.open, after: _cb.after }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1363' });}
      console.warn('[' + _cbAct + '] ' + full.client + ' [' + _cgMode + '] ' + _cbTxt);
      creditWarn = { mode: _cgMode, kind: _cbAct, why: _cbTxt, limit: _cb.limit, open: _cb.open, after: _cb.after };
    }
    if (_cb.blocked && _cgMode === 'block') {
      // الاستثناء: المدير بسبب مكتوب — يقبل (credit_override) نصًا أو (credit_override:true + credit_override_reason)
      const _ovRaw = input ? input.credit_override : '';
      const _why = String((_ovRaw === true ? (input.credit_override_reason || '') : (_ovRaw || '')) || '').trim();
      const _minWhy = _ovRaw === true ? 3 : 5;
      const _boss = (() => { try { return SC.moneyBoss(u); } catch (er) { require('./procsafe').note('swallowed_read', er, { where: 'server.js:1372' }); return false; } })();
      if (!(_boss && _why.length >= _minWhy)) throw bad('الجدارة الائتمانية: العميل ' + full.client + ' — ' + _cb.why + '.' + (_boss ? ' لو ده استثناء إداري، اكتب سببًا (٣ حروف على الأقل) في (credit_override) وبيتسجل في التدقيق.' : ''));
      const prevC = after; after = (code) => { if (prevC) prevC(code); D.audit(u.username, 'credit_override', 'offers', code, { client: full.client, why: _cb.why, reason: _why.slice(0, 300) }); };
    }
  }
  // قاعدة ٥ (قرار محمد): من كل تحصيل على نقلة، أول جزء بيتحجز لعمولة ديزل. الباقي هو المتاح لصاحب العربية.
  if (e === 'ledger' && String(out.type || '') === 'تحصيل من عميل' && out.operation) {
    const _op = String(out.operation); const _amt = Number(out.net) || 0; const _prevA = after;
    after = (code) => { if (_prevA) _prevA(code);
      const CH = require('./commissionhold');
      try { CH.reserve(_op, _amt, u, code); }
      catch (err) { if (err && err.code === 'NO_HOLD') { const x = comp && comp.maps && comp.maps.ops ? comp.maps.ops.get(_op) : null; CH.open(_op, Number(x && x.commission_amt) || 0, (x && (x.k_cur || x.c_cur)) || 'جنيه', u); CH.reserve(_op, _amt, u, code); }
        else { D.audit(u.username, 'commission_hold_failed', 'operations', _op, { reason: String(err && err.message || '').slice(0, 200), amount: _amt, ledger: code }); throw err; } }
    };
  }
  if (e === 'projects' && !existing) out.created_by_name = u.name || u.username;
  // 2026-12-21 (قرار main): عميل جديد من غير مالك — بوابة warngate (warn افتراضيًا).
  if (e === 'parties' && !existing && /عميل/.test(String(out.type || input.type || ''))) {
    const _g = require('./warngate').gate('customerowner', !String(out.owner || input.owner_id || '').trim(), String(out.code || input.code || input.phone || ''), { type: String(out.type || input.type || '') });
    if (_g.ok === false) throw bad('عميل جديد من غير مسؤول — حدد المسؤول الأول (بند ٣٨٥).');
  }
  // 2026-12-21 (قرار محمد): بوابة العربون ١٠٪ — النقلة ماتتحركش قبل تسجيل التحصيل.
  // أي نقلة مورّثة (grandfathered) بتعدي، والجديدة لازم عربونها مسجل أو استثناء مسؤول مالي بسبب مكتوب.
  if (e === 'operations' && existing) {
    const _st = String(out.status || existing.status || ''), _old = String(existing.status || '');
    if (_st === 'جاري التنفيذ' && _old !== 'جاري التنفيذ') {
      const _pp = require('./payplan').canStart(String(existing.code), { actor: u, reason: (opts && (opts.reason || opts.override_reason)) || (input && (input.override_reason || input.reason)) });
      if (!_pp.ok) throw bad(_pp.why);
    }
  }
  // 2026-12-21 (قرار محمد): بوابة حدود الحمولة على مسار النقلة — الوضع off افتراضي = صفر تغيير في السلوك.
  //   axleload = الحمولة المخططة/المسجلة على النقلة · axleweigh = وزن التحميل الفعلي (الميزان). كل واحدة بمفتاحها.
  if (e === 'operations') {
    const _axTruck = String(out.truck || full.truck || (existing && existing.truck) || '');
    if (_axTruck) {
      const _axCode = String((existing && existing.code) || out.code || '');
      const _axT = ('tons' in out ? out.tons : full.tons);
      const _gm = require('./warngate').mode('axleload');
      if (_gm !== 'off' && _axT != null && +_axT > 0) require('./axleload').gateOp({ code: _axCode, truck: _axTruck, tons: +_axT }, u, bad, { warn: _gm === 'warn' });
      const _wm = require('./warngate').mode('axleweigh');
      const _axW = ('load_weight' in out ? out.load_weight : full.load_weight);
      if (_wm !== 'off' && _axW != null && +_axW > 0) require('./axleload').gateWeigh({ code: _axCode, truck: _axTruck }, +_axW, u, bad, { warn: _wm === 'warn' });
    }
  }
  // 2026-12-21 (تدقيق): حجز الائتمان على عرض API اتغيّر — الوضع off افتراضي (صفر تغيير).
  if (e === 'offers' && existing) {
    const _chm2 = require('./warngate').mode('credithold');
    if (_chm2 !== 'off') {
      try {
        const CH2 = require('./credit-holds');
        const _h2 = CH2.byOffer(String(existing.code));
        if (_h2) CH2.beforeOfferChange(_h2, existing, out, u.username);
      } catch (e2) {
        if (_chm2 === 'block') throw bad(String((e2 && e2.message) || e2));
        try { D.audit(u.username, 'credit_hold_would_reject', 'offers', String(existing.code), { error: String((e2 && e2.message) || e2).slice(0, 160) }); } catch (e3) { require('./procsafe').note('swallowed_write', e3, { where: 'server.js:1426' }); }
      }
    }
  }
  EX.rules(e, out, full, existing, u, bad, forbid);
  CLM.rules(e, out, full, existing, u, bad, forbid, comp);
  require('./rent').rules(e, out, full, existing, u, bad, forbid, comp);
  require('./tax').rules(e, out, full, existing, u, bad, forbid, comp);
  // ---- موافقة الإدارة ----
  if (!existing) AP.stampNew(e, out, u, opts.source);
  // كود التنفيذ (قرار محمد): بيتحجز لحظة «تم الاتفاق» مع عرض معتمد وعميل حقيقي، ويثبت على العرض وميتغيرش ولا يتعاد استخدامه
  if (e === 'offers') { const apvNow = 'approval' in out ? out.approval : (existing ? existing.approval : null); const stNow = 'status' in out ? out.status : (existing ? existing.status : null); const clNow = 'client' in out ? out.client : (existing ? existing.client : null);
    if (stNow === 'تم الاتفاق' && apvNow === AP.OK && clNow && !((existing && existing.exec_code) || out.exec_code)) out.exec_code = D.reserveExecCode(String((existing && existing.date) || full.date || '').slice(0, 4) || undefined); }
  if (!existing && (e === 'offers' || e === 'operations') && !out.channel) { let ch = null; if (e === 'operations' && full.offer) { const of = D.db.prepare('SELECT channel FROM offers WHERE code=?').get(full.offer); ch = of && of.channel; } out.channel = ch || (out.source === 'تطبيق' ? 'الموقع' : 'موظف'); }   // p83: قناة الطلب
  if (e === 'offers') {
    // العميل الجديد ليس شرطًا لاعتماد العرض: اعتماده بعد الموافقة على عرض السعر وقبل التشغيل (بياناته الكاملة تُطلب عند التشغيل وليس عند التسعير)
    const apv = 'approval' in out ? out.approval : (existing ? existing.approval : null);
    if (full.status === 'تم الاتفاق' && (!existing || existing.status !== 'تم الاتفاق') && apv === AP.PENDING) throw bad('العرض ما زال ينتظر موافقة الإدارة. بعد الموافقة يتحول إلى أمر شغل.');
    // UJ-RC-PRICE (قرار محمد ٢٢ ديسمبر ٢٠٢٦): العرض غير المعتمد مايتعرضش للعميل من الأساس.
    // قبل كده كان في منع على «تم الاتفاق» بس، فالعميل ياخد «تم إرسال عرض السعر» من غير رقم،
    // والطلب يوصله قبل ما حد يعتمده.
    if ('status' in out) { const _pv = require('./pricevis').sendBlocked({ approval: apv }, out.status); if (_pv.blocked) throw bad(_pv.message); }
  }
  if (e === 'operations' && !existing && 'status' in out && ['جاري التنفيذ','تم التحميل','في الطريق','تم التسليم','مقفلة مالياً'].includes(String(out.status))) { out.status = ''; }   // 2026-12-11 (EX-000027): النقلة الجديدة تُنشأ بلا حالة حتى يكتمل الاعتماد المزدوج — كان الإنشاء يمنحها «جاري التنفيذ» وهي غير معتمدة
  if (e === 'operations' && existing && !AP.isApproved(existing) && 'status' in out && out.status !== 'ملغاة' && out.status !== existing.status) {   // DEV-302: لا تنفيذ قبل اكتمال الاعتماد (كان «جاري التنفيذ» مستثنى)
    if (existing.approval === AP.NO) throw bad('العملية مرفوضة من الإدارة');
    let left = null; try { const dw = AP.DUALW(existing); left = dw && dw.left && dw.left.length ? dw.left : null; } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:1452' });}
    const LAB = { exec: 'المدير التنفيذي', admin: 'الأدمن' };
    const who = left ? left.map((x) => LAB[x] || x).join(' و ') : null;
    throw bad(who ? `النقلة ${existing.code} في انتظار اعتماد ${who} — لا يمكن بدء التنفيذ قبل اكتمال الاعتماد.` : `النقلة ${existing.code} ما زالت تنتظر اعتماد الإدارة، ولن تتحرك قبله.`); }
  // بند 8 (2026-12-08): رقم المستند/الإيصال/الفاتورة — تنضيف + طول + منع التكرار داخل نفس النوع
  if ('doc_no' in out) {
    const dv = String(out.doc_no == null ? '' : out.doc_no).replace(/\s+/g, ' ').trim();
    if (!dv) { delete out.doc_no; }
    else {
      if (dv.length > 40) throw bad('رقم المستند طويل — 40 حرف كحد أقصى.');
      if (!/^[0-9A-Za-z\u0600-\u06FF][0-9A-Za-z\u0600-\u06FF\-\/._ ]*$/.test(dv)) throw bad('رقم المستند: حروف وأرقام و - / . _ فقط.');
      let dup = null;
      try {
        dup = D.db.prepare('SELECT code FROM "' + e + '" WHERE lower(trim(COALESCE(doc_no,\'\'))) = lower(?) AND lower(trim(COALESCE(void,\'\'))) <> \'نعم\'' + (existing ? ' AND code <> ?' : '') + ' LIMIT 1').get(...(existing ? [dv, existing.code] : [dv]));
      } catch (err) { require('./procsafe').note('swallowed_read', err, { where: 'server.js:1466' });
        dup = D.db.prepare('SELECT code FROM "' + e + '" WHERE lower(trim(COALESCE(doc_no,\'\'))) = lower(?)' + (existing ? ' AND code <> ?' : '') + ' LIMIT 1').get(...(existing ? [dv, existing.code] : [dv]));
      }
      if (dup) throw bad('رقم المستند «' + dv + '» مستخدم من قبل في ' + dup.code + ' — راجع الرقم.');
      out.doc_no = dv;
    }
  }
  //   CH-038 (EX-000052): موعد الصرف لا يتحرك بالسكوت. أي تغيير على عرض موجود يحتاج سببًا مكتوبًا
  // في «pay_due_reason» ويُسجل في التدقيق (من / إلى / السبب / مين). ليس منع تأجيل — بل منع التأجيل الصامت.
  if (e === 'offers' && existing && 'pay_due_date' in out) {
    const _from = String(existing.pay_due_date || '').slice(0, 10), _to = String(out.pay_due_date || '').slice(0, 10);
    if (_from !== _to) {
      const _why = String((input && input.pay_due_reason) || '').trim().slice(0, 300);
      if (!_why) throw bad('تغيير موعد الصرف يحتاج سببًا مكتوبًا في «pay_due_reason» — التأجيل لا يتم بالسكوت.');
      const _prevAfter = after;
      after = (code) => { if (_prevAfter) _prevAfter(code); D.audit((u && u.username) || 'system', 'offer_due_date_change', 'offers', code, { from: _from || null, to: _to || null, reason: _why }); };
    }
  }
  // WP-27: قواعد حوكمة الشركاء (حصص، اتفاقيات، نصاب) على مسار الحفظ نفسه — مش على الشاشة بس
  if (e === 'partners' || e === 'partner_shares' || e === 'partner_meetings' || e === 'partner_withdrawals') require('./partners').checkRow(e, out, full, existing, bad);
  return { out, full, after, creditWarn };
}

// سجل التفاوض على سعر العرض (لا يُعدَّل ولا يُمسح)
function logPrice(offer, x, u) { D.db.prepare('INSERT INTO offer_prices(offer,price,side,channel,reason,final,by,by_name,at) VALUES(?,?,?,?,?,?,?,?,?)').run(offer, x.price, x.side, x.channel || null, x.reason || null, x.final ? 1 : 0, u.username, u.name || u.username, D.now()); PL.add(PL.CLI, x.side, offer, { price: x.price, via: x.channel, by: u.name || u.username, final: x.final }); D.bump(); }
// h57: أجزاء لوحة التحكم كدوال مستقلة حتى تتجمع في طلب واحد /api/home
function secAlertsFor(u) {
  const ML = require('./mail');
  const staff = D.db.prepare("SELECT username,name,role,email,totp_enabled FROM users WHERE active=1 AND role NOT IN ('portal','driver','applicant','agent')").all();
  return { mail_configured: !!ML.config(), breakglass: process.env.DIZIEL_BREAKGLASS === '1', no_email: staff.filter(x => !ML.EMAIL_RE.test(String(x.email || '').trim()) && !x.totp_enabled).map(x => ({ username: x.username, name: x.name, role: x.role })), admins_without_totp: staff.filter(x => x.role === 'admin' && !x.totp_enabled).map(x => x.username), backup_age_days: require('./backupx').status().download_age_days };
}
const DEFAULT_DEMO_VIEW = ['elhadidi', 'admin'];   // قرار محمد ١١ ديسمبر ٢٠٢٦: هذان الحسابان يريان كل الأرقام دون الضغط على بانر
function demoPrefFor(u) {
  D.db.exec('CREATE TABLE IF NOT EXISTS demo_pref (username TEXT PRIMARY KEY, on_ INTEGER NOT NULL DEFAULT 0, at TEXT)');
  const _un = String(u.username || '').toLowerCase();
  const r = D.db.prepare('SELECT on_ FROM demo_pref WHERE username=?').get(_un);
  if (!r) return { on: true, default_on: true };   // 2026-12-14: demo visible by default for every user // لا اختيار محفوظ → مفتوح افتراضيًا للحسابين
  return { on: !!(r && r.on_) };
}
function demoDataFor() {
  const DM = require('./demo');
  // CANCELLED-TRIP-NOT-FILTERED: مقصود إنه مش مفلتر — فحص «القاعدة فاضية»، مش رقم شغل.
  return { counts: DM.count(), empty_db: D.db.prepare('SELECT COUNT(*) n FROM operations').get().n === 0 };
}
// لوحة التحكم بعد حذف ما لا يراه دور المستخدم (تستخدمها الصفحة والمساعد)
function dashboardFor(u, url) {
  // كل قسم يشوف أرقام شغله فقط
  const _sq = url && url.searchParams.get('show_test');
  // 2026-12-21 (عيب: زرار «إظهار» مش بيعمل حاجة): تفضيل المستخدم المحفوظ في demo_pref كان بيتقري لمدير النظام بس،
  // فالبانر بيعدّ الصفوف المخفية ويوري «إظهار»، والزرار بيحفظ التفضيل، والسيرفر بيتجاهله. التفضيل اختيار صريح من صاحب الحساب نفسه.
  const showTest = (_sq === '1' && u.role === 'admin') || (_sq == null && demoPrefFor(u).on);   // بيانات الاختبار مستثناة افتراضياً، ومدير النظام بس يقدر يعرضها
  const sp = url && url.searchParams; const d = K.dashboard(SC.top(u) ? null : SC.scopedR(u), { showTest, period: sp ? { range: sp.get('range'), from: sp.get('from'), to: sp.get('to') } : null }); if (!SC.top(u)) delete d.employees; if (!EX.isFin(u)) delete d.expenses; if (!canSeeFin(u) && d.period) for (const k of ['revenue_recognized', 'revenue_deferred', 'costs', 'net_profit']) delete d.period[k]; else if (!EX.isFin(u) && d.period) for (const k of ['costs', 'net_profit']) delete d.period[k]; if (!canSeeFin(u)) { delete d.finance; delete d.top_balances; delete d.payment_methods; if (d.crm) delete d.crm.pipeline_value; }
  if (u.role === 'sales' && d.finance) { const fx = (d.finance.fx || []).map(x => ({ cur: x.cur, sales: x.sales, receivable: x.receivable })).filter(x => x.sales || x.receivable); d.finance = Object.fromEntries(['sales', 'invoiced_clients', 'receivable', 'overdue_clients', 'client_credits', 'over_credit', 'warn_credit'].filter(k => k in d.finance).map(k => [k, d.finance[k]])); d.finance.fx = fx; }   // السيلز: جانب العميل فقط، بالجنيه وبكل عملة
  const rl = M.entities.leads.read.includes(u.role), ri = M.entities.interactions.read.includes(u.role);
  if (!ri && !rl) delete d.crm; else if (!rl) { d.crm = { idle_clients: d.crm.idle_clients, followups: d.crm.followups.filter(x => x.kind === 'عميل'), overdue: d.crm.followups.filter(x => x.kind === 'عميل' && x.status === 'متأخرة').length, today: d.crm.followups.filter(x => x.kind === 'عميل' && x.status === 'اليوم').length }; }
  return d;
}

// ---- شروط القفل المالي (PH-07-F10): حارس واحد لكل الأدوار، والتجاوز لصلاحية عليا بسبب مكتوب ومسجل في التدقيق ----
const FIN_CLOSE_ROLES = ['accountant', 'admin', 'executive'];   // من يحق له محاولة القفل المالي (الحارس على الشروط يعمل معهم كلهم)
const FIN_CLOSE_SUPER = ['admin'];                              // مين يحق له تجاوز الشروط بسبب مكتوب — بانتظار تأكيد المالك (admin / executive)
const POD = require('./podpolicy');   // سياسة إثبات التسليم (قرار محمد 2026-12-10)
// bol-auto (قرار محمد ١٠ ديسمبر ٢٠٢٦): البوليصة بتتولد تلقائي من بيانات النقلة لما تتحرك
const BOL_AUTO_STATUS = ['تم التحميل', 'في الطريق', 'تم التسليم', 'مقفلة مالياً'];
const BOL_AUTO_BACKFILL_STATUS = ['تم التسليم', 'مقفلة مالياً'];
function bolAutoTry(code, u, trigger, source) {
  try {
    const row = D.db.prepare('SELECT code,status FROM operations WHERE code=?').get(String(code || '')); if (!row) return null;
    if (!BOL_AUTO_STATUS.includes(String(row.status || ''))) return null;
    if (!EXT_BOL || !EXT_BOL.autoIssue) return null;
    return EXT_BOL.autoIssue(row.code, { trigger: trigger || 'op', source: source || 'auto', username: (u && u.username) || 'النظام (تلقائي)' });
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1537' }); return null; }
}
function bolAutoSweep(source) {
  try {
    const list = source === 'auto-backfill' ? BOL_AUTO_BACKFILL_STATUS : BOL_AUTO_STATUS;
    const ph = list.map(() => '?').join(',');
    const rows = D.db.prepare(`SELECT code FROM operations WHERE status IN (${ph}) AND code NOT IN (SELECT op_code FROM bols WHERE status='valid')`).all(...list);
    const out = [];
    for (const r of rows) { const res = bolAutoTry(r.code, null, source === 'auto-backfill' ? 'backfill' : 'sweep', source); if (res && res.issued) out.push(r.code); }
    return out;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1547' }); return []; }
}
let BOL_RUNNING = false;
function bolAutoSweepAsync(source, done) {   // نفس مسحة bolAutoSweep لكن مقسمة عملية-عملية حتى لا تُقفل السيرفر
  if (BOL_RUNNING) { if (done) done([]); return; }
  BOL_RUNNING = true;
  const fin = (out) => { BOL_RUNNING = false; if (done) done(out); };
  let rows = [];
  try {
    const list = source === 'auto-backfill' ? BOL_AUTO_BACKFILL_STATUS : BOL_AUTO_STATUS;
    const ph = list.map(() => '?').join(',');
    rows = D.db.prepare(`SELECT code FROM operations WHERE status IN (${ph}) AND code NOT IN (SELECT op_code FROM bols WHERE status='valid')`).all(...list);
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1559' }); fin([]); return; }
  const out = [], per = [], t0 = Date.now();
  let i = 0;
  const step = () => {
    if (i >= rows.length) {
      try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'boot-jobs.log'), new Date().toISOString() + ' SWEEP-ASYNC total ' + (Date.now() - t0) + 'ms ops=' + rows.length + ' issued=' + out.length + ' max1op=' + (per.length ? Math.max.apply(null, per) : 0) + 'ms\n'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1564' });}
      fin(out); return;
    }
    const c = rows[i++], s1 = Date.now();
    try { const r = bolAutoTry(c.code, null, source === 'auto-backfill' ? 'backfill' : 'sweep', source); if (r && r.issued) out.push(c.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1568' });}
    per.push(Date.now() - s1);
    setTimeout(step, 60).unref();
  };
  setTimeout(step, 60).unref();
}
function bolAutoFirstRun() {   // بأثر رجعي مرة واحدة بس
  try { const r = D.db.prepare("SELECT v FROM settings WHERE k='bol_auto_backfill_at'").get(); if (r && r.v) return []; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1575' });}
  const done = bolAutoSweep('auto-backfill');
  try { D.setSetting('bol_auto_backfill_at', new Date().toISOString()); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1577' });}
  try { D.audit('النظام (تلقائي)', 'bol_auto_backfill', 'bols', '', { count: done.length, codes: done.slice(0, 50) }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1578' });}
  return done;
}
function finCloseMissing(ex, full) { const miss = [];
  // POD: اتنقل لحارس مستقل قبل القفل المالي (podpolicy.js) — قرار محمد 2026-12-10
  if (!(ex && (Number(ex.crem || 0) <= 0 || (full.defer_at && full.defer_reason)))) miss.push('تحصيل كامل من العميل أو اعتماد آجل مسجل (سبب + تاريخ)');
  if (!(ex && (ex._spay || (full.spay_defer_at && full.spay_defer_reason)))) miss.push('تسوية المورد معتمدة أو أجل مسجل عليها (سبب + تاريخ)');   // التسوية ممكن تكون بأجل عادي (قرار المالك)
  return miss; }

// ---------- عدّادات القائمة الجانبية: كاش + تسخين computeAll في الخلفية (٢١ ديسمبر ٢٠٢٦) ----------
// القياس على برود (٢١ ديسمبر ١٢:٢٦ص): /api/pills كان ١٨٢٣ مللي لـ٤١ بايت — لأن الراوت بينادي K.computeAll() كامل جوه الطلب.
// computeAll بقت بتتسخّن في الخلفية عند أي تغيير في نسخة البيانات، وجسم العدّادات بيتخزن لكل مستخدم/نسخة،
// فالراوت بيقرا كاش في العادي، ولو النسخة اتغيرت والحساب لسه بارد بيبعت آخر جسم معروف ويحدّث في الخلفية.
const PILLS_CACHE = new Map();
const PILLS_BUSY = new Set();
let WARM_V = -1, WARM_BUSY = false;
function warmCompute() {
  if (WARM_BUSY) return;
  let v; try { v = D.getVersion(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1596' }); return; }
  if (v === WARM_V) return;
  WARM_BUSY = true;
  setImmediate(() => { try { K.computeAll(); WARM_V = v; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1599' }); } finally { WARM_BUSY = false; } });
}
try { setTimeout(warmCompute, 1500).unref(); setInterval(warmCompute, 5000).unref(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1601' }); }   // الطلب اللي بعد أي كتابة يلاقي الحساب ساخن
function warmPillsBoot() {   // ٢١ ديسمبر ٢٠٢٦: أول تحميل بعد إعادة التشغيل كان بيدفع الحساب كامل — بنعمله مرة في الخلفية لأصحاب الجلسات السارية
  let toks = []; try { toks = D.db.prepare('SELECT token FROM sessions WHERE expires > ? ORDER BY last_seen DESC LIMIT 30').all(Date.now()).map((r) => r.token); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1603' }); return; }
  let i = 0; const step = () => { if (i >= toks.length) return; const t = toks[i++]; try { const r = sessUser(t); const u = r && SC.norm(r); if (u) { const key = pillsKey(u); const hit = PILLS_CACHE.get(key); const v = D.getVersion(); if (!hit || hit.v !== v || hit.day !== K.todayISO()) PILLS_CACHE.set(key, { v: D.getVersion(), day: K.todayISO(), body: pillsBody(u) }); } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1604' }); } setImmediate(step); };
  setImmediate(step);
}
try { setTimeout(warmPillsBoot, 6000).unref(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1607' }); }
// ٢١ ديسمبر ٢٠٢٦: مزامنة المهام طلعت من مسار الطلب — كانت بتشتغل جوّه /api/tasks (٢٫٤ ثانية لرد ٢ بايت).
// بقت مؤقت في الخلفية كل دقيقة (maybeRun عندها حارس دقيقتين)، والطلب بيقرا اللي متسجل.
try { setTimeout(() => { try { require('./tasksync').maybeRun(D); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1610' }); } }, 8000).unref(); setInterval(() => { try { require('./tasksync').maybeRun(D); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1610' }); } }, 60000).unref(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1610' }); }
const pillsKey = (u) => [u.id, u.role, u.employee || '', u.party || '', u.lead ? 1 : 0, u.is_owner ? 1 : 0].join('|');

// ---------- routes ----------
// DZ_PROF_PROBE — تشخيص مؤقت، بيشتغل بس لما DZ_PROF=1 (تيست). بيتشال بعد القياس.
const _dzProf = () => process.env.DZ_PROF === '1';
const _dzMs = (a) => Number(process.hrtime.bigint() - a) / 1e6;
async function api(req, res, url) {
  if (_dzProf()) { req._dzT0 = process.hrtime.bigint(); res.on('finish', () => { if (req._dzT1 && !res.getHeader('X-DZ-T')) { try { res.setHeader('X-DZ-T', 'total=' + _dzMs(req._dzT0).toFixed(1)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1618' });} } }); }   // 2026-12-14 (main): كل /api بتتنفّذ جوه سياق الموقع — الهيدر X-Geo بيتقرا مرة واحدة هنا
  const G = require('./geoproof');
  try { G.ensure(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1620' });}   // الجدول يتولد مع أول طلب /api مهما كان نوعه
  let g; try { g = G.parseHeader(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1621' }); g = { status: 'skipped' }; }
  const _gu = (() => { try { return getUser(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1622' }); return null; } })();
  if (_gu && ['portal', 'driver', 'agent', 'applicant'].includes(String(_gu.role || '')) && g.status === 'recorded') { g = { status: 'skipped', why: 'external_role' }; }   // 2026-12-14: حسابات الأطراف لا تسجل إحداثيات — والرد يقول skipped بصراحة
  try { if (!res.headersSent) res.setHeader('X-Geo-Status', g.status); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1624' });}
  return G.ctx.run({ geo: g, status: g.status, ua: String((req.headers && req.headers['user-agent']) || ''), role: _gu && _gu.role, uid: _gu && _gu.id, user: _gu && _gu.username }, () => apiInner(req, res, url));
}
// DOCSCORE-ENFORCE (قرار محمد ٢١٨٠٦٤٤٧٧ — ٢٢ ديسمبر ٢٠٢٦): التوثيق يمنع النقلة والفلوس للناقلين والسواقين.
// المنع على نقطة الالتزام مش على السجل: تعديل العربية/السواق (ورفع المستند الناقص) لازم يفضل مفتوح،
// وإلا البوابة بتقفل الباب اللي بيتصلح منه. العملاء خارج المنع (الحد صفر أصلاً = عرض بس).
// DOCSCORE-ENFORCE: توحيد صياغة رفض إسناد العربية مع بوابة التوثيق — المستند الناقص بالاسم،
// وطبقة تانية مش تكرار: دي بتفحص وجود مستند بعينه (رخصة/تأمين)، والتانية بتفحص النسبة المرجّحة.
function truckAssignMsg(tl) { return require('./licgate').assignMsg(tl); }   // DOCSCORE-ENFORCE: الصياغة مكانها licgate.js
function docGate(kind, code) {
  const c = String(code == null ? '' : code).trim();
  if (!c) return;
  // DOCSGATE-CATCH-OPENS-GATE: كان catch بيرجع بصمت ⇒ خطأ الحساب بيفتح البوابة. دلوقتي بيقفلها ويسجل.
  const g = require('./docscore').gateStrict(kind, c);
  if (!g || g.ok !== false) return;
  const min = Number(g.min); if (!(min > 0)) return;
  const miss = (g.missing || []).join('، ') || 'مستندات مستنية اعتماد';
  const who = kind === 'trucks' ? 'العربية' : 'السواق';
  throw new HttpErr(400, 'توثيق ' + who + ' ' + c + ' ' + g.score + '٪ أقل من الحد ' + min + '٪ — الناقص: ' + miss + '. كمّل المستندات الأول.');
}
function docGateOp(b, ex) {
  const pick = (k) => (b && b[k] != null && b[k] !== '' ? b[k] : (ex ? ex[k] : null));
  // DRIVER-ONLY-CHANGE-NOT-BLOCKED (١ يناير ٢٠٢٧، قرار محمد): العربية اللي على النقلة أصلًا ومش بتتغيّر
  //   اتقبل توثيقها وقت الإسناد — مش بنعيد فحصه على كل حفظ، وإلا أي تعديل على نقلة جارية بيتقفل.
  const _truckSame = !!(ex && String(pick('truck') || '') === String(ex.truck || ''));
  if (!_truckSame) docGate('trucks', pick('truck'));
  docGate('drivers', pick('driver'));
  // CLIENT-DOCS-GATE (أمر-٢٦٧): أول إسناد عربية/سواق على نقلة عميل مابيتمّش قبل اعتماد ورق العميل
  if (b && ex && ex.client && !String(ex.truck || '').trim() && String(b.truck || '').trim()) {
    require('./reqquote').assertClientDocsApproved(String(ex.client), (m) => { const e = new Error(m); e.status = 400; return e; });
  }
}
async function apiInner(req, res, url) {
  const p = url.pathname.replace(/^\/api\//, '').split('/').filter(Boolean).map(decodeURIComponent); const method = req.method;
  if (p[0] === 'me' && p[1] === 'password') throw nf('مسار غير موجود');   // 2026-12-29 (أمر main): المسار مش موجود — 404 صريح بدل 403 إذن مضلل. الصح POST /api/password
  const ip = clientIp(req);
  /* L3: بوابة CSRF قبل أي مسار — المسارات اللي بتتبعت قبل الحارس العام كانت بتاخد كتابة بجلسة كوكي من غير الهيدر */
  if (require('./csrfgate').blocked(req, method)) throw forbid('طلب غير صالح');
  // UJ-AUTH-05 (2026-12-22): حاجز التحقق بقى أول حاجة في الموزّع — قبل أي راوت موديول أو شاشة
  // (كان عند سطر ٢٠٩٠، فموديولات زي التسعير والصرف والصلاحيات كانت بتعدّي قبله). أي راوت حساس جديد محجوز من نفسه.
  { let _vu = null; try { _vu = getUser(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1660' }); _vu = null; }
    const _VG0 = require('./guards').verifyGate(_vu, p, method);
    if (_VG0) throw new HttpErr(403, _VG0.msg, { need_verify: true }); }
  {   // idor-guard: جلسة طرف (بوابة عميل/مورد/سواق/وكيل) ليس لها وصول لبيانات طرف آخر — والكود الموجود في الـURL يُلغى
    let _u = null; try { _u = getUser(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1664' }); _u = null; }
    if (_u && _u.id != null && _u.party && ['portal', 'driver', 'agent'].includes(_u.role)) {
      if (p[0] === 'parties' && !(p[2] === 'places' && String(p[1] || '').toUpperCase() === String(_u.party).toUpperCase())) throw forbid('غير مسموح لك بهذه العملية');
      if (p[0] === 'statement') {   // D46-staff-stmt-block: مسار الستاف مقفول على جلسات الأطراف نهائيًا (حتى على كودها) — الكشف من /api/portal/statement
        try { D.audit(_u.username, 'party_staff_statement_blocked', 'parties', p[1] || null, { ip: ip, own: String(p[1] || '').toUpperCase() === String(_u.party).toUpperCase(), role: _u.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1668' });}
        throw forbid('غير مسموح لك بهذه العملية');
      }
    } }
  {   // perm-shadow (2026-12-12): تسجيل مين بيوصل راوتات صف (أ) وهل can() هتسمح له — بدون أي تغيير في السلوك
    try { const _pu = getUser(req); if (_pu) { require('./permshadow').note(p, method, _pu); require('./viewlog').note(_pu, p, method); } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1673' });}   // UJ-SC-06: «من شاف إيه» — تسجيل قراءة السجلات الحساسة (قراءة بس: سطر تدقيق view_record، ومفيش أي كتابة على البيانات)
  }
  // SEC-REVIEWER-GATE-BYPASS (2026-12-25، أمر محمد 253221122): بوابة المراجع المستقل اتنقلت هنا — قبل أي راوت موديول.
  // قبل كده كانت عند سطر ٢١٦٧ جوه apiInner بعد ٧٤ راوتر، فمسارات كتابة (links · weigh · agreements · truck-licences · agent-targets · staff) كانت بتعدّيها.
  // القاعدة: دور reviewer (بند ٣٨٠) قراءة بس. حسابات مراجعة المتاجر (_playReview) مابتتوسّعش — فاضلة في مكانها القديم تحت.
  // الاستثناءات: GET، ومسارات الجلسة والحساب الشخصي (login · logout · refresh · 2fa · password …) — قايمتها في reviewgate.js.
  { let _rgu = null; try { _rgu = getUser(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1679' }); _rgu = null; }
    if (require('./reviewgate').blocks(_rgu, method, p)) {
      try { D.audit(_rgu.username, 'reviewer_write_denied', String(p[0] || ''), '/' + p.join('/'), { method: method }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1681' });}
      throw forbid(require('./reviewgate').MESSAGE);
    } }
  // بند ٣٨٨ (2026-12-18): مراقبة دورية — تنبيه لغرفة التحكم + حادثة + قياس جاهزية ٩٩٫٥٪
  if (p[0] === 'monitor' && p[1] === 'tick') return require('./monitor').tickApi(req, res, send, ip);   // كرون بتوكن من ملف في مجلد البيانات
  if (method === 'GET' && p[0] === 'monitor' && p[1] === 'status') {   // شاشة المراقبة: الإدارة أو صلاحية الأمن
    const _mu = (() => { try { return getUser(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1687' }); return null; } })();
    if (!_mu) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    const _okRole = ['admin', 'executive'].indexOf(String(_mu.role || '')) >= 0;
    let _okPerm = false; try { _okPerm = require('./perms').can(_mu, 'security', 'view'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1690' }); _okPerm = false; }
    if (!_okRole && !_okPerm) throw forbid('شاشة المراقبة للإدارة أو صلاحية الأمن.');
    // ٢٢ ديسمبر (طلب main): المراقب اليومي بيقرأ من برّه — نفس الرد + المراقب وعدّاد 5xx وفشل الإشعارات والنسخة والبيئة
    let _snap = {}; try { _snap = require('./monitor/status').snapshot({ D, sha: require('./health').liveSha() }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1693' }); _snap = { error: String((e && e.message) || e).slice(0, 160) }; }
    return send(res, 200, Object.assign(require('./monitor').status(), _snap), { 'Cache-Control': 'no-store' });
  }
  // 2026-12-19 (قاعدة «التوثيق برقم الشاشة ورقم الزرار»): قوايم الشاشات والأزرار + أدلة المهمة
  if (method === 'GET' && p[0] === 'screens') {
    const _u = getUser(req); if (!_u) throw forbid('مطلوب تسجيل الدخول');
    if (p[1]) {
      const no = parseInt(p[1], 10) || 0;
      const rows = D.db.prepare("SELECT button_no, COALESCE(button_label,'') label, unlabeled FROM buttons WHERE screen_no=? ORDER BY button_no").all(no);
      return send(res, 200, { screen_no: no, count: rows.length, rows: rows }), true;
    }
    let rows = [];
    try { rows = D.db.prepare("SELECT screen_no, screen_name, COALESCE(file,'') file FROM screens ORDER BY screen_no").all(); }
    catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1686' });   // 2026-12-19 (أمر main): قاعدة جديدة من غير seed — الجدول يتعمل فاضي بدل ما الطلب يقع (كان بيكسّر CI: no such table: screens)
      try { D.db.exec("CREATE TABLE IF NOT EXISTS screens(screen_no INTEGER PRIMARY KEY, screen_name TEXT NOT NULL, file TEXT, created_at TEXT)"); rows = D.db.prepare("SELECT screen_no, screen_name, COALESCE(file,'') file FROM screens ORDER BY screen_no").all(); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'server.js:1707' }); rows = []; }
    }
    return send(res, 200, { count: rows.length, rows: rows }), true;
  }
  if (method === 'GET' && p[0] === 'taskproofs') {
    const _u = getUser(req); if (!_u) throw forbid('مطلوب تسجيل الدخول');
    const code = String(new URL(url, 'http://x').searchParams.get('code') || '').trim();
    if (!code) throw bad('كود المهمة مطلوب');
    const rows = D.db.prepare("SELECT id, task_code, kind, ref, note, by, at, screen_no, button_no, (SELECT screen_name FROM screens WHERE screen_no=CAST(task_proofs.screen_no AS INTEGER)) screen_name FROM task_proofs WHERE task_code=? ORDER BY id DESC").all(code);
    return send(res, 200, { count: rows.length, rows: rows }), true;
  }
  if (method === 'POST' && p[0] === 'taskproofs') {
    const _u = getUser(req); if (!_u) throw forbid('مطلوب تسجيل الدخول');
    const b = await readBody(req);
    const code = String(b.code || '').trim(), kind = String(b.kind || '').trim();
    const ref = String(b.ref || '').trim(), note = String(b.note || '').trim();
    const sno = String(b.screen_no == null ? '' : b.screen_no).trim(), bno = String(b.button_no == null ? '' : b.button_no).trim();
    if (!code) throw bad('كود المهمة مطلوب');
    if (!sno || !bno) throw bad('مفيش دليل من غير رقم شاشة ورقم زرار');
    if (!['commit', 'link', 'file', 'note', 'sheet'].includes(kind)) throw bad('نوع الدليل غير معروف: ' + kind);
    const t = D.db.prepare('SELECT id, code FROM tasks WHERE code=?').get(code);
    if (!t) throw bad('المهمة غير موجودة: ' + code);
    let note2 = note;
    const sc = D.db.prepare('SELECT screen_no FROM screens WHERE screen_no=?').get(parseInt(sno, 10) || -1);
    if (!sc) note2 = 'شاشة غير موجودة في الجرد (' + sno + ') — الجرد ناقص. ' + note2;   // 2026-12-19: بيتسجل، مش بيعدي بصمت
    else if (bno !== '0') { const bt = D.db.prepare('SELECT button_no FROM buttons WHERE screen_no=? AND button_no=?').get(parseInt(sno, 10), parseInt(bno, 10)); if (!bt) throw bad('الزرار ' + bno + ' مش موجود في الشاشة ' + sno); }
    const now = D.now();
    const r = D.db.prepare('INSERT INTO task_proofs(task_id, task_code, kind, ref, note, by, at, screen_no, button_no) VALUES(?,?,?,?,?,?,?,?,?)').run(t.id, code, kind, ref, note2, _u.name || _u.username, now, sno, bno);
    try { D.audit(_u.username, 'task_proof_add', 'tasks', code, { proof: Number(r.lastInsertRowid), screen_no: sno, button_no: bno, kind: kind }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1735' });}
    return send(res, 200, { ok: true, id: Number(r.lastInsertRowid), screen_known: !!sc }), true;
  }
  if (method === 'GET' && p[0] === 'dup-findings') {   // 2026-12-19: تقرير التكرار المحتمل — للعرض بس، مفيش حذف
    const _u = getUser(req); if (!_u) throw forbid('مطلوب تسجيل الدخول');
    const qs2 = new URL(url, 'http://x').searchParams;
    // DUP-SCOPE-1229 (٣٠ ديسمبر ٢٠٢٦ — قرار محمد): التقرير ده كان بيرجع كل الصفوف لأي مسجّل،
    //   بما فيهم العميل والسواق والوكيل والمورد — بيانات فحص داخلية بره نطاقهم. بقى للمراجعة والإدارة بس.
    const _DUP_ROLES = ['admin', 'executive', 'data', 'reviewer'];
    if (!_DUP_ROLES.includes(String(_u.role || '').trim())) throw forbid('تقرير التكرار الداخلي — للمراجعة والإدارة فقط');
    const kind = String(qs2.get('kind') || '').trim();
    // 2026-12-19 (CI): الجدول بيتعمل من scripts/dup-scan.js — قاعدة جديدة من غير سكان كانت بتضرب no such table
    try { D.db.exec('CREATE TABLE IF NOT EXISTS dup_findings (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT, a TEXT, b TEXT, score REAL, at TEXT)'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1747' }); /* موجود */ }
    const rows = kind ? D.db.prepare('SELECT * FROM dup_findings WHERE kind=? ORDER BY score DESC, id LIMIT 500').all(kind) : D.db.prepare('SELECT * FROM dup_findings ORDER BY kind, score DESC, id LIMIT 500').all();
    const counts = D.db.prepare('SELECT kind, COUNT(*) c FROM dup_findings GROUP BY kind').all();
    return send(res, 200, { counts: counts, count: rows.length, rows: rows }), true;
  }
  // UJ-NOTIF-11 / 11.3 (٢٨ ديسمبر ٢٠٢٦ — أمر main): تحذيرات الطقس لنقلة واحدة.
  // قراءة من جدول weather_alerts اللي المحرّك بيكتبه — مفيش نداء مزوّد هنا (الشاشة ما تدفعش ثمن استدعاء خارجي).
  // ٤٠١ من غير جلسة، و٤٠٣ لأي حد مش من أطراف النقلة (عميل أو سواق) — التحذير بيانات تشغيل مش عامة.
  if (method === 'GET' && p[0] === 'weather' && !p[1]) {
    const _wu = (() => { try { return getUser(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:auth' }); return null; } })();
    if (!_wu) throw new HttpErr(401, 'سجّل الدخول الأول.', { code: 'AUTH_REQUIRED' });
    const _code = String((url && url.searchParams && url.searchParams.get('op')) || '').trim().toUpperCase();
    if (!_code) throw bad('اكتب كود النقلة (op)');
    const _op = D.db.prepare('SELECT o.code, o.status, o.driver, f.client FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE UPPER(o.code)=?').get(_code);
    if (!_op) throw nf('النقلة غير موجودة');
    const _STAFFR = ['admin', 'executive', 'data', 'operations', 'reviewer', 'accountant', 'finance', 'sales'];
    if (_STAFFR.indexOf(String(_wu.role || '')) < 0) {
      const _me = String(_wu.party || '').toUpperCase();
      const _mine = _me && (_me === String(_op.client || '').toUpperCase() || _me === String(_op.driver || '').toUpperCase());
      if (!_mine) throw forbid('النقلة دي مش على حسابك.');
    }
    const WX = require('./weather'); WX.ensure();
    const _rows = D.db.prepare('SELECT metric, value, threshold, at, day, users FROM weather_alerts WHERE op=? ORDER BY at ASC LIMIT 30').all(_op.code);
    const _c = WX.cfg();
    return send(res, 200, {
      op: _op.code, enabled: _c.enabled, provider: WX.PROVIDER,
      thresholds: { wind_kmh: _c.wind_kmh, rain_mm: _c.rain_mm, temp_high: _c.temp_high, temp_low: _c.temp_low },
      alerts: _rows.map((r) => ({ metric: r.metric, label: WX.METRIC_AR[r.metric] || r.metric, label_en: WX.METRIC_EN[r.metric] || r.metric, value: r.value, threshold: r.threshold, at: r.at, day: r.day }))
    }), true;
  }
  if (p[0] === 'health') return require('./health').serve({ req, res, send, url, D, PUB, appDir: __dirname, staffOf: () => isStaffReq(req), adminOf: () => { try { const u = getUser(req); return !!(u && u.role === 'admin'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1777' }); return false; } } });
  // 2026-12-15 (قرار main): قايمة واحدة لكل عربية ناقصة مستندات أو بيانات رخصة — مرتبة بالنقلات الفعلية الأول.
  // status_code ثلاث حالات: no_doc / doc_unreadable / doc_ok (الحالة من docsgate، ولا حساب آخر هنا).
  if (method === 'GET' && p[0] === 'trucks' && p[1] === 'missing-docs') {
    const _mu = (() => { try { return getUser(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1781' }); return null; } })();
    if (!_mu) throw forbid('يجب تسجيل الدخول أولًا.');
    const _ROLES = ['admin', 'executive', 'data', 'operations', 'reviewer'];
    if (_ROLES.indexOf(String(_mu.role || '')) < 0) throw forbid('هذه الشاشة غير متاحة لنوع حسابك.');
    const DG = require('./docsgate');
    const _dm = DG.loadAll();
    const _tr = D.db.prepare("SELECT t.code, t.head_plate, COALESCE(t.supplier,t.owner1) AS owner1, t.owner_name, t.type, t.gross_kg, t.empty_kg, t.axles, t.axle_config, t.head_exp, (SELECT count(*) FROM operations o WHERE o.truck=t.code AND CAST(COALESCE(o.is_test,0) AS REAL)=0 AND " + require('./opsfilter').active('o') + ") AS trips FROM trucks t WHERE COALESCE(t.is_archived,0)=0 AND CAST(COALESCE(t.is_test,0) AS REAL)=0").all();
    const _pname = new Map();
    try { for (const x of D.db.prepare('SELECT code, name FROM parties').all()) _pname.set(String(x.code), x.name || ''); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1769' }); }
    const rows = [];
    for (const t of _tr) {
      const st = DG.stateFrom(_dm.get(t.code) || [], t);
      if (st.status_code === 'doc_ok') continue;
      rows.push({
        code: t.code, plate: t.head_plate || '', owner_code: t.owner1 || null,
        owner_name: t.owner1 ? (_pname.get(String(t.owner1)) || '') : (t.owner_name || ''),
        trips: Number(t.trips || 0), status_code: st.status_code, status_label: st.label,
        docs_incomplete: true,
        missing_docs: st.missing_docs,
        missing_fields: st.missing_fields.map((f) => ({ k: f.k, label: { ar: f.ar, en: f.en } })),
        expiry: st.expiry || null,
        expiry_source: st.expiry_source || null,
        expiry_label: st.expiry_label || null,
        days_expired: st.days_expired == null ? null : st.days_expired,
        expected: require('./licinput').expectedLimit(t.type, t.axles)
      });
    }
    const rank = (r) => (r.status_code === 'doc_expired' && r.trips > 0) ? 0 : r.trips > 0 ? 1 : r.status_code === 'doc_expired' ? 2 : 3;
    rows.sort((a, b) => rank(a) - rank(b) || b.trips - a.trips || String(a.code).localeCompare(String(b.code)));
    return send(res, 200, { count: rows.length, with_trips: rows.filter((r) => r.trips > 0).length, no_doc: rows.filter((r) => r.status_code === 'no_doc').length, doc_unreadable: rows.filter((r) => r.status_code === 'doc_unreadable').length, doc_expired: rows.filter((r) => r.status_code === 'doc_expired').length, doc_ok: 0, rows: rows }), true;
  }
  // 2026-12-15 (قرار main): قائمة «الرخص التي تحتاج تجديدًا» — المنتهية التي في نقلات فعلية أولًا
  // 2026-12-15 (قاعدة محمد): قائمة العربيات التي ينقص مالكها تليفون أو رقم قومي أو اسم الرخصة غير مطابق
  if (method === 'GET' && p[0] === 'trucks' && p[1] === 'owner-gate') {
    const _ou = (() => { try { return getUser(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1815' }); return null; } })();
    if (!_ou) throw forbid('يجب تسجيل الدخول أولًا.');
    if (['admin', 'executive', 'data', 'operations', 'fleet_mgr', 'reviewer'].indexOf(String(_ou.role || '')) < 0) throw forbid('هذه الشاشة غير متاحة لنوع حسابك.');
    const OG = require('./ownergate');
    const rows = OG.violationsList({ include_test: String(_ou.role) === 'admin' && url.searchParams.get('show_test') === '1' });
    const counts = {};
    for (const r of rows) for (const v of r.violations) counts[v.code] = (counts[v.code] || 0) + 1;
    return send(res, 200, { enforce: OG.enforce(), count: rows.length, by_rule: counts, rules: OG.RULES, rows: rows }), true;
  }
  if (method === 'GET' && p[0] === 'trucks' && p[1] === 'renewals') {
    const _ru = (() => { try { return getUser(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1825' }); return null; } })();
    if (!_ru) throw forbid('يجب تسجيل الدخول أولًا.');
    if (['admin', 'executive', 'data', 'operations', 'fleet_mgr', 'reviewer'].indexOf(String(_ru.role || '')) < 0) throw forbid('هذه الشاشة غير متاحة لنوع حسابك.');
    const _rows = D.db.prepare("SELECT t.code, t.head_plate, COALESCE(t.supplier,t.owner1) AS owner1, t.owner_name, t.head_exp, t.head_exp_source, t.insurance_exp, (SELECT count(*) FROM operations o WHERE o.truck=t.code AND CAST(COALESCE(o.is_test,0) AS REAL)=0 AND " + require('./opsfilter').active('o') + ") AS trips FROM trucks t WHERE COALESCE(t.is_archived,0)=0 AND CAST(COALESCE(t.is_test,0) AS REAL)=0 AND (TRIM(COALESCE(t.head_exp,''))<>'' OR TRIM(COALESCE(t.insurance_exp,''))<>'')").all();
    const _pn = new Map();
    try { for (const x of D.db.prepare('SELECT code, name FROM parties').all()) _pn.set(String(x.code), x.name || ''); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1810' }); }
    const out = [];
    for (const t of _rows) {
      const exp = require('./docsgate').expiryOf(t);
      if (!exp.date) continue;
      out.push({ code: t.code, plate: t.head_plate || '', owner_name: t.owner1 ? (_pn.get(String(t.owner1)) || '') : (t.owner_name || ''), last_known_date: exp.date, date_source: exp.source || 'unknown', days_since_last_known: exp.expired ? exp.days : 0, needs_review: exp.expired, status_label: exp.label, trips: Number(t.trips || 0) });
    }
    out.sort((a, b) => (b.needs_review - a.needs_review) || (b.trips - a.trips) || (b.days_since_last_known - a.days_since_last_known) || String(a.code).localeCompare(String(b.code)));
    return send(res, 200, { count: out.length, needs_review: out.filter((r) => r.needs_review).length, needs_review_with_trips: out.filter((r) => r.needs_review && r.trips > 0).length, note: 'هذه التواريخ آخر تاريخ معروف، وليست حالة اليوم', rows: out }), true;
  }
  // 2026-12-15 (قرار main): إدخال بيانات الرخصة — فردي، اعتماد، واستيراد جماعي من جدول درايف
  if (p[0] === 'trucks' && (p[1] === 'license-import' || p[1] === 'license-queue' || p[2] === 'license')) {
    const _lu = (() => { try { return getUser(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1842' }); return null; } })();
    if (await require('./licinput').route({ req, res, url, p, method, u: _lu, send, readBody, bad, forbid, nf })) return true;
  }

  // map-pick: أماكن العميل المحفوظة (دفتر العناوين) — فورم عرض السعر بيعرض مكان العميل الأساسي كافتراضي
  if (p[0] === 'parties' && p[1] && p[2] === 'visits') {
    // UJ-VENDOR-01 (١ يناير ٢٠٢٧): الزيارة الميدانية لمزود الخدمة — تسجيل وقراءة على الطرف نفسه.
    //   التسجيل للإدارة (isMgr) بس، والقراءة لأي حساب مسموح له يفتح الأطراف.
    const VV = require('./vendorvisits'); const _vc = decodeURIComponent(p[1]);
    const _vu = (() => { try { return getUser(req); } catch (e) { return null; } })();
    if (!_vu) throw new HttpErr(401, 'سجّل الدخول الأول.', { code: 'AUTH_REQUIRED' });
    if (method === 'GET' && p[3] === 'photo') {
      const _vrow = VV.list(_vc).find((x) => String(x.id) === String(p[2]));
      if (!_vrow || !_vrow.photo) throw nf('مفيش صورة للزيارة دي');
      return require('./extras').sendStored(res, url, _vrow.photo, _vrow.photo, nf), true;
    }
    if (method === 'GET') return send(res, 200, { visits: VV.list(_vc), required: VV.required() }), true;
    if (method === 'POST') { if (!EX.isMgr(_vu)) throw forbid('تسجيل الزيارة الميدانية للإدارة فقط'); const vb = await readBody(req); return send(res, 200, VV.record(_vc, vb, _vu)), true; }
    throw nf();
  }
  if (p[0] === 'parties' && p[1] && p[2] === 'places' && method === 'GET') {
    // 2026-12-19 (مراجعة أمنية — بند ١): كان بيقرا عناوين العميل من غير أي جلسة (طلب مجهول رجّع العنوان والإحداثيات).
    //   الجلسة شرط، وحساب الطرف يشوف عناوينه هو بس — أي كود تاني يتلغى (نفس قاعدة idor-guard فوق).
    const _plu = (() => { try { return getUser(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:auth' }); return null; } })();
    if (!_plu) throw new HttpErr(401, 'سجّل الدخول الأول.', { code: 'AUTH_REQUIRED' });
    const pt = D.getRow('parties', decodeURIComponent(p[1])); if (!pt) throw nf();
    if (_plu.party && ['portal', 'driver', 'agent'].includes(String(_plu.role || '')) && String(pt.code).toUpperCase() !== String(_plu.party).toUpperCase()) { try { D.audit(_plu.username, 'party_places_denied', 'parties', String(pt.code), { ip: clientIp(req) }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:1853' });} throw forbid('غير مسموح لك بهذه العملية'); }
    let rows = []; try { rows = D.db.prepare("SELECT id,label,name,addr,city,lat,lng,COALESCE(is_default,0) is_default,COALESCE(pinned,0) pinned,COALESCE(uses,0) uses FROM client_places WHERE party_code=? ORDER BY COALESCE(is_default,0) DESC, COALESCE(pinned,0) DESC, COALESCE(uses,0) DESC, id DESC LIMIT 50").all(pt.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1834' }); rows = []; }
    return send(res, 200, { party: pt.code, places: rows });
  }
  if (await require('./geo').route({ res, p, method, url, send, bad })) return;   // 2026-12-07: بروكسي البحث الجغرافي (CSP 'self' + cache ٢٤ ساعة + مدن محلية)
  if (p[0] === 'pay' && p[1] === 'easykash' && p[2] === 'callback') {   // EasyKash callback (2026-12-07 إعادة كتابة): توقيع HMAC-SHA512 على الحقول السبعة بترتيب EasyKash، وربط الدفعة بالبوليصة من customerReference، ومفيش أي كتابة لو التوقيع غلط
    if (method !== 'POST') return send(res, 405, { error: 'POST فقط' }), true;
    if (rateHit('ekcb|' + clientIp(req), 120)) throw new HttpErr(429, 'طلبات كتير في وقت قصير');
    const raw = await new Promise((ok, no) => { let n = 0; const ch = []; req.on('data', (c) => { n += c.length; if (n > 1e6) { no(new HttpErr(413, 'الطلب أكبر من المسموح')); return; } ch.push(c); }); req.on('end', () => ok(Buffer.concat(ch).toString('utf8'))); req.on('error', no); });
    let body = {}; try { body = raw ? JSON.parse(raw) : {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1862' }); body = {}; }
    const EKm = require('./easykash'), PLm = require('./paylink'); PLm.ensure();
    const secret = String(process.env.EASYKASH_HMAC_SECRET || D.getSettings().easykash_hmac_secret || '');
    let verified = false; try { verified = !!secret && EKm.verifyCallback(body, secret) === true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1865' }); verified = false; }
    const refStr = String(body.customerReference || '').slice(0, 120);
    if (!verified) { D.audit('easykash', 'payment_callback_rejected', 'bol_payments', refStr || null, { ip: ip, has_secret: !!secret, has_sig: !!body.signatureHash }); return send(res, 401, { error: 'توقيع غير صحيح' }), true; }
    const parsed = EKm.parseRef(body.customerReference);
    const link = body.ProductCode ? D.db.prepare('SELECT * FROM bol_pay_links WHERE product_code=?').get(String(body.ProductCode)) : null;
    const linkOk = !!(link && parsed && link.bol_id === parsed.bolId && link.milestone === parsed.milestone);
    const st = String(body.status || '');
    if (st !== 'PAID') {
      if (linkOk && link.status !== 'paid' && /^(FAILED|EXPIRED|CANCELED|CANCELLED)$/i.test(st)) D.db.prepare("UPDATE bol_pay_links SET status='failed', checked_at=? WHERE product_code=?").run(new Date().toISOString(), link.product_code);
      D.audit('easykash', 'payment_callback_status', 'bol_payments', refStr || null, { status: st.slice(0, 40), linkOk });
      return send(res, 200, { ok: true }), true;
    }
    let r = null;
    try {
      r = EKm.applyCallback({ payload: body, secret, expectedAmount: linkOk ? Number(link.amount) : null, mismatchPolicy: 'flag',
        store: { has: (rf) => !!D.db.prepare('SELECT 1 FROM bol_payments WHERE ref=?').get(rf),
          insert: (row) => { const t = D.now(); D.db.prepare('INSERT INTO bol_payments(bol_id,operation,amount,fee,cur,paid_at,ref,status,payer,in_channel_id,out_channel_id,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(row.bol_id, row.operation, row.amount, row.fee == null ? null : row.fee, row.cur, row.paid_at, row.ref, row.status, row.payer, row.in_channel_id, row.out_channel_id, row.note, row.created_by, t); } } });
    } catch (e) { D.audit('easykash', 'payment_callback_error', 'bol_payments', refStr || null, { code: e && e.code || 'ERR', ip }); return send(res, 200, { ok: false, code: (e && e.code) || 'ERR' }), true; }
    if (r && r.applied) {   // callback_alloc: توزيع بالترتيب + تعليم الجزئي. الزيادة عن المتبقي = رصيد دائن للعميل (من غير خصم تلقائي)
          try {
            const bl = parsed ? D.db.prepare('SELECT id,bol_no,snapshot FROM bols WHERE id=?').get(parsed.bolId) : null; let sn = {}; try { sn = JSON.parse((bl && bl.snapshot) || '{}'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1885' }); sn = {}; }
            const tot = Number((sn.money || sn).client_prevat);
            if (bl && tot > 0) {
              const paidBefore = Number(D.db.prepare("SELECT COALESCE(SUM(amount),0) s FROM bol_payments WHERE bol_id=? AND status='مدفوعة' AND ref<>?").get(bl.id, String(body.easykashRef)).s) || 0;
              const settledAmt = Number(r.row && r.row.amount != null ? r.row.amount : body.Amount);   // المبلغ المحسوب على البوليصة = المستحق (الفرق اتحفظ كرسم مزود)
              const al = EKm.allocate({ total: tot, paidBefore, amount: settledAmt });
              const stRow = D.db.prepare('SELECT status FROM bol_payments WHERE ref=?').get(String(body.easykashRef)); const settled = !!stRow && stRow.status === 'مدفوعة';   // الرصيد والخصم من المبلغ فقط إن كانت الدفعة مؤكدة (وليست معلقة)
              const over = settled ? ((al.find(x => x.k === 'over') || {}).amount || 0) : 0;
              const txt = al.filter(x => x.k !== 'over').map(x => x.label + ' ' + x.amount + (x.partial ? ' (جزئية)' : '')).join(' + ');
              const applied = Math.round((settledAmt - over) * 100) / 100;
              D.db.prepare('UPDATE bol_payments SET note=COALESCE(note,\'\')||?, amount=? WHERE ref=?').run(' · توزيع: ' + (txt || '—') + (over > 0 ? ' · زيادة ' + over + ' اتسجلت رصيد دائن' : ''), applied, String(body.easykashRef));
              if (over > 0) { const pc = require('./credits')(D).partyOfBol(bl.id); require('./credits')(D).add({ party: pc, amount: over, bolId: bl.id, bolNo: bl.bol_no, ref: String(body.easykashRef) }); }
            }
          } catch (e) { console.error('ekcb alloc', e.message); }
        }
        if (r && r.applied && !r.flagged && linkOk) D.db.prepare("UPDATE bol_pay_links SET status='paid', checked_at=? WHERE product_code=?").run(new Date().toISOString(), link.product_code);
    D.audit('easykash', 'payment_callback', 'bol_payments', refStr || null, { applied: !!(r && r.applied), duplicate: !!(r && r.duplicate), flagged: !!(r && r.flagged), linkOk });
    if (r && r.flagged) { try { require('./payreview').notifyFlagged({ bol_id: parsed && parsed.bolId, amount: r.row && r.row.amount, cur: r.row && r.row.cur, ref: String(body.easykashRef || ''), note: r.row && r.row.note }).catch(() => {}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1902' });} }   // إشعار محمد بدفعة تحتاج مراجعة (قرار ٩ ديسمبر ٢٠٢٦)
    return send(res, 200, { ok: true }), true;
  }
  if (p[0] === 'sheet-export' && method === 'GET') { if (X.throttled()) throw new HttpErr(429, 'محاولات كثيرة'); if (!X.keyOk(req.headers['x-sync-key'])) { X.noteFail(); throw new HttpErr(401, 'مفتاح الربط غير صحيح'); } return send(res, 200, X.build()); }
  if (p[0] === 'backup' && p[1] === 'tick') return require('./nightly').tickApi(req, res, send, readBody, ip);
  if (p[0] === 'backup' && p[1] === 'archive') return require('./backuparchive').route({ req, res, send, method });   // أرشيف يومي واحد (قاعدة + files) — توكن الكرون   // كرون النسخة الليلية: توكن سري من ملف في مجلد البيانات (51928975 عبر Main)
  if (await require('./backup').publicRoute({ req, res, p, method, send, readBody, HttpErr, ip })) return;   // النسخة الاحتياطية لجوجل درايف: التوثيق بمفتاح النسخ فقط
  if (await require('./site').publicRoute({ req, res, p, method, send, readBody, ip })) return;
  if (await require('./landing-rfq').route({ req, res, p, method, send, readBody, bad, forbid, ip })) return;   // ويدجت الموقع: طلب عرض سعر + مساعد + خيط الزائر (2026-12-10)
  if (await require('./intlprice').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, ip })) return;
  if (await require('./lockouts').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid })) return;   // UJ-SC-08: عرض/فك أقفال الدخول (أدمن أو تنفيذي بس)
  if (await require('./acqcost').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf: (m) => new HttpErr(404, m || 'مسار غير معروف'), url: new URL(String(req.url || '/'), 'http://x') })) return;   // UJ-AQC-6: تكلفة اكتساب العميل — الموديول كان جاهز (acqcost.js) ومش متوصل بأي راوت
  if (await require('./salesconfirmlink').route({ req, res, p, method, send, readBody, ip, tooMany: (k, n) => TR.tooMany(k, n) })) return;   // بند ٤٠٨ + ١٦٨: رابط تأكيد العميل على عرض السعر (عام بتوكن + حد ٣٠/دقيقة لكل IP)   // بند ٤٠٨ + ١٦٨ (قرار محمد ١٧ ديسمبر): رابط تأكيد العميل على عرض السعر المرقّم — عام بتوكن، قبل بلوكات public
  if (await require('./followups').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid })) return;   // شاشة المتابعات (بند محمد 92447053)
  if (await require('./leadform').route({ req, res, p, method, send, readBody, bad, forbid, ip })) return;
  if (await require('./report').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, ip })) return;
  if (await require('./disputeguide').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid })) return;
  if (await require('./docprint').route({ req, res, p, method, u: getUser(req), send, bad, forbid })) return;
  if (await require('./claimstore').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;
  if (await require('./speed').route({ req, res, p, method, u: getUser(req), send, forbid, bad })) return;   // UJ-SEO-5: قياس سرعة الصفحات العامة المسجّل   // UJ-CLOSE-03: ملف مطالبة التأمين — مستند مش فلوس (صفر قيود مالية)   // UJ-CLOSE-03: طباعة إثبات التسليم وتصريح الدخول وسند العهدة   // UJ-DISP-13: دليل الاستجابة السريعة لكل نوع نزاع/حادث — خطوات مرتّبة + تنفيذ مسجّل   // البلاغ العام: /report بدون تسجيل دخول + صندوق مراجعة للموظفين   // طلب عرض سعر من صفحة /quote (إيميلات الحملة)   // أسعار النقل الدولي من الشيت + الحجز من الموقع   // أرقام الموقع الحقيقية + عدّاد الاستخدام
  if (await require('./ctrtpl').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // قوالب بنود العقد + قرارات البنود
  if (await require('./ccontract').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;
  if (await require('./opencontracts').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;
  if (await require('./opsarchive').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // UJ-CORE-02: أرشفة النقلات الأقدم من سنة + تصدير Excel
  if (await require('./afterhours').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // AFTER-HOURS-MONITOR-1229
  if (await require('./scaleint').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // SCALE-INTEGRATION-1229
  if (await require('./unloadplan').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // UNLOAD-PLAN-1229
  if (await require('./loadplan').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // LOAD-PLAN-1229
  if (await require('./carrierspecialty').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // CARRIER-SPECIALTY-1229
  if (await require('./paytermsmatch').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // MATCH-PAY-TERMS-1229
  if (await require('./ocrequests').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;
  if (await require('./ocrequests').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // طلب عقد تشغيل من العميل + طابور فريق ديزل (2026-12-15)
  // المستندات التعاقدية: نسخ + مراجعة محامٍ + دفعات + بوابة إصدار (2026-12-15)
  if (await require('./contractdocs').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;
  // رخصة العربية: رفع من الوكيل/المالك واعتماد من التشغيل (2026-12-15)
  // 2026-12-15: الصفحات التوثيقية كانت تحت /downloads/ (مسار عام). بقت هنا بجلسة موظفين بس.
  if (method === 'GET' && p[0] === 'static-docs' && p[1]) {
  if (await require('./opsarchive').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // UJ-CORE-02: أرشفة النقلات الأقدم من سنة + تصدير Excel
  if (await require('./afterhours').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // AFTER-HOURS-MONITOR-1229
  if (await require('./scaleint').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // SCALE-INTEGRATION-1229
  if (await require('./unloadplan').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // UNLOAD-PLAN-1229
  if (await require('./loadplan').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // LOAD-PLAN-1229
  if (await require('./carrierspecialty').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // CARRIER-SPECIALTY-1229
  if (await require('./paytermsmatch').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // MATCH-PAY-TERMS-1229
    const uu = getUser(req); if (!uu) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (uu.role === 'portal' || uu.role === 'driver') throw forbid('هذه الصفحة للموظفين');
    const MAP = { 'uploads-log': 'uploads-log.html', 'apps': 'apps.html' };
    const fn = MAP[String(p[1])]; if (!fn) throw nf();
    const fp = require('node:path').join(__dirname, 'docs', 'static', fn);
    let body = null; try { body = fs.readFileSync(fp, 'utf8'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1951' }); body = null; }
    if (body == null) throw nf();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff' });
    return res.end(body), true;
  }
  if (await require('./trucklicence').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;
  if (await require('./truckauthority').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;
  if (await require('./entrypermits').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;
  if (await require('./datagaps').route({ req, res, p, method, u: getUser(req), send, forbid })) return;   // بيانات ناقصة: السواقين والعربيات المتوقفة (2026-12-14) // تصاريح الدخول من العميل (2026-12-14) // العقود المفتوحة: إغلاق بإخطار إجباري + ربط الطلبات + حساب العقد (2026-12-14)
  if (await require('./weighmatch').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // تسعير عقود العملاء (تطبيق العميل) — شاشة العمليات
  if (await require('./afterhours').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // AFTER-HOURS-MONITOR-1229
  if (await require('./scaleint').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // SCALE-INTEGRATION-1229
  if (await require('./unloadplan').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // UNLOAD-PLAN-1229
  if (await require('./loadplan').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // LOAD-PLAN-1229
  if (await require('./carrierspecialty').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // CARRIER-SPECIALTY-1229
  if (await require('./paytermsmatch').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // MATCH-PAY-TERMS-1229
  if (await require('./public-api').route({ req, res, url, p, method, u: getUser(req), send, readBody, bad, forbid, nf, HttpErr, ip })) return;   // الـAPI الخارجي v1 (مفاتيح) + إدارة المفاتيح — قبل بوابة الجلسة: مصادقة بمفتاح وليس بكوكي
  if (await require('./legal').publicRoute({ res, p, method, url, send })) return;   // النصوص القانونية المنشورة (عام، من غير جلسة): GET /legal/<kind>?audience= — قراءة بس
  if (await require('./payreview').route({ req, res, p, method, u: getUser(req), send, forbid })) return;
  if (await require('./dash').route({ req, res, p, method, u: getUser(req), send, readBody, url, HttpErr })) return;   // 2026-12-11: داشبورد السجل (قراءة لكل ستاف + تعديل بمراجعة إجبارية في الـDB)
  if (await require('./offers-accept').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf, ip })) return;
  // CLIENT-PRICE-APPROVAL-NO-UI (٢٩ ديسمبر ٢٠٢٦): مسار اعتماد سعر العميل (offers/<كود>/price-approve) كان
  // مكتوب في priceapprove.js وعمره ما اتوصل بالديسپاتش — فالمسار مش موجود على السيرفر أصلًا، والواجهة
  // كانت بتنادي حاجة مالهاش راوت. الوصل هنا بيفتح GET (الحالة) وPOST (الاعتماد) بنفس الحارس canApprove.
  if (await require('./priceapprove').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // قبول/رفض طلبات الأوبريشن (PH-OPSQUEUE)
  if (await require('./offers-accept').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf, ip })) return;   // قبول/رفض طلبات الأوبريشن (PH-OPSQUEUE)
  if (await require('./orderflow').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // ORDER-FLOW-2026-12-29: طوابير المسار (توزيع مبيعات · وثائق · تسعير · قبول شاحنات) — طابور لكل دور
  if (await require('./fxcenter').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // مركز العملات: ٣ كتل + سعر إقفال (مواصفة معتمدة 2026-12-10)   // عدّاد وقايمة الدفعات المعلّقة
  // كاش النسخة: مفيش — أي تحقق نشر لازم يقرأ النسخة الحقيقية من العملية الشغالة (تقرير لوحة القناة ٢٢ ديسمبر)
  if (p[0] === 'version' && method === 'GET') return send(res, 200, { v: (require('./health').liveSha() || BUILD_SHA) || assetV(), assets: assetV() }, { 'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0', Pragma: 'no-cache', Expires: '0' });   // 2026-12-21 (أمر main): v بقى sha الجيت الحقيقي
  if (p[0] === 'pay-sched' && method === 'GET') {   // 2026-12-13: نداء عام يرجع نسب السداد الثلاثة فقط (لا إعداد آخر) — والصفحة تقرأ منه
    try { const PS = require('./paysched'); const q = PS.pcts(); res.setHeader('Access-Control-Allow-Origin', '*'); res.setHeader('Cache-Control', 'no-store'); return send(res, 200, { deposit: q[0], after_load: q[1], before_unload: q[2] }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:1982' }); return send(res, 500, { error: 'pay_sched_unavailable' }); }
  }
  if (p[0] === 'track-share' && method === 'GET') {   // 2026-12-08: رابط مشاركة تتبع للقراءة فقط (توكن عشوائي، يُقفل لما تنتهي الشحنة)
    const uu = getUser(req); if (!uu) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    const codeT = String(url.searchParams.get('op') || '').trim().toUpperCase();
    const K2 = require('./compute'); const SC2 = require('./scope'); const c2 = K2.computeAll();
    const o2 = c2.maps.ops.get(codeT); if (!o2 || !SC2.see('operations', o2, uu, c2)) throw nf('النقلة غير موجودة');
    const TR2 = require('./track');
    if (!TR2.ACTIVE.includes(String(o2.status || ''))) throw bad('رابط التتبع يُقفل عند انتهاء الشحنة.');
    const L2 = TR2.ensureWatch(o2.code, uu.username); if (!L2 || !L2.wtoken) throw bad('تعذر إنشاء رابط تتبع');
    D.audit(uu.username, 'track_share_link', 'operations', o2.code, {});
    return send(res, 200, { url: '/w/' + L2.wtoken, op: o2.code }), true;
  }
  if (p[0] === 'invite-links' && p[1] && p[2] === 'sent' && method === 'POST') {   // 2026-12-08: «علّم كمبعوت» — عدّاد الإرسال اليدوي
    const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!require('./itperms').isOwner(u)) throw forbid('حملات الدعوة للمالك فقط');
    const b = await readBody(req) || {};
    const IV = require('./invites');
    let t; try { t = IV.markSent(p[1], u.username, b.sent !== false); } catch (e) { throw bad(e.message); }
    if (!t) throw nf('الرابط غير موجود');
    D.audit(u.username, 'invite_mark_sent', 'settings', String(p[1]), { sent: b.sent !== false });
    return send(res, 200, { ok: true, today: t }), true;
  }
  if (p[0] === 'invite-links' && p[1] && p[2] === 'recipient' && method === 'POST') {   // 2026-12-08: رقم المستلم (اختياري) لكل لينك
    const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!require('./itperms').isOwner(u)) throw forbid('حملات الدعوة للمالك فقط');
    const b = await readBody(req) || {};
    const IV = require('./invites');
    const row = IV.setRecipient(p[1], b.number);
    if (!row) throw nf('الرابط غير موجود');
    D.audit(u.username, 'invite_recipient', 'settings', String(p[1]), { number: String(b.number || '').slice(0, 20) });
    return send(res, 200, { ok: true, code: row.code, recipient: row.recipient || '' }), true;
  }
  // FEAT-CONTACT-INVITES: دعوة جهة اتصال من التطبيق — أي مستخدم مسجّل يدعو رقم من جهاته.
  if (p[0] === 'invite-links' && !p[1] && method === 'POST') {
    const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    const b = await readBody(req) || {};
    const IV = require('./invites');
    let out; try { out = IV.contactInvite({ phone: b.phone, name: b.name, kind: b.kind }, u); } catch (e) { throw bad(e.message); }
    D.audit(u.username, 'invite_contact', 'settings', String(out.code), { phone: String(out.phone || '').slice(0, 20), reused: !!out.reused });
    return send(res, 200, out), true;
  }
  if (p[0] === 'invite-links' && !p[1] && method === 'GET') {
    const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    const IV = require('./invites');
    return send(res, 200, { invites: IV.listContact(u) }), true;
  }
  if (p[0] === 'invite-settings' && method === 'POST') {   // 2026-12-08: الحد اليومي قابل للتعديل من المالك
    const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!require('./itperms').isOwner(u)) throw forbid('إعدادات الحملات للمالك فقط');
    const b = await readBody(req) || {};
    const n = Math.trunc(+b.daily_cap);
    if (!(n >= 1 && n <= 500)) throw bad('الحد اليومي يجب أن يكون من 1 لـ500');
    const IV = require('./invites'); IV.setCap(n);
    D.audit(u.username, 'invite_daily_cap', 'settings', '', { daily_cap: n });
    return send(res, 200, { ok: true, daily_cap: IV.cap() }), true;
  }
  if (p[0] === 'backup-keypair' && method === 'POST') {   // 2027-01-01 (قرار محمد عبر main): تسجيل المفتاح العام للنسخة الليلية من غير توليد الزوج على السيرفر
    const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!require('./itperms').isOwner(u)) throw forbid('تسجيل مفتاح النسخة الليلية للمالك فقط');
    const b = (await readBody(req, 20000)) || {};
    const pem = String(b.public_pem || '').trim();
    if (!/^-----BEGIN (RSA )?PUBLIC KEY-----/.test(pem) || !/-----END (RSA )?PUBLIC KEY-----/.test(pem)) throw bad('المفتاح العام لازم يكون PEM — يبدأ بـ -----BEGIN PUBLIC KEY-----');
    try {
      const r = require('./bkkeypair').registerPublic(u.username, pem, b.confirm_replace === true);
      return send(res, 200, { ok: true, kid: r.kid, fingerprint: r.fingerprint, bits: r.bits }), true;
    } catch (e) { if (e && e.code === 'BK_KEYPAIR_EXISTS') throw new HttpErr(409, e.message); throw e; }
  }
  // 2026-12-08: حملات الدعوة — المالك ينشئ حملة، ولكل رابط كود ثابت، والنوع يُحدد من الكود
  if (p[0] === 'invite-campaigns' && method === 'GET') {
    const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!require('./itperms').isOwner(u)) throw forbid('حملات الدعوة للمالك فقط');
    const IV = require('./invites');
    if (p[1]) { const c = IV.campaign(Number(p[1])); if (!c) throw nf('الحملة غير موجودة'); return send(res, 200, c); }
    return send(res, 200, { campaigns: IV.list() });
  }
  if (p[0] === 'invite-campaigns' && method === 'POST') {
    const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!require('./itperms').isOwner(u)) throw forbid('إنشاء حملات الدعوة للمالك فقط');
    const b = await readBody(req) || {};
    const name = String(b.name || '').trim().slice(0, 80); if (name.length < 2) throw bad('اكتب اسم الحملة');
    const kind = String(b.kind || '').trim(); const IV = require('./invites');
    if (!IV.KINDS_AR[kind]) throw bad('اختار نوع المستخدم');
    const count = Math.trunc(+b.count); if (!(count > 0)) throw bad('اكتب عدد اللينكات');
    if (count > 500) throw bad('الحد الأقصى 500 لينك في الحملة');
    // UJ-VR-02: صلاحية الكود بتتحدد وقت التوليد — افتراضي ٣٠ يوم، والمدى ١..٣٦٥
    const days = (b.days == null || String(b.days).trim() === '') ? IV.DEFAULT_DAYS : Math.trunc(+b.days);
    if (!(days >= 1 && days <= 365)) throw bad('صلاحية الكود من ١ لـ٣٦٥ يوم — ومفيش أي حاجة اتغيرت.');
    let c; try { c = IV.create(name, kind, count, u.username, days); } catch (e) { throw bad(e.message || 'تعذر إنشاء الحملة'); }
    D.audit(u.username, 'invite_campaign', 'settings', String(c.id), { name, kind, count, days });
    return send(res, 200, c), true;
  }
  // 2026-12-08: صفحة «المفتوح» — البنود تُخزن في قاعدة البيانات (دفع من المالك)، وأي ملف قديم في DATA_DIR يبقى احتياطيًا
  function ensureOpenTables() {
    D.db.exec('CREATE TABLE IF NOT EXISTS open_items (id INTEGER PRIMARY KEY, payload TEXT, updated_at TEXT, updated_by TEXT)');
    D.db.exec('CREATE TABLE IF NOT EXISTS open_decisions (id TEXT PRIMARY KEY, answer TEXT, note TEXT, decided_at TEXT, decided_by TEXT)');
  }
  function loadOpenPayload() {
    try { const r = D.db.prepare('SELECT payload FROM open_items WHERE id=1').get(); if (r && r.payload) return JSON.parse(r.payload); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2049' });}
    const fp = require('node:path').join(D.DATA_DIR, 'open-items.json');
    try { return JSON.parse(require('node:fs').readFileSync(fp, 'utf8')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2071' }); return { total: 0, groups: [] }; }
  }
  if (p[0] === 'price-gap' && method === 'GET') {   // 2026-12-10: فرق السعر المتفق عن الاسترشادي — تقرير للإدارة
    const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' }); if (!EX.isMgr(u)) throw forbid('هذا التقرير للإدارة فقط');
    const qs = new URL(req.url, 'http://x').searchParams; const from = String(qs.get('from') || '').slice(0, 10), to = String(qs.get('to') || '').slice(0, 10);
    const cfgP = PR.get();
    const rows0 = D.db.prepare("SELECT o.code op, o.start_date d, o.agreed_price ap, o.agreed_reason ar, o.agreed_note an, o.tons t, f.from_place fp, f.to_place tp, f.tons ft FROM operations o LEFT JOIN offers f ON f.code=o.offer WHERE ifnull(o.agreed_price,0) > 0 AND " + require('./opsfilter').active('o') + "").all();   // CANCELLED-TRIP-NOT-FILTERED: سعر متفق عليه لنقلة ملغاة مش بند في التقرير
    const out = [];
    for (const r of rows0) {
      if (from && String(r.d || '') < from) continue; if (to && String(r.d || '') > to) continue;
      let est = null; try { if (r.fp && r.tp) est = PR.quote(cfgP, { from: r.fp, to: r.tp, tons: r.ft || r.t }, m => { throw new Error(m); }).price; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2081' });}
      const diff = est === null ? null : Math.round((+r.ap - est) * 100) / 100;
      out.push({ op: r.op, date: r.d, agreed: +r.ap, est, diff, pct: est ? Math.round(((diff / est) * 100) * 10) / 10 : null, reason: r.ar || null, note: r.an || null });
    }
    const withEst = out.filter(x => x.est !== null);
    const byReason = {}; for (const x of withEst) { const k = x.reason || 'غير مذكور'; byReason[k] = byReason[k] || { count: 0, discount: 0 }; byReason[k].count++; byReason[k].discount = Math.round((byReason[k].discount + Math.min(0, x.diff)) * 100) / 100; }
    const top = withEst.slice().sort((a, b) => (a.diff - b.diff)).slice(0, 10);
    return send(res, 200, { from: from || null, to: to || null, count: withEst.length, total_agreed: Math.round(withEst.reduce((s2, x) => s2 + x.agreed, 0) * 100) / 100, total_est: Math.round(withEst.reduce((s2, x) => s2 + x.est, 0) * 100) / 100, total_discount: Math.round(withEst.reduce((s2, x) => s2 + Math.min(0, x.diff), 0) * 100) / 100, by_reason: byReason, top10: top, rows: out });
  }
  if (p[0] === 'open-items' && !p[1] && method === 'GET') {
    const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!EX.isMgr(u)) throw forbid('هذه الصفحة للإدارة فقط');   // 2026-12-10: كانت بتتسرّب لأي حساب بوابة (عميل/مورد/مالك عربية)
    ensureOpenTables();
    let payload = loadOpenPayload() || {};
    // 2026-12-19 (DEF-04): الشاشة كانت بتقرا ملف open-items.json المولّد — وكان فاضي، فبتوري صفر بند والنظام فيه ٧٦٦.
    // الوقتي لو الملف مش فيه مجموعات، نبنيها من جدول المهام نفسه: المفتوح = أي بند مش «مكتملة» ولا «ملغاة».
    if (!Array.isArray(payload.groups) || !payload.groups.length) {
      try { const _rows = D.db.prepare("SELECT code,title,status,dept,priority,assignee,due FROM tasks WHERE status NOT IN ('مكتملة','ملغاة') AND COALESCE(review_state,'') <> 'سجل آلي' ORDER BY id DESC").all();
        const _by = new Map();
        for (const r of _rows) { const k = String(r.dept || 'غير مصنّف'); if (!_by.has(k)) _by.set(k, []); _by.get(k).push({ id: r.code, title: r.title, status: r.status, priority: r.priority, assignee: r.assignee, due: r.due }); }
        payload.groups = [..._by.entries()].map(([k, items]) => ({ key: k, name: k, items }));
        payload.total = _rows.length;
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2083' }); payload = payload || {}; }
    }
    const ans = {}; for (const r of D.db.prepare('SELECT * FROM open_decisions').all()) ans[r.id] = r;
    const mergeAns = (x, i) => {
      const id = String((x && x.id) || '').trim() || ('d' + (i + 1));
      const a = ans[id];
      const out = Object.assign({}, x, { id });
      if (a) { out.answer = a.answer; out.note = a.note; out.decided_at = a.decided_at; out.decided_by = a.decided_by; }
      else out.answer = null;
      out.state = out.answer === 'approve' ? 'ready' : out.answer === 'reject' ? 'rejected' : (x && x.state ? x.state : null);   // الحالة مشتقة: لا سحب يدوي
      return out;
    };
    if (Array.isArray(payload.groups)) payload.groups = payload.groups.map((g) => Object.assign({}, g, { items: (g.items || []).map(mergeAns) }));
    if (Array.isArray(payload.decisions)) payload.decisions = payload.decisions.map(mergeAns);
    if (Array.isArray(payload.decisions)) payload.decisions = payload.decisions.map((x, i) => {
      const id = String((x && x.id) || '').trim() || ('d' + (i + 1));
      const a = ans[id];
      return Object.assign({}, x, { id }, a ? { answer: a.answer, note: a.note, decided_at: a.decided_at, decided_by: a.decided_by } : { answer: null });
    });
    payload.can_decide = require('./itperms').isOwner(u);
    return send(res, 200, payload);
  }
  if (p[0] === 'open-items' && p[1] === 'decision' && method === 'POST') {   // رد المالك على قرار: موافقة/رفض + ملاحظة
    const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!require('./itperms').isOwner(u)) throw forbid('القرارات للمالك فقط');
    const b = await readBody(req) || {};
    const id = String(b.id || '').trim(); if (!id) throw bad('لا يوجد معرّف للقرار');
    const answer = String(b.answer || '').trim(); if (!['approve', 'reject', 'note'].includes(answer)) throw bad('الرد يجب أن يكون موافقة أو رفض أو ملاحظة');
    const note = String(b.note || '').slice(0, 1000);
    ensureOpenTables();
    D.db.prepare('INSERT INTO open_decisions(id,answer,note,decided_at,decided_by) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET answer=excluded.answer, note=excluded.note, decided_at=excluded.decided_at, decided_by=excluded.decided_by').run(id, answer, note, new Date().toISOString(), u.username);
    D.audit(u.username, 'open_decision', 'settings', id, { answer, note: note.slice(0, 200) });
    return send(res, 200, { ok: true, id, answer }), true;
  }
  if (p[0] === 'open-items' && !p[1] && method === 'POST') {   // المالك يدفع الصفحة كلها JSON وقت أي تغيير
    const u = getUser(req); if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!require('./itperms').isOwner(u)) throw forbid('تحديث صفحة المفتوح للمالك فقط');
    const b = await readBody(req);
    if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('الصفحة تحتاج JSON');
    ensureOpenTables();
    D.db.prepare('INSERT INTO open_items(id,payload,updated_at,updated_by) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload, updated_at=excluded.updated_at, updated_by=excluded.updated_by').run(JSON.stringify(b), new Date().toISOString(), u.username);
    D.audit(u.username, 'open_items_push', 'settings', '', { total: b.total || 0, groups: (b.groups || []).length, decisions: (b.decisions || []).length, rules: (b.rules || []).length });
    return send(res, 200, { ok: true, total: b.total || 0 }), true;
  }
  if (await require('./caproom').route({ req, res, p, method, send, readBody, bad, forbid, nf, u: getUser(req) })) return;   // سقف المصروف الشهري (بند ١٧)   // رقم النسخة الحالية: العميل يقارنه دوريًا ويحدّث نفسه بعد أي نشر (51774417)
  if (await require('./aihq').route({ req, res, p, method, send, readBody, bad, forbid, u: getUser(req) })) return;
  if (await require('./executive').route({ req, res, p, method, send, readBody, bad, forbid, u: getUser(req) })) return;
  if (await require('./installments').route({ req, res, url, p, method, send, readBody, bad, forbid, nf, u: getUser(req) })) return;
  if (await require('./paylink').route({ req, res, url, p, method, u: getUser(req), send, readBody, HttpErr })) return;
  if (await require('./finpermit').route({ req, res, p, method, u: getUser(req), send, readBody })) return;
  if (await require('./fintestkey').route({ res, method, p, u: getUser(req), send, forbid })) return;   // بند 433: مفتاح مؤقت (ساعة) للتقارير المالية على بيئة التيست
  if (await require('./permdocs').route({ req, res, p, method, u: getUser(req), send, readBody, forbid, bad, url })) return;   // PERM-SINGLE-SOURCE: قسم التوثيق (داخلي/خارجي) من الجدول الواحد
  if (await require('./perms').route({ req, res, p, method, u: getUser(req), send, readBody, forbid, bad })) return;
  if (await require('./privacy').route({ req, res, p, method, u: getUser(req), send, readBody, forbid, bad, nf, ip: clientIp(req) })) return;   // بند ٢٩٤
  if (await require('./agenttargets').route({ req, res, p, method, u: getUser(req), send, readBody, forbid, bad, nf })) return;   // بند ٢٠٣
  if (await require('./truckfile').route({ req, res, p, method, u: getUser(req), send, forbid, bad, nf })) return;   // بند ٣٨٣
  if (await require('./escalation').route({ req, res, p, method, u: getUser(req), send, readBody, forbid, bad, nf })) return;   // بند ٣٥٩
  if (await require('./tripreopen').route({ req, res, p, method, u: getUser(req), send, readBody, forbid, bad, nf })) return;   // بند ٤٥٦: إعادة فتح نقلة مقفولة ماليًا برسالة وسبب (reopen_reason): تصعيد القسم المتأخر بقرار مكتوب في مراجعة الأسبوع (dept_escalations): اكتمال ملف العربية ١٠٠٪ (مالك/سواق/ترخيص/بيانات/وثيقة): أهداف وعمولات وإحالات شبكة الوكلاء (agent_targets): مسؤول الخصوصية وإخفاء البيانات الشخصية (privacy_officer + mask_pii)
  if (await require('./escalation').route2({ req, res, p, method, u: getUser(req), send, readBody, forbid, bad, nf })) return;   // بند ٤٢٢: وضع خطة القسم (dept_plans) — مسار الكتابة الوحيد
  if (await require('./kpis').route({ req, res, p, method, u: getUser(req), send, forbid, bad, nf })) return;   // بند ٣٥٤: لوحة الـ٧ مؤشرات الشهرية بتعريفاتها
  if (await require('./quotepdf').route({ req, res, p, method, u: getUser(req), send, forbid, bad, nf })) return;   // بند ١٨١: مخرج PDF لِعرض السعر (صفحة A4 للطباعة/الحفظ)
  // 2026-12-20 — بنود UJ-RT-4/5/6/8 · UJ-KA-3/8/10 · UJ-PT-01/02/03 · UJ-IN-05 · UJ-DEP-31
  // (خمسة مسارات بس، كل واحد سطر؛ الملفات نفسها على فرع wp-price-ref-keyacc والاختبارات خضرا)
  if (await require('./pricepolicy').route({ req, res, url, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // سياسة السعر: حد أدنى · موافقة تحت المرجع · انحراف · سعر خاص
  if (await require('./keyaccounts').route({ req, res, url, p, method, u: getUser(req), send, readBody, forbid, nf })) return;      // كبار العملاء: أولوية الإسناد · بوابة التقارير · تقرير الإدارة
  if (await require('./parts').route({ req, res, url, p, method, u: getUser(req), send, readBody, forbid, nf })) return;            // قطع الغيار: مخزون · صرف · حد إعادة الطلب
  if (await require('./insure').route({ req, res, url, p, method, u: getUser(req), send, readBody, forbid, nf })) return;           // تجديد التأمين: تجهيز وتنبيه آلي وتأكيد بشري
  if (await require('./depositnotice').route({ req, res, p, method, u: getUser(req), send, readBody, forbid, nf })) return;         // إشعار العميل بمبلغ الديبوزيت
  if (await require('./wipeui').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // UJ-ADMIN-09
  if (await require('./secplatforms').route({ req, res, p, method, u: getUser(req), send, forbid, nf })) return;   // UJ-ADMIN-06: منصات كل حساب وآخر دخول لكل منصة
  // UJ-BG-01 (2026-12-22): الإغلاق اليومي للمقر. aiclose.js كان **ميت بالكامل** — صفر ذكر هنا،
  // والراوتس اللي مكتوبة في تعليقه (/api/aihq/close/tick و/report) ماكانتش موجودة أصلًا.
  // الجوب بيولّد التقرير وبس (مفيش إيميل)، والإقفال التلقائي للمهام وراء aihq_close_auto_tick (off افتراضيًا).
  // UJ-DEP-27-1 (2026-12-22): طلبات موافقة العميل على العربية — قراءة + إرسال بزرار
  if (p[0] === 'client-approvals') { if (await require('./clientapprove').route({ req, res, url, p, method, u: getUser(req), send, forbid, nf, readBody })) return; }
  // OPS-ACCEPT-ONBEHALF (٣١ ديسمبر ٢٠٢٦ — قرار محمد ٣:٣٨ص): المكتب يوافق بدل الطرف (عميل/مالك/سواق) بسبب مكتوب.
  //   الموديول كان موجود ومكتوب ومحدش بيروّته — كل نداء `/api/ops-accept/<كود>/onbehalf` كان بيرجع ٤٠٤،
  //   فالنقلة كانت تقف على «موافقة العميل على الشاحنة» ومفيش طريق للمكتب. الراوت اتوصّل هنا.
  if (p[0] === 'ops-accept' || (p[0] === 'operations' && (p[2] === 'approve' || p[2] === 'dispute'))) { if (await require('./opsaccept-onbehalf').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid })) return; }
  // UJ-SC-02 (٢٥ ديسمبر ٢٠٢٦): موظفي العميل على السيرفر — /api/client-employees (إضافة · تعديل · تعطيل · عرض)
  if (p[0] === 'client-employees') { if (await require('./clientemployees').route({ req, res, p, method, u: getUser(req), send, forbid, bad, nf, readBody })) return; }
  // UJ-TX-07 (2026-12-22): تقرير ضريبي لكل عميل — موديول منفصل (taxclients.js) عشان tax.js يفضل نسخة release بالظبط
  if (p[0] === 'tax-clients') { if (await require('./taxclients').route({ req, res, url, p, method, u: getUser(req), send, readBody, forbid, nf })) return; }
  // UJ-TX-07 (2026-12-25): /api/tax/by-party — نفس تقرير الضريبة لكل عميل بالشكل اللي شاشة الضرايب بتنادي عليه
  // (كانت بتنادي راوت مش موجود والغلط متبلّع، فاللوحة بتطلع فاضية بصمت).
  if (p[0] === 'tax' && p[1] === 'by-party') { if (await require('./taxclients').routeByParty({ req, res, url, method, u: getUser(req), send, forbid, nf })) return; }
  if (p[0] === 'aihq' && p[1] === 'close') { if (await require('./aiclose').route({ req, res, p, method, u: getUser(req), send, forbid, nf })) return; }
  if (await require('./agentwa').route({ req, res, url, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // UJ-PRICE-11: رسائل واتساب للوكلاء (تحقق رقم + سقف + مفتاح إيقاف + سجل)
  if (await require('./truckmoney').route({ req, res, url, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // UJ-TRUCK-04/05/06: سطور نولون العميل والوكيل والإجمالي والربحية على شاحنة النقلة
  if (await require('./agentpublish').route({ req, res, url, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // UJ-PRICE-09/10: قائمة النشر على الوكلاء المؤهلين + النشر بمهلة ساعات وملاحظة
  if (await require('./tripsplit').route({ req, res, url, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // حساب النقلة: مصاريف إدارية + هامش ديزل + عمولة الوكيل (إعدادات + تعديل على النقلة)
  // خطط النقل — مسار الستاف (serveStaff). محمي بوجود الملف: الموديول بينزل من وكيله، وrequire مكشوف
  // كان بيوقع البوابة كلها لو الملف مش في الشجرة (نفس اللي حصل مع partyclass.js). نمط portal.js:1431.
  if (p[0] === 'contract-plans' && require('fs').existsSync(require('path').join(__dirname, 'contractplans.js')) && require('./contractplans').serveStaff(p, method, { u: getUser(req), b: await readBody(req).catch(() => ({})), res, send, bad, nf })) return;
  // TRIP-STAGES-WITH-VALUES — مسار الستاف: قيمة البضاعة وتقدير النولون وتسجيل قيمة المرحلة.
  if (p[0] === 'trips' && SV_STAGES && SV_STAGES.serveStaff(p, method, { u: getUser(req), isStaff: isStaffReq(req), b: await readBody(req).catch(() => ({})), res, send })) return;
  if (await require('./contractsign').route({ req, res, url, p, method, u: getUser(req), send, readBody, bad, forbid, nf, ip: clientIp(req) })) return;   // UJ-CT-03: توقيع العميل على العقد (نسخة ثابتة + كود على حسابه)
  if (await require('./agreement').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf, ip: clientIp(req) })) return;   // بند ٤٧٥: كود الموافقة على الاتفاق (agreement_code) — إيميل دلوقتي، SMS/واتساب في الخطة القريبة
  if (await require('./convo').route({ req, res, p, method, u: getUser(req), send, readBody, forbid, bad })) return;   // EX-000060: شاشة المحادثة والقرارات (تيست)   // 2026-12-12: نظام صلاحيات واحد (مالك + تفويضات)   // الصلاحيات المالية: منح/سحب (أدمن فقط) + القايمة   // روابط الدفع (إيزي كاش): إنشاء/قايمة/استعلام   // حزمة التقسيط (test فقط، متوقفة افتراضيًا: installments_enabled=0)   // شاشة المدير التنفيذي (test فقط): مهام + طلبات محمد   // المقر التفاعلي: حالة الوكلاء الحقيقية
  if (p[0] === 'public' && p[1] === 'join' && p[2] && method === 'GET') {   // 2026-12-08: كود الدعوة للصفحة العامة /join
    if (TR.tooMany('join|' + clientIp(req), 120)) return send(res, 429, { error: 'محاولات كثيرة، انتظر دقيقة' }), true;
    const IV = require('./invites'); const L = IV.byCode(p[2]);
    if (!L) {
      const _raw = IV.byCodeRaw(p[2]);   // UJ-VR-02: كود موجود بس عدّت صلاحيته ≠ كود غلط
      return send(res, _raw ? 410 : 404, { error: _raw ? 'كود الدعوة انتهت صلاحيته. اطلب كود جديد من اللي بعتلك الدعوة.' : 'كود الدعوة غير صحيح أو أُلغي.', expired: !!_raw }), true;
    }
    const cc = IV.campaign(L.campaign_id); const S = D.getSettings();
    return send(res, 200, { ok: true, kind: L.kind, kind_ar: IV.KINDS_AR[L.kind] || L.kind, campaign: cc ? cc.name : '', company: S.brand_name || S.company_name || 'ديزل', used: !!L.signup_at }), true;
  }
  if (p[0] === 'public' && p[1] === 'places' && p[2] === 'crossings' && method === 'GET') { const GC = require('./geocatalog'); return send(res, 200, { crossings: GC.crossings().map(x => ({ code: x.code, name: x.name, lat: +x.lat, lng: +x.lng, source: x.source })), crossings_i18n: GC.crossings().map(x => Object.assign(require('./i18n').pair(require('./i18n').T.crossings, x.name), { geo_code: x.code })) }), true; }   // 2026-12-14: المعابر الأربعة للتطبيق
  if (p[0] === 'deleted-rows' && method === 'GET' && (getUser(req) || {}).role === 'admin') {   // 2026-12-19 (عيب): u هنا كانت بتقع في TDZ لأن const u معرّفة في نفس الدالة بعد السطر ده   // 2026-12-15: لقطات الحذف — عرض
    // 2026-12-19 (CI): الجدول بيتعمل عند أول حذف — قاعدة جديدة كانت بتضرب no such table: deleted_rows
    try { D.db.exec('CREATE TABLE IF NOT EXISTS deleted_rows (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, tbl TEXT, code TEXT, row_json TEXT, src TEXT)'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:2214' }); /* موجود */ }
    const rows = D.db.prepare('SELECT id,at,tbl,code,substr(row_json,1,400) AS head,src FROM deleted_rows ORDER BY id DESC LIMIT 200').all();
    return send(res, 200, { rows, count: rows.length }), true;
  }
  if (p[0] === 'deleted-rows' && p[1] === 'restore' && method === 'POST' && (getUser(req) || {}).role === 'admin') {   // استرجاع صف محذوف
    const b = await readBody(req);
    return send(res, 200, require('./actionlog').restoreDeleted(b.id, getUser(req), clientIp(req))), true;
  }
  if (await require('./combination').route({ req, res, p, method, send, readBody, u: getUser(req), ip: clientIp(req) })) return;   // 2026-12-15: تشكيلة الرحلة (فك/ربط قاطرة ومقطورة)
  if (await require('./linking').route({ req, res, p, method, send, readBody, bad, forbid, nf, HttpErr, u: getUser(req), ip: clientIp(req) })) return;   // 2026-12-15: طبقة الربط
  if (await require('./partneracct').route({ req, res, p, method, send, bad, forbid, nf, u: getUser(req) })) return;   // 2026-12-15: كشف الشريك/المالك — /api/partner/balances و /api/partner/statement
  if (await require('./ledgerexport').route({ res, p, method, u: getUser(req), forbid, nf, url: req.url })) return;   // UJ-LEDGER-PAGE: تصدير الدفتر كامل
  if (await require('./latepenalty').route({ res, p, method, u: getUser(req), send, forbid, nf, url: req.url })) return;   // UJ-LOAD-35: غرامة التأخير
  if (await require('./partnerexport').route({ req, res, p, method, u: getUser(req), forbid, nf, bad, url: req.url })) return;   // UJ-PTN-5: تصدير بيانات الشريك
  if (await require('./companydocs').route({ req, res, p, method, u: getUser(req), send, readBody, bad, forbid, nf, url: req.url })) return;   // UJ-OFF-10: أرشيف أوراق الشركة
  if (await require('./agentfuel').route({ res, p, method, u: getUser(req), send, forbid, nf, url: req.url })) return;   // UJ-RP-12: تقرير الوكيل والوقود
  if (await require('./noproof').route({ res, p, method, u: getUser(req), send, forbid, nf })) return;   // UJ-LOAD-36: تقرير النقلات المقفولة بلا إثبات
  if (await require('./partners').route({ req, res, url, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // WP-27: حوكمة الشركاء — /api/partners/overview · me · distribute · report · performance
  if (await require('./governance').route({ req, res, url, p, method, u: getUser(req), send, readBody, bad, forbid, nf })) return;   // WP-27: ورق الحوكمة — /api/governance/docs
  if (await require('./staffdel').route({ req, res, p, method, send, readBody, bad, forbid, HttpErr, ip: clientIp(req), u: getUser(req) })) return;   // 2026-12-14: طلب حذف حساب الموظف
  if (await require('./accountdel').route({ req, res, p, method, send, readBody, bad, forbid, HttpErr, ip: clientIp(req), u: getUser(req) })) return;   // 2026-12-14: طلب حذف حساب من غير تسجيل دخول (متطلب Google Play)
  if (p[0] === 'apps' && method === 'GET' && p[1] === 'registry') { return send(res, 200, require('./apkpage').registry()); }   // 2026-12-14: سجل إصدارات التطبيقات (صفحة /download)
  if (p[0] === 'apps' && method === 'POST' && (p[1] === 'register' || p[1] === 'file')) {
    const _su = getUser(req);
    if (_su) return require('./apkpage').adminRoute({ req, res, p, u: _su, send, readBody, method });   // رفع/تسجيل APK — أدمن ومالك
    //     من غير جلسة: يعمل على مفتاح API (X-API-Key) بصلاحية write:builds — 2026-12-15
    if (await require('./public-api').route({ req, res, url, p, method, u: null, send, readBody, bad, forbid, nf, HttpErr, ip: clientIp(req) })) return;
  }
  // UJ-PLAN-6 (2026-12-20): صفحة مشاركة خطة النقل — عامة بالتوكن، بتعرض الخطة من غير كود العميل
  if (p[0] === 'public' && p[1] === 'plan' && p[2] && method === 'GET') { const v = require('./transportplans').get().byToken(p[2]); if (!v) return send(res, 404, { error: 'الخطة غير موجودة أو المشاركة اتلغت', error_en: 'Plan not found or sharing was cancelled' }), true; return send(res, 200, v), true; }
  if (p[0] === 'public' && method === 'GET') { const S = D.getSettings(); const _PWP = require('./pwpolicy'); const _pc = _PWP.cfg();
    return send(res, 200, { pw_min: _pc.partner, pw_min_staff: _pc.staff, pw_policy: _pc,   // مصدر واحد: pwpolicy.cfg() — نفس اللي assert() بيستخدمه في /api/signup
      route_limits: require('./pricing').limits(), company_name: S.company_name, brand_name: S.brand_name || S.company_name, emergency_whatsapp: S.emergency_whatsapp || '', contact_whatsapp_url: (S.contact && S.contact.whatsapp_url) || S.contact_whatsapp_url || '', company_address: S.company_address || '', company_hours: S.company_hours || '', announcement: S.announcement || '', google_client_id: S.google_client_id || '', truck_types: (S.lists && S.lists.truck_types) || [], load_tolerance_pct: (S.load_tolerance_pct == null ? 30 : Number(S.load_tolerance_pct)), free_load_hours: (S.free_load_hours == null ? 6 : Number(S.free_load_hours)), free_unload_hours: (S.free_unload_hours == null ? 6 : Number(S.free_unload_hours)), dwell_hour_fee_egp: (S.dwell_hour_fee_egp == null ? 500 : Number(S.dwell_hour_fee_egp)), dwell_fee_scope: (S.dwell_fee_scope || 'per_truck'), dwell_block_hours: (S.dwell_block_hours == null ? 6 : Number(S.dwell_block_hours)), dwell_block_fee_egp: (S.dwell_block_fee_egp == null ? 500 : Number(S.dwell_block_fee_egp)), dwell: { free_load_hours: (S.free_load_hours == null ? 6 : Number(S.free_load_hours)), free_unload_hours: (S.free_unload_hours == null ? 6 : Number(S.free_unload_hours)), dwell_hour_fee_egp: (S.dwell_hour_fee_egp == null ? 500 : Number(S.dwell_hour_fee_egp)), dwell_fee_scope: (S.dwell_fee_scope || 'per_truck'), dwell_block_hours: (S.dwell_block_hours == null ? 6 : Number(S.dwell_block_hours)), dwell_block_fee_egp: (S.dwell_block_fee_egp == null ? 500 : Number(S.dwell_block_fee_egp)) },  truck_type_specs: require('./meta').truckSpecs(S.lists), poa_states: require('./vocab').POA_STATES, bol_decisions: require('./vocab').BOL_DECISIONS, cargo_kinds: (S.lists && Array.isArray(S.lists.cargo_kinds) && S.lists.cargo_kinds.length ? S.lists.cargo_kinds : require('./meta').DEFAULT_LISTS.cargo_kinds), qty_units: (S.lists && Array.isArray(S.lists.qty_units) && S.lists.qty_units.length ? S.lists.qty_units : require('./meta').DEFAULT_LISTS.qty_units), cargo_types: (S.lists && S.lists.cargo_types) || [], permit_options: (S.lists && S.lists.permit_options) || [], weight_ranges: (S.lists && Array.isArray(S.lists.weight_ranges) ? S.lists.weight_ranges : []) || [], trip_types: (S.lists && Array.isArray(S.lists.trip_types) ? S.lists.trip_types.map(x => String((x && x.label) || x || '').trim()).filter(Boolean) : []), pay_methods: (S.lists && Array.isArray(S.lists.pay_methods) ? S.lists.pay_methods.map(x => String(x).trim()).filter(Boolean) : []), pay_terms: (S.lists && Array.isArray(S.lists.pay_terms) ? S.lists.pay_terms.map(x => String(x).trim()).filter(Boolean) : []), installment_plans: (S.lists && Array.isArray(S.lists.installment_plans) ? S.lists.installment_plans.map(x => String(x).trim()).filter(Boolean) : []), countries: (S.lists && Array.isArray(S.lists.countries) ? S.lists.countries.map(x => String(x).trim()).filter(Boolean) : []) || [], transport_types: (S.lists && Array.isArray(S.lists.transport_types) ? S.lists.transport_types.map(x => String((x && x.label) || x || '').trim()).filter(Boolean) : []), trailer_types: (S.lists && Array.isArray(S.lists.trailer_types) ? S.lists.trailer_types.map(x => String((x && x.label) || x || '').trim()).filter(Boolean) : []), price_units: (S.lists && Array.isArray(S.lists.price_units) ? S.lists.price_units.map(x => String((x && x.label) || x || '').trim()).filter(Boolean) : []), payment_methods: (S.lists && Array.isArray(S.lists.payment_methods) ? S.lists.payment_methods.map(x => String(x).trim()).filter(Boolean) : []), signup_docs: OB.DEFAULT_DOCS, ...require('./i18n').i18nFor(S.lists) }); }
  if (await TR.publicRoute({ req, res, p, method, send, readBody, ip })) return;   // صفحة السائق: الرابط نفسه هو المفتاح
  if (method === 'GET' && p[0] === 'bol-verify' && /^[A-Za-z0-9-]{4,40}$/.test(p[1] || '')) {   // تحقق عام من البوليصة (للكود المطبوع/QR): كود التحقق + رقم النسخة + هل هي الأحدث فقط، من غير دخول ولا أي بيانات تانية
    if (TR.tooMany('bolv|' + ip, 60)) throw new HttpErr(429, 'محاولات كثيرة، انتظر دقيقة');
    const v = EXT_BOL && EXT_BOL.verifyPublicSafe ? EXT_BOL.verifyPublicSafe(p[1]) : (EXT_BOL && EXT_BOL.verifyPublic ? EXT_BOL.verifyPublic(p[1]) : null);
    if (!v) throw nf('بوليصة غير موجودة بهذا الكود');
    return send(res, 200, { verify_code: v.verify_code, version: v.version, latest: v.latest });   // فلترة صارمة: التحقق العام لا يرجع غير هذه الحقول الثلاثة مهما أرجع verifyPublic
  }
  if (method === 'GET' && p[0] === 'pod-verify' && /^[A-Za-z0-9-]{4,40}$/.test(p[1] || '')) {   // تحقق عام من تقرير إثبات التسليم (UJ-RP-11): كود التحقق + النقلة + تاريخ الإصدار فقط، من غير دخول ولا أي بيانات تانية
    if (TR.tooMany('podv|' + ip, 60)) throw new HttpErr(429, 'محاولات كثيرة، انتظر دقيقة');
    const v = require('./podreport').verifyPublic(p[1]);
    if (!v) throw nf('تقرير إثبات تسليم غير موجود بهذا الكود');
    return send(res, 200, { verify_code: v.verify_code, operation: v.operation, issued: v.issued, issued_at: v.issued_at });
  }
  if (await require('./pubtrack').apiRoute({ req, res, p, method, send, ip: clientIp(req) })) return;   // تتبع عام: /api/public/track/<رقم التتبع>
  if (await require('./pubtrack').pageRoute({ req, res, p, method, ip: clientIp(req) })) return;        // صفحة التتبع العامة: /t/<رقم التتبع>
  if (p[0] === 'webauthn' && method === 'POST' && /^(?:login-|client-error$)/.test(String(p[1] || ''))) { if (await require('./webauthn').publicRoute({ req, res, p, method, send, readBody, HttpErr, ip, newSession, ckNameFor, SESSION_DAYS, SESSION_DAYS_KNOWN })) return; }   /* 2026-12-12: دخول بالبصمة (passkey) — عام، وكلمة المرور تفضل البديل */
  // PWRESET-PUBLIC-POST (٢٩ ديسمبر ٢٠٢٦): مسارات الاسترجاع العامة (كود/توكن من الإيميل، بلا جلسة) كانت بتترفض
  // «طلب غير صالح» من بوابة CSRF، لأن صفحة /reset.html اللي بيفتحها لينك الإيميل مابتبعتش الهيدر —
  // يعني لينك الاسترجاع كان ميت لأي حد عنده كوكي جلسة قديمة في نفس المتصفح (ومنهم حساب المالك).
  // الاسترجاع بيتحقق بتوكن/كود من الإيميل نفسه، فمش محتاج بوابة CSRF.
  const _pwPublicPost = /^\/api\/pwreset\/(?:request|verify|confirm|email-request)\/?$/.test(String(req.url || '').split('?')[0]);
  if (!_pwPublicPost && method !== 'GET' && req.headers['x-requested-with'] !== 'app' && !req.headers['x-api-key'] && !(req.headers['authorization'] && !require('./csrfgate').cookieSession(req))) throw forbid('طلب غير صالح');   // L3: الهيدر للتوكن بس مش للكوكي — 2026-12-15: الهيدر للكوكي فقط — طلبات مفتاح API ليست بكوكي
  // بند 453: DEC-051 (الشرط الأصلي) كان بيحصر الدخول بجوجل على إيميل @diziel.app مؤكد ومطابق لحساب موظف واحد.
  // DEC-054 (لاحق لـDEC-051) ألغى شرط النطاق: أي إيميل جوجل مؤكد مسموح بمجرد إنه مسجل صراحة على حساب موظف/مالك واحد
  // بس (قائمة سماح لكل حساب) — بدون اشتراط دومين ولا hd. الشرط التاني تحت (rows.length) هو الحاكم فعليًا؛
  // `dom`/`staff_google_domain` باقي بس عشان رسالة أوضح لمّا إيميل شركة يبقى مش مسجل على حد (مش بوابة دخول).
  const staffGoogle = async (g, b) => {   // دخول موظف/مالك بجوجل: أي إيميل جوجل مؤكد ومطابق للمسجل على حساب موظف واحد. أي إيميل غير مسجل يترفض. شروط الجهاز والتحقق بخطوتين زي الدخول العادي
    const dom = String(D.getSettings().staff_google_domain || 'diziel.app').toLowerCase(); const em = String(g.email || '').toLowerCase();
    const rows = D.db.prepare("SELECT * FROM users WHERE LOWER(TRIM(email))=? AND role NOT IN ('portal','driver','applicant','agent')").all(em);
    if (!rows.length) {   // لا يوجد حساب بهذا الإيميل
      // قرار المالك 2026-12-10: حساب ليس له إيميل ويسجل بجوجل = طلب اعتماد. لا ربط ولا دخول قبل اعتماد الأدمن.
      const hint = String((b && b.as_user) || '').trim().toLowerCase().slice(0, 60);
      if (hint) {
        const tu = D.db.prepare('SELECT * FROM users WHERE (lower(username)=? OR phone=?) AND active=1').get(hint, hint);
        if (tu && !String(tu.email || '').trim()) {
          if (!D.db.prepare("SELECT 1 FROM pw_email_req WHERE user_id=? AND email=? AND status='pending'").get(tu.id, em))
            D.db.prepare('INSERT INTO pw_email_req(user_id,email,phone,ip,at,status) VALUES(?,?,?,?,?,?)').run(tu.id, em, String(tu.phone || ''), String(ip || ''), D.now(), 'pending');
          D.audit(tu.username, 'pw_email_request', 'users', tu.username, { email: em, via: 'google', typed: hint, ip: String(ip || '') });
          try { NT.safe(() => NT.notify(NT.staffExact(['admin', 'executive']), { title: 'طلب ربط إيميل جوجل بحساب', body: `${tu.username} سجل بجوجل بإيميل ${em} والحساب مالوش إيميل. راجع الرقم والإيميل واعتمد من شاشة المستخدمين.`, url: '/staff/#/users', tag: 'pwemail-g-' + tu.username + '-' + Date.now() , type: 'account'})); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2285' });}
          const ge = new HttpErr(403, 'طلبك اتسجل. الإدارة هتفعّل الإيميل على حسابك، وبعدها تقدر تدخل بجوجل.');
          ge.extra = { google_email_requested: true, typed_user: tu.username, google_email: em };
          throw ge;
        }
      }
      if (em.endsWith('@' + dom)) throw new HttpErr(403, 'إيميل الشركة هذا غير مسجل على أي حساب موظف. اطلب من مدير النظام تسجيله على حسابك.');
      return null;
    }   // ليس موظفًا: يكمل مسار العملاء
    // قرار المالك 50878893: أي إيميل جوجل مؤكد مسموح إن كان مسجلًا صراحة على حساب موظف/مالك واحد (قائمة سماح لكل حساب). لا تقييد نطاق، ولا اشتراط hd
    if (rows.length > 1) { D.audit(em, 'google_staff_rejected', 'users', em, { why: 'duplicate_email' }); throw new HttpErr(403, 'هذا الإيميل مسجل على أكثر من حساب. تواصل مع مدير النظام.'); }
    const u = rows[0];
    // بند 477 (2026-12-18): الحارس الواحد على مسار جوجل كمان — كان بيتخطاه خالص (كلمة السر وكود الإيميل والبصمة كانوا محميين، جوجل لأ)
    const DV = require('./devices');   // TDZ fix: DV كان معرّف تحت بلوك الحارس (بند 477) والاستخدام هنا كان بيرمي ReferenceError
    { const _didO = parseCookies(req.headers.cookie).did, _did = DV.validDid(_didO) ? _didO : DV.newDid();
      const G = require('./guards').loginGuard(u, { did: _did, ua: req.headers['user-agent'], ip, req, device_code: String((b && b.device_code) || ''), agent: String(req.headers['x-actor'] || '').toLowerCase() === 'agent' }, { lockdownOn, isLockOwner });
      if (G && G.status) { if (G.action) D.audit(u.username, G.action, 'users', u.username, G.extra); if (G.notify) NT.safe(() => NT.notify([u.id], { title: 'طلب جهاز جديد الدخول إلى حسابك', body: G.msg, url: '/staff/', tag: 'ownerdev-' + String(_did).slice(0, 8) , type: 'offers'})); throw new HttpErr(G.status, G.msg, G.need_device_code ? { need_device_code: true } : undefined); }
      if (G && G.action) D.audit(u.username, G.action, 'users', u.username); } { const LP = require('./loginpolicy'); if (u.role === 'admin' && !LP.ok(em)) { D.audit(u.username, 'google_staff_rejected', 'users', u.username, { why: 'admin_email_not_allowlisted', email: em }); throw new HttpErr(403, 'هذا الإيميل غير مسموح له بالدخول بحساب مدير النظام. راجع سياسة أول دخول مع مدير النظام.'); } } if (u.google_sub && u.google_sub !== g.sub) { D.audit(u.username, 'google_staff_rejected', 'users', u.username, { why: 'sub_mismatch' }); throw new HttpErr(403, 'حساب جوجل هذا ليس المربوط بحسابك.'); }
    if (!u.active) throw new HttpErr(403, 'الحساب معطل. تواصل مع الشركة.');
    const didOld = parseCookies(req.headers.cookie).did, did = DV.validDid(didOld) ? didOld : DV.newDid(); const didCk = !DV.validDid(didOld) ? `did=${did}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${2 * 365 * 86400}${SECURE ? '; Secure' : ''}` : null; if (didCk) { try { res.setHeader('Set-Cookie', didCk); } catch (e) {} }   // DF-014: هوية الجهاز تُثبت من أول محاولة، نجحت أو فشلت const errCk = (e) => { if (didCk) e.ck = didCk; return e; }; if (DV.isBlocked(u.id, did)) { D.audit(u.username, 'login_blocked_device', 'users', u.username); throw errCk(new HttpErr(403, 'هذا الجهاز محظور من حسابك. تواصل مع الإدارة.')); } { const og = DV.ownerGate(u, did, req.headers['user-agent'], ip, String((b && b.device_code) || ''), String(req.headers['x-actor'] || '').toLowerCase() === 'agent', { platform: req.headers['sec-ch-ua-platform'], mobile: req.headers['sec-ch-ua-mobile'] }); if (og) { D.audit(u.username, og.action, 'users', u.username); if (!og.ok) { if (og.notify) NT.safe(() => NT.notify([u.id], { title: 'طلب جهاز جديد الدخول إلى حسابك', body: og.msg, url: '/staff/', tag: 'ownerdev-' + String(did).slice(0, 8) , type: 'offers'})); throw errCk(new HttpErr(403, og.msg, og.need_device_code ? { need_device_code: true } : undefined)); } } }
    if (D.getSettings().device_single_account === true) { const oa = DV.otherAccount(u.id, did); if (oa) { D.audit(u.username, 'login_device_other_account', 'users', u.username, { other: oa }); throw errCk(new HttpErr(403, 'هذا الجهاز مستخدم بحساب آخر حاليًا. سجّل الخروج من الحساب الآخر أو تواصل مع مدير النظام.')); } }   // p54h20 (51764987)
    if (D.getSettings().twofa_login_required === true && EX.FEATURES.twofa && u.totp_enabled && !FAST_LOGIN() && !require('./otp').trustOk(u, parseCookies(req.headers.cookie).dtd)) throw new HttpErr(403, 'حسابك عليه تطبيق توثيق: ادخل بالموبايل/اسم المستخدم وكلمة المرور وكود التطبيق.');   // 2026-12-21 (قرار محمد عبر main): التحقق الثنائي مقفول في الدخول — المفتاح موجود ويتفعّل وقت ما يحب
    // بند ٣٤٦ (١٨ ديسمبر): دخول المالك/الإدارة بجوجل ما يعتمدش على 2FA بتاع جوجل لوحده.
    {
      const GG = require('./googlegate');
      const _trusted = !!(EX.FEATURES.twofa && require('./otp').trustOk(u, parseCookies(req.headers.cookie).dtd));
      const _g = (D.getSettings().twofa_login_required === true) ? GG.check({ user: u, totpEnabled: !!u.totp_enabled, trusted: _trusted, isOwner: require('./backupx').isOwner(u) }) : { allow: true };   // 2026-12-21: مقفول في المرحلة الأولى
      if (!_g.allow) {
        if (_g.enroll) { try { D.db.prepare('UPDATE users SET twofa_enroll_required=1, twofa_enroll_set_at=? WHERE id=?').run(new Date().toISOString(), u.id); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:2312' });} }
        D.audit(u.username, 'google_staff_rejected', 'users', u.username, { why: _g.code });
        throw errCk(new HttpErr(403, _g.message, { need2fa: true, enroll_2fa: !!_g.enroll }));
      }
    }
    if (!u.google_sub) D.db.prepare('UPDATE users SET google_sub=? WHERE id=?').run(g.sub, u.id);
    D.db.prepare('UPDATE users SET last_login=? WHERE id=?').run(D.now(), u.id); D.audit(u.username, 'login', 'users', u.username, { via: 'google_staff', otp_verified: !!u.totp_enabled });   // 2026-12-24: صف الدخول لازم يوثّق حالة التحقق الثاني — كان ناقص
    const sck = newSession(u.id, EXT_ROLES_CK.includes(u.role) ? 'csid' : 'sid', DV.validDid(didOld) ? SESSION_DAYS_KNOWN : SESSION_DAYS); DV.tag(sck.slice(sck.indexOf('=') + 1, sck.indexOf(';')), did, req.headers['user-agent'], ip); const cks = [sck]; if (!DV.validDid(didOld)) cks.push(`did=${did}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${2 * 365 * 86400}${SECURE ? '; Secure' : ''}`); return { cookies: cks };
  };
  if (await OB.publicRoute({ req, res, p, method, send, readBody, bad, HttpErr, ip, newSession: (uid) => newSession(uid, ckNameFor(uid)), staffGoogle })) return;   // إنشاء حساب / دخول بجوجل
  // ---- حاسبة التسعير الاسترشادي بالشرائح: عامة قبل الدخول، وكاملة بتفاصيلها للموظفين الذين يرون الأسعار ----
  if (p[0] === 'pricing') {
    const cfg = PR.get(); const usr = getUser(req); const staff = !!usr && !usr.must_change && ![PT.ROLE, DR.ROLE, OB.ROLE, AG.ROLE].includes(usr.role) && canSeeFin(usr);
    if (usr && usr.role === 'accountant' && !p[1]) throw forbid('شاشة التسعير ليست من عمل الحسابات');   // 7 ديسمبر: قفل شاشة التسعير على المحاسب (الحاسبة العامة شغالة)
    if (p[1] === 'options' && method === 'GET') return send(res, 200, PR.publicOptions(cfg));
    // COUNTRIES-PRICING (٢ يناير ٢٠٢٧ — قرار محمد): جدول الدول ونطاقات السعر. القراءة عامة
    //   (صفحة احسب السعر على diziel.com بتقراها)، والتعديل للإدارة بس.
    if (p[1] === 'countries' && method === 'GET') { const CR = require('./countryranges'); return send(res, 200, { countries: CR.publicList(), trucks: CR.TRUCKS }); }
    if (p[1] === 'quote' && method === 'POST') {
      if (!staff) { if (!cfg.enabled || !cfg.public_on) throw nf('الحاسبة غير متاحة حالياً'); if (TR.tooMany('quote|' + ip, 40)) throw new HttpErr(429, 'محاولات كثيرة، انتظر دقيقة'); }
      const b = await readBody(req, staff ? 200000 : 5000); const use = staff && EX.isMgr(usr) && b.draft ? PR.clean(b.draft, bad) : cfg;   // الإدارة تجرّب الشرائح قبل الحفظ
      const q = PR.quote(use, b, bad); if (staff) return send(res, 200, q); let upd = null; try { upd = (D.db.prepare("SELECT at FROM audit WHERE action='pricing' ORDER BY id DESC LIMIT 1").get() || {}).at || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2310' });} return send(res, 200, Object.assign(PR.publicQuote(cfg, q), { updated: upd }));
    }
    if (!usr) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' }); if (!staff) throw forbid();
    if (!p[1] && method === 'GET') return send(res, 200, { config: cfg, places: PR.placeNames(cfg), round_steps: PR.ROUND_STEPS, can_edit: EX.isMgr(usr) });
    if (p[1] === 'countries' && method === 'PUT') { if (!EX.isMgr(usr)) throw forbid('تعديل جدول الدول للإدارة فقط'); const CR = require('./countryranges'); const b2 = await readBody(req, 200000); const r2 = CR.save(b2 && b2.countries, bad); try { D.audit(usr.username, 'pricing_countries', 'settings', '', { n: (r2.countries || []).length }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:pricing_countries' }); } return send(res, 200, Object.assign({ trucks: CR.TRUCKS }, r2)); }
    if (!p[1] && method === 'PUT') { if (!EX.isMgr(usr)) throw forbid('تعديل التسعير للإدارة فقط'); const _pv = PR.get(); const c = PR.clean(await readBody(req, 200000), bad); D.setSetting('pricing', c); D.audit(usr.username, 'pricing', 'settings', '', { tiers: c.tiers, weight_tiers: c.weight_tiers, fuel: c.fuel, public_on: c.public_on, enabled: c.enabled }); if (JSON.stringify(_pv.km_factor) !== JSON.stringify(c.km_factor) || JSON.stringify(_pv.km_by_truck || {}) !== JSON.stringify(c.km_by_truck || {})) D.audit(usr.username, 'pricing_km_factor', 'settings', '', { before: { km_factor: _pv.km_factor == null ? 1 : _pv.km_factor, km_by_truck: _pv.km_by_truck || {} }, after: { km_factor: c.km_factor, km_by_truck: c.km_by_truck } }); return send(res, 200, { ok: true }); }
    if (p[1] === 'reset' && method === 'POST') { if (!EX.isMgr(usr)) throw forbid('تعديل التسعير للإدارة فقط'); return send(res, 200, { config: PR.defaults() }); }
    throw nf();
  }
  if (p[0] === 'pwreset') {   // «نسيت كلمة المرور» (51997966): عام، بلا جلسة. يرجّع نفس الرد دايمًا (ممنوع تسريب وجود الحساب).
    const PWR = require('./pwreset');
    if (p[1] === 'request' && method === 'POST') { const b = await readBody(req); const key = String(b.key || '').trim().slice(0, 120); if (throttled(ip, 'pwr:' + key)) throw new HttpErr(429, 'محاولات كثيرة، حاول بعد ساعة'); const r = await PWR.request(key); return send(res, 200, r); }
    if (p[1] === 'email-request' && method === 'POST') {   // D8: «ضيف إيميل» للحساب الذي ليس له إيميل — يُسجل طلب ويصل إشعار للإدارة
      const b = await readBody(req); const key = String(b.key || '').trim().slice(0, 40); if (throttled(ip, 'pwe:' + key)) throw new HttpErr(429, 'محاولات كثيرة، حاول بعد ساعة');
      const r = await PWR.emailRequest(key, b.email, ip);
      if (r && r.notify_admins) { try { NT.safe(() => NT.notify(NT.staffExact(['admin', 'executive']), { title: 'طلب إضافة إيميل لحساب', body: `${r.username} طلب إضافة ${r.email} لاسترجاع كلمة المرور. أضفه من شاشة المستخدمين.`, url: '/staff/#/users', tag: 'pwemail-' + r.username + '-' + Date.now() , type: 'account'})); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2344' });} delete r.notify_admins; }
      return send(res, 200, r);
    }
    if (p[1] === 'verify' && method === 'POST') { const b = await readBody(req); const key = String(b.key || '').trim().slice(0, 120); if (throttled(ip, 'pwr:' + key)) throw new HttpErr(429, 'محاولات كثيرة، حاول بعد ساعة'); const t = PWR.verify(key, b.code); if (!t) { noteFail(ip, 'pwr:' + key); throw new HttpErr(400, 'الكود غير صحيح أو انتهت صلاحيته'); } return send(res, 200, { reset_token: t }); }
    if (p[1] === 'confirm' && method === 'POST') { const b = await readBody(req); const r = await PWR.confirm(b.reset_token || b.link_token, b.password, b.password2); /* توكن الكود أو توكن لينك الإيميل (٣٠ دقيقة، مرة واحدة) */ if (r.error) throw new HttpErr(400, r.error); return send(res, 200, { ok: true }); }
    throw nf();
  }
  // QA-ENTRY-1230 (٣٠ ديسمبر ٢٠٢٦ — طلب main، حساب فحص): لينك دخول لمرة واحدة لحساب فحص.
  //   القيود: توكن عشوائي ٣٢ بايت مخزّن هاش في auth_tokens (kind='qa_entry')، صلاحية ٣٠ دقيقة،
  //   يُحرق من أول استخدام، ويرفض أي حساب مش is_test — يعني مسار مش قابل للاستخدام على حساب حقيقي.
  if (method === 'GET' && p[0] === 'qa-entry' && p[1]) {
    const _tok = String(p[1]);
    const _h = crypto.createHash('sha256').update(_tok).digest('hex');
    const _now = new Date().toISOString();
    const _row = D.db.prepare("SELECT id,user_id FROM auth_tokens WHERE hash=? AND kind='qa_entry' AND revoked_at IS NULL AND expires > ?").get(_h, _now);
    if (!_row) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('<meta charset="utf-8"><p style="font:16px system-ui;padding:24px">اللينك غير صالح أو اتستخدم قبل كده.</p>'), true; }
    // فلتر العلامات (marksfilter) بيخفي صفوف is_test عن prepare العادي — والحساب هنا لازم يكون is_test، فالقراءة داخل withTest.
    const _u2 = D.withTest(() => D.db.prepare('SELECT id,username,active,is_test FROM users WHERE id=?').get(_row.user_id));
    // QA-ENTRY-1230b: is_test=1 لوحده مينفعش — فلتر العلامات بيخفي صف المستخدم عن sessUser فالجلسة تبقى 401.
    //   البوابة بقت: حساب فحص بالاسم (qa.*) أو is_test=1. حساب حقيقي مش بيدخل من هنا في الحالتين.
    const _isQa = Number(_u2 && _u2.is_test) || /^qa[.]/i.test(String((_u2 && _u2.username) || ''));
    if (!_u2 || !_u2.active || !_isQa) { res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); return res.end('<meta charset="utf-8"><p style="font:16px system-ui;padding:24px">اللينك ده لحسابات الفحص بس.</p>'), true; }
    D.db.prepare('UPDATE auth_tokens SET revoked_at=?, last_used=? WHERE id=?').run(_now, _now, _row.id);
    const _ck = newSession(_u2.id, 'sid', 0.02);   // ≈ ٢٩ دقيقة
    res.writeHead(302, { 'Set-Cookie': _ck, Location: '/app/staff/', 'Cache-Control': 'no-store' });
    return res.end(), true;
  }
  if (p[0] === 'login' && method === 'POST') {
    const b = await readBody(req); const raw = String(b.username || '').trim().toLowerCase().slice(0, 120); const un = OB.phoneNorm(raw) || raw;   // رقم الموبايل يُقبل بأي صيغة
    if (throttled(ip, un)) { note429(ip, un, 'login'); throw new HttpErr(429, 'محاولات كثيرة، حاول بعد ساعة'); }
    // H8: مقارنة غير حساسة للحالة (فهرس users_username_lower_uq) — من غير UPDATE على أي اسم موجود
    const DV = require('./devices'); let trustCk = null; let u = D.withTest(() => D.db.prepare('SELECT * FROM users WHERE lower(username)=lower(?)').get(un));   // LOGIN-FILTERS-OUT-TEST-USERS: auth lookup sees is_test rows; every other query stays filtered
    // p54h28: الدخول برقم الموبايل لحسابات البوابة (اسمها cd-004 مثلًا): إن لم يوجد username بالرقم فابحث في users.phone ثم parties.phone (للحساب الذي رقمه فارغ). والرد دائمًا عام، والتكرار يُكشف بعد صحة كلمة المرور فقط
    let dupPhone = false;
    if (!u && OB.phoneNorm(raw)) {
      const pw9 = String(b.password || ''), pn9 = OB.phoneNorm(raw), pm9 = {}; for (const r9 of D.db.prepare('SELECT code, phone FROM parties').all()) pm9[String(r9.code || '').toLowerCase()] = OB.phoneNorm(r9.phone);
      const cand = D.withTest(() => D.db.prepare("SELECT * FROM users WHERE phone IS NOT NULL AND phone<>'' OR party IS NOT NULL AND party<>''").all()).filter((x) => { const up = OB.phoneNorm(x.phone); return up ? up === pn9 : (x.role === PT.ROLE && pm9[String(x.party || '').toLowerCase()] === pn9); }).filter((x) => x.hash && D.checkPw(pw9, x.salt, x.hash));
      if (cand.length === 1) u = cand[0]; else if (cand.length > 1) dupPhone = true;
    }
    if (!u && raw.indexOf('@') > 0) { try { const _em = D.withTest(() => D.db.prepare('SELECT * FROM users WHERE lower(email)=?').all(raw)); if (_em.length === 1) u = _em[0]; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2363' });} }   // الدخول بالإيميل كمعرّف (حساب مراجعة Google Play 2026-12-13)
    // بند 481-ب (2026-12-18): حسابات الـAI/الوكلاء ممنوعة من الدخول التفاعلي. مفاتيح الخدمة والـAPI مش بتمر من هنا.
    if (u) { try { const _AI = require('./aistaff'); if (_AI.isBlocked(u.username)) { D.audit(u.username, 'login_blocked_ai_staff', 'users', String(u.id), failDetail(req, 'ai_staff_blocked')); throw new HttpErr(403, 'هذا الحساب للاستخدام الآلي — الدخول التفاعلي مقفول. استخدم مفتاح الخدمة.'); } } catch (e) { if (e && e.status === 403) throw e; } }
    // 2026-12-18 (أمر main): حارس الحسابات التجريبية — على أي بيئة مش تيست.
    // الحساب التجريبي عمره ما بيتصادق، والرد نفس رسالة كلمة السر الغلط (مفيش استدلال بالاسم).
    // ISTEST-FLAG-UNRELIABLE (٢٥ ديسمبر ٢٠٢٦): الحارس ده كان بيقفل حسابات حقيقية في صمت (اسم بيبدأ
    // بـ clean-/seed-/test.) ويرد «اسم المستخدم أو كلمة المرور غير صحيحة»، فصاحب الحساب الحقيقي يفضل
    // يجرّب باسورد صح ومش فاهم. بقى: (١) الفلاج بيتقري بأنواعه (1 · '1' · '1.0' · true) مش Number() بس،
    // (٢) حارس الاسم بيشتغل على حساب عمره ما دخل بس — أي حساب دخل قبل كده مبيتقفلش باسمه،
    // (٣) الرد 403 برسالة حقيقية + سبب واضح في التدقيق (مفيش قفل في صمت).
    if (u && !_sgIsTestEnv()) {
      const _flagTest = (() => { const v = String(u.is_test == null ? '' : u.is_test).trim().toLowerCase(); return v === '1' || v === '1.0' || v === 'true' || v === 'yes' || v === 'on'; })();
      const _neverLogged = !String(u.last_login || '').trim();
      const _nameTest = _neverLogged && /^(test\.|tst\.|seed[-_]|clean[-_])/i.test(String(u.username || ''));
      if (_flagTest || _nameTest) {
        D.audit(String(u.username || '-').slice(0, 60), 'login_blocked_test', 'users', String(u.id), failDetail(req, _flagTest ? 'is_test_flag' : 'seed_name_never_used'));
        // TESTACCOUNT-GUARD: الرد بقى نفس رسالة كلمة السر الغلط (كشف الوجود كان في الرسالة المميّزة).
        throw new HttpErr(401, 'اسم المستخدم أو كلمة المرور غير صحيحة');
      }
    }
    if (dupPhone) { noteFail(ip, un); D.audit(String(un || '-').slice(0,60), 'login_fail', 'users', String(un || '').slice(0,60), failDetail(req, 'ambiguous_phone')); throw new HttpErr(409, 'هذا الرقم مسجل على أكثر من حساب. ادخل باسم المستخدم بدلًا من الرقم.'); }
    // 2026-12-17 (بند 481): قفل على مستوى الحساب — 10 محاولات فاشلة في 15 دقيقة = قفل كلمة السر 15 دقيقة بغض النظر عن الـIP.
    // الجهاز المعتمد (سبق له دخول ناجح على نفس الحساب) بيعدي، ومفيش أي مساس بالجلسات ولا بالأجهزة.
    const LLF = require('./loginlock');
    const _didPre = (() => { try { return parseCookies(req.headers.cookie).did; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2407' }); return null; } })();
    let _approvedDev = false;
    try { if (u && _didPre && DV.validDid(_didPre)) _approvedDev = !!(D.db.prepare('SELECT 1 FROM sessions WHERE user_id=? AND did=? LIMIT 1').get(u.id, _didPre) || D.db.prepare('SELECT 1 FROM registered_devices WHERE user_id=? AND did=? LIMIT 1').get(u.id, _didPre)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2409' });}
    const _akey = (function () {
      if (u) return 'u' + u.id;
      try { const _pn = OB.phoneNorm(raw); if (_pn) {
        const _hit = D.db.prepare("SELECT id, phone FROM users WHERE phone IS NOT NULL AND phone<>''").all().find((x) => OB.phoneNorm(x.phone) === _pn);
        if (_hit) return 'u' + _hit.id;
        const _pr = D.db.prepare('SELECT code, phone FROM parties').all().find((x) => OB.phoneNorm(x.phone) === _pn);
        if (_pr) { const _ur = D.db.prepare('SELECT id FROM users WHERE lower(party)=lower(?)').get(_pr.code); if (_ur) return 'u' + _ur.id; }
      } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2417' });}
      return 'n:' + String(un || '').slice(0, 60);
    })();
    { const _blk = LLF.passwordBlocked(D, _akey, ip, { approvedDevice: _approvedDev, method: 'password' });
      if (_blk.blocked) { note429(ip, un, 'lock:' + _blk.reason); try { D.audit(String(un || '-').slice(0, 60), 'login_blocked_lock', 'users', String(un || '').slice(0, 60), { reason: _blk.reason, seconds: _blk.seconds }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:2421' });} throw new HttpErr(429, 'محاولات كثيرة على هذا الحساب. حاول مرة أخرى بعد ' + Math.max(1, Math.ceil(_blk.seconds / 60)) + ' دقيقة.'); } }
    { const _fb = LLF.fpBlocked(D, _akey, ip, req.headers['user-agent'], Date.now());
      if (_fb.blocked) { note429(ip, un, 'dayfp:' + _fb.reason); try { D.audit(String(un || '-').slice(0, 60), 'login_blocked_dayfp', 'users', String(un || '').slice(0, 60), { reason: _fb.reason, seconds: _fb.seconds }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:2423' });} throw new HttpErr(429, 'محاولات كثيرة من هذا العميل. حاول مرة أخرى بعد ' + Math.max(1, Math.ceil(_fb.seconds / 60)) + ' دقيقة.'); } }
    // 2026-12-23 (أمر محمد عبر main): حجب عميل `diziel-ai-staff/1` القديم على مسار الدخول بس.
    // المواصفة كانت مكتوبة في patches/spec-476-anonwrite-and-ua.md واتلغت 2026-12-18 لأن العميل كان بتاع محمد؛
    // محمد طلب رجوعها 2026-12-23 لأنه بيحاول يدخل بباسورد قديم كل ٣٠ دقيقة ويقفل حسابه.
    // ٤٠٣ وخلاص: **صفر كتابة في audit، صفر زيادة في عدّاد المحاولات** (قبل noteFail وقبل فحص كلمة السر).
    // مفيش حجب IP (شبكة المالك على CGNAT) ومفيش لمس loginlock.js.
    { const _uaOld = String((req.headers && req.headers['user-agent']) || '');
      if (/^diziel-ai-staff\/1\b/.test(_uaOld)) throw new HttpErr(403, 'النسخة دي من التطبيق قديمة ومش مسموحة بالدخول. حدّث التطبيق.'); }
    // UA-BLOCK-LOGIN (٢٥ ديسمبر ٢٠٢٦): البلوك كان متحطّ بعد فحص كلمة السر، فطلب بباسورد غلط
    // بيرجع ٤٠١ قبل ما يوصل له — يعني الحجب مكانش شغال على الحالة الوحيدة اللي بتحصل فعلًا.
    // اتنقل هنا: قبل noteFail وقبل فحص كلمة السر، زي ما المواصفة قالت.
    if (!u || !u.hash || !D.checkPw(String(b.password || ''), u.salt, u.hash)) { noteFail(ip, un); { try { const _af = LLF.noteFailAccount(D, _akey, ip); if (_af && _af.alert) { try { console.error(LLF.auditLock(D, _akey, ip, _af, req)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2434' });} } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2434' });} } D.audit(String(un || '-').slice(0,60), 'login_fail', 'users', String(un || '').slice(0,60), failDetail(req, !u ? 'no_such_user' : (!u.hash ? 'no_password_set' : 'wrong_password'))); { try { LLF.noteFail(D, ip, _akey, Date.now()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2434' });} } { try { const _df = LLF.noteFailDay(D, _akey, ip, req.headers['user-agent'], Date.now()); if (_df && _df.alerted && u && u.id) { try { NT.safe(() => NT.notify([u.id], { title: 'محاولات دخول فاشلة على حسابك', body: 'يوجد عميل بيحاول يدخل حسابك بكلمة سر قديمة — ' + _df.total + ' مرة في آخر 24 ساعة من ' + _df.sources + ' مصدر. حدّث كلمة السر في العميل ده.', url: '/staff/', tag: 'dayfail-' + require('./dzday').today() , type: 'account'})); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2434' });} } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2434' });} } throw new HttpErr(401, 'اسم المستخدم أو كلمة المرور غير صحيحة'); }
    { const wa = wrongApp(req, u); if (wa) { D.audit(u.username, 'login_wrong_app', 'users', u.username, { area: String(req.headers['x-app-area'] || '').toLowerCase().slice(0, 20) }); return send(res, 403, wa); } }   // لا نُنشئ جلسة ولا كود دخول لحساب في تطبيق خاطئ
    try { LLF.resetAccount(D, _akey); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2436' });}   // كلمة السر صح = تصفير عدّاد الحساب
    const _didHdr = String((req.headers && req.headers['x-device-id']) || '').trim().toLowerCase(), didOld = parseCookies(req.headers.cookie).did, did = DV.validDid(_didHdr) ? _didHdr : (DV.validDid(didOld) ? didOld : DV.newDid()); const didCk = !(DV.validDid(_didHdr) || DV.validDid(didOld)) ? `did=${did}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${2 * 365 * 86400}${SECURE ? '; Secure' : ''}` : null; if (didCk) { try { res.setHeader('Set-Cookie', didCk); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2437' });} } const errCk = (e) => { if (didCk) e.ck = didCk; return e; }; const sendL = (st, body, ck2) => { const cks = [didCk, ck2].filter(Boolean); return send(res, st, body, cks.length ? { 'Set-Cookie': cks } : {}); };   // DF-014: هوية الجهاز تُثبت من أول محاولة، نجحت أو فشلت const errCk = (e) => { if (didCk) e.ck = didCk; return e; };   // p54h19 (بند أ): الكوكي بيتثبت من أول رد عشان محاولات نفس الجهاز تتجمع في صف واحد
    // DEVICE-CODE-VERIFY (٣١ ديسمبر ٢٠٢٦): `devices.verifyDeviceCode` كان مبني ومش موصول —
    // الدخول من جهاز جديد بيطلب كود ٦ أرقام، والكود بيتخزن، ومفيش أي مسار بيتحقق منه ⇒ المستخدم بيتقفل.
    if (b && b.device_code) { try { require('./devices').verifyDeviceCode(u.id, did, b.device_code); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:2440' }); } }
    { const G = require('./guards').loginGuard(u, { did, ua: req.headers['user-agent'], ip, req, device_code: String((b && b.device_code) || ''), agent: String(req.headers['x-actor'] || '').toLowerCase() === 'agent' }, { lockdownOn, isLockOwner });   // بند 477: الحارس الواحد
      if (G && G.status) { if (G.action) D.audit(u.username, G.action, 'users', u.username, G.extra); if (G.notify) NT.safe(() => NT.notify([u.id], { title: 'طلب جهاز جديد الدخول إلى حسابك', body: G.msg, url: '/staff/', tag: 'ownerdev-' + String(did).slice(0, 8) , type: 'offers'})); throw errCk(new HttpErr(G.status, G.msg, G.need_device_code ? { need_device_code: true } : undefined)); }
      if (G && G.action) D.audit(u.username, G.action, 'users', u.username); }
    // TWOFA-REVIEWGATE (٣١ ديسمبر ٢٠٢٦): `twofa.reviewGate` كان مبني ومش موصول — حساب مراجعة
    // عليه كود مراجعة ثابت كان بيدخل من غير ما يتسأل عنه أبدًا. الحارس هنا على مسار كلمة السر.
    { try { const RG = require('./twofa').reviewGate(u, b || {});
      if (RG && RG.ok === false) { try { D.audit(u.username, 'review_code_denied', 'users', u.username, { need: !!RG.need_review_code }); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'server.js:2447' }); }
        throw new HttpErr(400, RG.error || 'أدخل كود المراجعة', { need_review_code: true }); } } catch (e2) { if (e2 && e2.status) throw e2; } }
    if (D.getSettings().twofa_login_required === true && EX.FEATURES.twofa && u.totp_enabled && !FAST_LOGIN() && !(!b.code && require('./otp').trustOk(u, parseCookies(req.headers.cookie).dtd))) { if (!b.code) return sendL(401, { error: 'أدخل كود التحقق من تطبيق الأكواد', need2fa: true }); if (!EX.check2fa(u, b.code)) { const rv = require('./recovery').verify(u.id, b.code, ip); if (!rv.ok) { noteFail(ip, un); return sendL(401, { error: rv.locked ? 'محاولات كتير على أكواد الاسترجاع. الحساب مقفول مؤقتًا ١٥ دقيقة.' : 'كود التحقق غير صحيح', need2fa: true }); } D.audit(u.username, 'login_recovery_code', 'users', u.username, { remaining: rv.remaining }); } if (b.remember) trustCk = require('./otp').trustIssue(u, SECURE); }
    const OTPm = require('./otp'), isPortal = u.role === PT.ROLE, isStaffEmail = EX.FEATURES.twofa && OTPm.staffRole(u.role) && !u.totp_enabled && D.getSettings().staff_login_otp === true;   // 2026-12-21 (قرار محمد عبر main): المرحلة الأولى سهلة — كود إيميل الموظفين بقى اختياري (بالتشغيل) بدل إجباري
    const needsEmailCode = (D.getSettings().twofa_login_required === true) && (isPortal || u.role === 'applicant');   // 2026-12-21 (قرار محمد): كود الإيميل في الدخول مقفول — العميل والمتقدم يدخلوا بكلمة السر بس   // المتقدم زي البوابة بالحرف: نفس الكود ونفس التحقق على السيرفر
    // قرار المالك 51845370: الموظف يجب أن يضيف إيميل جوجل — لا مهلة، والدخول مقفول حتى يضيفه ويتأكد منه بكود (استثناء admin حتى لا يُقفل حساب المالك)
    let justAddedEmail = false;
    // حساب مراجعة (Google Play): معفي من شرط الإيميل وكود الإيميل — يتشال بعد انتهاء مراجعة جوجل (~/review-accounts-20261209)
    // 2026-12-17 (قرار محمد عبر main): الأدوار العليا (admin · executive · المالك) مش بتتقفل لو إيميلها مش متسجل —
  // بيتحذّر ويُسجّل. باقي الموظفين بيتقفلوا زي ما هم.
  // 2026-12-17 (بند 150): الاستثناء بقى لحساب المالك بس — admin وexecutive مش فوق بوابة الإيميل. الطريق البديل هو كود الطوارئ (بند 123).
  // دليل الإغلاق (بعد إعادة فتح 2026-12-17 لغياب مرجع متحقق): _isOwner تحت ده بيحدد الاستثناء الوحيد (backupx.ownerNames())،
  // والشرط في server.js:1495 بيتحقق من _highNoEmail (= _isOwner بس) — يعني admin/executive اللي مش مالك بيدخلوا
  // نفس بوابة الإيميل زي أي موظف، ومعاهم كود الطوارئ (بند 123) كطريق بديل لو الإيميل وقع.
  const _isOwner = (() => { try { return require('./backupx').ownerNames().includes(String(u.username || '').toLowerCase()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2461' }); return false; } })();
  const _highNoEmail = _isOwner;
  let _emailWarn = false;
  const _emgPass = !!(b && b.emergency_code && _emgOK(u, b.emergency_code, ip));   // بند 123: كود الطوارئ بديل كود الإيميل
  if (OTPm.staffRole(u.role) && _highNoEmail && !String(u.email || '').trim()) { _emailWarn = true; try { D.audit(u.username, 'login_no_email_warn', 'users', u.username, { role: u.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:2465' });} }
  // بند 339 (الموانع): إيميل متسجّل من غير تحقق (مثلاً اعتماد أدمن لطلب pw-email-req، أو استيراد قديم) ما يتعاملش
  // زي المتحقق — بيتقفل ويتطلب إعادة تسجيل وتأكيد الإيميل الصح بدل ما يعدّي على الكود بإيميل غلط.
  const _unverifiedEmail = !!(String(u.email || '').trim() && !u.email_verified);
  if (OTPm.staffRole(u.role) && !_highNoEmail && !u.review_account && (!String(u.email || '').trim() || _unverifiedEmail) && !(u.username === 'demo-staff' && dzGateOpen()) && !_emgPass && D.getSettings().staff_email_required === true) {   // 2026-12-21 (قرار محمد): شرط الإيميل للموظف بقى اختياري — بيُسجّل تحذير ومايمنعش الدخول في المرحلة الأولى   // 2026-12-11: استثناء عرض تجريبي لحساب واحد مربوط بنافذة dzops-open-until
      const ML = require('./mail'), emNew = String(b.new_email || '').trim().toLowerCase();
      if (!emNew) { D.audit(u.username, 'login_no_email', 'users', u.username, _unverifiedEmail ? { unverified: true } : undefined); return sendL(401, { error: _unverifiedEmail ? 'البريد الإلكتروني المسجل على حسابك لم يُتحقق منه بعد. اكتب بريدك الصحيح وسنرسل لك كود تأكيد.' : 'حسابك يحتاج إيميل جوجل (Gmail) للدخول. اكتبه هنا وسنرسل عليه كود تأكيد.', need_staff_email: true }); }
      if (!ML.EMAIL_RE.test(emNew)) return sendL(401, { error: 'اكتب البريد الإلكتروني صحيحًا، مثال: name@gmail.com', need_staff_email: true });
      if (D.db.prepare('SELECT 1 FROM users WHERE email=? AND id<>?').get(emNew, u.id)) return sendL(401, { error: 'هذا البريد مسجل على حساب آخر. اكتب بريدك أنت.', need_staff_email: true });
      if (!b.new_email_otp) {
        const oc1 = OTPm.issue(u, did); const code = oc1 && oc1.code;
        if (oc1) {
          if (process.env.DIZIEL_OTP_ECHO_FILE) require('./otpecho').append(u.username, code);
          else { const CH = require('./channels').active(); if (!CH.available({ email: emNew })) throw new HttpErr(503, 'إرسال الإيميل غير متاح حاليًا. تواصل مع مدير النظام.'); const mm = ML.render('كود تأكيد الإيميل — ديزل', [`كود التأكيد: ${code}`, 'الكود صالح 5 دقايق ويُستخدم مرة واحدة.', 'إن لم تكن قد طلبت إضافة هذا الإيميل فتجاهل الرسالة.']); let okS = false; try { okS = !!(await ML.send([{ to: emNew, subject: 'كود تأكيد الإيميل', text: mm.text, html: mm.html }])).sent; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2478' });} if (!okS) throw new HttpErr(503, 'تعذر إرسال الكود. حاول بعد قليل أو كلّم مدير النظام.'); }
          D.audit(u.username, 'login_email_add_sent', 'users', u.username);
        }
        return sendL(401, { error: `أرسلنا كودًا من 6 أرقام على ${OTPm.mask(emNew)}. الكود صالح لمدة 5 دقائق. إن لم يصلك الكود خلال دقيقتين فتواصل مع الشركة.`, need_staff_email: true, need_email_otp2: true }, oc1 && oc1.cookie);
      }
      if (!OTPm.verify(u, b.new_email_otp, OTPm.bindOf(req))) { noteFail(ip, un); D.audit(u.username, 'login_email_add_fail', 'users', u.username); return sendL(401, { error: 'الكود غير صحيح أو منتهي. أرسل كودًا جديدًا وحاول مرة أخرى.', need_staff_email: true, need_email_otp2: true }); }
      D.db.prepare('UPDATE users SET email=?, email_verified=1 WHERE id=?').run(emNew, u.id); u.email = emNew; u.email_verified = 1; justAddedEmail = true; D.audit(u.username, 'login_email_added', 'users', u.username, _unverifiedEmail ? { replaced_unverified: true } : undefined);   // بند 339: التأكيد الوحيد اللي بيخلي الإيميل يبقى متحقق
    }
    let otpVerified = false;   // p54h20 (51835528): «ثق بالجهاز ده» لكود الإيميل مثل تطبيق التوثيق — الجهاز الموثوق يتخطى الكود
    const _FIN_ROLES = ['accountant','fin_mgr','acc_mgr','admin','executive'];
  // 2026-12-22: الإعفاء من كود الدخول بقى بيانات على الحساب (users.login_code_exempt + السبب والتاريخ) — مفيش مقارنة بالاسم في الكود.
  // الترحيل في otp.js بيكتب الصف مرة واحدة لحساب التصوير shot، فالتصوير مايقفش لحظة الدمج.
  const _loginCodeExempt = !!(u.login_code_exempt && !['', '0', 'false'].includes(String(u.login_code_exempt).trim().toLowerCase()));
  const _skipLoginCode = _loginCodeExempt || (!!u.review_account && !_FIN_ROLES.includes(u.role) && (!OTPm.staffRole(u.role) || u.role === 'reviewer'))
    || (justAddedEmail && !OTPm.staffRole(u.role));
    if (!_skipLoginCode && (needsEmailCode && D.getSettings().portal_login_otp !== false || isStaffEmail) && !FAST_LOGIN() && !OTPm.trustOk(u, parseCookies(req.headers.cookie).dtd)) {   // كود دخول بالإيميل (بوابة + موظفين بدون تطبيق توثيق). الكود يُرسل فقط، ولا يظهر في الشاشة أبدًا
      const OTP = OTPm, CH = require('./channels').active(), ML = require('./mail'), em = String(u.email || '').trim();
      if (_emgPass) { otpVerified = true; }
      else if (!CH.available(u)) {   // الإيميل غير متاح: الأدمن لا يُقفل (باسورد + تطبيق التوثيق)، وباقي الموظفين يتوقفون بتنبيه، وملاذ الطوارئ متغير بيئة على السيرفر
        if (process.env.DIZIEL_BREAKGLASS === '1') D.audit(u.username, 'login_otp_breakglass', 'users', u.username, { why: CH.why(u) });
        else if (_isOwner) D.audit(u.username, 'login_otp_skipped', 'users', u.username, { why: CH.why(u), owner: true });
        else if (needsEmailCode) { D.audit(u.username, 'login_otp_blocked', 'users', u.username, { why: CH.why(u), no_email: true }); throw new HttpErr(403, 'حسابك يحتاج إيميل مسجلًا للدخول. اطلب من الشركة إضافة إيميلك على الحساب، وبعدها سيصلك كود دخول على الإيميل.'); }   // قرار محمد 110220055: لا دخول بدون كود
        else { D.audit(u.username, 'login_otp_blocked', 'users', u.username, { why: CH.why(u) }); throw new HttpErr(403, 'الدخول يحتاج كودًا بالبريد وغير متاح لحسابك. كلّم مدير النظام ليضبط البريد أو يفعّل تطبيق التوثيق.'); } }
      else if (!b.otp) { let passAdmin = false;

        // 2026-12-15: عنوان لا يستقبل = لا كود سيصل. والرد هنا بعد كلمة مرور صحيحة، فلا كشف لحساب أحد.
        if (!ML.deliverable(em)) { D.audit(u.username, 'login_otp_blocked_email', 'users', u.username, { email: em }); throw new HttpErr(403, 'البريد المسجل على حسابك لا يستقبل رسائل، فلن يصلك كود. تواصل مع الشركة لتحديث البريد أو تفعيل طريقة دخول أخرى.'); }
        const oc2 = OTP.issue(u, did); const code = oc2 && oc2.code; if (oc2) { if (process.env.DIZIEL_OTP_ECHO_FILE) { try { require('./otpecho').append(u.username, code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2505' });} } let okSend = false, _sendTimedOut = false; try { const _sr = await boundedSend(() => CH.send(u, code, 5), LOGIN_SEND_TIMEOUT_MS); okSend = _sr.ok === true; _sendTimedOut = _sr.timedOut === true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2505' });}
        if (_sendTimedOut) { try { D.audit(u.username, 'login_otp_send_timeout', 'users', u.username, { ms: LOGIN_SEND_TIMEOUT_MS, why: CH.why ? CH.why(u) : undefined }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:2506' });} } if (!okSend && u.role === 'admin' && !isPortal && process.env.DIZIEL_BREAKGLASS === '1') { D.audit(u.username, 'login_otp_breakglass_sendfail', 'users', u.username); passAdmin = true; D.db.prepare('DELETE FROM login_otp WHERE user_id=?').run(u.id); }
        // بند 340 (الموانع): بدل ما الملاذ الأخير يبقى تعطيل staff_login_otp للجميع للأبد، ده مفتاح أدمن مؤقت وذاتي الانتهاء
        // (otp_breakglass_until، أقصاه 6 ساعات من وقت ضبطه) — بيتسجل وقت الضبط في التدقيق، وبيشتغل لكل الموظفين مش الأدمن بس
        if (!okSend && !passAdmin) { const _bgU = D.getSettings().otp_breakglass_until; if (_bgU && Date.parse(_bgU) > Date.now()) { D.audit(u.username, 'login_otp_breakglass_setting', 'users', u.username, { until: _bgU, why: CH.why ? CH.why(u) : undefined }); passAdmin = true; D.db.prepare('DELETE FROM login_otp WHERE user_id=?').run(u.id); } }
        if (!okSend && !passAdmin) { D.audit(u.username, 'login_otp_send_failed', 'users', u.username, { why: CH.why ? CH.why(u) : undefined }); throw new HttpErr(503, _sendTimedOut ? 'إرسال كود الدخول أخد وقت أطول من المسموح فاتقفل الطلب — حاول تاني بعد لحظات أو كلّم مدير النظام.' : 'تعذر إرسال كود الدخول إلى البريد. حاول مرة أخرى أو كلّم مدير النظام.'); } if (!passAdmin) D.audit(u.username, 'login_otp_sent', 'users', u.username, { channel: CH.id }); }
        if (!passAdmin) return sendL(401, { error: `أرسلنا كودًا من 6 أرقام على إيميلك ${OTP.mask(em)}. الكود صالح لمدة 5 دقائق. إن لم يصلك الكود خلال دقيقتين فتواصل مع الشركة.`, need_email_otp: true }, oc2 && oc2.cookie); }
      else if (!OTP.verify(u, b.otp, OTP.bindOf(req))) { noteFail(ip, un); D.audit(u.username, 'login_otp_fail', 'users', u.username); return sendL(401, { error: 'الكود غير صحيح أو منتهي. ارجع وابدأ الدخول من جديد.', need_email_otp: true }); }
      else otpVerified = true;
      if (otpVerified && u.role === 'applicant' && !u.email_verified) { try { D.db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(u.id); D.audit(u.username, 'signup_email_verified', 'users', u.username); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:2514' });} }   // كود التسجيل الذي تأكد فعلًا = الإيميل متحقق
    }
    if (otpVerified && b.remember && !trustCk) trustCk = OTPm.trustIssue(u, SECURE);
    // UJ-CLIENT-01 (١ يناير ٢٠٢٧، قرار محمد «موافق» ٢:٢٤ص): **مفيش جلسة لحساب عميل لسه ما أكّدش إيميله.**
    //   كان الدخول بكلمة السر بيدّي جلسة كاملة + refresh_token لحساب email_verified=0، رغم إن رد التسجيل نفسه
    //   بيقول «لا جلسة قبل تأكيد الكود» — يعني بوابة تأكيد البريد كانت بتتخطى بالدخول بكلمة السر.
    //   الطريق البديل موجود: POST /api/auth/otp/send شغال من غير جلسة (زرار «ابعت الكود تاني» على شاشة الدخول).
    //   الموظف/الشريك والأدوار التانية مش داخلة في القاعدة (portal/applicant بس)، والمالك مستثنى.
    if (!otpVerified && !_loginCodeExempt && String(u.email || '').trim() && !u.email_verified && (u.role === 'portal' || u.role === 'applicant') && !_isOwner) {   // الإعفاء المسجّل على الحساب (login_code_exempt) بيحترم — قرار أدمن صريح
      try { D.audit(u.username, 'login_blocked_email_unverified', 'users', u.username, { role: u.role }); } catch (e) { }
      return sendL(403, { error: 'لازم تأكّد بريدك الأول. اضغط «ابعت كود التحقق» على شاشة الدخول، وبعد ما تكتب الكود الحساب هيتفتح.', need_email_otp: true, resend_available: true });
    }
    if (EX.FEATURES.twofa && !u.totp_enabled) require('./otp').graceOf(u.id);   // بداية مهلة الـ7 أيام للموظف
    fails.delete(ip + '|' + un); fails.delete(ip); D.db.prepare('UPDATE users SET last_login=? WHERE id=?').run(D.now(), u.id); D.audit(u.username, 'login', 'users', u.username, { via: 'password', otp_verified: !!otpVerified });   // 2026-12-15: نجاح = تصفير عدّاد الـIP أيضًا (كان يُصفَّر للمستخدم فقط)
    // adminwatch (2026-12-11): مراقبة حساب الطوارئ — إن لم يوجد الملف أو رمى استثناء، يكمل الدخول ويُسجل الخطأ مرة واحدة في اللوج
    try {
      const _aw = require('./adminwatch').precheck(u);
      if (_aw && !_aw.ok) { D.audit(u.username, 'admin_login_blocked', 'users', u.username, { seq: _aw.count, max: _aw.max }); throw new HttpErr(429, 'حساب الطوارئ وصل إلى حد الاستخدام (' + _aw.max + ' دخول في الساعة). انتظر ساعة أو ادخل بحسابك.'); }
    } catch (e) { if (e && e.status === 429) throw e; awLogOnce(e); }
    try { require('./adminwatch').onLogin(u, req).catch(() => {}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2524' }); awLogOnce(e); }
    const sck = newSession(u.id, EXT_ROLES_CK.includes(u.role) ? 'csid' : 'sid', DV.validDid(didOld) ? SESSION_DAYS_KNOWN : SESSION_DAYS); DV.tag(sck.slice(sck.indexOf('=') + 1, sck.indexOf(';')), did, req.headers['user-agent'], ip); const cks = [sck]; if (!DV.validDid(didOld)) cks.push(`did=${did}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${2 * 365 * 86400}${SECURE ? '; Secure' : ''}`); if (trustCk) cks.push(trustCk);
    // 2026-12-16: كان الفشل هنا يُبتلع ويرجع null بصمت — عطل بقي مستخفيًا أسابيع. والآن يُسجل في audit واللوج.
    // 2026-12-13: توكن تحديث للجهاز
    const _rt = (() => { try { return require('./authtok').mintRefresh(u.id, did); } catch (e) { const _m = String((e && e.message) || e).slice(0, 200); try { D.audit(u.username, 'auth_refresh_mint_fail', 'auth_tokens', _m); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'server.js:2528' });} console.error('auth_mint_refresh_failed ' + u.username + ': ' + _m); return null; } })();
    return send(res, 200, Object.assign({ ok: true, refresh_token: _rt, token_type: 'Bearer', expires_in: 1800 }, _emailWarn ? { email_missing: true, email_missing_msg: 'بريد حسابك غير مسجل، ولن تستطيع استقبال كود دخول' } : {}), { 'Set-Cookie': cks });
  }
  if (await require('./intake').route({ req, res, p, method, send, readBody })) return;   // 2026-12-13: استقبال رسائل تيليجرام (X-Intake-Key)
  if (p[0] === 'catalog') {   // h51b: قايمة البضائع للصفحة العامة — قراءة بس، ومحدودة بالـIP زي أي مسار على الإنترنت
    if (method !== 'GET') throw new HttpErr(405, 'هذا المسار للقراءة فقط');
    if (rateHit('catalog|' + clientIp(req), 120)) throw new HttpErr(429, 'طلبات كثيرة في وقت قصير. انتظر قليلًا وحاول مرة أخرى.');
    return send(res, 200, CG.publicCatalog(), { 'Cache-Control': 'public, max-age=300' }), true;
  }
  if (await require('./documents').agentRoute({ req, res, url, p, method, send })) return;   // مستودع المستندات: واجهة الوكلاء بالتوكن (وليس جلسة مستخدم)
  if (p[0] === 'auth' && method === 'POST' && (p[1] === 'refresh' || p[1] === 'revoke')) {   // 2026-12-13: refresh token (عقد v1.4 §16)
    if (rateHit('auth|' + clientIp(req), 60)) throw new HttpErr(429, 'طلبات كثيرة، انتظر دقيقة');
    const AT = require('./authtok'); const b = await readBody(req, 4000); const dv = String(b.device || '').slice(0, 64);
    if (p[1] === 'revoke') {
      const ru = getUser(req); const n = b.refresh_token ? AT.revokeOne(b.refresh_token) : (ru ? AT.revokeAll(ru.id) : 0);
      if (!n && !ru) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
      D.audit(ru ? ru.username : 'auth', 'auth_revoke', 'auth_tokens', String(n));
      return send(res, 200, { ok: true, revoked: n }), true;
    }
    const r = AT.rotate(String(b.refresh_token || ''), dv);
    if (r.err) { D.audit('auth', 'auth_refresh_fail', 'auth_tokens', r.err, { device: dv }); throw new HttpErr(401, r.err === 'expired' ? 'توكن التحديث منتهي — سجّل الدخول مرة أخرى' : 'توكن التحديث غير صالح'); }
    D.audit('auth', 'auth_refresh_ok', 'auth_tokens', String(r.user_id), { device: dv });
    return send(res, 200, { access_token: r.access_token, token_type: 'Bearer', expires_in: AT.ACCESS_MIN * 60, refresh_token: r.refresh_token }), true;
  }
  // ===== 2026-12-18 (تطبيق العميل): دخول بكود الإيميل — مفيش كلمة سر في المسارين =====
  // /send بيرد رد عام واحد (مايفرقش بين حساب موجود وغير موجود) · /verify بيرجّع جلسة بنفس كود الدخول العادي (sid/csid + did).
  if (p[0] === 'auth' && p[1] === 'otp' && method === 'POST' && (p[2] === 'send' || p[2] === 'verify')) {
    if (rateHit('otp|' + clientIp(req), 30)) throw new HttpErr(429, 'طلبات كثيرة، انتظر دقيقة');
    const CO = require('./clientotp'); const b = await readBody(req, 4000); const ip = clientIp(req);
    if (p[2] === 'send') {
      const r = await CO.request(b.email, { ip });
      if (r.status === 400) throw new HttpErr(400, 'اكتب بريدًا إلكترونيًا صحيحًا');
      if (r.status === 429) throw new HttpErr(429, 'طلبت كودًا كتير على البريد ده — جرّب بعد ساعة');
      // 2027-01-01 (قرار محمد عبر main): الرد يفضل عام بالحرف — التشخيص من سجل التدقيق مش من الرد
      try { D.audit('client_otp', r.sent ? 'otp_send_ok' : 'otp_send_failed', 'users', CO.norm(b.email), { reason: r.reason || null, ip: ip }); } catch (e) {}
      return send(res, 200, { ok: true, sent: true, ttl_seconds: 300, message: 'لو البريد ده مسجل عندنا هيوصلك كود من 6 أرقام صالح 5 دقايق. لو ما وصلكش، اتأكد من البريد أو كلّم الشركة.' }), true;
    }
    const r = CO.verify(b.email, b.code, { ip });
    if (r.status === 400) throw new HttpErr(400, 'اكتب بريدًا إلكترونيًا صحيحًا');
    if (r.status === 429) throw new HttpErr(429, 'محاولات كتير على الكود — جرّب بعد 15 دقيقة');
    if (!r.ok) { D.audit('client_otp', 'client_otp_verify_fail', 'users', CO.norm(b.email)); throw new HttpErr(401, 'الكود غير صحيح أو منتهي. اطلب كودًا جديدًا.'); }
    const u = r.user;
    if (D.getSettings().twofa_login_required === true && EX.FEATURES.twofa && u.totp_enabled && !FAST_LOGIN()) { D.audit(u.username, 'client_otp_2fa_required', 'users', u.username); throw new HttpErr(403, 'حسابك عليه تطبيق توثيق: ادخل من شاشة الدخول العادية بكلمة المرور وكود التطبيق.'); }   // كود الإيميل مايتخطاش تطبيق التوثيق
    const DV = require('./devices'), didOld = parseCookies(req.headers.cookie).did, did = DV.validDid(didOld) ? didOld : DV.newDid();
    if (DV.isBlocked(u.id, did)) { D.audit(u.username, 'login_blocked_device', 'users', u.username); throw new HttpErr(403, 'هذا الجهاز محظور من حسابك. تواصل مع الإدارة.'); }
    const sck = newSession(u.id, ckNameFor(u.id), DV.validDid(didOld) ? SESSION_DAYS_KNOWN : SESSION_DAYS);
    DV.tag(sck.slice(sck.indexOf('=') + 1, sck.indexOf(';')), did, req.headers['user-agent'], ip);
    const cks = [sck]; if (!DV.validDid(didOld)) cks.push(`did=${did}; HttpOnly; Path=/; SameSite=Strict; Max-Age=${2 * 365 * 86400}${SECURE ? '; Secure' : ''}`);
    D.db.prepare('UPDATE users SET last_login=? WHERE id=?').run(D.now(), u.id);
    D.audit(u.username, 'login', 'users', u.username, { via: 'email_otp', otp_verified: true });   // 2026-12-24: الدخول بكود الإيميل = تحقق ثانٍ تم
    const _rt = (() => { try { return require('./authtok').mintRefresh(u.id, did); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2576' }); return null; } })();
    return send(res, 200, { ok: true, user: { id: u.id, username: u.username, name: require('./notifytext').cleanName(u.name || u.username), role: u.role }, refresh_token: _rt, token_type: 'Bearer', expires_in: 1800 }, { 'Set-Cookie': cks }), true;
  }
  const area = String(req.headers['x-app-area'] || '').toLowerCase(); const extPath = ['me', 'portal', 'agent', 'driver'].includes(p[0]);   // me/portal/agent/driver: مسارات مخصصة للحسابات الخارجية فقط (أما *-accounts فللإدارة)
  const _ck0 = parseCookies(req.headers.cookie); const _hadSess = !!(_ck0.sid || _ck0.csid || String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim());   // 2026-12-13: لكي نعرف نرد «لا جلسة» أو «جلسة باطلة»
  const u = getUser(req, extPath && !['client', 'supplier', 'driver', 'agent'].includes(area) ? 'client' : area);
  // 2026-12-21 (توجيه main): الخروج idempotent — من غير جلسة يرجّع 200 بدل 401، عشان العميل ما يعلقش
  //   في حالة خطأ لما الجلسة تكون خلصت أصلًا. مفيش أي تغيير في باقي مسارات الدخول/الخروج.
  if (!u && p[0] === 'logout' && req.method === 'POST') {
    const _ck = parseCookies(req.headers.cookie);
    const _cl = ['sid', 'csid'].filter((n) => _ck[n]).map((n) => `${n}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`);
    return send(res, 200, { ok: true, session: 'none' }, _cl.length ? { 'Set-Cookie': _cl } : {});
  }
  // OWNER-RECOVERY-8COLS (قرار main ٢٥ ديسمبر): صاحب الحساب المقفول مالوش جلسة، فمسارَي الاسترجاع
  // لازم يعدّوا قبل بوابة الجلسة. الحماية من الكود نفسه: كود استرجاع صالح + ٢٤ ساعة + حد محاولات لكل IP.
  if (!u && p[0] === 'owner-recovery' && ['start', 'finish'].includes(p[1]) && req.method === 'POST') {
    if (await require('./ownerrecovery').route({ req, res, p, method, u: null, send, readBody, forbid, nf, ip: clientIp(req) })) return true;
  }
  // DEF-084 (UI-207) — رابط المشاركة العام: قراءة بس، بلا جلسة، على sharelink.js (توكن ٣٢ بايت، ٧ أيام،
  // rate limit، والحقول العامة بس). كان المسار بيرد ٤٠١ للزائر لأن مفيش راوت عام أصلاً.
  if (!u && req.method === 'GET' && p[0] === 'share' && p[1] && !p[2]) {
    let _pl = null;
    try { _pl = require('./sharelink').resolve(p[1], clientIp(req)); }
    catch (e) {
      if (e && e.status === 429) { const _x = new HttpErr(429, e.message); _x.extra = { code: 'SHARE_RATE_LIMIT' }; throw _x; }
      _pl = null;
    }
    if (!_pl) return send(res, 404, { error: 'الرابط غير صالح أو انتهت صلاحيته' });
    return send(res, 200, _pl);
  }
  // ERROR-REPORT-ACCEPTS-ANON (١ يناير ٢٠٢٧، أمر main): مُبلّغ أخطاء الواجهة بيتنادى **لما الدخول يفشل**،
  //   فمستحيل يكون محتاج توكن — وكان بيرجع ٤٠١، يعني كل أخطاء شاشة الدخول والتسجيل بتضيع.
  //   بيعدّي من غير جلسة، وبحدود صارمة: rate-limit بالـIP · حد لحجم الجسم · تنقية كل حقل بطوله ·
  //   مفيش أي كتابة على جداول تانية. المستخدم NULL لأنه مش معروف — ومفيش تخمين.
  if (!u && p[0] === 'client-errors' && req.method === 'POST') {
    const _ip0 = clientIp(req, 60) || String((req.socket && req.socket.remoteAddress) || '');
    if (rateHit('clienterr|ip|' + _ip0, 30)) return send(res, 200, { ok: true, throttled: true });
    let _b0 = null; try { _b0 = await readBody(req, 4000); } catch (e0) { _b0 = null; }
    const _cut0 = (v, n) => String(v == null ? '' : v).slice(0, n);
    try {
      D.db.exec('CREATE TABLE IF NOT EXISTS client_errors (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, username TEXT, kind TEXT, screen TEXT, action TEXT, status INTEGER, message TEXT, ua TEXT, ip TEXT)');
      D.db.prepare('INSERT INTO client_errors(at,username,kind,screen,action,status,message,ua,ip) VALUES(?,?,?,?,?,?,?,?,?)')
        .run(new Date().toISOString(), null, _cut0((_b0 && _b0.kind) || 'anon', 20), _cut0(_b0 && _b0.screen, 120), _cut0(_b0 && _b0.action, 160), Number(_b0 && _b0.status) || 0, _cut0(_b0 && _b0.message, 300), _cut0(req.headers['user-agent'], 200), _ip0);
    } catch (e0) { try { require('./procsafe').note('client_error_anon', e0, { where: 'server.js:client-errors-anon' }); } catch (e2) { } }
    return send(res, 200, { ok: true });
  }
  if (!u) { const _e = new HttpErr(401, 'سجّل الدخول'); _e.extra = _hadSess ? { session: 'invalid', reason: sessWhy(_ck0.sid || _ck0.csid), code: 'AUTH_REQUIRED' } : { session: 'none', code: 'AUTH_REQUIRED' }; throw _e; }   // AUTH-GATE-KEYED-ON-MESSAGE: البوابة المركزية بتحمل الكود الثابت — أي طلب من غير جلسة بيوصله، مهما كان المسار
  // بوابة التحقق بخطوتين المبكرة (قرار محمد 2026-12-15): أول بوابة بعد التحقق من الجلسة، قبل أي مسار تاني في السلسلة.
  // مفتاح نجاة: settings.twofa_gate_off = 1 بيوقفها فورًا من غير نشر.
  // مستثنى: الصحة · الدخول العادي وجوجل · الخروج · تحديث التوكن · التسجيل · تسجيل المصادق وتأكيده · كلمة السر · تأكيد الموبايل · شاشة الواجهة (meta/version) حتى تفتح صفحة التسجيل.
  { const _off2fa = String((D.getSettings() || {}).twofa_gate_off || '') === '1';
    const _ex2fa = ['health', 'login', 'google', 'logout', 'refresh', 'signup', '2fa', 'password', 'phone-verify', 'meta', 'version'].includes(String(p[0] || ''));
    if (!_off2fa && !_ex2fa && !FAST_LOGIN()) { let _enf2fa = false; try { _enf2fa = !!require('./otp').enforced(u.id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2612' }); _enf2fa = false; } if (_enf2fa) { try { const _OG = require('./otp'); const _gr = D.db.prepare('SELECT twofa_grace FROM users WHERE id=?').get(u.id); const _g2 = _gr && _gr.twofa_grace ? String(_gr.twofa_grace) : null; const _late = !!_g2 && K.todayISO() > _g2; if (_late && !D.db.prepare("SELECT 1 FROM audit WHERE user=? AND action='twofa_blocked_overdue' AND at >= date('now')").get(u.username)) D.audit(u.username, 'twofa_blocked_overdue', 'users', u.username, { grace_until: _g2, grace_days: _OG.graceDays() }); } catch (e) { console.error('twofa overdue audit:', (e && e.message) || e); } return send(res, 403, { error: 'يجب أن تفعّل التحقق بخطوتين أولاً', must2fa: true, enroll_url: '/staff/#/twofa' }); } } }
  // reviewer: قراءة فقط
  const _playReview = /^(play|google)[.-]review/i.test(String(u.username || '')) && !!(D.db.prepare('SELECT COALESCE(review_account,0) AS r FROM users WHERE id=?').get(u.id) || {}).r;   // 2026-12-13: حسابات مراجعة Play بس (play-review*/google-review*) — غيرها زي ما هو
  if (method !== 'GET' && p[0] !== 'logout' && (u.role === 'reviewer' || _playReview)) throw forbid('حساب مراجعة للقراءة فقط — ممنوع أي تعديل');
  // ===== 2026-12-13 (محمد): المرحلة ١ — لا تعديل بدون مهمة مفتوحة =====
  // ===== 2026-12-13 (محمد): المرحلة ١ — لا تعديل بدون مهمة مفتوحة =====
  // القائمة المسموحة بدون مرجع مهمة: مسار + ميثود + نوع. ولا مسار فيها يعدّل بيانات موجودة.
  const GUARD_REQ9 = ['req_text','sec_audience','sec_sensitive','sec_level','close_criteria','origin_source','origin_ref','target_output','target_receiver'];
  const GUARD_ALLOW = [
    { m: 'POST', p: '/login', k: 'session', w: 'بدء جلسة — بيكتب sessions فقط' },
    { m: 'POST', p: '/google', k: 'session', w: 'دخول جوجل — بيكتب sessions فقط' },
    { m: 'POST', p: '/logout', k: 'session', w: 'إنهاء جلسة — بيمسح صف الجلسة' },
    { m: 'POST', p: '/password', k: 'session', w: 'تغيير باسورد المستخدم لنفسه' },
    { m: 'POST', p: '/2fa', k: 'self-state', w: 'إعداد التحقق الثنائي لنفس المستخدم' },
    { m: 'POST', p: '/webauthn', k: 'session', w: 'تسجيل/دخول البصمة — مفاتيح المستخدم نفسه' },
    // 2026-12-19 (قرار محمد): مسار المراجعة بيمس البند نفسه — الكود جوه المسار/الجسم، فمش محتاج X-Task-Ref
    { m: 'POST', p: '/tasknotes', k: 'review', w: 'ملاحظة مراجعة على بند — الكود في الجسم' },
    { m: 'POST', p: '/planflow', k: 'review', w: 'خطوة في سلسلة الاعتماد — الكود في الجسم' },
    { m: 'POST', p: '/me', k: 'self-state', w: 'ملف المستخدم لنفسه' },
    { m: 'PUT', p: '/me', k: 'self-state', w: 'ملف المستخدم لنفسه' },
    { m: 'PUT', p: '/prefs', k: 'self-state', w: 'تفضيلات المستخدم لنفسه' },
    { m: 'GET', p: '/prayer/prefs', k: 'self-state', w: 'مواقيت الصلاة وتفضيلاتها — قراءة للمستخدم نفسه' },
    { m: 'PUT', p: '/prayer/prefs', k: 'self-state', w: 'تفضيلات تنبيه الصلاة للمستخدم نفسه — self-state زي prefs (طلب المالك 2026-12-13)' },
    { m: 'POST', p: '/notifications', k: 'self-state', w: 'تعليم إشعار مقروء — صف المستخدم نفسه' },
    { m: 'POST', p: '/tasks', k: 'gate', w: 'فتح/تحريك مهمة — هذا مفتاح القفل نفسه' },
    { m: 'POST', p: '/taskproofs', k: 'append', w: 'إضافة دليل مهمة — إلحاق في task_proofs برقم شاشة وزرار' },
    { m: 'POST', p: '/guard/edits', k: 'gate', w: 'موافقة/رفض تعديل معلّق — قاعدة الأربع عيون' },
    { m: 'POST', p: '/intake', k: 'append', w: 'استقبال طلب جديد — إلحاق فقط' },
    { m: 'POST', p: '/attachments', k: 'append', w: 'رفع مرفق — إلحاق فقط' },
    { m: 'POST', p: '/documents/upload', k: 'append', w: 'رفع مستند — إلحاق صف جديد في المستودع، مش تعديل على بيانات موجودة (إصلاح 2026-12-19: الرفع كان بيتقفل بمرجع مهمة)' },
    { m: 'POST', p: '/driver/points', k: 'append', w: 'نقاط تتبع السواق — إلحاق في track_points' },
    { m: 'POST', p: '/driver/load-photo', k: 'append', w: 'صورة التحميل — إلحاق مرفق' },
    { m: 'POST', p: '/driver/pod', k: 'append', w: 'إثبات التسليم — إلحاق مرفق' },
    { m: 'POST', p: '/driver/sos', k: 'append', w: 'بلاغ طوارئ — إلحاق بلاغ' },
    { m: 'POST', p: '/portal/credit-ack', k: 'self-state', w: 'إقرار حد ائتماني — العميل بيوقّع على حدّه هو (2026-12-19 بند ٣)' },
    { m: 'POST', p: '/hr/my-docs', k: 'append', w: 'رفع مستند الموظف — إلحاق مرفق في سجله (2026-12-19 بند ٨)' },
    { m: 'POST', p: '/bol', k: 'doc', w: 'إصدار/نسخة جديدة/توقيع مستند بوليصة — ليس تحريرًا على بيانات، ووثيقة يجب أن تصدر' }   // 2026-12-14 (قرار محمد عبر main): حارس المهمة للتحرير وليس للمستندات
  ];
  { const W = method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS';
    const _ps = '/' + p.join('/');
    const _allow = GUARD_ALLOW.find(a => a.m === method && (_ps === a.p || _ps.startsWith(a.p + '/')))
      // 2026-12-19 (قرار محمد): تعديل/لقطة على بند بالكود جوه المسار — للمراجعين، من غير X-Task-Ref
      || (/^\/tasks\/[^/]+\/(edit|proof-image)$/.test(_ps) && method === 'POST' && ['admin', 'executive', 'reviewer'].includes(String(u.role)) ? { m: 'POST', p: _ps, k: 'review', w: 'تعديل/لقطة على بند بالكود' } : null);
    const _actor = String(req.headers['x-actor'] || '').toLowerCase() === 'agent' ? 'agent' : 'human';
    const _aid = String(req.headers['x-agent-id'] || '').trim();
    const _refH = String(req.headers['x-task-ref'] || '').trim();
    let _ref = _refH, _autoRef = null, _autoErr = '';
    // 2026-12-19: جدول audit مش فيه أعمدة executor/task_ref في كل البيئات، والكتابة كانت بتفشل بصمت فيضيع أثر الحارس كله.
    // بنجرّب الكتابة الكاملة، ولو الأعمدة مش موجودة بنكتب السبعة ونسيب المنفّذ ومرجع المهمة جوه detail.
    const _logw = (action, code, detail) => { const _d = Object.assign({}, detail || {}, { executor: _actor, task_ref: _ref || null }); try { D.db.prepare("INSERT INTO audit(at,user,action,entity,code,detail,ip,executor,task_ref) VALUES (datetime('now'),?,?,?,?,?,?,?,?)").run(String(u.username||''), action, String(p[0]||''), String(code||''), JSON.stringify(_d), String(clientIp(req)||''), _actor, _ref); } catch (e) { try { D.db.prepare("INSERT INTO audit(at,user,action,entity,code,detail,ip) VALUES (datetime('now'),?,?,?,?,?,?)").run(String(u.username||''), action, String(p[0]||''), String(code||''), JSON.stringify(_d), String(clientIp(req)||'')); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'server.js:2661' });} } };
    // 2026-12-19: تفضيل «بيانات العرض» شخصي مش تعديل بيانات — مستثنى من حارس مرجع المهمة
    if (W && !String(_ps || '').includes('demo-pref')) {
      if (_actor === 'agent' && !_aid) { _logw('task_ref_denied', '', { why: 'agent بدون X-Agent-Id', path: _ps }); throw new HttpErr(400, 'أي وكيل يجب أن يرسل X-Agent-Id مع الطلب — لا يمر مفتاح بدون مرجع مهمة.'); }
      let _exc = null;
      if (!_allow && _actor !== 'agent') { try { const r = D.db.prepare("SELECT v FROM settings WHERE k='task_ref_exception'").get(); const arr = r ? JSON.parse(String(r.v).replace(/^\"|\"$/g, '')) : []; _exc = (Array.isArray(arr) ? arr : []).find(x => x && x.prefix && (_ps === x.prefix || _ps.startsWith(x.prefix + '/')) && (!x.method || x.method === method) && x.expires_at && Date.parse(x.expires_at) > Date.now()) || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2666' });} }
      if (_allow) { _logw('open_' + _allow.k, _ps, { method, agent: _aid || null }); }
      else if (_exc) { _logw('admin_exception', _ps, { method, name: _exc.name, expires_at: _exc.expires_at, approved_by: _exc.approved_by || null, reason: _exc.reason || null }); }
      else {
        let _mode = 'on'; try { const r = D.db.prepare("SELECT v FROM settings WHERE k='task_ref_guard'").get(); const v = r ? String(r.v).replace(/^\"|\"$/g,'') : 'on'; _mode = ['on','log','off'].includes(v) ? v : 'on'; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2670' });}
        // بند ٤٧ (قرار أ): المهمة الآلية وحارسها للموظفين بس — كتابة الحساب الخارجي ما بتعملش صف في المهام
        if (_mode !== 'off' && !EXT_ROLES_CK.includes(String(u.role))) { try {
          if (_ref) {   // 2026-12-14 (إصلاح عيب): مرجع مهمة مقفولة أو غير موجود قادم من الواجهة لا يرفض الحفظ — نستبدله بمهمة آلية جديدة
            try { const _chk0 = D.getRow('tasks', _ref); if (!_chk0 || !['جديدة','قيد التنفيذ','بانتظار الاعتماد'].includes(String(_chk0.status || ''))) { try { _logw('task_ref_stale', _ref, { why: _chk0 ? 'closed' : 'not_found', status: _chk0 ? _chk0.status : null, path: _ps }); } catch (e0) { require('./procsafe').note('swallowed_read', e0, { where: 'server.js:2674' });} _ref = ''; _autoRef = ''; } } catch (e0) { require('./procsafe').note('swallowed_read', e0, { where: 'server.js:2674' });}
          }
          if (!_ref) { try { const OP = require('./optask'); const cand = OP.resolve(p, u); if (cand) { _ref = OP.ensure(cand.key); _autoRef = cand.key; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2676' });} }
          if (!_ref) {   // 2026-12-14: مهمة آلية للتعديل بدل رفض الحفظ من الواجهة (أمر المالك)
            try { const OP2 = require('./optask'); const _LBL = { trucks: 'شاحنة', trailers: 'مقطورة', parties: 'طرف', operations: 'عملية', offers: 'طلب', clients: 'عميل', suppliers: 'مورد', drivers: 'سائق', users: 'مستخدم', docs: 'مستند', settings: 'إعدادات', tasks: 'مهمة', rent_bills: 'فاتورة إيجار', expenses: 'مصروف' }; const _tt = String(req.headers['x-task-title'] || '').trim() || ('تعديل ' + (_LBL[String(p[0] || '')] || String(p[0] || '')) + (p[1] ? ' ' + String(p[1]) : '') + ' (آلي من الواجهة)'); _ref = OP2.ensureEdit(_tt, _ps); _autoRef = 'edit:' + _ref; try { res.setHeader('X-Task-Ref-Auto', _ref); } catch (e1) { require('./procsafe').note('swallowed_read', e1, { where: 'server.js:2678' });} _logw('task_ref_autocreate', _ref, { title: _tt, path: _ps, method }); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:2678' }); _autoErr = String((e2 && e2.message) || e2).slice(0, 160); try { _logw('task_ref_autocreate_fail', '', { err: _autoErr, path: _ps }); } catch (e3) { require('./procsafe').note('swallowed_read', e3, { where: 'server.js:2678' });} }
          }
          if (!_ref) { _logw('task_ref_denied', '', { why: 'no_ref', method, path: _ps, agent: _aid || null }); const e = new HttpErr(428, 'التعديل مقفول: افتح مهمة أولًا وأرسل رقمها في هيدر X-Task-Ref. لا مهمة = لا تعديل.'); e.extra = { need_task_ref: true }; throw e; }
          const tk = D.getRow('tasks', _ref);
          if (!tk) { _logw('task_ref_denied', _ref, { why: 'not_found', path: _ps }); const e = new HttpErr(404, 'مرجع المهمة غير موجود: ' + _ref); e.extra = { task_ref: _ref }; throw e; }
          if (!['جديدة','قيد التنفيذ','بانتظار الاعتماد'].includes(String(tk.status || ''))) { _logw('task_ref_denied', _ref, { why: 'closed', status: tk.status, path: _ps }); const e = new HttpErr(403, 'المهمة ' + _ref + ' مقفولة (' + tk.status + ') — افتح مهمة جديدة للتعديل.'); e.extra = { task_ref: _ref, task_status: tk.status }; throw e; }
          const _miss = GUARD_REQ9.filter(f => !String(tk[f] == null ? '' : tk[f]).trim());
          if (_miss.length) { _logw('task_ref_incomplete', _ref, { missing: _miss, path: _ps }); }   // 2026-12-19 (قرار المستخدم): التعليق مش تنفيذ — الحقول السبعة بتتفحص على تغيير الحالة للتنفيذ/الإغلاق بس (taskproof)، مش على أي كتابة
          try { const _st = D.reqCtx.getStore(); if (_st) { _st.task_ref = _ref; _st.executor = _actor; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2686' });}
          if (_autoRef && String(_autoRef).indexOf('edit:') === 0 && !res.__dzAutoClose) { res.__dzAutoClose = 1; res.on('finish', function () { try { if (res.statusCode < 400) D.db.prepare("INSERT INTO action_log (at,user_id,username,role,surface,action,entity,entity_id,item_code,detail,ok) VALUES (datetime('now'),0,'system:auto-close','service','script','edit_task_closed_noop','tasks',?,?,?,1)").run(String(_ref), String(_ref), JSON.stringify({ note: 'إقفال تلقائي متوقف بقرار المالك 19 ديسمبر: الحالة بتتغير بس بسحب المستخدم', code: String(_ref) })); } catch (e5) { require('./procsafe').note('swallowed_write', e5, { where: 'server.js:2687' });} }); }
          _logw('task_ref_write', _ps, { method, agent: _aid || null, auto_ref: _autoRef || undefined, mode: _mode });
        } catch (e) { if (_mode === 'log') { _logw('guard_would_block', _ref || '', { why: e.message, status: e.status || null, path: _ps, method, agent: _aid || null }); } else { throw e; } } } else { _logw('guard_off_write', _ps, { method }); }
      }
    } }
  if (p[0] === 'guard' && (method === 'GET' || (method === 'POST' && p[1] === 'edits'))) {   // 2026-12-13: جرد القفل + الطلبات الناقصة + تدقيق الكتابات
    if (!['admin', 'owner'].includes(String(u.role))) throw forbid();
    if (p[1] === 'changes') {   // 2026-12-13: شاشة سجل التعديلات — صف لكل حقل اتغيّر
      const qs = new URL(url, 'http://x').searchParams;
      const lim = Math.min(Math.max(parseInt(qs.get('limit') || '200', 10) || 200, 1), 500);
      const wh = ["action IN ('field_diff','admin_exception','guard_off_write')"], args = [];
      if (qs.get('entity')) { wh.push('entity = ?'); args.push(String(qs.get('entity'))); }
      if (qs.get('user')) { wh.push('user = ?'); args.push(String(qs.get('user'))); }
      if (qs.get('task_ref')) { wh.push('task_ref = ?'); args.push(String(qs.get('task_ref'))); }
      if (qs.get('from')) { wh.push('at >= ?'); args.push(String(qs.get('from')) + ' 00:00:00'); }
      if (qs.get('to')) { wh.push('at <= ?'); args.push(String(qs.get('to')) + ' 23:59:59'); }
      const rows = D.db.prepare('SELECT id, at, user, executor, action, entity, code, task_ref, detail FROM audit WHERE ' + wh.join(' AND ') + ' ORDER BY id DESC LIMIT ' + lim).all(...args);
      const out = [];
      for (const r of rows) {
        let dd = {}; try { dd = JSON.parse(String(r.detail || '{}')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2706' }); dd = {}; }
        const actor = String(r.executor || 'human') === 'agent' ? 'agent' : 'human';
        const list = Array.isArray(dd.fields) ? dd.fields : [];
        if (!list.length) out.push({ id: r.id, at: r.at, user: r.user, actor: actor, action: r.action, entity: r.entity, code: r.code, field: '', before: '', after: '', task_ref: r.task_ref || dd.task_ref || '', reason: dd.reason || '' });
        else for (const f of list) out.push({ id: r.id, at: r.at, user: r.user, actor: actor, action: r.action, entity: r.entity, code: r.code, field: f.f || '', before: f.before == null ? '' : String(f.before), after: f.after == null ? '' : String(f.after), kind: f.kind || '', task_ref: r.task_ref || dd.task_ref || '', reason: dd.reason || '' });
      }
      return send(res, 200, { count: out.length, rows: out }), true;
    }
    if (p[1] === 'allow') return send(res, 200, { count: GUARD_ALLOW.length, allow: GUARD_ALLOW, guard_on: (() => { try { const r = D.db.prepare("SELECT v FROM settings WHERE k='task_ref_guard'").get(); return !(r && String(r.v).replace(/^\"|\"$/g,'') === 'off'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2694' }); return true; } })() }), true;
    if (p[1] === 'incomplete') { const rows = D.db.prepare("SELECT code,title,status,req_text,sec_audience,sec_sensitive,sec_level,close_criteria,origin_source,origin_ref,target_output,target_receiver FROM tasks WHERE status IN ('جديدة','قيد التنفيذ','بانتظار الاعتماد')").all(); const inc = rows.map(r => ({ code: r.code, title: r.title, status: r.status, missing: GUARD_REQ9.filter(f => !String(r[f] == null ? '' : r[f]).trim()) })).filter(r => r.missing.length); return send(res, 200, { count: inc.length, open_total: rows.length, tasks: inc }), true; }
    if (p[1] === 'changelog') {   // 2026-12-13: سجل التعديلات — كل كتابة: مين، human/agent، مرجع المهمة، المسار
      const qs = new URL(url, 'http://x').searchParams;
      const lim = Math.min(Math.max(parseInt(qs.get('limit') || '100', 10) || 100, 1), 500);
      const wh = ["action IN ('task_ref_write','task_ref_denied','open_append','open_self-state','open_gate','open_session','admin_exception','guard_off_write','field_diff')"]; const args = [];
      if (qs.get('entity')) { wh.push('entity = ?'); args.push(String(qs.get('entity'))); }
      if (qs.get('code')) { wh.push('code = ?'); args.push(String(qs.get('code'))); }
      if (qs.get('executor')) { wh.push('executor = ?'); args.push(String(qs.get('executor'))); }
      if (qs.get('task_ref')) { wh.push('task_ref = ?'); args.push(String(qs.get('task_ref'))); }
      if (qs.get('from')) { wh.push('at >= ?'); args.push(String(qs.get('from'))); }
      if (qs.get('to')) { wh.push('at <= ?'); args.push(String(qs.get('to'))); }
      const rows = D.db.prepare('SELECT id, at, user, executor, action, entity, code, task_ref, detail FROM audit WHERE ' + wh.join(' AND ') + ' ORDER BY id DESC LIMIT ' + lim).all(...args);
      return send(res, 200, { count: rows.length, rows }), true; }
    if (p[1] === 'edits') {   // 2026-12-13: قاعدة الأربع عيون — التعديلات المعلقة
      if (!['admin', 'owner'].indexOf(String(u.role)) >= 0 && ['admin', 'owner'].indexOf(String(u.role)) < 0) throw forbid();
      if (method === 'GET') { const rows = D.db.prepare("SELECT id,at,entity,code,user,task_ref,fields,status,approved_by,approved_at FROM edit_approvals WHERE status='معلق' ORDER BY id DESC LIMIT 100").all(); return send(res, 200, { count: rows.length, rows }), true; }
      if (method === 'POST' && p[2] && (p[3] === 'approve' || p[3] === 'reject')) {
        const id = Number(p[2]);
        if (p[3] === 'reject') { const r = D.db.prepare('SELECT status FROM edit_approvals WHERE id=?').get(id); if (!r) throw nf(); D.db.prepare("UPDATE edit_approvals SET status='مرفوض', approved_by=?, approved_at=datetime('now') WHERE id=?").run(u.username, id); return send(res, 200, { ok: true, id, status: 'مرفوض' }), true; }
        const out = D.applyApproved(id, u.username);
        return send(res, 200, { ok: true, applied: out }), true;
      }
    }
    if (p[1] === 'audit') { const g = D.db.prepare("SELECT action, executor, COUNT(*) AS n FROM audit WHERE at >= datetime('now','-1 day') AND action IN ('task_ref_write','task_ref_denied','open_session','open_append','open_self-state','open_gate','guard_off_write') GROUP BY action, executor ORDER BY action").all(); const last = D.db.prepare("SELECT at, user, action, entity, code, executor, task_ref, detail FROM audit WHERE action IN ('task_ref_write','task_ref_denied') ORDER BY id DESC LIMIT 20").all(); return send(res, 200, { since: '24h', counts: g, recent: last }), true; }
  }
  if (u.role === 'driver' && require('./codes').pvLocked(u) && !(p[0] === 'driver' && p[1] === 'sos') && !['phone-verify', 'logout', 'meta', 'version', 'prefs', 'notifications'].includes(p[0])) throw new HttpErr(403, 'حسابك موقوف لحد ما تأكد رقم موبايلك. اطلب الكود من الشركة على واتساب.', { pv_locked: true });   // قفل السواق غير المؤكد (قرار محمد 2026-12-06)
  if (u.role === 'driver' && require('./drvapprove').pending(u) && !require('./drvapprove').allowPath(p)) throw new HttpErr(403, require('./drvapprove').MESSAGE, { pending_approval: true });   // بند 487: السواق غير المعتمد يدخل ويستنى — المفتوح في drvapprove.js
  { const VG = require('./guards').verifyGate(u, p, method); if (VG) throw new HttpErr(403, VG.msg, { need_verify: true }); }   // 2026-12-21 (قرار محمد): غير المتحقق يدخل ويشوف ويعمل نقلات، بس ميعملش عملية حساسة
  if (p[0] === 'library') {   // 2026-12-13: قسم المستندات (جدول docs) — قراءة للكل، كتابة/اعتماد للمالك والمدير
    const DL = require('./docslib');
    if (method === 'GET') {
      if (p[1]) { const d = DL.get(decodeURIComponent(p[1])); if (!d) throw nf('المستند غير موجود'); return send(res, 200, { doc: d }), true; }
      return send(res, 200, DL.list({ category: url.searchParams.get('category') || '', q: url.searchParams.get('q') || '' })), true;
    }
    if (method === 'POST' || method === 'PUT') {
      const b = await readBody(req, 4e6); const tr = String(req.headers['x-task-ref'] || '');
      try {
        if (method === 'POST') return send(res, 200, { doc: DL.create(u, b, tr) }), true;
        if (!p[1]) throw bad('اكتب كود المستند');
        return send(res, 200, DL.update(u, decodeURIComponent(p[1]), b, tr)), true;
      } catch (e) { if (e && e.status) throw new HttpErr(e.status, e.message); throw e; }
    }
    throw nf('طريقة غير مدعومة');
  }
  if (p[0] === 'sysstatus' && method === 'GET') {   // 2026-12-19 (مراجعة أمنية — بند ١٨): كان أي حساب داخل ينادي مسار بينفّذ أوامر git متزامنة (ls-remote بمهلة ٦ ثواني) — حجب العملية كلها. شريط الحالة للإدارة بس.
    if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!['admin', 'executive'].includes(String(u.role || ''))) throw forbid('شريط حالة النظام للإدارة بس');
    return send(res, 200, require('./sysstatus').strip()); }   // 2026-12-17 (أمر main): شريط حالة — كل رقم لحظة العرض
  if (p[0] === 'opsdaily') {   // UJ-SOP-8: لوحة التشغيل اليومية — قراءة بس، أرقام من بيانات التشغيل نفسها
    if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (['portal', 'driver', 'agent', 'supplier'].includes(String(u.role || ''))) throw forbid('لوحة التشغيل لفرق التشغيل');
    if (method !== 'GET') throw nf('طريقة غير مدعومة');
    const d = url.searchParams.get('date') || null;
    return send(res, 200, require('./opsdaily').build(d));
  }
  if (p[0] === 'releases') {   // UJ-IT-7: سجل الإصدارات — كل نشرة صف، وحكم المطابقة برود/تيست مكتوب زي ما اتقاس مش مخمّن
    if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!['admin', 'executive'].includes(String(u.role || ''))) throw forbid('سجل الإصدارات للإدارة بس');
    const RL = require('./releases');
    if (method === 'GET') return send(res, 200, RL.strip({ env: url.searchParams.get('env') || '', limit: +(url.searchParams.get('limit') || 50) })), true;
    if (method === 'POST') {
      if (String(u.role || '') !== 'admin') throw forbid('تسجيل نشرة للأدمن بس');
      const b = await readBody(req, 1e5);
      const r = RL.append(Object.assign({}, b || {}, { by: String((u && u.username) || '') }));
      if (!r.ok) throw new HttpErr(400, 'سجل الإصدارات رفض الصف: ' + (r.why || 'صف غير صالح'));
      return send(res, 200, r), true;
    }
    throw nf('طريقة غير مدعومة');
  }
  if (p[0] === 'doccenter') { if (await require('./doccenter').route({ req, res, p, method, u, send, readBody })) return true; }   // قسم التوثيق والقرارات (2026-12-12)
  if (p[0] === 'caps') { if (await require('./caps').route({ req, res, p, method, u, send, readBody })) return true; }   // الصلاحيات: جدول واحد ودالة واحدة (2026-12-12)
  if (p[0] === 'mytodo') { if (await require('./mytodo').route({ req, res, url, p, method, u, send })) return true; }
  if (p[0] === 'taskplan') { if (await require('./taskplan').route({ req, res, url, p, method, u, send })) return true; }   // المطلوب مني: قراءة + تعليم خلص + ملاحظة — المصدر data/mytodo.json (2026-12-12)
  require('./nightly').lightTick();   // فحص تعويضي خفيف للنسخة الليلية مع أي طلب مسجّل (51928975 عبر Main)
  if (p[0] === 'logout' && method === 'POST') {   // 2026-12-11: الخروج يقفل كل جلسات هذا المتصفح (sid وcsid) وليس الجلسة المختارة فقط
    const ck = parseCookies(req.headers.cookie);
    const toks = [ck.sid, ck.csid].filter(Boolean);
    const _lu = toks.map((t) => { try { return sessUser(t); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2792' }); return null; } }).filter(Boolean)[0];   // 2026-12-13: الخروج يلغي توكنات التحديث أيضًا
    // 2026-12-22 (مراجعة أمنية): الجلسات متخزنة هاش (newSession بيكتب D.th(tok))، والمسح كان بالتوكن الخام
    // فمابيطابقش أي صف — الخروج كان بيسيب الجلسة شغالة. بنمسح بالهاش.
    // أمر-١٩٣/٢ (2026-12-23): صفوف sessions القديمة متخزنة **خام** والجديدة **هاش** (newSession بيكتب D.th).
    // المسح بالهاش لوحده بيسيب الصف الخام شغال — بنمسح بالاتنين زي vaultgate.js:96: IN (الخام، الهاش).
    if (toks.length) { const keys = []; for (const t of toks) { keys.push(String(t)); try { const h = D.th(t); if (h && !keys.includes(h)) keys.push(h); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2797' });} } if (keys.length) { const q = 'DELETE FROM sessions WHERE token IN (' + keys.map(() => '?').join(',') + ')'; D.db.prepare(q).run(...keys); } }
    // LOGOUT-HASH-ONLY-KEEPS-OLD-SESSIONS (٢٥ ديسمبر ٢٠٢٦): المسح كان لتوكنات المتصفح ده بس،
    // فجلسة تانية على نفس الحساب (جهاز/متصفح تاني) كانت تفضل شغالة بعد الخروج.
    // القرار الآمن (main ٢٥ ديسمبر): الخروج يقفل كل جلسات الحساب.
    if (_lu) { try { D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(_lu.id); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:2801' }); } }
    // قرار main (٢٥ ديسمبر ٢٠٢٦): الخروج ما بيلغيش توكنات التحديث (auth_tokens).
    // توكن التحديث مستقل عن صف الجلسة (جدول لوحده، لكل جهاز، ٦٠ يوم) وبيستخدمه التطبيق،
    // فإلغاؤه من متصفح واحد بيقطع تكامل شغال. بند ٤٧٩ (سد جلسات حساب) بيتطبق في
    // endSessions (حذف الحساب/تغيير الباسورد/التعطيل) — هناك المكان الصح لإلغاء التوكنات.
    const clear = ['sid', 'csid'].filter((n) => ck[n]).map((n) => `${n}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`);
    return send(res, 200, { ok: true }, clear.length ? { 'Set-Cookie': clear } : {});
  }
  // وضع العرض (demo_mode): جلسة الأدمن فقط — وليس إعدادًا عامًا
  if (p[0] === 'demo') {
    const dm = require('./demomode').state(D);
    let isAdmin = (u.role === 'admin'); try { if (!isAdmin && require('./itperms').isOwner(u)) isAdmin = true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2812' });}
    dm.enforce();
    if (method === 'GET') { const devQ = String(url.searchParams.get('dev') || '') === '1'; return send(res, 200, { on: dm.on(), allow: dm.allow(), admin: !!isAdmin, warn: (isAdmin && devQ) ? dm.warn() : [] }); }   // 2026-12-11: التحذيرات بـ?dev=1 بس
    if (method === 'POST' && p[1] === 'on') {
      if (!isAdmin) throw new HttpErr(403, 'وضع العرض للأدمن فقط');
      if (!dm.allow()) throw new HttpErr(403, 'وضع العرض مقفول (demo_allow=0).');
      dm.set(u.token, 1); D.audit(u.username, 'demo_mode', 'sessions', 'on');
      return send(res, 200, { ok: true, on: true });
    }
    if (method === 'POST' && p[1] === 'off') {
      dm.set(u.token, 0); D.audit(u.username, 'demo_mode', 'sessions', 'off');
      return send(res, 200, { ok: true, on: false });
    }
    throw nf();
  }
  if (p[0] === 'lockdown') {
    if (method === 'GET') { const r = lockdownRow(); return send(res, 200, { on: lockdownOn(), at: r ? r.at : null, by: isLockOwner(u) && r ? r.by_user : undefined, note: r ? r.note : undefined, can_toggle: isLockOwner(u) }); }
    if (method === 'POST') { if (!isLockOwner(u)) throw forbid('الإغلاق الطارئ للمالك فقط'); const b = await readBody(req); reauth(u, b); const on = b.on === true; const note = String(b.note || '').trim().slice(0, 200); if (on && note.length < 3) throw bad('اكتب سبب الإغلاق (3 أحرف على الأقل)');
      D.db.prepare("INSERT INTO sys_flags(k,v,by_user,at,note) VALUES('lockdown',?,?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, by_user=excluded.by_user, at=excluded.at, note=excluded.note").run(on ? '1' : '0', u.username, new Date().toISOString(), note); D.audit(u.username, on ? 'lockdown_on' : 'lockdown_off', 'settings', 'lockdown', { note }); return send(res, 200, { on }); }
  }
  if (lockdownOn() && method !== 'GET' && p[0] !== 'logout' && !isLockOwner(u)) throw new HttpErr(503, 'النظام في وضع الإغلاق الطارئ: الكتابة متوقفة مؤقتاً (القراءة فقط متاحة).');
  if (u.role === PG.ROLE) PG.wrapRes(res, u, p);   // شريك الشركة: الأرقام الحساسة غير الممنوحة بتتخفي من كل رد قبل ما يخرج
  // ME-WHOAMI (٣١ ديسمبر ٢٠٢٦): GET /api/me كان مالهوش راوت — أي حساب موظف (مبيعات · عمليات · محاسب · أدمن)
  //   كان بياخد ٤٠٣ «غير مسموح لك بهذه العملية» على مسار «مين أنا»، لأن الطلب كان بيسقط على الراوتر العام.
  //   الرد بيوصف الجلسة نفسها بس (مفيش أي بيانات فلوس أو أطراف).
  if (p[0] === 'me' && !p[1] && method === 'GET') {
    if (!u) throw new HttpErr(401, 'سجّل الدخول الأول.', { code: 'AUTH_REQUIRED' });
    let perms = null; try { perms = JSON.parse(u.perms || 'null'); } catch (e) { perms = null; }
    return send(res, 200, { ok: true, user: { id: u.id, username: u.username, name: u.name || u.username, role: u.role, party: u.party || null, active: u.active == null ? 1 : u.active, perms } }), true;
  }
  if (p[0] === 'meta') { const wa = wrongApp(req, u); if (wa) return send(res, 403, wa), true; }   // 403 من غير مسح الجلسة؛ الواجهة بتحوّل للتطبيق الصح
  if (p[0] === 'meta') {   // h58: هذا الرد نحو ٢٥٠ كيلو ويأتي مع كل شاشة — يُجهز ويُضغط مرة ويُخزن حتى تتغير البيانات
    const key = u.id + '|' + u.role + '|' + (u.totp_enabled ? 1 : 0) + '|' + D.getVersion() + '|' + (u.role === 'admin' ? (() => { try { return JSON.stringify(require('./nightly').alertState()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2844' }); return '-'; } })() : '') + '|' + (() => { try { return require('./fintestkey').status().active ? '1' : '0'; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2844' }); return '0'; } })();   // بند 433: تغيّر حالة مفتاح التقارير المالية (تفعيل/انتهاء) يكسر كاش الـmeta فورًا
    const _dzTB = _dzProf() ? process.hrtime.bigint() : null;
    let hit = META_CACHE.get(key);
    const _dzCacheHit = !!hit;
    if (!hit) { const mm = metaFor(u); if (u.role === 'admin') { try { mm.backup_alert = require('./nightly').alertState(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2848' });} } const str = JSON.stringify(mm); hit = { str, gz: gzSend(str) }; META_CACHE.set(key, hit); if (META_CACHE.size > 80) META_CACHE.clear(); }
    if (_dzTB) { req._dzT1 = 1; const _build = _dzMs(_dzTB); try { res.setHeader('X-DZ-T', ['auth=' + (req._dzAuthMs||0).toFixed(1), 'touch=' + (req._dzTouchMs||0).toFixed(1), 'build=' + _build.toFixed(1), 'cache=' + (_dzCacheHit?1:0), 'total=' + _dzMs(req._dzT0).toFixed(1)].join('; ')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2849' });} }
    const ae = (res.req && res.req.headers && res.req.headers['accept-encoding']) || '';
    if (hit.gz && /\bgzip\b/.test(ae)) { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Encoding': 'gzip', 'Vary': 'Accept-Encoding', 'Content-Length': hit.gz.length }); return res.end(hit.gz); }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); return res.end(hit.str);
  }
  // حد معدل الطلبات لكل مستخدم مسجّل دخول: قراءة 600 في الدقيقة، كتابة 120، ومسارات حساسة (مستخدمين، إعدادات، مفتاح الشيت، كلمة المرور، النسخ الاحتياطي) 20
  { const sens = ['users', 'settings', 'sheet-key', 'password', 'backup', 'restore'].includes(p[0]); const cls = sens && method !== 'GET' ? 'sens' : method === 'GET' ? 'read' : 'write'; const lim = { sens: 20, write: 120, read: 600 }[cls];
    if (rateHit(u.id + '|' + cls, lim)) { D.audit(u.username, 'rate_limited', 'api', p[0] || '', { cls, method }); throw new HttpErr(429, 'طلبات كثيرة في وقت قصير. يُرفع الحجب تلقائيًا بعد دقيقة تقريبًا، ولا حاجة لفعل شيء — انتظر قليلًا واضغط «حاول تاني».'); } }
  // 2026-12-08: زر الطوارئ (driver/sos) يمر قبل بوابة تغيير كلمة المرور المؤقتة — السواق مسجل دخول والبلاغ يُسجل على سجله هو، ولا يمكن أن تُقفل استغاثة بسبب الباسورد
  const PRE_MC = p[0] === 'password' || (p[0] === 'driver' && p[1] === 'sos');
  if (u.must_change && !PRE_MC && !FAST_LOGIN()) return send(res, 403, { error: 'يجب تغيير كلمة المرور المؤقتة أولاً', must_change: true });
  // 2026-12-24 (أمر-٣٠٥ + تعليمات محمد): البوابة تمنع **إنشاء الطلبات** بس — مش كل نداء.
  // /api/me والمستندات ورفع الملفات لازم تشتغل للمتقدم، وterms/accept مسموح دائمًا.
  const _termsBlock = (Number(u.terms_need) === 1 && method === 'POST') && ((p[0] === 'portal' && p[1] === 'requests') || (p[0] === 'me' && p[1] === 'requests'));   // 2026-12-24 (مراجعة كلود): طلب المتقدّم me/requests وقبول العرض portal/requests/:code/offers/:id كمان
  if (_termsBlock) return send(res, 403, { error: 'يجب الموافقة على شروط الخدمة قبل إنشاء طلب نقل.', need_terms_accept: true, terms_version: require('./onboard').TERMS_VERSION, terms_url: require('./onboard').TERMS_URL });
  if (p[0] === 'prefs' && method === 'PUT') {   // 2026-12-14: لا 200 كاذبة — المفتاح الغريب يُرفض باسمه، ولا تغيير = changed:false بدون كتابة
    const b = await readBody(req); const cur = prefsOf(u);
    const _unk = Object.keys(b || {}).filter((k) => !(k in PREFS));
    if (_unk.length) { try { D.audit(u.username, 'prefs_unknown_key', 'users', u.username, { keys: _unk }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:2867' });} throw bad('مفتاح تفضيل غير معروف: ' + _unk.slice(0, 5).join('، ') + ' — لم يتغير أي شيء.'); }
    let _touched = false;
    for (const [k, ok] of Object.entries(PREFS)) if (k in b) { if (!ok.includes(b[k])) throw bad('قيمة غير صحيحة'); if (cur[k] !== b[k]) { cur[k] = b[k]; _touched = true; } }
    if (!_touched) return send(res, 200, { ok: true, changed: false, prefs: cur, note: 'لم يتغير أي تفضيل — لم يُحفظ شيء.' });
    D.db.prepare('UPDATE users SET prefs=? WHERE id=?').run(JSON.stringify(cur), u.id);
    try { D.bump(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2872' });}   // 2026-12-21: كاش /api/meta مفتاحه نسخة البيانات — من غير bump التفضيل الجديد مايوصلش للعميل، وboot بيرجّع اللغة القديمة بعد الريلود (عيب تبديل EN→عربي)
    D.audit(u.username, 'prefs', 'users', u.username, { prefs: cur });
    return send(res, 200, { ok: true, changed: true, prefs: cur });
  }
  if (await require('./reportblock').serve({ req, res, p, method, u, send, readBody, bad, nf })) return;
  if (await require('./drvsos').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;
  if (await require('./iceservers').route({ res, p, method, u, send, forbid })) return;   // TURN/STUN: اعتماد مؤقت للعميل — السر من البيئة بس
  if (await require('./share').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf, HttpErr, ip: clientIp(req) })) return;   // 2026-12-15 (عقد المشاركة): share/start · ping · stop · mine · live   // 2026-12-15: تنبيهات طوارئ السواقين (داشبورد: /api/sos)   // RB-1 (2026-12-12): الإبلاغ عن رسالة + حجب مستخدم في محادثة الرحلة (تيست)
  if (await NT.route({ req, res, p, method, u, send, readBody, bad, nf, forbid })) return;
  // 2026-12-21 (تدقيق): moneyaudit كان موديول كامل مش متوصل — فحص مسار الفلوس (قراءة فقط، ما بيكتبش).
  if (p[0] === 'money-audit') { if (await require('./moneyaudit').route({ res, p, method, u, send, forbid, nf })) return true; }
  // 2026-12-21 (قرار main): ملكية العميل (بند ٣٨٥) — راوت + store على parties.
  // 2026-12-21 (قرار محمد): استرجاع حساب المالك — أكواد + إيميل احتياطي، ممنوع SMS، و٢٤ ساعة تأخير قبل التفعيل، وكل محاولة متسجلة.
  if (p[0] === 'owner-recovery') { if (await require('./ownerrecovery').route({ req, res, p, method, u, send, readBody, forbid, nf, ip: clientIp(req) })) return true; }
  if (p[0] === 'customer-owner') { if (await require('./customerowner').route({ req, res, p, method, u, send, readBody, forbid, nf })) return true; }
  // 2026-12-21 (تدقيق): ownerbackup كان موديول كامل مش متوصل — نسخة مشفرة من داخل النظام (بند ١٢٤). للمالك بس.
  if (p[0] === 'owner-backup') {
    const _ob = require('./ownerbackup');
    if (!require('./backupx').isOwner(u)) throw forbid('نسخة المالك المشفرة للمالك فقط');
    if (method === 'GET') {
      let files = []; try { files = require('node:fs').readdirSync(_ob.dirOf(D)).filter((f) => /\.dzbk$/.test(f)).sort().slice(-20); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2892' }); files = []; }
      return send(res, 200, { reminder: _ob.reminder(D), files, min_password: _ob.MIN_PW, remind_days: _ob.REMIND_DAYS }), true;
    }
    const _b = await readBody(req, 8192);
    if (method === 'POST' && p[1] === 'create') return send(res, 200, _ob.create(D, { passphrase: String(_b.passphrase || ''), user: u.username })), true;
    if (method === 'POST' && p[1] === 'verify') return send(res, 200, _ob.verify(D, String(_b.name || ''), String(_b.passphrase || ''))), true;
    if (method === 'POST' && p[1] === 'downloaded') return send(res, 200, { ok: _ob.markDownloaded(D, String(_b.name || ''), u.username) }), true;
    throw nf();
  }
  // 2026-12-21: عدّادات بوابات التحقق (off / warn / block) لكل بوابة — للإدارة والمالك.
  if (p[0] === 'warn-gates' && method === 'GET') {
    if (!['admin', 'executive'].includes(String(u && u.role))) throw forbid('عدّادات بوابات التحقق للإدارة');
    return send(res, 200, { gates: require('./warngate').list() }), true;
  }   // الإشعارات لكل أنواع الحسابات
  if (await require('./adhan').route({ req, res, p, method, u, send, readBody, bad })) return;   // مواقيت الصلاة: تفضيلات + اختبار (2026-12-07)
  if (await require('./guide').route({ req, res, url, p, method, u, send, readBody, bad })) return;   // لوحة الدليل التفاعلي لكل الأدوار
  if (await require('./tour').route({ req, res, url, p, method, u, send, readBody, bad })) return;   // الجولات التفاعلية
  if (await require('./featurecat').route({ req, res, url, p, method, u, send, readBody, bad })) return;   // صفحات المميزات لكل دور (بند ١٥)
  if (await require('./payterms').route({ req, res, p, method, u, send, readBody, bad, ctx: { ip: clientIp(req) } })) return;   // سجل قبول شروط الدفع بإصدار (بند فلوس ٦)
  if (await require('./indicative').route({ req, res, p, method, u, send, readBody, bad })) return;   // السعر الاسترشادي — التشغيل والإدارة بس (بند فلوس ٩)
  if (await require('./social').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf, prepare })) return;   // توثيق صفحات التواصل: أي مستخدم مسجّل، قبل بوابات الأدوار
  // p54h43: صاحب سجل السائق (مالك سايق من البوابة أو السائق نفسه) يفتح مرفقات سجله هو فقط — قبل بوابة الأدوار
  // 2026-12-21 (طلب محمد عبر Main): أرشيف المستندات — كل المرفقات في مكان واحد، قراءة بس.
  //   مسار منفصل عن /api/library الموجود (docslib · جدول docs) — ده على جدول attachments.
  if (method === 'GET' && p[0] === 'docarchive') {
    if (u.role === PT.ROLE || u.role === DR.ROLE) throw forbid();
    const qq = (k) => String(url.searchParams.get(k) || '').trim();
    const w = ['1=1'], a = [];
    if (qq('entity')) { w.push('entity=?'); a.push(qq('entity')); }
    if (qq('by')) { w.push('created_by=?'); a.push(qq('by')); }
    if (qq('from')) { w.push('substr(created_at,1,10)>=?'); a.push(qq('from')); }
    if (qq('to')) { w.push('substr(created_at,1,10)<=?'); a.push(qq('to')); }
    if (qq('q')) { w.push('(name LIKE ? OR ref_code LIKE ? OR kind LIKE ?)'); a.push('%' + qq('q') + '%', '%' + qq('q') + '%', '%' + qq('q') + '%'); }
    let rows = [];
    try { rows = D.db.prepare('SELECT id,entity,ref_code,kind,name,mime,size,created_at,created_by,review FROM attachments WHERE ' + w.join(' AND ') + ' ORDER BY id DESC LIMIT 800').all(...a); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2898' }); rows = []; }
    const EXL = require('./extras'), out = [];
    for (const r of rows) {
      const def = M.entities[r.entity];
      if (def && !(def.read || []).includes(u.role)) continue;          // نفس صلاحية الكيان
      try { const rr = D.getRow(r.entity, r.ref_code); if (rr && !EXL.canSeeRow(r.entity, rr, u)) continue; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2931' }); }   // نفس نطاق الرؤية
      out.push(r);
    }
    const byEnt = {}; for (const r of out) byEnt[r.entity] = (byEnt[r.entity] || 0) + 1;
    return send(res, 200, { rows: out, total: out.length, by_entity: byEnt }), true;
  }
  if (method === 'GET' && p[0] === 'attachments' && p[2] === 'file' && (u.role === PT.ROLE || u.role === DR.ROLE)) {
    const a = D.db.prepare('SELECT * FROM attachments WHERE id=?').get(+p[1]);
    const own = !!a && a.entity === 'drivers' && ((u.role === PT.ROLE && !!D.db.prepare('SELECT 1 FROM drivers WHERE code=? AND user_id=?').get(String(a.ref_code || ''), u.id)) || (u.role === DR.ROLE && String(u.party || '') === String(a.ref_code || '')));
    if (!own) throw nf('المرفق غير موجود');
    if (require('./docacl').legacyGate({ u, a, ip: (req.socket && req.socket.remoteAddress) || null, forbid, send, res })) return;
    require('./extras').sendStored(res, url, a.stored, a.name || 'file', nf); return;
  }
  const CAR_SELF = (q) => q[0] === 'driver' && ['car-account', 'car-entries', 'repair-payments'].includes(q[1]);   // 2026-12-07: تطبيق الموبايل ينادي driver/* للوكيل وللمالك أيضًا
  const carOwner = u.role === PT.ROLE && CAR_SELF(p) && (() => { const pa = D.getRow('parties', u.party || ''); return !!pa && ['owner', 'supplier'].includes(PT.kindOf(pa)); })();   // مالك فرد: حسابه على عربيته هو، والعميل والمورد ما بيدخلوش من هنا
  // 2026-12-15 (عطل حقيقي): حساب طرف يعمل وكيلًا كان يأخذ 403 على /api/agent/* — البوابة كانت تسمح بمسارات البوابة فقط
  const _agentAcct = (() => { if (u.role !== PT.ROLE) return false; try { return !!D.db.prepare('SELECT 1 AS x FROM agents WHERE own_party=? OR code=? OR user_id=? LIMIT 1').get(String(u.party || ''), String(u.party || ''), u.id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:2919' }); return false; } })();
  // حساب الطرف لا يصل إلا لمسارات البوابة — ماعدا وضع السائق لمالك مربوط بسجل سائق (p54h41)
  // TEST-FILTER: صف واحد بالكود — مفيش قايمة ولا عدّاد
  // ٢٨ ديسمبر ٢٠٢٦ (أمر main): 'radar' اتضاف لقايمة العميل — رادار العميل (`radar/client`) كان مبني
  // في radar.js وبيرفض غير العميل، بس القايمة دي كانت بتقفله قبل ما يوصل، فالشاشة كانت ميتة.
  // رادار العمليات (`radar/empty-trucks`) بيفضل مقفول على أدوار العمليات من جوه radar.js نفسه.
  // 2026-12-30 (قرار محمد): المالك الحقيقي (role='portal' + ربط ملكية في الداتا) يعدّي على شاشات عربيته.
  const _OWN_SCREENS = ['maint-orders', 'truck-maint', 'workshop-quotes', 'workorders'];
  const _isOwnerAcct = u.role === PT.ROLE && _OWN_SCREENS.includes(String(p[0] || '')) && require('./ownerself').ownerSelf(u);
  // 2026-12-30 (قرار محمد): أنواع الحسابات الطرفية بتتحدد من الداتا — الخريطة في sidegate.js.
  const _sideOk = require('./sidegate').allow(String(p[0] || ''), u);
  if (!_sideOk && u.role === PT.ROLE && !_isOwnerAcct && !(_agentAcct && p[0] === 'agent') && !['password', 'portal', 'me', 'account', 'twoway', 'assist', 'doc-requests', 'doc-view', '2fa', 'deficit', 'prayer', 'legal', 'terms', 'uploads', 'load-board', 'training', 'client-errors', 'docscore', 'webauthn', 'radar', 'party-docs', 'client-docs', 'contacts', 'invite-links', 'attachments'].includes(p[0])   /* DOC-UPLOAD-PORTAL-403 (٣٠ ديسمبر ٢٠٢٦): extras.js:314 بيسند رفع البوابة (صور على طلباته هو)، وبوابة الرول هنا كانت بتمنعه قبل ما يوصل — ٤٠٣ «هذه الشاشة غير متاحة لنوع حسابك بوابة» */   /* UI-144: البصمة لكل دور (قاعدة محمد) — تسجيل البصمة للعميل بجلسة سارية بس */ && !(p[0] === 'driver' && u.role === 'portal' && D.db.prepare('SELECT 1 FROM drivers WHERE user_id=?').get(u.id)) && !carOwner) throw permErr(p, u.role);
  // p54h48: المساعد متاح لتطبيق السائق — حساب السائق لا يصل لغيره
  if (!_sideOk && u.role === DR.ROLE && !['password', 'driver', 'twoway', 'assist', 'doc-requests', 'doc-view', 'phone-verify', 'prayer', 'legal', 'terms', 'uploads', 'docs', 'training'].includes(p[0])) throw permErr(p, u.role);
  // APPLICANT-GETS-COMPLETE-CTA-NOT-409 (١ يناير ٢٠٢٧، قرار main): البوابة دي هي اللي بتوقف المتقدّم
  //   فعلًا (مش NO_PARTY — ده لحساب بوابة طرفه ضاع، وده عيب تاني). الرسالة كانت صح بس من غير مخرج:
  //   المستخدم يعرف إنه «بانتظار المراجعة» ومش عارف يعمل إيه. بقى الرد فيه complete_signup + مسار الاستكمال
  //   عشان الشاشة تفتحله خطوة الاستكمال بدل ما تقف. مفيش تخفيف للبوابة: نفس المنع بالحرف.
  if (u.role === OB.ROLE && !['password', 'me', 'legal', '2fa', 'terms'].includes(p[0])) {
    const _e = forbid('حسابك ما زال بانتظار مراجعة الشركة. سيُفعّل بمجرد المراجعة — كمّل بياناتك من شاشة استكمال التسجيل.');
    _e.code = 'SIGNUP_INCOMPLETE'; _e.extra = { complete_signup: true, next: '/#/signup/complete' };
    throw _e;
  }       // حساب تحت المراجعة: بياناته ومستنداته والنصوص القانونية فقط
  // وكيل ديزل: صفحته بس
  if (!_sideOk && u.role === AG.ROLE && !['password', 'agent', 'legal', 'terms'].includes(p[0]) && !CAR_SELF(p)) throw permErr(p, u.role);
  if (await require('./personsapi').route({ req, res, p, method, u, send, readBody, bad, forbid, nf, url })) return;   // personsapi-hook
  if (u.role === PG.ROLE && PG.gate({ p, method, u, url, res, send, readBody, bad, forbid, nf })) return;   // شريك الشركة (قرار 50289457/50300692 + اعتماد 8:04 م): المالك يمنح الشاشات والأرقام الحساسة بند بند، المنحة 90 يوم
  const ctx = { req, res, url, p, method, u, send, readBody, bad, forbid, nf, prepare };
  if (await require('./tenders').route(ctx)) return;   // WP-55: المناقصات — البنود والمراجعة والتقديم والنتيجة والتحويل لعقد
  // 2026-12-20 (بناء البنود المتناثرة): ٨ بنود UJ — كل موديول بيرجّع false لو المسار مش بتاعه
  if (await require('./i18nlists').route(ctx)) return;   // UJ-I18N-5: قيم قوايم meta بالإنجليزي
  if (await require('./docsen').route(ctx)) return;   // UJ-I18N-7: نسخة إنجليزية للمستند
  if (await require('./opproject').route(ctx)) return;   // بند ٤٩: نقلات المشروع وفلوسه (GET /api/projects/<code>/trips)
  if (await require('./maintorders').route(ctx)) return;   // UJ-MT-03: أمر صيانة
  // 2026-12-21 (بناء ٦ بنود): كل موديول بيرجّع false لو المسار مش بتاعه
  if (await require('./loadboard').route(ctx)) return;   // لوحة أحمال للملاك: حمل متاح + أخذ بموافقة
  if (await require('./tendersfeed').route(ctx)) return;   // ربط مناقصات حكومية تلقائي: مصدر + مطابقة مسارات
  if (await require('./sla').route(ctx)) return;   // مهلة استجابة (SLA) وتصعيد
  if (await require('./docverify').route(ctx)) return;   // تحقق آلي من السجل التجاري/البطاقة الضريبية (بوابة مقفولة افتراضيًا)
  if (await require('./workshopquotes').route(ctx)) return;   // طلب عروض صيانة من ورش متعددة
  if (await require('./vendorsuspend').route(ctx)) return;   // P40 VENDOR-SUSPEND: إيقاف/رفع إيقاف مزود بسبب
  if (await require('./vendorreadlog').route(ctx)) return;   // VENDOR-DATA-ISOLATION-UI-ACCESSLOG: سجل قراءة بيانات المزودين (مفاتيح بس)
  if (await require('./vendorportal').route(ctx)) return;   // VENDOR-SELF-ACCESS-DEAD-BRANCH: مساحة المزود /api/portal/vendor/* — طرفه من الجلسة
  if (await require('./vendorapproval').route(ctx)) return;   // P40 VENDOR-APPROVAL-BEFORE-ACTIVE: اعتماد/رفض مزود + تقرير تحت المراجعة
  if (await require('./vendordocs').route(ctx)) return;   // P40 VENDOR-DOC-EXPIRY-AUTO-SUSPEND: مستندات المزود بحالتها + تسجيل تاريخ الانتهاء + الجوب
  if (await require('./vendorcredit').route(ctx)) return;   // P40 VENDOR-CREDIT-LIMIT: سقف ائتمان المزود + بوابة التجاوز + تنبيه + تقرير
  if (await require('./vendortrucklinks').route(ctx)) return;   // P40 VENDOR-TRUCK-LINK-HISTORY: تاريخ ربط العربية بالمزود + نقل/فك
  if (await require('./vendorsettle').route(ctx)) return;   // P40 VENDOR-MONTH-END-SETTLEMENT: قفل تسوية آخر الشهر + قيد + كشف حساب
  if (await require('./vendorcatalog').route(ctx)) return;   // P40 VENDOR-CATALOG-SELF-UPDATE: كتالوج المزود + تدقيق تغييرات السعر
  if (await require('./vendorpurchase').route(ctx)) return;   // P40 UJ-VENDOR-15/16/17: طلب شراء واحد (قطعة · زيت · كاوتش) مربوط بعربية
  if (await require('./driverwage').route(ctx)) return;   // P40 DRIVER-MONEY-MISSING-3-OF-5: معاينة أجرة السواق + سدادها + مصروف الطريق
  if (await require('./vendorprice').route(ctx)) return;   // P40 VENDOR-PRICE-BY-REGION-CUSTOMER: قوايم أسعار المزود بأولوية معلنة
  if (await require('./vendorinvoice').route(ctx)) return;   // P40 VENDOR-INVOICE-REJECT-CORRECT: رفض/تصحيح فاتورة مزود + قيد عكسي
  if (await require('./vendorrefund').route(ctx)) return;   // P40 VENDOR-REFUND-REVERSAL: استرداد/عكس قيد على حساب مزود
  if (await require('./vendorroles').route(ctx)) return;   // P40 VENDOR-VS-MERCHANT-ROLE-SPLIT: دورين على نفس الحساب بصلاحيات مستقلة
  if (await require('./vendor3way').route(ctx)) return;   // P40 VENDOR-INVOICE-3WAY-MATCH: مطابقة فاتورة ↔ طلب ↔ استلام قبل الدفع
  if (await require('./drvtraining').route(ctx)) return;   // تدريب واختبار السواقين
  if (await require('./expsplit').route(ctx)) return;   // UJ-EXPS-8: مصروف على أكتر من نقلة
  if (await require('./veriflog').route(ctx)) return;   // UJ-VR-10: سجل التحقق لكل حساب
  if (await require('./drvrequests').route(ctx)) return;   // UJ-DRV-11: تقرير طلبات السواقين
  if (await require('./projaccess').route(ctx)) return;   // UJ-PROJ-07 + UJ-PROJ-05: التفويض بالنيابة وعزل المشاريع
  if (await require('./partnershares').route(ctx)) return;   // UJ-PTN-3: حصص الشركاء والنسب (المجموع ١٠٠٪)
  if (await require('./compcaps').route(ctx)) return;   // UJ-CP-2: سقف لكل نوع تعويض (مفيش سقف = مقفول)
  if (await require('./conflicts').route(ctx)) return;   // UJ-GV-8: تعارض المصالح والإفصاح (حارس الاعتماد)
  if (await require('./compapprove').route(ctx)) return;   // UJ-CP-3: مين بيعتمد التعويض (مسؤول لكل نوع)
  if (await require('./comppolicy').route(ctx)) return;   // UJ-CP-1: سياسة تعويضات معلنة (مسودة ← نشر ← أرشيف)
  if (await require('./govmeetings').route(ctx)) return;   // UJ-GV-1: اجتماعات وقراراتها (اعتماد بمحضر + قفل)
  if (await require('./invaccess').route(ctx)) return;   // UJ-INV-8: مين يشوف أرقام المستثمرين (منحة بمدة)
  if (await require('./profitdist').route(ctx)) return;   // UJ-GV-3: توزيع الأرباح على حصص الشركاء
  if (await require('./invprospects').route(ctx)) return;   // UJ-INV-3: المستثمر المحتمل (مراحل + سبب للقفز)
  if (await require('./uploadlimits').route(ctx)) return;   // ADMIN-UPLOAD-LIMIT-MISMATCH: حدود الرفع من مصدر واحد
  if (await require('./disputeins').route(ctx)) return;   // UJ-DISP-07-1: تلف البضاعة والتأمين
  if (await require('./incidentscen').route(ctx)) return;   // UJ-DISP-11-4/5/6/10/11: مسار دليل سيناريوهات التشغيل الخمسة
  if (await require('./socialauto').route(ctx)) return;   // UJ-SOC-3: النشر التلقائي (بموافقة بشرية)
  if (await require('./campaignlink').route(ctx)) return;   // UJ-VID-4: ربط المحتوى بحملة
  if (await require('./axleload').route(ctx)) return;   // 2026-12-14: حدود الحمولة القانونية (ملحق أ) - قراءة بس
  if (await require('./webauthn').route(ctx)) return;   /* 2026-12-12: تسجيل البصمة (محتاج جلسة) */
  if (await require('./actionlog').route(ctx)) return;   // GOV-003
  if (await require('./requests').route(ctx)) return;   // سجل الطلبات والأوامر (staff)
  if (await require('./growth').route(ctx)) return;   // مركز النمو: المحتوى والحملات والمكافآت (إدارة/مبيعات/حسابات)
  if (await require('./salescomm').route(ctx)) return;   // BR-04: عمولة المبيعات ٠٫٢٥٪ من قيمة النقلة (salescomm.js)
  if (await require('./reviews').route(ctx)) return;   // مراجعات المدققين (ستاف بس)
  if (await require('./dueswatch').route(ctx)) return;   // قايمة التحصيلات المستحقة (قراءة: إدارة/تنفيذي/تشغيل)
  if (await require('./payplan').route(ctx)) return;   // خطة سداد النقلة (payplan.js) — كانت مكتوبة وغير موصولة، اتوصلت مع شاشتها
  if (await require('./truckmaint').route(ctx)) return;   // بند 197: صيانة العربية بالكيلومترات (FM-33)
  if (await require('./reqchange').route(ctx)) return;   // بند ٤١٤: طابور طلبات تعديل العملاء (reqchange.js)
  if (await require('./carrierequip').route(ctx)) return;   // بند 14: عدادات معدات تأمين الحمولة عند الناقلين
  if (await require('./it').route(ctx)) return;   // لوحة الـ IT وبلاغات الأعطال (مسؤول IT + أي موظف يفتح بلاغ)
  if (await require('./external').route(ctx)) return;   // الرحلات الخارجية: المراقبة والموافقة (إدارة/تشغيل/حسابات)
  if (await require('./moneytrace').route(ctx)) return;   // تتبّع الفلوس: الخزائن والمراجع والتحويل بين الخزنتين (حسابات)
  if (await require('./legal').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf, ip })) return;
  // 2026-12-15 (قرار محمد): بوابة الموافقة القانونية — خلف المفتاح (enforceState)، على الإجراءات الحساسة بس.
  // مسموح دايمًا: النصوص نفسها، الدخول/الخروج/كلمة السر/2FA، الميتا والإشعارات، وكل مسارات السواق والمشاركة والتتبع
  // (السواق في طريقه يجب أن يبقى قادرًا على إرسال SOS وموقعه حتى لو لم يقبل الشروط بعد).
  if (u) {
    const LEGAL_FREE = ['legal', 'password', 'me', 'meta', 'notifications', 'push', '2fa', 'logout', 'login', 'public', 'driver', 'share', 'track', 'assist'];
    if (LEGAL_FREE.indexOf(String(p[0] || '')) < 0) {
      const LS = require('./legal'); const _st = LS.enforceState();
      if (_st.on) {
        let _pend = []; try { _pend = LS.pendingFor(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3038' }); _pend = []; }
        if (_pend.length) return send(res, 403, { error: 'يجب الموافقة على النصوص القانونية أولًا (' + _pend.length + ' نص) قبل الشغل.', need_legal: true, pending: _pend.map(d => ({ id: d.id, kind: d.kind, title: d.title, version: d.version })) }), true;
      }
    }
  }   // الشروط والخصوصية والإقرارات (بعد الدخول: حالة/قبول + إدارة النصوص للإدارة)
  if (await require('./ownerdash').route(ctx)) return;   // غرفة المالك: الأرقام والخطط والقرارات والفريق (المالك/الإدارة، 2026-12-30)
  if (await require('./ownerroom').route(ctx)) return;   // غرفتي + مهام الفريق + صفحة الوكيل (المالك فقط، 2026-12-08)
  if (await require('./documents').route(ctx)) return;   // مستودع المستندات
  if (await require('./acquire').route({ res, url, p, method, u, send, forbid })) return;
  if (await require('./acquire').route2({ res, url, p, method, u, send, forbid })) return;
  if (await require('./agentroom').route(ctx)) return;   // غرفة الوكلاء: كل وكيل بحالته وشغله المفتوح واللي واقف ومكسبه (بند محمد 2026-12-08)
  if (await require('./landing-rfq').staffRoute(ctx)) return;   // صندوق الزوار والخيط والرد (جلسة ستاف، صلاحية العملاء المحتملين)
  if (await require('./clientroom').route(ctx)) return;   // شاشة العميل: نقلاته وبوليصة كل نقلة ومدفوعاته ومستنداته (بند محمد 2026-12-08)
  if (await require('./incomplete').route(ctx)) return;   // قايمة «مكملوش»: بدأ ومكملش خلال 48 ساعة (بند محمد 81305235)   // اقتراحات أسماء المستقطبين (بند محمد)   // تقرير المستقطبين (بند محمد 2026-12-08)
  if (await require('./faceapprove').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // اعتماد صور الوجه (قرار محمد 2026-12-08)
  if (await require('./docacl').route(ctx)) return;   // عارض المستندات المحمي (مرحلة أ): طلبات فتح الرخص
  if (await require('./me').route(ctx)) return;   // ME-PROFILE: استكمال/تعديل بيانات الحساب (اسم · موبايل · إيميل)
  if (await require('./docs').route(ctx)) return;   // مستندات كل طرف (العميل وصاحب العربية والسواق)
  if (await require('./fleet').route(ctx)) return;   // متابعة العربيات (قرار محمد 2026-12-13)
  // مدراء العربية: المالك + الوكلاء الذين يضيفهم (قرار محمد 2026-12-15)
  if (await require('./truckmanagers').route(ctx)) return;
  // رادار العربيات الفاضية (قرار محمد 2026-12-15)
  if (await require('./radar').route(ctx)) return;
  if (await require('./clientsearch').staffRoute(ctx)) return;   // طلب بحث العميل عن عربيات: قايمة التشغيل والرد بعرض (الخيار أ ٢٨ ديسمبر)
  if (await require('./twofa').route(ctx)) return;
  if (await require('./recovery').route(ctx)) return;   // أكواد الاسترجاع: حالة/توليد/فحص (قرار محمد عبر Main 2026-12-11)
  if (await require('./testcreds').route(ctx)) return;   // سجل حسابات التيست (بيئة التيست بس)   // التحقق بخطوتين: السياسة + شاشة الإدارة + الاسترداد
  if (await PLC.route(ctx)) return;   // h49: الأماكن ومستنداتها
  if (await CH.route(ctx)) return;   // h50: سجل السلسلة (قراءة)
  if (await CG.route(ctx)) return;   // h51: أنواع البضاعة والمقطورات
  if (await RC.route(ctx)) return;   // h53: ترشيح الشاحنات (قراءة بس)
  if (await require("./paytransfer").route(ctx)) return;   // قناة التحويل: بنكي / إنستاباي / فودافون كاش (مقفولة بالفلاج عن العملاء)
  if (await require('./uploads').route(ctx)) return;   // 2026-12-15: عقد الرفع الموحّد — حدود + تحقق بالبصمة
  if (await require('./ownertruck').route(ctx)) return;   // UJ-AQO-1: المالك بيسجّل عربيته بنفسه — POST portal/my-trucks (قبل بوابة البوابة عشان المسار يوصله)
  // إدارة المالك والوكيل (partnerdesk): GET /api/portal/manage و /api/agent/manage — الموديول كان مبني ومختبر
  // ومش موصول. لازم قبل بوابة البوابة (PT) وقبل وكيل ديزل (AG) عشان المسارين دول بتوعهم.
  if (await require('./partnerdesk').route(ctx)) return;
  if (await PT.route(ctx)) return;
  // WP-09 (UJ-LOAD-37): التحويلة — طلب/تسعير/اعتماد قبل ما الوجهة تتغير
  if (await require('./tripdiversion').route(ctx)) return;
  if (await require('./tripdiversion').routeOp(ctx)) return;
  if (await require('./stages').route(ctx)) return;   // p87: مراحل الرحلة (١٤)
  if (await require('./paygate').route({ res, req, p, method, u, send, forbid, nf, readBody })) return;   // بند 495: حالة بوابة الدفع وفحصها للمالية والإدارة + قبول شروط الدفع (2701)
  if (await require('./warngate').route({ res, p, method, u, send, forbid, nf })) return;   // 313: شاشة البوابات الموحدة — GET /api/gates (مالية وإدارة)
  if (await DR.route(ctx)) return;
  if (await OB.route(ctx)) return;
  if (await AG.route(ctx)) return;
  if (await AP.route(ctx)) return;
  if (p[0] === 'users' && p[1] && p[2] === 'reset2fa' && method === 'POST') { if (u.role !== 'admin') throw forbid(); reauth(u, await readBody(req)); const t = D.db.prepare('SELECT id,username FROM users WHERE id=?').get(+p[1]); if (!t) throw nf(); ownerShield(u, t); if (t.id === u.id) throw bad('أدمن آخر يجب أن يعيد ضبط التحقق الخاص بك'); D.db.prepare('UPDATE users SET totp_enabled=0,totp_secret=NULL,totp_recovery=NULL,totp_last=NULL,twofa_grace=NULL WHERE id=?').run(t.id); D.audit(u.username, '2fa_reset', 'users', t.username); return send(res, 200, { ok: true }); }
  if (p[0] === 'sheet-key') { if (!require('./itperms').isOwner(u)) throw forbid('المفاتيح للمالك فقط'); if (method === 'POST') { const k = X.rotateKey(); D.audit(u.username, 'sheet_key_rotate', 'settings', ''); return send(res, 200, Object.assign({ key: k }, X.keyAge())); }
    // 2026-12-22 (أمر main): عمر مفتاح التصدير ظاهر في الشاشة — مفتاح ثابت من سنة = وصول دائم لكل تصدير الشيت
    return send(res, 200, Object.assign({ key: X.getKey(true) }, X.keyAge())); }
  if (p[0] === 'links' && p[1] && p[2] === 'decide' && method === 'POST') {   // p54h39: قرار الأدمن في فك ربط أثناء رحلة جارية
    if (!EX.isMgr(u)) throw forbid('قرار فك الربط للإدارة'); const b = await readBody(req);
    const rq = D.db.prepare("SELECT * FROM driver_unlinks WHERE id=?").get(+p[1]); if (!rq) throw nf('الطلب غير موجود');
    if (rq.status !== 'admin_pending') throw bad('الطلب لا ينتظر قرار الأدمن');
    const lk = D.db.prepare('SELECT * FROM driver_links WHERE id=?').get(rq.link); if (!lk) throw nf('الربط غير موجود');
    const NT = require('./notify'); const now = D.now(); const note = String(b.note || '').trim().slice(0, 200);
    if (b.ok === true) {
      D.tx(() => { D.db.prepare("UPDATE driver_unlinks SET status='approved', decided_by=?, decided_at=?, decision_note=? WHERE id=?").run(u.username, now, note || null, rq.id); D.db.prepare("UPDATE driver_links SET status='ended', ended_by=?, ended_at=?, end_reason=? WHERE id=?").run(u.username, now, (rq.reason || 'فك الربط') + (note ? ' — ' + note : ''), lk.id); });
      const du = D.db.prepare("SELECT id FROM users WHERE role='driver' AND active=1 AND party=?").all(lk.driver).map(r => r.id); const pu = D.db.prepare("SELECT id FROM users WHERE active=1 AND party=? AND role IN ('client','supplier')").all(String(lk.party || '')).map(r => r.id);
      if (du.length) NT.safe(() => NT.notify(du, { title: 'تم فك الربط', body: `الإدارة وافقت على فك ربطك بالشاحنة ${lk.truck}.`, url: '/driver/', tag: 'drvunlink-adm-' + rq.id , type: 'trip'}));
      if (pu.length) NT.safe(() => NT.notify(pu, { title: 'تم فك الربط', body: `الإدارة وافقت على فك الربط بالشاحنة ${lk.truck}.`, url: '/client/#/drivers', tag: 'drvunlink-adm-' + rq.id , type: 'drivers'}));
      D.audit(u.username, 'admin_unlink_approved', 'drivers', lk.driver, { link: lk.id, truck: lk.truck, note: note || undefined });
      return send(res, 200, { ok: true, status: 'ended' });
    }
    D.db.prepare("UPDATE driver_unlinks SET status='rejected', decided_by=?, decided_at=?, decision_note=? WHERE id=?").run(u.username, now, note || null, rq.id);
    D.audit(u.username, 'admin_unlink_rejected', 'drivers', lk.driver, { link: lk.id, truck: lk.truck, note: note || undefined });
    return send(res, 200, { ok: true, status: 'rejected' });
  }
  if (p[0] === 'mapplan') {   // h58: صفحة «خطة الخريطة» — قراءة للكل (أدمن/تنفيذي)، والكتابة للمدير بس. المحتوى JSON جاهز من وكيل الخرائط
    if (!['admin', 'executive'].includes(u.role)) throw forbid();
    if (method === 'GET') { const r = D.db.prepare("SELECT v FROM settings WHERE k='mapplan'").get(); let v = null; try { v = r ? JSON.parse(r.v) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3106' }); v = null; } return send(res, 200, v || { empty: true }); }
    if (method === 'POST' && u.role === 'admin') { const b = await readBody(req); if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('محتوى الخطة يجب أن يكون JSON كائن'); D.setSetting('mapplan', b); D.audit(u.username, 'mapplan_save', 'settings', 'mapplan', { phases: (b.phases || []).length }); return send(res, 200, { ok: true }); }
  }
  if (p[0] === 'home' && method === 'GET') {   // h57: لوحة التحكم في طلب واحد مجمّع
    requireDashboard(u);   // DEF-185 (٢ يناير ٢٠٢٧): الحماية على الـAPI مش على الصفحة — نفس حمولة الداشبورد ونفس الحارس. (النداء القديم كان مدفون جوه تعليق السطر ده، فالراوت كان مفتوح لأي جلسة.)
    const out = { dashboard: dashboardFor(u, url) };
    // 2026-12-15 (طلب محمد): عدّاد تغطية بيانات الأسطول — بيتحدّث لوحده
    try { out.fleet_coverage = require('./axleload').coverage(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3112' }); out.fleet_coverage = null; }
    try { out.activities = D.db.prepare("SELECT * FROM activities WHERE remind_to=? AND done=0 AND remind_at IS NOT NULL ORDER BY remind_at LIMIT 100").all(u.id); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3085' }); out.activities = []; }
    // 2026-12-13: «آخر التعديلات» الحقيقية + مهامي/مهام الفريق + مشاكل الرحلات — نفس النداء الواحد للوحة
    if (RL.seesAuditFeed(u)) try { out.recent_changes = D.db.prepare("SELECT id, at, user, executor, action, entity, code, task_ref, detail FROM audit WHERE action IN ('field_diff','admin_exception','guard_off_write') ORDER BY id DESC LIMIT 15").all().map(function (r) {
      var dd = {}; try { dd = JSON.parse(String(r.detail || '{}')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3116' }); dd = {}; }
      var fl = Array.isArray(dd.fields) ? dd.fields : []; var f0 = fl[0] || null;
      return { id: r.id, at: r.at, user: r.user, actor: String(r.executor || 'human') === 'agent' ? 'agent' : 'human', action: r.action, entity: r.entity, code: r.code, task_ref: r.task_ref,
        field: f0 ? String(f0.f || '') : '', before: f0 && f0.before != null ? String(f0.before) : '', after: f0 && f0.after != null ? String(f0.after) : '', n_fields: fl.length };
    }).filter(function (x) { return !!(x.code || x.entity); }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3092' }); out.recent_changes = []; }
    try { var myA = [String(u.employee || ''), u.role === 'admin' ? 'الأدمن' : (u.role === 'operations' ? 'العمليات' : '')].filter(Boolean); if (!myA.length) myA = ['__none__'];
      var stT = D.db.prepare('SELECT code,title,assignee,due,status,priority FROM tasks WHERE status != ? AND (assignee IN (' + myA.map(function () { return '?'; }).join(',') + ') OR created_by = ?) ORDER BY (due IS NULL), due LIMIT 20');
      out.my_tasks = stT.all.apply(stT, ['منفذ'].concat(myA, [String(u.username || '')])); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3095' }); out.my_tasks = []; }
    // DEF-185 (٢ يناير ٢٠٢٧ — أمر محمد): مهام الفريق بنطاق، مش كل الشركة لكل موظف.
    //   الإدارة والتنفيذي = نطاق الشركة. أي دور تاني = قسمه بس (RL.teamScope). دور مالوش قسم = مفيش قايمة فريق.
    const _ttScope = RL.teamScope(u);
    if (_ttScope) { try {
      const _ttWhere = "status != 'منفذ'" + (_ttScope === 'all' ? '' : ' AND dept = ?');
      const _ttBy = D.db.prepare("SELECT assignee, COUNT(*) n, SUM(CASE WHEN due IS NOT NULL AND substr(due,1,10) < date('now') THEN 1 ELSE 0 END) late FROM tasks WHERE " + _ttWhere + " GROUP BY assignee ORDER BY n DESC LIMIT 12");
      const _ttLate = D.db.prepare("SELECT code,title,assignee,due,status FROM tasks WHERE " + _ttWhere + " AND due IS NOT NULL AND substr(due,1,10) < date('now') ORDER BY due LIMIT 8");
      out.team_tasks = { by_assignee: _ttScope === 'all' ? _ttBy.all() : _ttBy.all(String(_ttScope)),
        late: _ttScope === 'all' ? _ttLate.all() : _ttLate.all(String(_ttScope)) }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3097' }); out.team_tasks = { by_assignee: [], late: [] }; }
    }
    try { var Kq = require('./compute'); var Rq = (Kq.computeAll && Kq.computeAll()) || {};
      var Lq = ((Rq.R && Rq.R.leads) || Rq.leads || []).filter(function (l) { return l.data_quality === 'محتاجة تصحيح' || l.data_quality === 'ناقصة'; }).slice(0, 5);
      var cr = (out.dashboard && out.dashboard.crm) || {};
      out.dash_quality = { n: cr.quality_bad || 0, weak: cr.quality_weak || 0, rows: Lq.map(function (l) { return { code: l.code, name: l.name, data_quality: l.data_quality, issues: l.issues || '' }; }) }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3129' }); out.dash_quality = { n: (out.dashboard && out.dashboard.crm && out.dashboard.crm.quality_bad) || 0, weak: 0, rows: [], err: String(e.message || e).slice(0, 80) }; }
    try { var pr = D.db.prepare("SELECT o.code, o.status, (SELECT COUNT(*) FROM incidents i WHERE i.operation = o.code AND i.status = 'مفتوح') inc_n, (SELECT COUNT(*) FROM shortages s WHERE s.operation = o.code AND s.status NOT IN ('معتمد','ملغى')) sh_n FROM operations o WHERE o.status NOT IN ('مقفلة مالياً','ملغاة') AND CAST(COALESCE(o.is_test,0) AS REAL)=0 AND COALESCE(o.is_archived,0)=0 ORDER BY (inc_n + sh_n) DESC LIMIT 40").all();
      out.dashboard.ops_problems = pr.filter(function (x) { return ((+x.inc_n || 0) + (+x.sh_n || 0)) > 0; }).slice(0, 10); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3103' }); }

    if (out.dashboard.finance) { try { const st = require('./statements'); const _stq = url.searchParams.get('show_test'); const showTest = u.role === 'admin' && (_stq === '1' || (_stq == null && demoPrefFor(u).on)); out.income = Object.assign(st.incomeStatement(null, null, null, showTest), showTest ? { demo_included: true } : {}); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3105' }); out.income = null; } }
    if (u.role === 'admin') { try { out.sec_alerts = secAlertsFor(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3134' }); } try { out.demo_data = demoDataFor(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3134' }); } }
    return send(res, 200, out);
  }
  // بند 239 (18 ديسمبر 2026): حساب أرصدة العملاء المعتمد — نص واحد مشترك بين تقرير «مستحق على العملاء»
// وبين /api/ledger-summary. صفر SQL جديد وصفر معادلة فلوس جديدة.
const RECEIVABLE_SQL = "SELECT p.code, p.name, ROUND(SUM(l.net),2) AS bal, '' AS late FROM ledger l JOIN parties p ON p.code = l.party WHERE l.void = 0 AND substr(l.date,1,10) <= ? GROUP BY p.code, p.name HAVING SUM(l.net) > 0 ORDER BY bal DESC LIMIT ";
if (p[0] === 'dash-drill' && method === 'GET') {   // 2026-12-13 (#41): تفصيل رقم اللوحة — الصفوف التي كوّنت الرقم
    // 2026-12-19 (مراجعة أمنية — بند ٢١): كان بلا أي فحص دور: أي حساب داخل (منهم العمليات) بيقرا أسعار العروض وأرصدة العملاء.
    //   القراءة لموظفي اللوحة بس، والمستحق على العملاء للمالية (نفس صلاحية /api/ledger-summary).
    const _dd = (() => { try { return getUser(req); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:auth' }); return null; } })();
    if (!_dd) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    const _DASH_ROLES = ['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr', 'operations', 'ops_mgr', 'sales', 'sales_mgr', 'data', 'reviewer', 'fleet_mgr', 'privacy_officer'];
    if (!_DASH_ROLES.includes(String(_dd.role || ''))) { try { D.audit(_dd.username, 'dash_drill_denied', 'dashboard', null, { ip: clientIp(req), role: _dd.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3146' });} throw forbid('هذه الشاشة غير متاحة لنوع حسابك.'); }
    const qs = new URL(url, 'http://x').searchParams;
    const k = String(qs.get('k') || 'trips');
    // أرصدة العملاء مالية — نفس صلاحية /api/ledger-summary بالظبط
    if (k === 'receivable') {
      const _finOk = ['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr'].includes(String(_dd.role || '')) || (() => { try { return require('./backupx').ownerNames().includes(String(_dd.username || '').toLowerCase()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3151' }); return false; } })();
      if (!_finOk) { try { D.audit(_dd.username, 'dash_drill_receivable_denied', 'dashboard', null, { ip: clientIp(req), role: _dd.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3152' });} throw forbid('أرصدة العملاء للحسابات والإدارة بس.'); }
    }
    const to = String(qs.get('to') || require('./dzday').today());
    const from = String(qs.get('from') || to.slice(0, 8) + '01');
    const lim = Math.min(Math.max(parseInt(qs.get('limit') || '200', 10) || 200, 1), 500);
    const defs = {
      trips: { title: 'العمليات في الفترة', cols: ['الكود', 'التاريخ', 'الحالة'], sql: "SELECT code, start_date AS d, status AS s FROM operations WHERE substr(start_date,1,10) BETWEEN ? AND ? ORDER BY start_date DESC LIMIT " },
      offers: { title: 'العروض في الفترة', cols: ['الكود', 'التاريخ', 'العميل', 'السعر'], sql: "SELECT code, date AS d, client AS c, price AS p FROM offers WHERE substr(date,1,10) BETWEEN ? AND ? ORDER BY date DESC LIMIT " },
      leads: { title: 'العملاء المحتملون في الفترة', cols: ['الكود', 'الاسم', 'التاريخ', 'المرحلة'], sql: "SELECT code, name AS n, created_at AS d, stage AS s FROM leads WHERE substr(created_at,1,10) BETWEEN ? AND ? ORDER BY created_at DESC LIMIT " },
      // #41 (2026-12-18): تفصيل المصروفات والمستحق على العملاء — بنفس شكل فرع الإصدار (title/cols/sql)
      expenses: { title: 'المصروفات في الفترة', cols: ['الكود', 'التاريخ', 'البند', 'المبلغ', 'الحالة'], sql: "SELECT code, date AS d, category AS c, amount AS a, status AS s FROM expenses WHERE substr(date,1,10) BETWEEN ? AND ? ORDER BY date DESC LIMIT " },
      receivable: { title: 'مستحق على العملاء', cols: ['الكود', 'الاسم', 'الرصيد', 'متأخر'], sql: RECEIVABLE_SQL }
    };
    const def = defs[k]; if (!def) throw bad('نوع التفصيل غير معروف');
    const _nq = (def.sql.match(/\?/g) || []).length;   // #41: المستحق على العملاء بيقارن بتاريخ واحد (<= ?) والباقي بفترة
    const rows = D.db.prepare(def.sql + lim).all.apply(D.db.prepare(def.sql + lim), _nq >= 2 ? [from, to] : [to]).map(function (r) { return Object.values(r).map(function (x) { return x == null ? '' : String(x); }); });
    return send(res, 200, { key: k, title: def.title, cols: def.cols, from: from, to: to, count: rows.length, rows: rows });
  }
  // بند 239 (18 ديسمبر 2026): ملخّص أرصدة العملاء لتطبيق الموظفين — نفس RECEIVABLE_SQL ونفس بوابة قراءة «الحسابات».
  if (p[0] === 'ledger-summary' && method === 'GET') {
    const _lsRead = (M.ENT && M.ENT.ledger && M.ENT.ledger.read) || ['admin', 'executive', 'accountant', 'fin_mgr'];
    if (!(_lsRead.includes(u.role) || u.is_owner)) throw new HttpErr(403, 'الحسابات مش ضمن صلاحيات حسابك.');
    const qs = new URL(url, 'http://x').searchParams;
    const to = String(qs.get('to') || require('./dzday').today());
    const rows = D.db.prepare(RECEIVABLE_SQL + 10000).all(to);
    const accounts = rows.map(r => ({ code: r.code, name: r.name, debit: Number(r.bal) || 0, credit: 0, overdue: 0 }));
    const receivable = accounts.reduce((s2, a) => s2 + a.debit, 0);
    return send(res, 200, { as_of: to, currency: M.BASE_CUR || 'EGP', accounts, receivable, count: accounts.length });
  }
  if (p[0] === 'dashboard') { requireDashboard(u); return send(res, 200, dashboardFor(u, url)); }   // DEF-185: نفس بوابة /api/home — قايمة مسموح من roles.js، مش قايمة ممنوع (كانت مفتوحة لأي جلسة)
  // ---- عدّادات القائمة الجانبية في طلب واحد: السيرفر يعد من السجلات التي يراها المستخدم، بدل أن يحمّل المتصفح كل القوائم مع كل تنقل ----
  if (p[0] === 'taskcheck' && method === 'GET') {   // شاشة التحقق: إثبات الاعتماد + مخالفات الإغلاق بدون دليل + المتأخرات
    const today = K.todayISO();
    const all = D.db.prepare('SELECT code,title,assignee,due,status,created_by,created_at,approved_by,approved_at,proof_url,proof_at,reject_reason,result,project FROM tasks').all();
    const nm = {}; try { for (const e of D.db.prepare('SELECT code,name FROM employees').all()) nm[e.code] = e.name; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3158' });}
    const pick = (r) => Object.assign({}, r, { assignee_name: nm[r.assignee] || r.assignee || '' });
    const doneSt = ['مكتملة', 'منفذ', 'ملغاة'];
    const pend = all.filter(r => r.status === 'بانتظار الاعتماد').map(pick);
    const closed = all.filter(r => ['مكتملة', 'منفذ'].includes(r.status) && !String(r.proof_url || '').trim()).map(pick);
    const late = all.filter(r => String(r.due || '').trim() && String(r.due).slice(0, 10) < today && !doneSt.includes(r.status)).map(r => Object.assign(pick(r), { days_late: Math.max(1, Math.round((new Date(today) - new Date(String(r.due).slice(0, 10))) / 86400000)) }));
    return send(res, 200, { pending: pend, closedNoProof: closed, late, counts: { pending: pend.length, closedNoProof: closed.length, late: late.length } }), true;
  }
  if (p[0] === 'pills' && method === 'GET') {   // ٢١ ديسمبر ٢٠٢٦: من كاش — الحساب الكامل بيتعمل بره مسار الطلب (شوف PILLS_CACHE فوق)
    const key = pillsKey(u), v = D.getVersion(), hit = PILLS_CACHE.get(key);
    const build = () => { const b2 = pillsBody(u); if (PILLS_CACHE.size > 200) PILLS_CACHE.clear(); PILLS_CACHE.set(key, { v: D.getVersion(), day: K.todayISO(), body: b2 }); return b2; };
    if (hit && hit.v === v && hit.day === K.todayISO()) return send(res, 200, hit.body);
    if (hit) {   // نسخة البيانات اتغيرت: ابعته فورًا بآخر جسم معروف، وحدّث في الخلفية (مفيش انتظار جوه الطلب)
      warmCompute();
      if (!PILLS_BUSY.has(key)) { PILLS_BUSY.add(key); setImmediate(() => { try { build(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3200' }); } finally { PILLS_BUSY.delete(key); } }); }
      return send(res, 200, hit.body);
    }
    return send(res, 200, build());
  }

function pillsBody(u) {
    const c = K.computeAll(); const E = M.entities; const can = (e) => !!E[e] && E[e].read.includes(u.role); const arch = (e) => new Set(D.db.prepare('SELECT ref_code c FROM archived WHERE ref_e=?').all(e).map(x => x.c)); const _rowsCache = new Map(); const rows = (e) => { if (_rowsCache.has(e)) return _rowsCache.get(e); if (!can(e)) { _rowsCache.set(e, null); return null; } const ar = arch(e); const l = c.R[e].filter(r => !ar.has(r.code) && !r.is_archived && r.is_test !== 1 && EX.canSeeRow(e, r, u)); _rowsCache.set(e, l); return l; }; const out = {};   // المؤرشف لا يدخل في أرقام القائمة الجانبية
    const boss = SC.moneyBoss(u), appr = SC.approves(u), mgr = EX.isMgr(u), apOps = !!(appr && (appr.all || appr.operations)); const cnt = (e, f) => { const l = rows(e); return l ? l.filter(f).length : null; }; const put = (k, v) => { if (v != null) out[k] = v; };
    put('supplier_change_requests', cnt('supplier_change_requests', r => r.status === 'قيد المراجعة'));
    put('tasks', cnt('tasks', x => (!!u.employee && x.assignee === u.employee && ['جديدة', 'قيد التنفيذ'].includes(x.status)) || (x.status === 'بانتظار الاعتماد' && (mgr || (x.created_by === u.username && x.assignee !== u.employee)))));
    if (appr) out.approvals = AP.count(u);
    if (SC.top(u) || u.lead || u.hr_officer) { const n = HR.pendingCount(u); if (n) out.leaves = n; }   // طلبات إجازة مستنية موافقته
    if (QT.caps(u)) out.quotes = QT.count(u);
    if (can('offers') && can('operations') && E.operations.create.includes(u.role)) { const by = new Map(); for (const o of rows('operations')) by.set(o.offer, (by.get(o.offer) || 0) + 1);
      out.workorders = rows('offers').filter(f => f.status === 'تم الاتفاق' && APPR.isApproved(f) && (+f.trucks_needed > 0 ? +f.trucks_needed : 1) > Math.max(by.get(f.code) || 0, +f.ops_count || 0)).length; }
    if (boss) put('custody', cnt('custody', x => x.state === 'بانتظار الاعتماد'));
    if (can('operations') && (boss || apOps)) { const ops = rows('operations'); out.operations = (boss ? ops.filter(o => o.settle_status === 'جاهز للتسوية').length : 0) + (apOps ? ops.filter(o => o.det_status === 'بانتظار الاعتماد').length : 0) + ops.filter(o => o._qty_wait).length; }
    if (can('rent_bills')) { const n = (boss ? cnt('rent_bills', x => x.state === M.RB_WAIT) : 0) + (E.rent_bills.create.includes(u.role) && can('operations') ? rows('operations').filter(o => o.rent_status === M.RENT_DUE).length : 0); put('rent_bills', n); }
    if (boss) { put('expenses', cnt('expenses', x => x.status === 'بانتظار الاعتماد')); put('shortages', cnt('shortages', x => x.status === 'بانتظار القرار')); }
    if (mgr) put('incidents', cnt('incidents', x => !['تم الحل', 'مغلق بدون حل'].includes(x.status)));
  return out;
}

  if (p[0] === 'aging' && method === 'GET') { if (!M.FINANCE.includes(u.role) && u.role !== 'sales' && u.role !== 'reviewer') throw forbid(); return send(res, 200, K.aging(SC.top(u) ? null : SC.scopedR(u))); }   // PH-10-F06: أعمار المديونيات لكل عميل
  if (p[0] === 'statement' && p[1]) { if (!M.FINANCE.includes(u.role) && u.role !== 'sales' && u.role !== 'reviewer') throw forbid(); if (!SC.seeCode('parties', p[1], u)) throw nf('الطرف غير موجود'); const s = K.statement(p[1], url.searchParams.get('cur'), { from: url.searchParams.get('from'), to: url.searchParams.get('to') }); if (!s) throw nf('الطرف غير موجود'); return send(res, 200, s); }
  if (p[0] === 'decisions') {   // القرارات المتخذة لكل قسم
    const DC = require('./decisions'); const dept = String(url.searchParams.get('dept') || '');
    if (method === 'GET') { if (!DC.DEPTS[dept]) throw bad('القسم غير صحيح'); if (!DC.canUse(u, dept)) throw forbid(); return send(res, 200, { rows: DC.list(dept, url.searchParams.get('subject') || ''), kinds: DC.KINDS[dept], statuses: DC.STATUSES, can_write: DC.canWrite(u, dept), emps: dept === 'hr' ? D.db.prepare('SELECT code,name FROM employees ORDER BY name').all() : null }); }
    if (method === 'POST') { const b = await readBody(req); if (!DC.canWrite(u, String(b.dept || ''))) throw forbid(); const r = DC.save(b, u.name || u.username, bad); if (!r) throw nf(); D.audit(u.username, 'dept_decision', r.dept, r.subject, { id: r.id, kind: r.kind, status: r.status, from: r.from || null }); return send(res, 200, { ok: true, id: r.id }); }
  }
  if (p[0] === 'sys-decisions') {   // سجل قرارات النظام: قراءة للأدمن، إضافة للأدمن، لا حذف. التصحيح بقرار جديد
    if (u.role !== 'admin') throw forbid(); const SD = require('./sysdec');
    if (method === 'GET') return send(res, 200, { rows: SD.list() });
    if (method === 'POST') { const b = await readBody(req); const id = SD.add(b, u.username, bad); if (b.supersedes) SD.supersede(b.supersedes, id); D.audit(u.username, 'sys_decision', 'sys_decisions', String(id), { msg: b.msg_no }); return send(res, 200, { ok: true, id }); }

  }
  if (p[0] === 'dec-log' || p[0] === 'dec-proof' || p[0] === 'info-map' || p[0] === 'depts-overview') {   // 2026-12-07: «القرارات والمعلومات» + «الأقسام» (طلب المالك 72003845 / 72013217 / 72023729)
    const DM = require('./decismap'); if (!DM.__ready) { DM.ensure(); DM.__ready = true; }
    const ownerU = require('./backupx').ownerNames().includes(String(u.username || '').toLowerCase());
    const canDec = ownerU || ['admin', 'executive'].includes(u.role);
    if (!canDec) throw forbid('شاشة القرارات والمعلومات للمالك والأدمن');
    if (p[0] === 'dec-log') {
      if (p[1] === 'one' && method === 'GET') { const d = DM.get(url.searchParams.get('code')); if (!d) throw nf('القرار غير موجود'); return send(res, 200, d); }
      if (p[1] === 'proof' && method === 'POST') { const b = await readBody(req, require('./uploadlimits').BODY_MAX); const r = DM.addProof(b.code, b, u.name || u.username, bad); D.audit(u.username, 'dec_proof_add', 'dec_proofs', String(r.id), { dec: b.code, kind: b.kind }); return send(res, 200, { ok: true, id: r.id }); }
      if (p[1] === 'task' && method === 'POST') { const b = await readBody(req); const r = DM.addTask(b.code, b, u.name || u.username, bad); D.audit(u.username, 'dec_task', 'tasks', r.task, { dec: b.code }); return send(res, 200, { ok: true, task: r.task }); }
      if (method === 'GET' && !p[1]) return send(res, 200, { rows: DM.list(), checks: DM.runChecks(5), rules: DM.RULES.map((r) => ({ key: r.key, name: r.name, cond: r.cond, tbl: r.tbl, field: r.field, reason: r.reason })), lifecycle: DM.LIFECYCLE, decider: DM.DECIDER });
      if (method === 'POST' && !p[1]) { const b = await readBody(req); const r = DM.add(b, u.name || u.username, bad); D.audit(u.username, 'dec_add', 'sys_decisions', String(r.id), { code: r.code }); return send(res, 200, { ok: true, id: r.id, code: r.code }); }
    }
    if (p[0] === 'dec-proof' && method === 'GET' && p[1]) { const pr = DM.proofRow(p[1]); if (!pr || !pr.stored) throw nf('الدليل ليس ملفًا'); return require('./extras').sendStored(res, url, pr.stored, pr.name || 'proof', nf); }
    if (p[0] === 'info-map' && method === 'GET') return send(res, 200, { rows: DM.infoMap(), checks: DM.runChecks(5) });
    if (p[0] === 'depts-overview' && method === 'GET') return send(res, 200, DM.deptsOverview());
    throw nf();
  }
  if (p[0] === 'nlog') {   // سجل الأرقام المرقّم للتواصل والأفعال (DEC-157): كل قيد ياخد ACT-xxx ويرجّع الرقم في نفس الطلب
    const NL = require('./nlog');
    if (!['admin', 'executive'].includes(u.role)) throw forbid('سجل الأرقام للإدارة فقط');
    if (method === 'GET') return send(res, 200, NL.list(url.searchParams.get('limit')));
    if (method === 'POST') { const b = await readBody(req); const r = NL.add(b, u.username, bad); D.audit(u.username, 'nlog_add', 'nlog', String(r.code || r.id), { kind: b.kind }); return send(res, 200, { ok: true, code: r.code, id: r.id }); }
    throw nf();
  }
  if (p[0] === 'liccalc') {   // حاسبة التراخيص (DEC-155): للإدارة فقط، والوحدة مقفولة افتراضيًا
    const LC = require('./liccalc');
    if (!['admin', 'executive'].includes(u.role)) throw forbid('حاسبة التراخيص للإدارة فقط');
    if (method === 'GET') return send(res, 200, LC.state());
    if (method === 'POST' && p[1] === 'service') { const b = await readBody(req); const r = LC.saveService(b, u.username, bad); D.audit(u.username, 'lic_fee', 'lic_services', String(b.id), { fee: b.fee }); return send(res, 200, r); }
    if (method === 'POST' && p[1] === 'settings') { const b = await readBody(req); const r = LC.saveSettings(b, u.username, bad); D.audit(u.username, 'lic_settings', 'lic_settings', '1', { margin: b.margin_type, value: b.margin_value }); return send(res, 200, r); }
    if (method === 'POST' && p[1] === 'toggle') { const b = await readBody(req); const r = LC.toggle(b, u.username, bad); D.audit(u.username, 'lic_toggle', 'lic_settings', '1', { enabled: b.enabled ? 1 : 0 }); return send(res, 200, r); }
    if (method === 'POST' && p[1] === 'confirm') { const b = await readBody(req); const r = LC.confirmFees(b, u.username); D.audit(u.username, 'lic_confirm', 'lic_settings', '1', {}); return send(res, 200, r); }
    throw nf();
  }
  if (p[0] === 'below-cost' && method === 'GET') {   // 2026-12-10 (قرار محمد): البيع تحت التكلفة يبقى ظاهرًا في التقارير — تسجيل وليس منعًا
    if (!['admin', 'executive', 'fin_mgr', 'acc_mgr', 'operations', 'sales', 'reviewer'].includes(u.role)) throw forbid('غير مسموح لك بهذه العملية');
    const _rs = D.db.prepare("SELECT code,detail FROM audit WHERE action IN ('offers_accept_below_cost_override','offers_accept_credit_override') ORDER BY id DESC").all();
    const _reasonBy = new Map(); for (const x of _rs) { if (_reasonBy.has(x.code)) continue; let d = {}; try { d = JSON.parse(x.detail || '{}'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3274' }); d = {}; } if (d.reason) _reasonBy.set(x.code, String(d.reason)); }
    const rows = D.db.prepare("SELECT at,user,code,detail FROM audit WHERE action='offers_accept' AND detail LIKE '%\"below\":true%' ORDER BY id DESC LIMIT 500").all().map((r) => {
      let d = {}; try { d = JSON.parse(r.detail || '{}'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3276' }); d = {}; }
      const of = D.getRow('offers', r.code) || {};
      return { code: r.code, at: r.at, by: r.user, client: of.client || null, status: of.status || null, price: d.price == null ? null : +d.price, cost: d.cost == null ? null : +d.cost, diff: (d.price != null && d.cost != null) ? Math.round((+d.price - +d.cost) * 100) / 100 : null, price_now: of.price == null ? null : +of.price, reason: (_reasonBy.get(r.code) || String(of.approval_note || '') || null) };
    });
    const sum = rows.reduce((a, r) => a + (r.diff || 0), 0);
    return send(res, 200, { count: rows.length, sum_diff: Math.round(sum * 100) / 100, rows: rows });
  }
  if (p[0] === 'features') {   // 2026-12-07: مصفوفة المميزات (طلب محمد 71899714 + شرط الإثبات 71901091)
    const FM = require('./features')(D); const canWrite = ['admin', 'executive'].includes(u.role);
    if (!canWrite && !['sales', 'operations'].includes(u.role)) throw forbid();
    if (method === 'GET' && p[1] === 'proofs' && p[2]) { const pr = FM.proofRow(p[2]); if (!pr || !pr.stored) throw nf('الإثبات غير موجود'); require('./extras').sendStored(res, url, pr.stored, pr.name || 'proof', nf); return; }
    if (method === 'GET' && !p[1]) return send(res, 200, Object.assign(FM.list(), { can_write: canWrite }));
    if (method === 'POST' && !p[1]) { if (!canWrite) throw forbid(); const b = await readBody(req, require('./uploadlimits').BODY_MAX); const r = FM.save(b, u.name || u.username, bad); D.audit(u.username, b.id ? 'feature_update' : 'feature_add', 'features', String(r.id), { title: r.title, status: r.status }); return send(res, 200, { ok: true, id: r.id }); }
    if (method === 'POST' && p[1] && p[2] === 'proofs') { if (!canWrite) throw forbid(); const b = await readBody(req, require('./uploadlimits').BODY_MAX); const r = FM.addProof(+p[1], b, u.name || u.username, bad); D.audit(u.username, 'feature_proof_add', 'features', String(p[1]), { kind: r.kind, title: String(b.title || '').slice(0, 80) }); return send(res, 200, { ok: true, id: r.id }); }
    if (method === 'DELETE' && p[1] && p[2] === 'proofs' && p[3]) { if (!canWrite) throw forbid(); if (!FM.removeProof(+p[3])) throw nf(); D.audit(u.username, 'feature_proof_delete', 'features', String(p[1]), { proof: +p[3] }); return send(res, 200, { ok: true }); }
    if (method === 'DELETE' && p[1]) { if (!canWrite) throw forbid(); if (!FM.remove(+p[1])) throw nf(); D.audit(u.username, 'feature_delete', 'features', String(p[1]), {}); return send(res, 200, { ok: true }); }
    throw nf();
  }
  const ITG = (s2) => { const m = require('./itperms').need(u, s2); if (m) throw forbid(m); };   // المالك يعدي دائمًا، الأدمن يحتاج منحة 30 يوم
  if (p[0] === 'sample-status' && method === 'GET') {   // 2026-12-13: كام صف مقترح (sample=1) في كل شاشة
    if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    const T = ['rent_bills','expenses','tax_payments','supplier_change_requests','hr_attendance','hr_leaves','dz_social_links'];
    const out = {};
    for (const t of T) { try { out[t] = D.db.prepare('SELECT count(*) c FROM "' + t + '" WHERE sample=1').get().c; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3271' }); out[t] = 0; } }
    return send(res, 200, { screens: out, total: Object.values(out).reduce((a, b) => a + b, 0) }), true;
  }
  if (p[0] === 'it-perms') {   // مصفوفة صلاحيات IT: للمالك فقط
    if (!require('./itperms').isOwner(u)) throw forbid('صلاحيات IT للمالك فقط'); const IT = require('./itperms');
    if (method === 'GET') return send(res, 200, IT.list());
    const b = await readBody(req);
    if (method === 'POST' && p[1] === 'revoke') { const r = IT.revoke(u.username, b.id); if (r.err) throw bad(r.err); return send(res, 200, r); }
    if (method === 'POST') { const r = IT.grant(u.username, b.username, b.section, b.days); if (r.err) throw bad(r.err); return send(res, 200, r); }
  }
  if (p[0] === 'partner-grants') {   // مصفوفة الشركاء (قرار 50289457/50300692 + اعتماد 8:04 م، تنفيذ p54h18): للمالك فقط
    if (!require('./itperms').isOwner(u)) throw forbid('شاشة الشركاء للمالك فقط');
    if (method === 'GET') return send(res, 200, PG.list());
    const b = await readBody(req);
    if (p[1] === 'suspend') { const r = PG.suspend(u.username, b.user_id, b.on !== false); if (r.err) throw bad(r.err); return send(res, 200, r); }
    if (method === 'POST') { const r = PG.save(u.username, b.user_id, b); if (r.err) throw bad(r.err); return send(res, 200, r); }
  }
  if (p[0] === 'demo-data') {   // بيانات العرض التجريبية: للأدمن فقط. زرع/مسح، بيانات موسومة تجريبي ومستثناة من التقارير المالية
    if (u.role !== 'admin' && !require('./perms').can(u, 'demo', method === 'GET' ? 'view' : 'edit')) throw forbid(); const DM = require('./demo');
    if (method === 'GET') return send(res, 200, demoDataFor());
    if (method === 'POST') { const b = await readBody(req); const r = b.action === 'purge' ? DM.purge(u.username) : b.action === 'seed' ? DM.seed(u.username) : null; if (!r) throw bad('إجراء غير معروف'); return send(res, r.ok ? 200 : 409, r); }
  }
  if (p[0] === 'my-username' && method === 'POST') {   // تغيير اسم المستخدم: كلمة المرور الحالية + عدم التكرار + سجل + نقل قفل المالك
    if (['portal', 'driver', 'applicant', 'agent'].includes(u.role)) throw forbid();
    const b = await readBody(req); const nu = String(b.username || '').trim().toLowerCase(); const row = D.db.prepare('SELECT hash,salt,username FROM users WHERE id=?').get(u.id);   // الدخول يحول الاسم إلى حروف صغيرة، فنخزنه كذلك
    if (!row || !row.hash || !D.checkPw(String(b.account_password || ''), row.salt, row.hash)) throw bad('كلمة المرور الحالية غير صحيحة');
    if (!/^[A-Za-z][A-Za-z0-9._-]{2,29}$/.test(nu)) throw bad('اسم المستخدم 3 إلى 30 حرف إنجليزي أو أرقام أو . _ - ويبدأ بحرف');
    if (nu === row.username) throw bad('هذا اسم المستخدم الحالي');
    if (D.db.prepare('SELECT 1 FROM users WHERE LOWER(username)=? AND id<>?').get(nu.toLowerCase(), u.id)) throw bad('اسم المستخدم هذا مستخدم بالفعل');
    const old = row.username;
    D.db.exec('CREATE TABLE IF NOT EXISTS owner_accounts (username TEXT PRIMARY KEY, decision_txt TEXT, set_by TEXT, at TEXT)'); D.db.exec('BEGIN'); try { D.db.prepare('UPDATE users SET username=? WHERE id=?').run(nu, u.id); D.db.prepare('UPDATE owner_accounts SET username=? WHERE LOWER(username)=?').run(nu, String(old).toLowerCase()); D.db.exec('COMMIT'); } catch (e) { try { D.db.exec('ROLLBACK'); } catch (e2) { require('./procsafe').note('swallowed_write', e2, { where: 'server.js:3329' }); } console.error('my-username', e.message); throw bad('تعذر تغيير الاسم'); }
    D.audit(old, 'username_change', 'users', nu, { from: old, to: nu });
    return send(res, 200, { ok: true, username: nu });
  }
  if (p[0] === 'my-name' && method === 'POST') { const b = await readBody(req); const n = String(b.name || '').trim().replace(/\s+/g, ' ').slice(0, 60); if (n.length < 2) throw bad('اكتب اسمك (حرفين على الأقل)'); const _cr = D.db.prepare('SELECT name FROM users WHERE id=?').get(u.id); const _cur = String((_cr && _cr.name) || ''); if (_cur === n) return send(res, 200, { ok: true, changed: false, name: n, note: 'الاسم كما هو — لم يُحفظ شيء.' }); D.db.prepare('UPDATE users SET name=? WHERE id=?').run(n, u.id); D.audit(u.username, 'my-name', 'users', u.username, { from: _cur, to: n }); return send(res, 200, { ok: true, changed: true, name: n }); }
  if (p[0] === 'my-photo') {   // صورة المستخدم نفسه: رفع وتغيير وحذف وعرض (JPEG/PNG/WebP فقط، حد أقصى 300KB، والتحقق من البايتات وليس الامتداد)
    const PF = require('./profile');
    if (method === 'GET') { const f = PF.read(u.id); if (!f) throw nf(); res.writeHead(200, { 'Content-Type': f.mime, 'Content-Length': f.buf.length, 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" }); return res.end(f.buf); }
    if (method === 'POST') { const r = PF.save(u.id, await readBody(req, 600000)); if (!r.ok) throw bad(r.error); D.audit(u.username, 'profile_photo_set', 'users', String(u.id), { bytes: r.bytes }); return send(res, 200, { ok: true, v: r.v }); }
    if (method === 'DELETE') { PF.remove(u.id); D.audit(u.username, 'profile_photo_removed', 'users', String(u.id), {}); return send(res, 200, { ok: true }); }
  }
  if (await require('./hrv1').route({ req, res, url, method, u, send, bad, forbid, readBody })) return;   // بند ٥٣٣-٥٣٦: مسارات الموارد البشرية لتطبيق الموظفين
  if (p[0] === 'backup-x') {   // نسخة احتياطية مشفرة من داخل النظام: للأدمن فقط، وإعادة إدخال كلمة مرور الحساب قبل أي نسخة
    ITG('backup');
    const BX = require('./backupx');
    // 2026-12-21 (UJ-ADMIN-07 · UJ-AR-04 · UJ-IT-3): قراءة الحالة مش كتابة. كانت القراءة كمان مقفولة على
    // حساب المالك، والأدمن اللي المالك منحه قسم «النسخ الاحتياطي» كان بياخد 403 على القراءة،
    // فشاشة #/backup كانت بتقول «تعذر قراءة الحالة» و«محتاج منحة من المالك» في نفس الوقت.
    // القراءة: المالك أو أدمن عليه منحة «backup» سارية. أي كتابة (نسخة/حذف/استرجاع/تنزيل) تفضل للمالك بس.
    const _bxRead = BX.isOwner(u) || (u && u.role === 'admin' && require('./itperms').has(u, 'backup'));
    if (method !== 'GET' && !BX.isOwner(u)) throw forbid('النسخ الاحتياطي لحساب المالك فقط: ' + BX.ownerInfo(u).owners.join('، ') + '. إن كان هذا حسابك فادخل به.');
    if (method === 'GET' && !_bxRead) throw forbid('حالة النسخ الاحتياطي محتاجة منحة «النسخ الاحتياطي» من المالك (٣٠ يوم) من شاشة صلاحيات IT.');

    if (p[1] === 'confirm' && method === 'POST') { const b = await readBody(req); const act = String(b.action || ''); if (!['restore', 'delete', 'get', 'run', 'keypair_generate'].includes(act)) throw bad('عملية غير معروفة لكود التأكيد'); return send(res, 200, await require('./bkconfirm').requestCode(u, act, bad)); }   // بند 443: طلب كود تأكيد (10 دقايق) على إيميل المالك + إشعار فوري لحظة الطلب
    if (p[1] === 'otp' && method === 'POST') { const b = await readBody(req); return send(res, 200, await require('./backupotp').issue(u, String(b.purpose || 'backup_create'))); }   // بند 443: كود إيميل قبل الإنشاء/التنزيل
    if (p[1] === 'now' && method === 'POST') { const b = await readBody(req); require('./backupotp').verify(u, 'backup_create', b.code); return send(res, 200, await require('./backup-now').handle(u.username, b, bad)); }   // زرار «باك أب الآن» + استرجاع مسجّل في action_log (2026-12-12)    if ((p[1] === 'owner-create' || p[1] === 'owner') && method === 'POST') { D.audit(u.username, 'owner_route_blocked', 'settings', String(p[1]), {}); throw forbid('إنشاء أو تعيين حساب المالك اتشال من النظام نهائيًا (قرار المالك 2026-12-05). الاسترجاع من الشل فقط: ~/domains/dashboard.diziel.app/scripts/owner-recover.js'); }   // قرار المالك: ميبقاش متاح أصلاً
    if (p[1] === 'landing' && method === 'POST') { const b = await readBody(req, 30e6); const row = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id); if (!row || !row.hash || !D.checkPw(String(b.account_password || ''), row.salt, row.hash)) throw bad('كلمة مرور حسابك غير صحيحة'); const LD = require('./landing'); if (b.action === 'zip') { const bf = Buffer.from(String(b.data || ''), 'base64'); return send(res, 200, LD.addZip(u.username, bf, bad)); } if (b.action === 'hashlist') { let fl = b.files; if (typeof fl === 'string') { try { fl = JSON.parse(fl); } catch { throw bad('الملف ليس JSON صحيحًا'); } } return send(res, 200, LD.addManifest(u.username, fl, bad)); } if (b.action === 'set_password') { const r = require('./landing-pw').setPassword(u.username, String(b.landing_password || ''), String(b.landing_password2 || ''), bad); return send(res, 200, Object.assign(r, { auto: LD.info() })); } throw bad('عملية غير معروفة'); }   // نسخ صفحة الهبوط (قرار المالك 51075588 عبر Main)؛ بند 432: set_password مستقلة عن مفتاح النسخة الليلية
    if (p[1] === 'auto' && method === 'POST') { const b = await readBody(req); const row = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id); if (!row || !row.hash || !D.checkPw(String(b.account_password || ''), row.salt, row.hash)) throw bad('كلمة مرور حسابك غير صحيحة'); const NI = require('./nightly'); if (b.action === 'verify') { const r = NI.verifyLatest(u.username); if (!r.ok) throw bad(r.error); return send(res, 200, Object.assign(r, { auto: NI.info() })); } if (b.action === 'run') { const r = await NI.run(u.username); if (!r.ok) throw bad(r.error); return send(res, 200, Object.assign(r, { auto: NI.info() })); } if (b.action === 'keypair_register') { if (b.confirm_replace) require('./bkconfirm').verifyCode(u, 'keypair_generate', b.confirm_code, bad); return send(res, 200, NI.registerKeypair(u.username, b.public_pem, !!b.confirm_replace, bad)); } if (b.action === 'keypair_generate') throw bad('توليد المفتاح أصبح في متصفحك (بند 432): اضغط «توليد مفتاح النسخة» وسيُولَّد عندك ولن يرى السيرفر المفتاح الخاص إطلاقًا.'); }
    if (p[1] === 'registry' && method === 'POST') return send(res, 200, BX.registryOp(u.username, await readBody(req), bad, nf));   // سجل الملفات: مجموعات وملفات يديرها المالك بقرار مرجعي
    if (method === 'GET') { const st0 = BX.status(); st0.owner = BX.ownerInfo(u); st0.auto = require('./nightly').info(); return send(res, 200, st0); }
    if (method === 'POST') { const b = await readBody(req); const row = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id); if (!row || !row.hash || !D.checkPw(String(b.account_password || ''), row.salt, row.hash)) throw bad('كلمة مرور حسابك غير صحيحة'); if (b.action === 'delete') { require('./bkconfirm').verifyCode(u, 'delete', b.confirm_code, bad); const r = BX.delFile(u.username, String(b.name || '')); if (!r.ok) throw bad(r.error); return send(res, 200, r); } if (b.action === 'restore') { if (String(b.confirm_text || '') !== 'استرجاع') throw bad('اكتب كلمة التأكيد: استرجاع'); require('./bkconfirm').verifyCode(u, 'restore', b.confirm_code, bad); const r = BX.restoreTables(u.username, String(b.name || ''), String(b.backup_password || ''), b.tables); if (!r.ok) throw bad(r.error); return send(res, 200, r); } if (b.action === 'preview') { const r = BX.previewRestore(u.username, String(b.name || ''), String(b.backup_password || '')); if (!r.ok) throw bad(r.error); return send(res, 200, r); } if (b.action === 'saved') { D.audit(u.username, 'backup_saved_client', 'settings', String(b.name || '').slice(0, 80), { where: String(b.where || '').slice(0, 200), sha: String(b.sha || '').slice(0, 64), verified: !!b.verified, blocked: !!b.blocked }); BX.noteSaved(u.username, b); return send(res, 200, { ok: true }); } if (b.action === 'get') { require('./bkconfirm').verifyCode(u, 'get', b.confirm_code, bad); require('./backupotp').verify(u, 'backup_download', b.code); const g = BX.fileBuf(u.username, String(b.name || '')); if (!g) throw nf();
      try { require('./notify').notify([u.id], { title: 'تنزيل نسخة احتياطية', body: String(g.name) + ' · ' + (g.buf.length / 1048576).toFixed(1) + 'MB · ' + (String(req.headers['x-forwarded-for'] || '').split(',')[0] || '-') + ' · ' + new Date().toISOString(), url: '/staff/#/backup', type: 'account', kind: 'backup_download' }); } catch (e) { D.audit(u.username, 'backup_download_pushfail', 'settings', String(g.name), { err: String(e.message || e).slice(0, 120) }); } res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': g.buf.length, 'Content-Disposition': `attachment; filename="${g.name}"`, 'Cache-Control': 'no-store', 'X-Backup-Sha': g.sha }); return res.end(g.buf); } require('./bkconfirm').verifyCode(u, 'run', b.confirm_code, bad); const r = await BX.run(u.username, String(b.dest || ''), String(b.backup_password || '')); if (!r.ok) throw bad(r.error); if (r.buf) { res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': r.buf.length, 'Content-Disposition': `attachment; filename="${r.name}"`, 'Cache-Control': 'no-store', 'X-Backup-Sha': r.sha }); return res.end(r.buf); } return send(res, 200, r.duplicate ? { ok: true, duplicate: true, name: r.name, at: r.at, msg: r.msg } : { ok: true, name: r.name, bytes: r.bytes, sha: r.sha }); }   // بند 443: استرجاع/حذف/تنزيل/إنشاء بكود تأكيد 10 دقايق + إشعار فوري (bkconfirm.js)
  }
  if (p[0] === 'backup-hub') {   // BACKUP-HUB (٢ يناير ٢٠٢٧ · قرار main): مكان واحد للنسخ — زرار واحد + قايمة موحدة + استرجاع محمي.
    // مفيش حذف من الشاشة (الحذف قرار محمد من ops/cleanup.sh)، ومفيش استرجاع على برود من الشاشة (backup-hub.js بيرفض أي بيئة مش test).
    ITG('backup');
    const BH = require('./backup-hub'), BXh = require('./backupx');
    const _hubRead = BXh.isOwner(u) || (u && u.role === 'admin' && require('./itperms').has(u, 'backup'));
    if (method === 'GET' && !p[1]) { if (!_hubRead) throw forbid('حالة النسخ الاحتياطي محتاجة منحة «النسخ الاحتياطي» من المالك (٣٠ يوم) من شاشة صلاحيات IT.'); return send(res, 200, BH.overview()); }
    if (!BXh.isOwner(u)) throw forbid('النسخ الاحتياطي لحساب المالك بس: ' + BXh.ownerInfo(u).owners.join('، ') + '. إن كان هذا حسابك فادخل به.');
    if (method !== 'POST') throw bad('عملية غير معروفة');
    const b = await readBody(req);
    if (p[1] === 'otp') return send(res, 200, await require('./backupotp').issue(u, String(b.purpose || '') === 'backup_download' ? 'backup_download' : 'backup_create'));   // بند 443: كود إيميل قبل الإنشاء وقبل التنزيل
    if (p[1] === 'confirm') return send(res, 200, await require('./bkconfirm').requestCode(u, String(b.action || '') === 'get' ? 'get' : 'restore', bad));   // بند 443: كود تأكيد العملية
    const _hrow = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id);
    if (!_hrow || !_hrow.hash || !D.checkPw(String(b.account_password || ''), _hrow.salt, _hrow.hash)) throw bad('كلمة مرور حسابك غير صحيحة');
    if (p[1] === 'now') { require('./backupotp').verify(u, 'backup_create', b.code); return send(res, 200, await BH.create(u.username, b)); }
    if (p[1] === 'restore') return send(res, 200, BH.restore(u, b, bad));
    if (p[1] === 'download') {   // تنزيل نسخة محفوظة: كلمة مرور الحساب + كود تأكيد العملية + كود إيميل التنزيل (نفس حماية backup-x)
      require('./bkconfirm').verifyCode(u, 'get', b.confirm_code, bad);
      require('./backupotp').verify(u, 'backup_download', b.code);
      const g = BXh.fileBuf(u.username, String(b.name || ''));
      if (!g) throw nf();
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': g.buf.length, 'Content-Disposition': `attachment; filename="${g.name}"`, 'Cache-Control': 'no-store', 'X-Backup-Sha': g.sha });
      return res.end(g.buf);
    }
    throw bad('عملية غير معروفة');
  }
  if (p[0] === 'accounts-import' && method === 'GET') { if (u.role !== 'admin') throw forbid(); ITG('import'); return send(res, 200, require('./accountsimport').scan()); }   // مسح القاعدة القديمة: قراءة فقط
  if (p[0] === 'leads-import') {   // استيراد العملاء المحتملين من النظام القديم: للأدمن، معاينة بدون كتابة، والتنفيذ بكلمة مرور الحساب ونسخة قبله
    ITG('import');
    if (u.role !== 'admin') throw forbid(); const LI = require('./leadsimport');
    if (method === 'GET') return send(res, 200, LI.preview());
    if (method === 'POST') { const b = await readBody(req); const row = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id); if (!row || !row.hash || !D.checkPw(String(b.account_password || ''), row.salt, row.hash)) throw bad('كلمة مرور حسابك غير صحيحة'); const r = LI.apply(u.username); if (r.error) throw bad(r.error); return send(res, 200, r); }
  }
  if (p[0] === 'it-grant-request' && method === 'POST') {   // الأدمن بيطلب منحة قسم من المالك بدل الحيطة الميتة
    if (u.role !== 'admin') throw forbid();
    const b = await readBody(req), IP = require('./itperms'), sec = String(b.section || 'health');
    if (!IP.SECTIONS[sec]) throw bad('قسم غير معروف');
    if (IP.has(u, sec)) return send(res, 200, { ok: true, already: true });
    const owners = require('./backupx').ownerNames().map(x => String(x).toLowerCase()).filter(Boolean);
    if (!owners.length) throw bad('لا يوجد حساب مالك مسجل');
    const ids = D.db.prepare("SELECT id FROM users WHERE active=1 AND LOWER(username) IN (" + owners.map(() => '?').join(',') + ")").all(...owners).map(r => r.id);
    require('./notify').notify(ids, { title: 'طلب منحة صلاحية IT', body: (u.name || u.username) + ' (' + u.username + ') بيطلب منحة «' + (IP.SECTIONS[sec] || sec) + '» لمدة ' + IP.DAYS + ' يوم.', url: '/staff/#/itperms', tag: 'itgrant-' + u.username + '-' + sec , type: 'it'});
    D.audit(u.username, 'it_grant_request', 'users', u.username, { section: sec });
    return send(res, 200, { ok: true });
  }
  if (p[0] === 'sec-status') {   // بطاقة حالة الأمان والتوثيق (طلب المالك 51011162 عبر Main): قراءة للأدمن، والتأكيد اليدوي للمالك بكلمة مرور حسابه
    if (u.role !== 'admin' && !require('./perms').can(u, 'security', 'view')) throw forbid(); const SS = require('./secstatus'), IPM = require('./itperms'), hasHealth = IPM.has(u, 'health');
    if (method === 'GET') { if (!hasHealth) { const full = SS.build(), mine = full.items.filter(it => it.key === 'dev:' + u.username), items = [{ key: 'my_totp', title: 'تطبيق التحقق على حسابك', ok: !!u.totp_enabled, how: u.totp_enabled ? '' : 'فعّله من ملفك الشخصي (خطوة واحدة).', link: u.totp_enabled ? '' : '#/profile', act: 'افتح ملفي' }].concat(mine); return send(res, 200, { restricted: true, need: 'health', section_ar: IPM.SECTIONS.health, items, ok: items.filter(x => x.ok).length, total: items.length, owner: false }); } return send(res, 200, Object.assign(SS.build(), { owner: require('./backupx').isOwner(u) && require('./backupx').ownerNames().includes(String(u.username).toLowerCase()) })); }
    if (method === 'POST') { if (!require('./backupx').isOwner(u)) throw forbid('التأكيد اليدوي لحساب المالك'); const b = await readBody(req); const row = D.db.prepare('SELECT hash,salt FROM users WHERE id=?').get(u.id); if (!row || !row.hash || !D.checkPw(String(b.account_password || ''), row.salt, row.hash)) throw bad('كلمة مرور حسابك غير صحيحة'); if (b.action === 'platform') return send(res, 200, SS.platform(u.username, b, bad)); return send(res, 200, SS.confirm(u.username, b, bad)); }
  }
  if (p[0] === 'phone-verify') {   // تأكيد ملكية رقم الموبايل: السواق يطلب، التشغيل/الإدارة يولّد ويبعت على واتساب، السواق يأكد
    const PVM = require('./codes'); const pvStaff = ['admin', 'executive', 'operations', 'ops_mgr'].includes(String(u.role));
    if (p[1] === 'me' && method === 'GET') return send(res, 200, PVM.pvState(u));
    if (p[1] === 'request' && method === 'POST') { if (u.role !== 'driver') throw forbid('تأكيد الرقم لحسابات السواقين فقط'); try { return send(res, 200, PVM.pvRequest(u)); } catch (e) { throw bad(e.message); } }
    if (p[1] === 'confirm' && method === 'POST') {
      if (u.role !== 'driver') throw forbid('تأكيد الرقم لحسابات السواقين فقط');
      if (pvIpBlocked(ip)) {   // 2026-12-22: حد الشبكة — ٥ محاولات / ١٥ دقيقة، وكل رفض بيتسجل
        try { D.audit(u.username, 'phone_verify_blocked_ip', 'users', u.username, { ip: String(ip || '').slice(0, 40), window_min: 15, max: PV_IP_MAX }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3393' });}
        throw new HttpErr(429, 'محاولات كثيرة على تأكيد الرقم من الشبكة دي. جرّب تاني بعد ربع ساعة.');
      }
      pvIpNote(ip);
      const b = await readBody(req); try { return send(res, 200, PVM.pvConfirm(u, b && b.code)); } catch (e) { throw bad(e.message); }
    }
    if (p[1] === 'queue' && method === 'GET') { if (!pvStaff) throw forbid('شاشة تأكيد الأرقام للتشغيل والإدارة'); return send(res, 200, PVM.pvQueue()); }
    if (p[1] === 'generate' && method === 'POST') { if (!pvStaff) throw forbid('شاشة تأكيد الأرقام للتشغيل والإدارة'); const b = await readBody(req); try { return send(res, 200, PVM.pvGenerate(+b.user_id, u.username)); } catch (e) { throw bad(e.message); } }
    if (p[1] === 'sent' && method === 'POST') { if (!pvStaff) throw forbid('شاشة تأكيد الأرقام للتشغيل والإدارة'); const b = await readBody(req); try { return send(res, 200, PVM.pvSent(+b.user_id, u.username)); } catch (e) { throw bad(e.message); } }
    throw nf();
  }
  if (p[0] === 'sec-alerts' && method === 'GET') {   // تنبيهات أمان للأدمن: الإيميل غير مضبوط / موظفون بدون إيميل أو تطبيق توثيق
    if (u.role !== 'admin' && !require('./perms').can(u, 'security', 'view')) throw forbid(); require('./otp');
    return send(res, 200, secAlertsFor(u));
  }
  if (p[0] === 'plan4') {   // المراحل الأربعة (خطة محمد): قراءة للجميع المسجلين، إعادة التوزيع للمدير فقط
    const P4 = require('./plan4');
    if (p[1] === 'overview' && method === 'GET') return send(res, 200, P4.overview());
    if (p[1] === 'reassign' && method === 'POST') {
      const DD4 = require('./devdocs');
      if (!DD4.isMgr(u)) throw forbid('إعادة التوزيع للمدير فقط');
      const rows4 = P4.reassign({});
      D.audit(u.username, 'plan4_reassign', 'devplan', '', { n: rows4.length });
      return send(res, 200, P4.overview());
    }
    throw nf();
  }
  if (p[0] === 'metrics' && method === 'GET') { return send(res, 200, require('./metrics').range(url.searchParams.get('from'), url.searchParams.get('to'))); }   // معايير القياس: زمن التغطية · الكيلومتر الفاضي · تكلفة الطن-كيلومتر
  if (['pod-exceptions','pod-audit'].includes(p[0]) || (p[0] === 'operations' && (p[2] === 'pod-code' || p[2] === 'pod-alt'))) { const _pu = getUser(req); if (!_pu) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' }); if (await POD.serve(p, method, _pu, req, res, { send, forbid, bad, nf, readBody, M, K })) return true; }   // سياسة إثبات التسليم (podpolicy.js)
  if (p[0] === 'roster') {   // الأدوار المجدولة (بند ٢٦٥): مُوزّع واحد على نبض التطبيق — قراءة للمسجّلين، والتشغيل اليدوي للمدير والتنفيذي
    const R = require('./ops/roster');
    if (method === 'GET') { if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' }); return send(res, 200, R.state()); }
    const DDOC_R = require('./devdocs');
    if (!DDOC_R.isMgr(u)) throw forbid('تشغيل الأدوار يدويًا للمدير والتنفيذي');
    if (method === 'POST' && p[1] === 'run') { const b = await readBody(req); const out = await R.tick('manual', { force: String(b.code || '') }); D.audit(u.username, 'roster_manual_run', 'ops_roles', String(b.code || ''), { ran: out.length }); return send(res, 200, { ran: out }); }
    if (method === 'POST' && p[1] === 'enable') { const b = await readBody(req); const r = R.enable(String(b.code || ''), !!b.on, b.reason); if (!r) throw nf(); D.audit(u.username, 'roster_enable', 'ops_roles', r.code, { on: !!b.on }); return send(res, 200, r); }
    throw nf();
  }
  if (p[0] === 'workflow') {   // شاشة «سير العمل» (طلب المالك 19 ديسمبر): كل بند وحالته من الدليل — قراءة فقط من dev_plan وdev_plan_proof
    const isOwnerW = (() => { try { return require('./backupx').ownerNames().includes(String(u.username || '').toLowerCase()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3432' }); return false; } })();
    if (!(isOwnerW || ['admin', 'reviewer'].includes(String(u.role)))) throw forbid('سير العمل للمالك والأدمن والمراجع');
    require('./devplan');   // يضمن وجود جداول الخطة والإثباتات قبل أي قراءة
    const WF = require('./workflow'), GO = require('./gateof');
    if (method === 'GET' && p[1] === 'proof' && p[2]) {   // ملف إثبات: نفس صلاحية الشاشة
      const pr = D.db.prepare('SELECT kind,stored,name FROM dev_plan_proof WHERE id=?').get(+p[2]); if (!pr || pr.kind !== 'file') throw nf();
      require('./extras').sendStored(res, url, pr.stored, pr.name, nf); return;
    }
    if (method === 'GET' && p[1] && p[2] === 'proofs') {   // دليل بند واحد (قراءة)
      const it = D.db.prepare('SELECT id,title FROM dev_plan WHERE id=?').get(+p[1]); if (!it) throw nf();
      return send(res, 200, { item: { id: it.id, code: WF.codeOf(it.id), title: it.title }, rows: WF.proofsOf(D, it.id) });
    }
    if (method === 'GET' && !p[1]) return send(res, 200, WF.build(D, { filter: url.searchParams.get('filter'), q: url.searchParams.get('q'), limit: url.searchParams.get('limit'), offset: url.searchParams.get('offset'), gateOf: GO.gateOf, gateLabel: GO.GATE_LABEL }));
    throw nf();
  }
  if (p[0] === 'devplan') {   // خطة تطوير النظام: القراءة للمدير والتنفيذي ومسؤولي الأقسام، والتعديل للمدير والتنفيذي
    const DDOC = require('./devdocs'), PL = require('./devplan'); const mgr = DDOC.isMgr(u);
    // 2026-12-09 (طلب المالك): فحص بند واحد — هل البند تابع لخطة قسم المستخدم؟ (دالة مرفوعة لتُستخدم قبل تعريف allowedPlan)
    function canItem(id) { const r = D.db.prepare('SELECT plan_id FROM dev_plan WHERE id=?').get(+id); if (!r) return false; const pl = PL.planOf(r.plan_id); return mgr || (!!pl && !!pl.dept && DDOC.visibleDepts(u).includes(pl.dept)); }
    const readOk = mgr || DDOC.visibleDepts(u).some(k => k !== 'all');   // 2026-12-09 (طلب المالك): أي دور قسم يفتح خطته
    if (p[1] === 'ops') {   // خطوات التنفيذ + المستشار + المراجعات التلاتة (مرحلة ج)
      const PO = require('./planops');
      if (method === 'GET') {
        if (!readOk) throw forbid();
        const itId = p[2] || url.searchParams.get('item');
        if (!itId) { if (!mgr) throw forbid('نظرة عامة على كل الخطط للإدارة فقط'); return send(res, 200, PO.overview()); }
        if (!canItem(itId)) throw forbid('هذا البند ليس من خطة قسمك'); const r = PO.payload(itId); if (!r) throw nf(); return send(res, 200, r);
      }
      if (method === 'POST') {
        if (!mgr) throw forbid('تعديل الخطوات والمستشار والمراجعات للمدير والتنفيذي');
        const b = await readBody(req); const act = String(b.action || '');
        const wrap = (fn) => { try { return fn(); } catch (e) { throw bad(e.message || 'خطأ'); } };
        if (act === 'step_add') { const r = wrap(() => PO.addStep(b, u.name || u.username)); if (!r) throw nf(); D.audit(u.username, 'plan_step_add', 'devplan', String(b.item), { no: r.no }); return send(res, 200, r); }
        if (act === 'step_set') { const r = wrap(() => PO.setStep(b)); if (!r) throw nf(); D.audit(u.username, 'plan_step_set', 'devplan', String(b.id), { status: r.status }); return send(res, 200, r); }
        if (act === 'step_del') { const r = PO.delStep(b.id); if (!r) throw nf(); D.audit(u.username, 'plan_step_del', 'devplan', String(b.id), {}); return send(res, 200, r); }
        if (act === 'adv_set') { const r = wrap(() => PO.setAdvisor(b, u.name || u.username)); if (!r) throw nf(); D.audit(u.username, 'plan_advisor_set', 'devplan', String(b.item), { code: b.code }); return send(res, 200, r); }
        if (act === 'adv_del') { const r = PO.delAdvisor(b.id); if (!r) throw nf(); D.audit(u.username, 'plan_advisor_del', 'devplan', String(b.id), {}); return send(res, 200, r); }
        if (act === 'rev_set') { const r = wrap(() => PO.setReview(b, u.name || u.username)); if (!r) throw nf(); D.audit(u.username, 'plan_review_set', 'devplan', String(b.item), { stage: r.stage, status: r.status }); return send(res, 200, r); }
        throw bad('إجراء غير معروف');
      }
      throw nf();
    }
    if (p[1] === 'weights') {   // أوزان الأولوية: قراءة لكل من له حق القراءة، وتعديل للمدير/التنفيذي — وكل تعديل يعيد حساب كل البنود
      const PP = require('./planprio');
      if (method === 'GET') { if (!mgr) throw forbid('هذا للإدارة والتنفيذي فقط'); return send(res, 200, PP.state()); }
      if (method === 'PUT' || method === 'POST') { if (!mgr) throw forbid('تعديل الأوزان للمدير والتنفيذي'); const b = await readBody(req); const r = PP.saveWeights(b, u.name || u.username, bad); D.audit(u.username, 'plan_weights_save', 'devplan', 'weights', { w: r.weights, scored: r.scored }); return send(res, 200, r); }
      throw nf();
    }
    if (p[1] === 'apps-all' && method === 'GET') { if (!mgr) throw forbid('هذا للإدارة والتنفيذي فقط'); return send(res, 200, require('./apps')(D).allItems()); }   // كل بنود التطبيقات في نداء واحد
    if (p[1] === 'apps-proof' && method === 'POST') { if (!mgr) throw forbid('إضافة دليل للمدير فقط'); const b = await readBody(req, require('./uploadlimits').BODY_MAX); const r = require('./apps')(D).addItemProof(b, u.name || u.username, bad); D.audit(u.username, 'app_item_proof_add', 'devplan', String(b.src) + ':' + String(b.ref), { kind: b.kind === 'link' ? 'link' : (b.kind === 'note' ? 'note' : 'file') }); return send(res, 200, { ok: true, id: r.id }); }
    if (p[1] === 'apps' && method === 'GET') { if (!mgr) throw forbid('هذا للإدارة والتنفيذي فقط'); const APPM = require('./apps')(D);
      if (p[2]) return send(res, 200, APPM.items(p[2]));   // بنود مجموعة تطبيق واحدة
      return send(res, 200, APPM.list()); }   // تاب «التطبيقات»: كل تطبيق بمراحله ودليله (جدول app_stages)
    if (p[1] === 'room' && method === 'GET') { if (!mgr) throw forbid('هذا للإدارة والتنفيذي فقط'); return send(res, 200, PL.opsRoom()); }   // غرفة العمليات: أرقام محسوبة لحظة العرض
    if (p[1] === 'defects') {   // سجل الأعطال: القراءة والتسجيل لمن يقرأ الخطة، والتعديل وتغيير الحالة والح
      if (u.role === 'admin') ITG('defects');   // (باقي السطر: التعديل للمدير والتنفيذي)
      if (!mgr) throw forbid('هذا للإدارة والتنفيذي فقط');
      if (method === 'GET') return send(res, 200, { rows: PL.defects(), statuses: PL.DEF_STATUS, severities: PL.DEF_SEV, kinds: PL.DEF_KIND, plans: PL.list().map(r => ({ id: r.id, title: r.title })), can_edit: mgr });
      if (method === 'POST') { const b = await readBody(req); const r = PL.saveDefect(b, u.name || u.username, bad, mgr); if (r === 'forbid') throw forbid(); if (!r) throw nf(); D.audit(u.username, b.id ? 'devdefect_update' : 'devdefect_add', 'devplan', String(r.id), { title: r.title, status: r.status }); return send(res, 200, { ok: true, id: r.id }); }
      if (method === 'DELETE' && p[2]) { if (!mgr) throw forbid(); if (!PL.removeDefect(p[2])) throw nf(); D.audit(u.username, 'devdefect_delete', 'devplan', String(p[2]), {}); return send(res, 200, { ok: true }); }
    }
    if (p[1] === 'proof' && p[2]) {   // تنزيل / مراجعة / حذف إثبات
      if (!readOk) throw forbid(); const pr = PL.proofRow(p[2]); if (!pr) throw nf(); if (!canItem(pr.plan_id)) throw forbid('هذا الإثبات ليس من خطة قسمك');
      if (method === 'GET') { if (pr.kind !== 'file') throw nf(); require('./extras').sendStored(res, url, pr.stored, pr.name, nf); return; }
      if (!mgr) throw forbid();
      if (method === 'POST' && p[3] === 'review') { PL.reviewProof(pr.id, await readBody(req), u.name || u.username, bad); const b2 = PL.proofRow(pr.id); D.audit(u.username, 'devplan_proof_review', 'devplan', String(pr.plan_id), { proof: pr.id, status: b2.review_status }); return send(res, 200, { ok: true }); }
      if (method === 'DELETE') { PL.removeProof(pr.id); D.audit(u.username, 'devplan_proof_delete', 'devplan', String(pr.plan_id), { proof: pr.id, kind: pr.kind }); return send(res, 200, { ok: true }); }
    }
    if (p[1] === 'history' && method === 'GET') { if (!mgr) throw forbid('هذا للإدارة والتنفيذي فقط'); return send(res, 200, { rows: PL.histAll(url.searchParams.get('n')) }); }   // سجل تعديلات كل البنود
    if (p[1] === 'decisions' && method === 'GET') { if (!mgr) throw forbid('هذا للإدارة والتنفيذي فقط'); return send(res, 200, { rows: PL.decisionList() }); }   // قائمة القرارات السارية للاختيار كمرجع
    if (p[1] && p[2] === 'doc' && method === 'POST') { if (!mgr) throw forbid('تغيير حالة التوثيق للمدير فقط'); const b = await readBody(req); const it = D.db.prepare('SELECT plan_id FROM dev_plan WHERE id=?').get(+p[1]); if (!it) throw nf(); PL.frozenGuard([it.plan_id], bad); const dec = PL.decisionOf(b, bad); const mx = PL.histMax(); const r = PL.docSet(p[1], b, u.name || u.username, bad); if (!r) throw nf(); PL.stampDec(mx, dec); D.audit(u.username, 'devplan_doc_status', 'devplan', String(r.id), { title: r.title, from: r.from, to: r.to, expert: r.expert, note: r.note }); return send(res, 200, { ok: true }); }
    if (p[1] && p[2] === 'history' && method === 'GET') { if (!readOk) throw forbid(); if (!PL.planExists(p[1])) throw nf(); if (!canItem(p[1])) throw forbid('هذا البند ليس من خطة قسمك'); return send(res, 200, { rows: PL.histOf(p[1]) }); }
    if (p[1] && p[2] === 'proofs') {   // إثباتات بند: قائمة وإضافة (رابط أو ملف)
      if (!readOk) throw forbid(); if (!PL.planExists(p[1])) throw nf(); if (!canItem(p[1])) throw forbid('هذا البند ليس من خطة قسمك');
      if (method === 'GET') return send(res, 200, { rows: PL.proofsOf(p[1]), can_edit: mgr, review: PL.REVIEW });
      if (method === 'POST') { if (!mgr) throw forbid(); const b = await readBody(req, require('./uploadlimits').BODY_MAX); const r = PL.addProof(p[1], b, u.name || u.username, bad); D.audit(u.username, 'devplan_proof_add', 'devplan', String(p[1]), { proof: r.id, kind: b.kind === 'link' ? 'link' : 'file' }); return send(res, 200, { ok: true, id: r.id }); }
    }
    const vis = DDOC.visibleDepts(u), allowedPlan = (pl) => mgr || (!!pl && !!pl.dept && vis.includes(pl.dept)), editPlan = (pl) => !!pl && (mgr || (pl.dept && DDOC.can(u, pl.dept, 'edit')));
    if (p[1] === 'plans') {   // الخطط: قائمة مع ملخص بند ← مرحلة ← خطة، وإنشاء وتسمية الخطط والمراحل (للمدير والتنفيذي)
      if (!readOk) throw forbid(); if (method === 'GET' && p[2] && p[3] === 'log') return send(res, 200, { rows: PL.planLogs(p[2]) });
      if (method === 'GET') return send(res, 200, { plans: PL.plans(allowedPlan), can_manage: mgr });
      if (!mgr) throw forbid();
      const dq = url.searchParams.get('decision_id');
      if (method === 'POST' && p[2] && (p[3] === 'freeze' || p[3] === 'unfreeze' || p[3] === 'freeze-mode')) { const r = (p[3] === 'freeze' ? PL.freeze : p[3] === 'freeze-mode' ? PL.freezeMode : PL.unfreeze)(p[2], await readBody(req), u.name || u.username, bad); if (!r) throw nf(); D.audit(u.username, 'devplan_' + p[3], 'devplan', String(p[2]), r); return send(res, 200, Object.assign({ ok: true }, r)); }
      if (method === 'POST' && p[2] && p[3] === 'phases') { const b = await readBody(req); PL.frozenGuard([p[2]], bad, true); const dec = PL.decisionOf(b, bad); const r = PL.savePhase(p[2], b, bad); if (!r) throw nf(); PL.planLog(p[2], u.name || u.username, 'تسمية مرحلة', JSON.stringify(r).slice(0, 200), dec); D.audit(u.username, 'devplan_phase_name', 'devplan', String(p[2]), r); return send(res, 200, { ok: true }); }
      if (method === 'POST' && !p[2]) { const b = await readBody(req); if (b.id) PL.frozenGuard([b.id], bad, true); const dec = PL.decisionOf(b, bad); const r = PL.savePlan(b, u.name || u.username, bad); if (!r) throw nf(); PL.planLog(r.id, u.name || u.username, b.id ? 'تعديل الخطة' : 'إنشاء الخطة', r.name, dec); D.audit(u.username, 'devplan_plan_save', 'devplan', String(r.id), { name: r.name }); return send(res, 200, { ok: true, id: r.id }); }
      if (method === 'DELETE' && p[2]) { PL.frozenGuard([p[2]], bad, true); const dec = PL.decisionOf({ decision_id: dq }, bad); const n = PL.removePlanDef(p[2]); if (n > 0) PL.planLog(p[2], u.name || u.username, 'حذف الخطة', '', dec); if (n === -1) throw bad('الخطة بها بنود: انقلها أو احذفها الأول'); if (!n) throw bad('الخطط الأساسية (النظام والأقسام) لا تُحذف'); D.audit(u.username, 'devplan_plan_delete', 'devplan', String(p[2]), {}); return send(res, 200, { ok: true }); }
    }
    if (method === 'GET') { if (!readOk) throw forbid(); const pls = PL.plans(allowedPlan), ids = new Set(pls.map(x => x.id)); return send(res, 200, { rows: PL.list().filter(r => ids.has(r.plan_id)), plans: pls, editable: pls.filter(x => editPlan(x)).map(x => x.id), kinds: PL.KINDS, statuses: DDOC.STATUSES, doc_statuses: PL.DOC_ST, can_edit: mgr }); }
    if (method === 'POST' || method === 'DELETE') {   // بنود الخطة: المدير والتنفيذي لكل الخطط، ومسؤول القسم أو المسؤول الفرعي بصلاحية تعديل لخطة قسمه فقط
      let ok = mgr; if (!ok) { const b0 = method === 'POST' ? await readBody(req) : null; req._b0 = b0; const cur = p[1] ? D.db.prepare('SELECT plan_id FROM dev_plan WHERE id=?').get(+p[1]) : (b0 && b0.id ? D.db.prepare('SELECT plan_id FROM dev_plan WHERE id=?').get(+b0.id) : null);
        const tgt = b0 && b0.plan_id ? +b0.plan_id : (cur ? cur.plan_id : 1); ok = editPlan(PL.planOf(tgt)) && (!cur || editPlan(PL.planOf(cur.plan_id))) && (!b0 || !b0.id || !!cur); }
      if (!ok) throw forbid(); }
    if (method === 'POST') { const b = req._b0 || await readBody(req); const cu = b.id ? D.db.prepare('SELECT plan_id FROM dev_plan WHERE id=?').get(+b.id) : null; { const tg = b.plan_id ? +b.plan_id : (cu ? cu.plan_id : 1); if (!cu) PL.frozenGuard([tg], bad, true); else { PL.frozenGuard([cu.plan_id], bad); if (tg !== cu.plan_id) PL.frozenGuard([cu.plan_id, tg], bad, true); } } const dec = PL.decisionOf(b, bad); const mx = PL.histMax(); const r = PL.save(b, u.name || u.username, bad); if (!r) throw nf(); PL.stampDec(mx, dec); D.audit(u.username, 'devplan_save', 'devplan', String(r.id), { title: r.title, status: r.status, changes: r.changes || null }); return send(res, 200, { ok: true, id: r.id }); }
    if (method === 'DELETE' && p[1]) { const it = D.db.prepare('SELECT plan_id,title FROM dev_plan WHERE id=?').get(+p[1]); if (!it) throw nf(); PL.frozenGuard([it.plan_id], bad, true); const dec = PL.decisionOf({ decision_id: url.searchParams.get('decision_id') }, bad); const mx = PL.histMax(); if (!PL.remove(p[1])) throw nf(); D.db.prepare('INSERT INTO dev_plan_hist(item_id,at,by,action,field,before,after) VALUES(?,?,?,?,?,?,?)').run(+p[1], new Date().toISOString(), u.name || u.username, 'حذف', 'البند', String(it.title).slice(0, 600), ''); PL.stampDec(mx, dec); D.audit(u.username, 'devplan_delete', 'devplan', String(p[1]), {}); return send(res, 200, { ok: true }); }
  }
  if (p[0] === 'devdocs-staff') {   // تعيين مسؤول القسم / المسؤولين الفرعيين بصلاحياتهم
    const DDOC = require('./devdocs');
    if (method === 'POST') { const r = DDOC.setStaff(u, await readBody(req), bad); D.audit(u.username, 'dept_staff_set', 'dept', r.dept, { user: r.username, level: r.level }); return send(res, 200, { ok: true }); }
    if (method === 'DELETE' && p[1] && p[2]) { if (!DDOC.removeStaff(u, p[1], decodeURIComponent(p[2]), bad)) throw nf(); D.audit(u.username, 'dept_staff_remove', 'dept', p[1], { user: decodeURIComponent(p[2]) }); return send(res, 200, { ok: true }); }
  }
  if (p[0] === 'devdocs') {   // شاشة المستندات: قوائم لكل قسم، مسؤول القسم والمسؤولين الفرعيين بصلاحيات
    const DDOC = require('./devdocs'); const depts = DDOC.visibleDepts(u); const perms = {}; for (const k of depts) perms[k] = Object.fromEntries(['add', 'edit', 'del', 'dec'].map(a => [a, DDOC.can(u, k, a)]));
    if (p[1] === 'file' && p[2]) {   // تنزيل / حذف ملف مستند
      const fr = DDOC.fileRow(p[2]); if (!fr || !DDOC.can(u, fr.role, 'read')) throw nf();
      if (method === 'GET') { require('./extras').sendStored(res, url, fr.stored, fr.name, nf); return; }
      if (method === 'DELETE') { if (!DDOC.can(u, fr.role, 'edit')) throw forbid(); DDOC.removeFile(p[2]); D.audit(u.username, 'devdoc_file_delete', 'devdoc', String(fr.doc_id), { name: fr.name }); return send(res, 200, { ok: true }); }
    }
    if (p[1] && p[2] === 'files') {   // ملفات مستند: قائمة ورفع
      const doc = D.db.prepare('SELECT id,role FROM dev_docs WHERE id=?').get(+p[1]); if (!doc || !DDOC.can(u, doc.role, 'read')) throw nf();
      if (method === 'GET') return send(res, 200, { rows: DDOC.filesOf(doc.id), can_edit: DDOC.can(u, doc.role, 'edit') });
      if (method === 'POST') { if (!DDOC.can(u, doc.role, 'edit')) throw forbid(); const r = DDOC.addFile(doc.id, await readBody(req, require('./uploadlimits').BODY_MAX), u.name || u.username, bad); D.audit(u.username, 'devdoc_file_add', 'devdoc', String(doc.id), { name: r.name, size: r.size }); return send(res, 200, { ok: true, id: r.id }); }
    }
    if (method === 'GET') { const st = DDOC.staffList(); const mg = {}; for (const k of depts) mg[k] = DDOC.isMgr(u) || (st[k] || []).some(s => s.username === u.username && s.level === 'owner'); const any = Object.values(mg).some(Boolean);
      return send(res, 200, { rows: DDOC.all(DDOC.isMgr(u) ? null : depts), kinds: DDOC.KINDS, statuses: DDOC.STATUSES, roles: DDOC.ROLES, depts, perms, manage: mg, mgr: DDOC.isMgr(u), staff: Object.fromEntries(depts.map(k => [k, st[k] || []])), users: any ? D.db.prepare("SELECT username,name FROM users WHERE active=1 AND role NOT IN ('portal','driver','applicant') ORDER BY name").all() : [] }); }
    if (method === 'POST' && !p[1]) { const b = await readBody(req); const dept = String(b.role || 'all'); let old = null; if (b.id) { old = D.db.prepare('SELECT role FROM dev_docs WHERE id=?').get(+b.id); if (!old) throw nf(); if (!DDOC.can(u, old.role, 'edit') || old.role !== dept && !DDOC.can(u, dept, 'add')) throw forbid(); } else if (!DDOC.can(u, dept, 'add')) throw forbid();
      const r = DDOC.save(b, u.name || u.username, bad); if (!r) throw nf(); D.audit(u.username, r.before ? 'devdoc_update' : 'devdoc_create', 'devdoc', String(r.id), { title: r.title, status: r.status, from: r.before ? r.before.status : null }); return send(res, 200, { ok: true, id: r.id }); }
    if (method === 'DELETE' && p[1]) { const old = D.db.prepare('SELECT role FROM dev_docs WHERE id=?').get(+p[1]); if (!old) throw nf(); if (!DDOC.can(u, old.role, 'del')) throw forbid(); DDOC.remove(p[1]); D.audit(u.username, 'devdoc_delete', 'devdoc', String(p[1]), {}); return send(res, 200, { ok: true }); }
  }
  if (p[0] === 'audit-export' && method === 'GET') {   // UJ-RP-10 (بند 367): الزرار في الشاشة رابط GET — كان بيرجع 404 لأن المسار كان POST بس
    if (String(u.role) !== 'admin') throw forbid('تصدير سجل التدقيق لمدير النظام فقط');
    const AC = require('./auditcsv'); const out = AC.build();
    D.audit(u.username, 'export_csv', 'export', out.filename, { role: u.role, rows: out.count, range: 'audit' });
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + out.filename + '"', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    return res.end(out.csv), true;
  }
  if (p[0] === 'audit-export' && method === 'POST') {   // PH-09-F04: كل تصدير CSV له أثر في سجل التدقيق (الدور والوقت والمدى)
    if (!PERM.can(u, 'audit:export')) throw forbid('تصدير سجل التدقيق لمدير النظام فقط');   // PERM-SINGLE-SOURCE (GAP-04: أدمن فقط)
    const b = await readBody(req); const nm = String(b.name || '').replace(/[^\w.\u0600-\u06FF -]/g, '').slice(0, 80); D.audit(u.username, 'export_csv', 'export', nm || 'csv', { role: u.role, rows: Math.max(0, Math.trunc(+b.rows) || 0), range: String(b.range || '').slice(0, 60) }); return send(res, 200, { ok: true });
  }
  if (p[0] === 'insurance-approval' && method === 'POST') {   // اعتماد معالجة تأمين البضاعة: مرة واحدة من المحاسب القانوني (محاسب أو مدير النظام)، وبعدها بيتطبق في الفواتير والقيود
    if (!PERM.can(u, 'screen:tax_payments:write', { path: 'raw' })) throw forbid('اعتماد التأمين لنفس أدوار القرارات الضريبية والمحاسبية في مصفوفة الصلاحيات (سداد الضرايب: تعديل)');   // PERM-SINGLE-SOURCE: نفس قايمة (سداد الضرايب: تعديل)
    const b = await readBody(req); const cur = D.getSettings().insurance_approval; if (cur && cur.ok) throw bad('معالجة التأمين معتمدة بالفعل من ' + cur.by);
    D.setSetting('insurance_approval', { ok: true, by: u.name || u.username, at: D.now(), note: String(b.note || '').slice(0, 300) }); D.bump(); D.audit(u.username, 'insurance_approve', 'settings', 'insurance', { note: String(b.note || '').slice(0, 300) }); return send(res, 200, { ok: true });
  }
  if (p[0] === 'sessions') {   // أجهزتي: قائمة، خروج عن بُعد، حظر، فك حظر
    const DV = require('./devices');
    if (method === 'GET' && !p[1]) { const out = DV.list(u.id, u.token); if (require('./backupx').ownerNames().includes(String(u.username).toLowerCase())) { const cd = (D.db.prepare('SELECT did FROM sessions WHERE token=?').get(u.token) || {}).did; out.registered = DV.regList(u.id, cd); } return send(res, 200, out); }
    if (method === 'POST' && p[1] && p[2] === 'revoke') { const r = DV.revoke(u.id, p[1], u.token); if (r === 'self') throw bad('هذا هو الجهاز الحالي. استخدم تسجيل الخروج'); if (!r) throw nf(); D.audit(u.username, 'session_revoke', 'users', u.username); return send(res, 200, { ok: true }); }
    if (method === 'POST' && p[1] && p[2] === 'block') { const r = DV.block(u.id, p[1], u.token, u.username); if (r === 'self') throw bad('لا يمكن حظر الجهاز الحالي'); if (!r) throw nf(); D.audit(u.username, 'device_block', 'users', u.username); return send(res, 200, { ok: true, note: r === 'nodid' ? 'الجهاز قديم وليس له بصمة: أُقفلت جلسته فقط، غيّر كلمة المرور لو شككت فيه' : null }); }
    if (method === 'POST' && p[1] && p[2] === 'unblock') { if (!DV.unblock(u.id, p[1])) throw nf(); D.audit(u.username, 'device_unblock', 'users', u.username); return send(res, 200, { ok: true }); }
    if (method === 'POST' && p[1] && ['reg-approve', 'reg-reject', 'reg-revoke', 'reg-confirm'].includes(p[2])) {   // سجل أجهزة المالك: اعتماد/رفض/إلغاء تسجيل (p54h17) وتأكيد المالك الصريح لجهازه (p54h18، طلب 51482539)
      if (!require('./backupx').ownerNames().includes(String(u.username).toLowerCase())) throw forbid('سجل الأجهزة المسجلة لحساب المالك فقط');
      const cd = (D.db.prepare('SELECT did FROM sessions WHERE token=?').get(u.token) || {}).did;
      if (p[2] === 'reg-approve') { if (!DV.regApprove(u.id, p[1], u.username)) throw nf(); D.audit(u.username, 'owner_device_approve', 'users', u.username); return send(res, 200, { ok: true }); }
      if (p[2] === 'reg-confirm') { if (!DV.regConfirm(u.id, p[1], u.username)) throw nf(); D.audit(u.username, 'owner_device_confirm', 'users', u.username); return send(res, 200, { ok: true }); }
      if (p[2] === 'reg-reject') { if (!DV.regReject(u.id, p[1])) throw nf(); D.audit(u.username, 'owner_device_reject', 'users', u.username); return send(res, 200, { ok: true }); }
      const r = DV.regRevoke(u.id, p[1], cd); if (r === 'self') throw bad('هذا هو الجهاز الحالي: لا يمكن إلغاء تسجيله وأنت عليه'); if (!r) throw nf(); D.audit(u.username, 'owner_device_revoke', 'users', u.username); return send(res, 200, { ok: true });
    }
    throw nf();
  }
  // ===== build batch 01: قنوات الدفع والدفعات (56484313 · 56492201 · 56495634 · 56496611 · 56499942 · 56503915)
  // ===== شاشة الوقود للإدارة (2026-12-09): كل العربيات، التنبيهات مجمّعة، واعتماد الشحن
  if (p[0] === 'fueladmin') {
    const FA = require('./fueladmin');
    if (!FA.isStaff(u)) throw forbid('شاشة وقود الأسطول للموظفين فقط');
    const bFA = method === 'POST' ? ((await readBody(req)) || {}) : {};
    const runFA = (fn) => { try { return fn(); } catch (e) { if (e && e.status === 404) throw nf(e.message); if (e && e.status === 400) throw bad(e.message); if (e && e.status === 403) throw forbid(e.message); throw e; } };   // 2026-12-11: حارس فلوس الوقود يرجع 403 وليس 500
    if (method === 'GET' && !p[1]) return send(res, 200, FA.view());
    if (method === 'POST' && p[1] === 'topups' && !p[2]) return send(res, 200, runFA(() => FA.addTopup(u, bFA)));
    // 2026-12-21 (قرار محمد عبر main): تسجيل تعبئة من شاشة الوقود للموظفين — نفس addFill، مسار تاني، من غير منطق جديد
    if (method === 'POST' && p[1] === 'fills' && !p[2]) return send(res, 200, runFA(() => {
      const FUEL = require('./fuel');
      return FUEL.addFill({ bad, forbid, nf, prepare, perms: { fuel_wallet: true } }, u, null, null, K.computeAll(), bFA);
    }), true);
    if (method === 'POST' && p[1] === 'topups' && p[2] && (p[3] === 'approve' || p[3] === 'reject')) return send(res, 200, runFA(() => FA.decideTopup(u, p[2], p[3] === 'approve', bFA)));
    if (method === 'POST' && p[1] === 'alerts' && p[2] && p[3] === 'seen') return send(res, 200, runFA(() => FA.seenAlert(u, p[2])));
    throw nf();
  }
  if (p[0] === 'paychannels') {
    if (method === 'GET' && !p[1]) return send(res, 200, { channels: PAY.channels(u.id) });
    if (method === 'POST' && !p[1]) { const b = await readBody(req); return send(res, 200, PAY.addChannel(u, b)); }
    if (method === 'PUT' && p[1]) { const b = await readBody(req); return send(res, 200, PAY.updateChannel(u, p[1], b)); }
    throw nf();
  }
  if (p[0] === 'payments') {
    if (!['admin', 'executive', 'accountant', 'acc_mgr'].includes(u.role)) throw forbid('الدفعات للمحاسبة والإدارة فقط');   // GAP-01: نفس أدوار المصفوفة المالية، والحسابات الخارجية ممنوعة
    if (method === 'GET' && !p[1]) { const q = Object.fromEntries(new URL(req.url, 'http://x').searchParams); return send(res, 200, { payments: PAY.listPayments(q) }); }
    // موجة ١: نفس مفتاح التكرار = 409
    if (method === 'POST' && !p[1]) { const b = await readBody(req); const _IDM = require('./idem'); const _k = _IDM.keyOf(req); const r = _k ? D.tx(() => _IDM.once(_k, 'payment', () => PAY.addPayment(u, b, _k))) : PAY.addPayment(u, b, ''); D.bump(); return send(res, 200, r); }
    if (method === 'GET' && p[1] === 'summary') { const q = Object.fromEntries(new URL(req.url, 'http://x').searchParams); return send(res, 200, PAY.summary({ operation: q.operation, bol_id: q.bol_id, cur: q.cur, due: q.due })); }
    // ١ يناير ٢٠٢٧: إلغاء دفعة بوليصة — بيلغي قيد التحصيل المرتبط ويرجّع المتبقي (نفس نمط إلغاء دفعة الفاتورة)
    if (method === 'POST' && p[1] && p[2] === 'void') { const b = await readBody(req); return send(res, 200, PAY.voidPayment(u, p[1], b)); }
    throw nf();
  }
  // ===== خريطة الأجهزة: شاشة داخلية للفريق (56477402 · 56488223 · 56503915)
  if (p[0] === 'source-report' && method === 'GET') {   // p83: تقرير مصادر الطلبات
    if (!['admin', 'executive', 'sales', 'operations', 'accountant'].includes(u.role)) throw forbid();
    return send(res, 200, require('./srcreport').build(K.computeAll(), (en, r) => EX.canSeeRow(en, r, u))), true;
  }
  // بند 122: سجل أخطاء الواجهة — أي زر أو طلب بيفشل بيتسجل باسم الشاشة والإجراء، من غير ما يزعج المستخدم.
  if (p[0] === 'client-errors' && method === 'POST') {
    try { D.db.exec('CREATE TABLE IF NOT EXISTS client_errors (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, username TEXT, kind TEXT, screen TEXT, action TEXT, status INTEGER, message TEXT, ua TEXT, ip TEXT)'); } catch (e) { try { console.error('client-errors:create_table', String((e && e.message) || e).slice(0, 140)); } catch (_) { require('./procsafe').note('swallowed_read', _, { where: 'server.js:3622' });} }
    const b = await readBody(req);
    const cut = (v, n) => String(v == null ? '' : v).slice(0, n);
    if (rateHit('clienterr|' + u.id, 30)) return send(res, 200, { ok: true, throttled: true });
    D.db.prepare('INSERT INTO client_errors(at,username,kind,screen,action,status,message,ua,ip) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(new Date().toISOString(), u.username, cut(b.kind || 'api', 20), cut(b.screen, 120), cut(b.action, 160), Number(b.status) || 0, cut(b.message, 300), cut(b.ua, 200), String(req.socket.remoteAddress || '').slice(0, 60));
    return send(res, 200, { ok: true });
  }
  if (p[0] === 'client-errors' && method === 'GET') {   // عرض آخر الأخطاء — أدمن/تنفيذي بس
    if (!['admin', 'executive'].includes(u.role) && !require('./itperms').isOwner(u)) throw forbid('سجل أخطاء الواجهة للإدارة');
    let rows = []; try { rows = D.db.prepare('SELECT * FROM client_errors ORDER BY id DESC LIMIT 200').all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3604' });}
    return send(res, 200, { rows });
  }
  if (p[0] === 'devicesmap' && method === 'GET') {
    const internal = require('./itperms').isOwner(u) || ['admin', 'executive', 'ops_mgr', 'operations', 'fleet_mgr'].includes(u.role);
    if (!internal) throw bad('هذه الشاشة للفريق فقط');
    const q = Object.fromEntries(new URL(req.url, 'http://x').searchParams);
    return send(res, 200, { colors: DVM.ROLE_COLORS, pins: DVM.pins({ with_loc: q.with_loc === '1', max_age_min: q.max_age_min }) });
  }
  if (p[0] === 'devicepos' && method === 'POST') {   // الجهاز يسجل موقعه هو، وليس موقع أحد آخر
    const b = await readBody(req);
    // موجة ١: حد ٦٠ طلب/دقيقة
    if (rateHit('devpos|' + u.id, 60)) { D.audit(u.username, 'rate_limited', 'device_locs', String(u.id), { cls: 'devpos' }); throw new HttpErr(429, 'طلبات مواقع كتير في وقت قصير. المشاركة هتشتغل لوحدها بعد دقيقة.'); }
    const dv = require('./devices'), did = parseCookies(req.headers.cookie).did;
    if (!dv.validDid(did)) throw bad('جهاز غير معروف');
    // p86: نقطة واحدة (lat/lng) أو دفعة points (٣٠ نقطة بحد أقصى) — والوقت من السيرفر إن أرسل الجهاز وقتًا غير منطقي
    const pts = Array.isArray(b.points) ? b.points.slice(0, 30) : [b]; if (!pts.length) throw bad('لا توجد نقاط');
    for (const x of pts) if (!(Math.abs(+x.lat) <= 90 && Math.abs(+x.lng) <= 180)) throw bad('إحداثيات غير صحيحة');
    const nowT = Date.now(), ins = D.db.prepare('INSERT INTO device_locs(user_id,did,lat,lng,acc,ts,ip) VALUES(?,?,?,?,?,?,?)');
    for (const x of pts) { const t = Number(x.t); ins.run(u.id, did, +x.lat, +x.lng, x.acc == null ? null : +x.acc, Number.isFinite(t) && t <= nowT && t > nowT - 3600000 ? t : nowT, req.socket.remoteAddress || null); }
    try { D.db.prepare('DELETE FROM device_locs WHERE ts<?').run(Date.now() - 30 * 86400000); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3652' }); /* الاحتفاظ ٣٠ يوم */ }
    return send(res, 200, { ok: true });
  }
  if (p[0] === 'drv-sessions' && method === 'GET') {   // EX-126: سجل ساعات القيادة — علامة على أي جلسة عدّت ١٢ ساعة
    const _ok = ['admin','executive','ops_mgr','operations','fleet_mgr','accountant','reviewer'].includes(u.role) || require('./itperms').isOwner(u);
    if (!_ok) throw forbid('سجل ساعات القيادة للتشغيل والإدارة والحسابات');
    const DS = require('./drvsess'); const lim = +new URL(req.url, 'http://x').searchParams.get('limit') || 100;
    const v = DS.view(lim);
    const rows = v.sessions.map(x => Object.assign({}, x, { hours: +(Number(x.moving_sec) / 3600).toFixed(2), over12: Number(x.moving_sec) >= 12 * 3600 }));
    return send(res, 200, { rows, alerts: v.alerts, levels: DS.alertHours(), moving_kmh: DS.MOVING_KMH });
  }
  // ===== سجل التغييرات: قراءة بس، نفس صلاحية خريطة الأجهزة (56457006)
  if (p[0] === 'opslog' && method === 'GET') {
    const internal = require('./itperms').isOwner(u) || ['admin', 'executive', 'ops_mgr', 'operations', 'fleet_mgr', 'reviewer'].includes(u.role);
    if (!internal) throw bad('السجل للفريق فقط');
    const fsx = require('node:fs'), px = require('node:path');
    const f = px.join(D.DATA_DIR, 'ops-changelog.md');
    let md = '';
    try { md = fsx.readFileSync(f, 'utf8'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3670' }); return send(res, 200, { md: '', rows: [], missing: true }); }
    const rows = md.split('\n').filter((l) => l.trim().startsWith('|'))
      .map((l) => l.split('|').slice(1, -1).map((c) => c.trim()))
      .filter((r) => r.length >= 4 && r[0] !== '#' && !/^[-: ]+$/.test(r[0]));
    return send(res, 200, { md, rows, mtime: fsx.statSync(f).mtime.toISOString() });
  }
  // ===== فحص الاتساق: قراءة من قاعدة الداشبورد (مزامنة من الشيت) — 2026-12-17
  if (p[0] === 'consistency' && method === 'GET') {
    const internal = require('./itperms').isOwner(u) || ['admin', 'executive', 'reviewer', 'data'].includes(u.role);
    if (!internal) throw forbid('شاشة فحص الاتساق للفريق فقط');
    const qs = new URL(req.url, 'http://x').searchParams;
    let sync = null;
    try { sync = D.db.prepare('SELECT last_ok_at, last_fail_at, last_error, rows, source FROM consistency_sync WHERE id=1').get() || null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3654' }); sync = null; }
    const ageH = sync && sync.last_ok_at ? (Date.now() - Date.parse(sync.last_ok_at)) / 36e5 : null;
    const stale = ageH == null || !(ageH < 6);
    const meta = { available: !stale && !!sync, last_ok_at: sync ? sync.last_ok_at : null, last_fail_at: sync ? sync.last_fail_at : null, rows: sync ? sync.rows : 0, source: sync ? sync.source : null };
    if (stale) return send(res, 200, { meta, findings: [], kinds: [], statuses: [], counts: {} });
    let rows = [];
    try { rows = D.db.prepare('SELECT id, kind, tab, row_ref, item_no, problem, evidence, verdict, fix, unverified, status, updated_at FROM consistency_findings ORDER BY kind, CAST(item_no AS INTEGER), id').all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3660' }); return send(res, 200, { meta: Object.assign({}, meta, { available: false }), findings: [], kinds: [], statuses: [], counts: {} }); }
    const kinds = [...new Set(rows.map((r) => r.kind))];
    const statuses = [...new Set(rows.map((r) => r.status))];
    const fk = qs.get('kind') || '', fsx = qs.get('status') || '';
    if (fk) rows = rows.filter((r) => r.kind === fk);
    if (fsx) rows = rows.filter((r) => r.status === fsx);
    if (p[1] === 'export') {
      const head = ['النوع', 'التاب', 'الصف', 'رقم البند', 'المشكلة', 'الدليل', 'الحكم', 'الإصلاح', 'دليل غير متحقق', 'الحالة'];
      const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const csv = '\ufeff' + [head.map(esc).join(',')].concat(rows.map((r) => [r.kind, r.tab, r.row_ref, r.item_no, r.problem, r.evidence, r.verdict, r.fix, r.unverified, r.status].map(esc).join(','))).join('\r\n');
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="consistency.csv"', 'Cache-Control': 'no-store' });
      return res.end(csv);
    }
    return send(res, 200, { meta, findings: rows, kinds, statuses, counts: rows.reduce((a, r) => (a[r.kind] = (a[r.kind] || 0) + 1, a), {}) });
  }
  // ===== التوثيق: ملفات docs/*.md (قراءة بس) — تاب «التوثيق» في الداشبورد (2026-12-07)
  if (p[0] === 'docs' && method === 'GET') {
    if (u.role === 'portal' || u.role === 'driver') throw forbid('التوثيق لفريق العمل فقط');
    const fsx = require('node:fs'), px = require('node:path');
    const dir = px.join(__dirname, 'docs');
    const PRIV = u.role === 'admin' || require('./itperms').isOwner(u);   // مرجع الـAPI والجداول للأدمن والمالك بس (طلب محمد 2026-12-08)
    const FILES = [['README', 'نظرة عامة'], ['ARCHITECTURE', 'المعمارية'], ['SCREENS', 'دليل الشاشات'], ['API', 'مرجع الـAPI'], ['TABLES', 'الجداول'], ['CHANGELOG', 'سجل التغييرات']]
      .filter(([slug]) => PRIV || (slug !== 'API' && slug !== 'TABLES'));
    if (!p[1]) {
      const rows = FILES.map(([slug, title]) => {
        let st = null; try { st = fsx.statSync(px.join(dir, slug + '.md')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3713' }); /* ملف ناقص */ }
        return { slug, title, size: st ? st.size : 0, mtime: st ? st.mtime.toISOString() : null, missing: !st };
      });
      return send(res, 200, { rows, count: rows.filter((r) => !r.missing).length });
    }
    const slug = String(p[1]).replace(/[^A-Za-z0-9_-]/g, '');
    if (!PRIV && (slug === 'API' || slug === 'TABLES')) throw forbid('مرجع الـAPI والجداول للأدمن والمالك فقط');
    const f = px.join(dir, slug + '.md');
    if (!slug || !fsx.existsSync(f)) throw nf('لا يوجد مستند بهذا الاسم');
    const md = fsx.readFileSync(f, 'utf8');
    if (url.searchParams.get('dl') === '1') {
      res.writeHead(200, { 'Content-Type': 'text/markdown; charset=utf-8', 'Content-Disposition': 'attachment; filename="' + slug + '.md"', 'Cache-Control': 'no-store' });
      return res.end(md);
    }
    return send(res, 200, { slug, md, mtime: fsx.statSync(f).mtime.toISOString() });
  }
  if (p[0] === 'password' && method === 'POST') { const b = await readBody(req); const row = D.db.prepare('SELECT * FROM users WHERE id=?').get(u.id); if (!row.hash) throw bad('حسابك يدخل بجوجل وليس له كلمة مرور'); // EMP-SEC-01 (٣١ ديسمبر ٢٠٢٦، قرار محمد): الموظف اللي في وضع «لازم يغيّر كلمة المرور» (must_change=1)
  //   بيغيّرها من جلسته المصادَقة بكلمة جديدة بس — القديمة مش مطلوبة. أي تغيير في الوضع العادي لسه بيطلب القديمة.
  const _mustChange = Number(row.must_change) === 1;
  if (!_mustChange && !D.checkPw(String(b.old || ''), row.salt, row.hash)) throw bad('كلمة المرور الحالية غير صحيحة'); const _PWM = require('./password'); const _pwWhy = _PWM.weakReason(String(b.new || ''), { staff: _PWM.isStaffRole(u.role), username: u.username, phone: u.phone, name: u.name }); if (_pwWhy) throw bad(_pwWhy);   // 2026-12-29 (أمر main): سياسة حسب الدور — كان ٨ أحرف ثابتة وبتتخطى password.js if (b.old && String(b.new) === String(b.old)) throw bad('كلمة المرور الجديدة يجب أن تكون مختلفة عن الحالية'); const h = D.hashPw(b.new); D.db.prepare('UPDATE users SET salt=?,hash=?,must_change=0 WHERE id=?').run(h.salt, h.hash, row.id);   // EMP-SEC-01: الصف المقروء من القاعدة (u.id مش مضمون في كل مسارات الجلسة) D.db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(row.id, u.token);
  try { D.db.prepare('DELETE FROM webauthn_creds WHERE user_id=?').run(u.id); } catch (e) { try { require('./procsafe').note('swallow:webauthn_clear', e, { where: 'server.js', user: u.username }); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'server.js:3733' }); /* تسجيل best-effort */ } } D.audit(u.username, 'password', 'users', u.username); return send(res, 200, { ok: true }); }

  // ---- admin: users / settings / audit ----
  // 2026-12-19 (عيب: /api/demo-pref كان 404): الكلاينت بيحفظ تفضيل «بيانات العرض» والسيرفر ماكانش عنده route.
  if (p[0] === 'demo-pref' && method === 'POST') { const _u = getUser(req); if (!_u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    const b = await readBody(req); const on = b && (b.on === 1 || b.on === '1' || b.on === true) ? 1 : 0;
    D.db.exec('CREATE TABLE IF NOT EXISTS demo_pref (username TEXT PRIMARY KEY, on_ INTEGER NOT NULL DEFAULT 0, at TEXT)');
    D.db.prepare('INSERT INTO demo_pref(username,on_,at) VALUES(?,?,?) ON CONFLICT(username) DO UPDATE SET on_=excluded.on_, at=excluded.at').run(String(_u.username || '').toLowerCase(), on, D.now());
    D.audit(_u.username, 'demo_pref_set', 'users', _u.username, { on });
    return send(res, 200, { ok: true, on: !!on }), true; }
  if (p[0] === 'users') {
    if (u.role !== 'admin') throw forbid();
    // D8: طلبات «ضيف إيميل» — حساب قديم مالوش إيميل بيسجّل طلب، والأدمن بيعتمده أو يرفضه من هنا
    if (p[1] === 'pw-email-reqs' && method === 'GET') return send(res, 200, { rows: D.db.prepare("SELECT r.id,r.user_id,r.email,r.phone,r.at,r.status,u.username,u.name FROM pw_email_req r JOIN users u ON u.id=r.user_id WHERE r.status='pending' ORDER BY r.id DESC LIMIT 100").all() });
    if (p[1] === 'pw-email-req' && p[2] && method === 'POST') {
      const bq = await readBody(req); const okq = !!bq.approve;
      const rq = D.db.prepare("SELECT r.*,u.username FROM pw_email_req r JOIN users u ON u.id=r.user_id WHERE r.id=? AND r.status='pending'").get(+p[2]);
      if (!rq) throw nf();
      ownerShield(u, { username: rq.username });   // UJ-ADMIN-01: إيميل حساب المالك مايتغيّرش من حساب تاني — تغييره = باب استرجاع كلمة السر
      if (okq) { if (D.db.prepare('SELECT 1 FROM users WHERE lower(email)=? AND id<>?').get(String(rq.email).toLowerCase(), rq.user_id)) throw bad('هذا الإيميل صار مسجلًا على حساب آخر — ارفض الطلب وسجّله يدويًا'); D.db.prepare('UPDATE users SET email=?, email_verified=0 WHERE id=?').run(rq.email, rq.user_id); }   // بند 339: إيميل باعتماد أدمن (مش تأكيد ذاتي بكود) يفضل غير متحقق لحد أول كود دخول ناجح — لو غلط، الحساب يتقفل بدل ما يتمرّر
      D.db.prepare('UPDATE pw_email_req SET status=?,decided_by=?,decided_at=? WHERE id=?').run(okq ? 'approved' : 'rejected', u.username, D.now(), rq.id);
      D.audit(u.username, okq ? 'pw_email_approve' : 'pw_email_reject', 'users', rq.username, { email: rq.email, req: rq.id });
      try { NT.safe(() => NT.notify([rq.user_id], { title: okq ? 'اتضاف إيميل لحسابك' : 'طلب إضافة الإيميل اترفض', body: okq ? 'يمكنك استخدام «نسيت كلمة المرور» الآن.' : 'كلّم الدعم لو محتاج تضيف إيميل.', url: '/staff/', tag: 'pwemailres-' + rq.id , type: 'offers'})); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3754' });}
      return send(res, 200, { ok: true });
    }
    if (method === 'GET') return send(res, 200, D.db.prepare("SELECT id,username,name,role,active,employee,hr_officer,it_officer,email,totp_enabled,created_at FROM users WHERE role NOT IN ('portal','driver','applicant','agent') ORDER BY id").all().map(x => Object.assign(x, { is_owner: require('./backupx').ownerNames().includes(String(x.username).toLowerCase()) })));
    const b = await readBody(req); if (!b || typeof b !== 'object' || Array.isArray(b)) throw bad('جسم الطلب فاضي أو غير صحيح — مفيش أي حاجة اتغيرت.'); const _curRole = (method === 'PUT' && p[1]) ? ((D.db.prepare('SELECT role FROM users WHERE id=?').get(+p[1]) || {}).role || null) : null; if (b.role && require('./roles').isDisabledRole(b.role) && !(_curRole && _curRole === b.role)) throw bad('هذا الدور متعطّل من شاشة المستخدمين — لا يُسند لحساب. الحسابات القائمة كما هي.'); if (b.role && require('./salesflag').blocks(b.role) && !(_curRole && _curRole === b.role)) throw bad('دور المبيعات مقفول — يتفتح من الإعدادات الأول (sales_enabled).'); const mail = 'email' in b ? String(b.email || '').trim().toLowerCase().slice(0, 120) : undefined; if (mail && !require('./mail').EMAIL_RE.test(mail)) throw bad('الإيميل غير صحيح');   // الإيميل: لرسايل الأتمتة
    if (method === 'POST' && b.role === require('./driver').ROLE) {   // PH-07-F13: حساب سائق من شاشة المستخدمين: بنفس صلاحيات تطبيق السائق، من غير صلاحيات مالية ومن غير سجل موظف تلقائي
      reauth(u, b); const un = String(b.username || '').trim().toLowerCase(); if (!/^[a-z0-9._-]{3,30}$/.test(un)) throw bad('اسم المستخدم: حروف إنجليزية وأرقام فقط (3-30)');
      const d9 = K.computeAll().maps.drv.get(String(b.driver || '')); if (!d9) throw bad('اختر سائقًا موجودًا'); if (!AP.isApproved(d9)) throw bad('السائق ما زال ينتظر موافقة الإدارة'); if (d9.status === 'غير نشط') throw bad('السائق غير نشط');
      require('./pwpolicy').assert(b.password, 'driver', bad); if (D.db.prepare('SELECT 1 FROM users WHERE role=? AND party=?').get('driver', d9.code)) throw bad('السائق له حساب بالفعل'); if (D.db.prepare('SELECT 1 FROM users WHERE username=?').get(un)) throw bad('اسم المستخدم موجود');
      const h9 = D.hashPw(b.password); const id9 = D.db.prepare('INSERT INTO users(username,name,role,salt,hash,party,phone,must_change,active,created_at) VALUES(?,?,?,?,?,?,?,1,1,?)').run(un, d9.name, 'driver', h9.salt, h9.hash, d9.code, require('./onboard').phoneNorm ? (require('./onboard').phoneNorm(d9.phone) || null) : null, D.now()).lastInsertRowid;
      D.audit(u.username, 'driver_account_create', 'drivers', d9.code, { username: un, via: 'users' }); try { require('./testcreds').record({ username: un, password: b.password, role: 'driver', name: d9.name, note: 'حساب سائق', by: u.username }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3764' });} return send(res, 200, { ok: true, id: Number(id9) });
    }
    if (method === 'POST') { reauth(u, b); const un = String(b.username || '').trim().toLowerCase(); if (!/^[a-z0-9._-]{3,30}$/.test(un)) throw bad('اسم المستخدم: حروف إنجليزية وأرقام فقط (3-30)'); const _RR = require('./roles'); if (!(M.ROLES[b.role] || (_RR.LEAD || {})[b.role])) throw bad('الدور غير صحيح: «' + b.role + '» ليس من أدوار النظام (' + (_RR.BASE || []).join(' / ') + ' — والقائد بيتكتب زي sales_mgr أو ops_mgr)'); if (b.role === PG.ROLE && !require('./itperms').isOwner(u)) throw bad('دور شريك الشركة يتعيّن من المالك فقط'); if (b.role === 'admin' && !require('./itperms').adminOwnerReady()) throw bad('لا يوجد مالك مسجل في النظام — لا يمكن إنشاء حساب أدمن قبل تسجيل المالك.'); require('./pwpolicy').assert(b.password, 'staff', bad); if (D.db.prepare('SELECT 1 FROM users WHERE username=?').get(un)) throw bad('اسم المستخدم موجود'); const ph = String(b.phone || '').replace(/[^\d]/g, '').replace(/^0020/, '').replace(/^20/, '0'); if (!/^01[0125]\d{8}$/.test(ph)) throw bad('رقم الموبايل إجباري ولازم يكون رقم مصري صحيح (01xxxxxxxxx)'); if (!mail || !require('./mail').EMAIL_RE.test(mail)) throw bad('الإيميل إجباري لأي حساب جديد — اكتب إيميل صحيح'); if (D.db.prepare('SELECT 1 FROM users WHERE phone=?').get(ph)) throw bad('هذا الرقم مسجل على حساب آخر'); if (D.db.prepare('SELECT 1 FROM users WHERE lower(email)=?').get(mail)) throw bad('هذا الإيميل مسجل على حساب آخر'); const h = D.hashPw(b.password); if (b.employee && !D.getRow('employees', b.employee)) throw bad('كود الموظف غير موجود'); if (String(b.party || '').trim()) throw bad('حساب موظف لا يمكن ربطه بطرف — حسابات العملاء والموردين والملاك والسائقين تُنشأ من مساراتها بدورها الخاص.');   /* EX-103 */ const ins = D.db.prepare('INSERT INTO users(username,name,role,salt,hash,employee,hr_officer,it_officer,email,phone,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(un, b.name || un, b.role, h.salt, h.hash, b.employee || null, b.hr_officer ? 1 : 0, b.it_officer ? 1 : 0, mail || null, ph, D.now()); if (b.role === 'admin') D.audit(u.username, 'admin_account_created', 'users', un, { role: b.role, email: !!mail, phone: !!ph });
      // 2026-12-11: أي حساب جديد يُنشأ معه سجل موظف تلقائي ويُربط بكوده (قرار محمد) — وبدون ذلك تبقى شاشات الصلاحيات فارغة
try { if (!b.employee) { const _ec = 'EM-' + ins.lastInsertRowid; if (!D.getRow('employees', _ec)) D.db.prepare('INSERT INTO employees(code,name,role,status,notes,created_at) VALUES(?,?,?,?,?,?)').run(_ec, b.name || un, b.role, 'نشط', 'أُنشئ تلقائيًا مع المستخدم ' + un, D.now()); D.db.prepare('UPDATE users SET employee=? WHERE id=?').run(_ec, ins.lastInsertRowid); } } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3768' }); } if (b.role === PG.ROLE) PG.ensureRow(Number(ins.lastInsertRowid), u.username); const emp = b.role === PG.ROLE ? (b.employee || null) : (b.employee || HR.ensureEmployee(D.db.prepare('SELECT * FROM users WHERE id=?').get(Number(ins.lastInsertRowid)), u.username)); D.audit(u.username, 'create', 'users', un, { employee: emp, hr_officer: !!b.hr_officer }); NT.newUser({ username: un, role: b.role }, u); try { require('./testcreds').record({ username: un, password: b.password, role: b.role, name: b.name || un, note: 'أُنشئ من شاشة المستخدمين', by: u.username }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3768' });} return send(res, 200, { ok: true, employee: emp }); }
    if (method === 'PUT' && p[1]) { const t = D.db.prepare("SELECT * FROM users WHERE id=? AND role NOT IN ('portal','driver','applicant','agent')").get(+p[1]); if (!t) throw nf(); ownerShield(u, t); if (['role', 'active', 'password', 'reset_2fa', 'employee', 'hr_officer', 'it_officer', 'perms'].some(k => k in b)) reauth(u, b); if ('employee' in b && b.employee && !D.getRow('employees', b.employee)) throw bad('كود الموظف غير موجود'); if (b.role && !M.ROLES[b.role]) throw bad('الدور غير صحيح'); if (b.role === 'admin' && t.role !== 'admin') { if (!require('./itperms').adminOwnerReady()) throw bad('لا يوجد مالك مسجل في النظام — لا يمكن ترقية حساب لأدمن قبل تسجيل المالك.'); D.audit(u.username, 'admin_account_promoted', 'users', t.username, { from: t.role }); } if ((b.role === PG.ROLE || t.role === PG.ROLE) && !require('./itperms').isOwner(u)) throw bad('تعيين أو تغيير دور شريك الشركة من المالك فقط'); if (t.id === u.id && (b.active === 0 || (b.role && b.role !== 'admin'))) throw bad('لا يمكنك تعطيل نفسك أو تغيير دورك'); if (b.role === PG.ROLE && t.role !== PG.ROLE) PG.ensureRow(t.id, u.username); D.db.prepare('UPDATE users SET name=?,role=?,active=?,employee=?,hr_officer=?,it_officer=?,email=? WHERE id=?').run(b.name ?? t.name, b.role ?? t.role, b.active === undefined ? t.active : (b.active ? 1 : 0), 'employee' in b ? (b.employee || null) : t.employee, 'hr_officer' in b ? (b.hr_officer ? 1 : 0) : (t.hr_officer ? 1 : 0), 'it_officer' in b ? (b.it_officer ? 1 : 0) : (t.it_officer ? 1 : 0), mail === undefined ? t.email : (mail || null), t.id); if (b.password) { require('./pwpolicy').assert(b.password, t.role === 'portal' || t.role === 'driver' || t.role === 'agent' ? 'client' : 'staff', bad); const h = D.hashPw(b.password); D.db.prepare('UPDATE users SET salt=?,hash=? WHERE id=?').run(h.salt, h.hash, t.id); try { require('./sessionkill').killAll(D, t.id, 'password_change'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3769' }); D.db.prepare('DELETE FROM sessions WHERE user_id=?').run(t.id); }
 if (b.active !== undefined && !b.active && t.active) { try { const _k = require('./sessionkill').killAll(D, t.id, 'staff_deactivated'); D.audit(u.username, 'user_deactivated', 'users', t.username, _k); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3770' }); } }   // 2026-12-21 (بند 479): الموظف المتعطّل مايفضلش داخل بجلسة شغالة أو توكن تجديد
 try { D.db.prepare('DELETE FROM webauthn_creds WHERE user_id=?').run(t.id); } catch (e) { try { require('./procsafe').note('swallow:webauthn_clear', e, { where: 'server.js' }); } catch (x) { require('./procsafe').note('swallowed_read', x, { where: 'server.js:3771' }); /* تسجيل best-effort */ } } require('./authtok').revokeAll(t.id); try { require('./testcreds').record({ username: t.username, password: b.password, role: b.role || t.role, name: t.name, note: 'كلمة المرور تغيّرت من شاشة المستخدمين', by: u.username }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3771' });} } if (b.active === 0) { require('./authtok').endSessions(t.id); try { require('./testcreds').record({ username: t.username, role: b.role || t.role, name: t.name, note: 'اتعطل من شاشة المستخدمين', status: 'disabled', by: u.username }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3771' });} } if (b.reset_2fa) D.db.prepare('UPDATE users SET totp_enabled=0, totp_secret=NULL, totp_recovery=NULL, totp_last=NULL WHERE id=?').run(t.id); D.bump(); {   // UJ-ORG-8 (2026-12-22): سطر السجل لازم يقول «من إيه» كمان — قبل كده كان بيسجل الجديد بس
    const _fr = { role: t.role, active: t.active, employee: t.employee, hr_officer: t.hr_officer, it_officer: t.it_officer, perms: t.perms == null ? null : String(t.perms) };
    const _ps = ('perms' in b) ? (b.perms == null ? null : JSON.stringify(b.perms)) : _fr.perms;
    if ('perms' in b) D.db.prepare('UPDATE users SET perms=? WHERE id=?').run(_ps, t.id);
    const _to = { role: b.role ?? t.role, active: b.active === undefined ? t.active : (b.active ? 1 : 0), employee: 'employee' in b ? (b.employee || null) : t.employee, hr_officer: 'hr_officer' in b ? (b.hr_officer ? 1 : 0) : t.hr_officer, it_officer: 'it_officer' in b ? (b.it_officer ? 1 : 0) : t.it_officer, perms: _ps };
    D.audit(u.username, 'update', 'users', t.username, { role: b.role, active: b.active, pw: !!b.password, employee: b.employee, hr_officer: 'hr_officer' in b ? !!b.hr_officer : undefined, reset_2fa: !!b.reset_2fa, from: _fr, to: _to, changed: Object.keys(_to).filter((k) => JSON.stringify(_to[k]) !== JSON.stringify(_fr[k])) }); } return send(res, 200, { ok: true }); }
    throw nf();
  }
  if (p[0] === 'secrets') return require('./secretsui').route({ req, res, p, method, send, readBody, bad, forbid, nf, u });
  if (p[0] === 'taskstats' && method === 'GET') {   // عدادات شاشة المهام: إجمالي وتفريد حالات لكل جمهور
    const norm = (s) => (String(s || 'جديدة') === 'منفذ' ? 'مكتملة' : String(s || 'جديدة'));
    const ST = ['جديدة', 'قيد التنفيذ', 'بانتظار الاعتماد', 'مكتملة', 'ملغاة'];
    const blank = () => { const o = { total: 0, by: {} }; for (const s of ST) o.by[s] = 0; return o; };
    const out = { human: blank(), ops: blank(), work: blank(), review: blank(), all: blank(), dev: blank(), auto: 0, autoBy: blank() };
    const _hum = humanSet();
    for (const r of D.db.prepare('SELECT kind, status, created_by FROM tasks').all()) {
      const isOps = String(r.kind || '') === 'وظيفة دور'; const isAuto = isAutoCreated(r.created_by); const isHum = !isAuto && isHumanCreated(r.created_by, _hum);
      const b = isOps ? out.ops : out.human; const s = norm(r.status);
      b.total++; b.by[s] = (b.by[s] || 0) + 1;
      out.all.total++; out.all.by[s] = (out.all.by[s] || 0) + 1;
      if (!isOps && isHum) { out.work.total++; out.work.by[s] = (out.work.by[s] || 0) + 1; }
      if (!isOps && !isAuto && !isHum) { out.review.total++; out.review.by[s] = (out.review.by[s] || 0) + 1; }
      if (isAuto) { out.auto++; out.autoBy.total++; out.autoBy.by[s] = (out.autoBy.by[s] || 0) + 1; }
    }
    try { out.plan_items = D.db.prepare("SELECT COUNT(*) c FROM tasks WHERE COALESCE(plan_item,'')<>''").get().c; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3764' }); out.plan_items = null; }
    try { for (const r of D.db.prepare('SELECT status, COUNT(*) c FROM dev_plan GROUP BY status').all()) { out.dev.total += r.c; out.dev.by[String(r.status || 'جديد')] = r.c; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3765' });}
    try {
      const pl = { total: 0, none: 0, pending_review: 0, pending_approval: 0, approved: 0, closed_no_proof: 0 };
      for (const r of D.db.prepare("SELECT status, proof_kind FROM tasks WHERE auto_key LIKE 'plan:%'").all()) {
        pl.total++;
        const k = String(r.proof_kind || 'none');
        if (k === 'proof') pl.approved++;
        else if (k === 'operational') pl.closed_no_proof++;
        else if (k === 'pending_review') pl.pending_review++;
        else if (k === 'pending_approval') pl.pending_approval++;
        else pl.none++;
      }
      out.plan = pl;
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3778' }); out.plan = null; }
    // 2026-12-19 (قرار محمد «كل مجموعة تقرا أرقامها»): عدّاد مستقل لكل مجموعة شرائح، من كل المهام مش من الصفوف المحمّلة.
    try {
      // 2026-12-19 (أمر محمد): ٧٧ سجل آلي (review_state='سجل آلي') ميتحسبوش في أي عدّاد، وليه عدّاد مستقل.
      const _AUTO = 'سجل آلي';
      const grp = (col) => { const o = {}; let sum = 0;
        const wh = col === 'review_state' ? '' : " WHERE COALESCE(review_state,'') <> '" + _AUTO + "'";
        for (const r of D.db.prepare('SELECT COALESCE(NULLIF(TRIM("' + col + '"),\'\'),\'(بلا حالة)\') v, COUNT(*) c FROM tasks' + wh + ' GROUP BY 1').all()) { o[r.v] = r.c; if (!(col === 'review_state' && r.v === _AUTO)) sum += r.c; }
        return { values: o, sum };
      };
      out.groups = { status: grp('status'), review_state: grp('review_state'), priority: grp('priority'), dept: grp('dept') };
      out.groups.auto = D.db.prepare("SELECT COUNT(*) c FROM tasks WHERE review_state=?").get(_AUTO).c;
      // 2026-12-19 (قرار الإقفال): العدّاد الرئيسي من status + وجود دليل، مش من review_state (اللي بقى حقل داخلي).
      try { const _tot2 = D.db.prepare("SELECT COUNT(*) c FROM tasks WHERE COALESCE(review_state,'') <> ?").get(_AUTO).c;
        const _done2 = D.db.prepare("SELECT COUNT(*) c FROM tasks t WHERE t.status='مكتملة' AND EXISTS (SELECT 1 FROM task_proofs q WHERE q.task_code=t.code)").get().c;
        out.groups.closure = { values: { 'مكتمل بدليل': _done2, 'غير مكتمل': Math.max(0, _tot2 - _done2) }, sum: _tot2 };
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3794' }); out.groups.closure = null; }
      out.groups_total = D.db.prepare("SELECT COUNT(*) c FROM tasks WHERE COALESCE(review_state,'') <> ?").get(_AUTO).c;
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3796' }); out.groups = null; }
    try { out.humans = D.db.prepare("SELECT COUNT(*) c FROM tasks WHERE assignee_type='human'").get().c; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3797' }); out.humans = null; }
    return send(res, 200, out), true;
  }
  if (p[0] === 'tasknotes') {   // 2026-12-19 (قرار محمد): ملاحظات المراجعة وتاريخ التعديلات — إلحاق بس، مفيش حذف
    const RN = require('./reviewnote'); RN.ensure(D.db);
    const who = u.name || u.username;
    if (method === 'GET') {
      const code = String(url.searchParams.get('code') || '').trim(); if (!code) throw bad('كود البند مطلوب');
      return send(res, 200, { code, notes: RN.listNotes(D.db, code), edits: RN.history(D.db, code) }), true;
    }
    if (method === 'POST') {
      const b = await readBody(req);
      try { const row = RN.addNote(D.db, { code: b.code, body: b.body, by: who, at: D.now() }); return send(res, 200, { ok: true, note: row }), true; }
      catch (e) { throw bad(e.message); }
    }
  }
  if (p[0] === 'tasks' && p[2] === 'edit' && method === 'POST') {   // تعديل حقل من شاشة المهام — بيسجل قديم/جديد ويمر على بوابة الإقفال
    const RN = require('./reviewnote'); RN.ensure(D.db);
    const isRev = ['admin', 'executive', 'reviewer'].includes(String(u.role)) || (() => { try { return require('./backupx').ownerNames().includes(String(u.username || '').toLowerCase()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3846' }); return false; } })();
    if (!isRev) throw forbid('التعديل والمراجعة للإدارة التنفيذية أو المراجع');
    const b = await readBody(req);
    // CLOSE-GUARD-PRECHECK (٢٥ ديسمبر ٢٠٢٦): رسالة عربية واضحة بدل خطأ SQL خام من الـtrigger.
    if (String(b.field || '') === 'status') {
      try { const CG = require('./closeguard'); if (String(b.value || '') === CG.CLOSED_STATUS) { const _c = CG.canClose(D.db, decodeURIComponent(p[1])); if (_c && _c.ok === false) throw bad(_c.why); } } catch (e) { if (e && e.status) throw e; }
    }
    try { const r = RN.editTask(D.db, { code: decodeURIComponent(p[1]), field: b.field, value: b.value, by: u.name || u.username, at: D.now() }); return send(res, 200, Object.assign({ ok: true }, r)), true; }
    catch (e) { throw bad(e.message); }
  }
  if (p[0] === 'tasks' && p[2] === 'proof-image' && method === 'POST') {   // رفع لقطة شاشة مربوطة بالبند
    const RN = require('./reviewnote'); RN.ensure(D.db);
    const b = await readBody(req, require('./uploadlimits').BODY_MAX);
    try { const row = RN.saveImage(D.db, { code: decodeURIComponent(p[1]), dataUrl: b.image, note: b.note, screen_no: b.screen_no, button_no: b.button_no, by: u.name || u.username, at: D.now(), dir: D.DATA_DIR }); return send(res, 200, { ok: true, proof: row }), true; }
    catch (e) { throw bad(e.message); }
  }
  if (p[0] === 'planflow' && method === 'POST') {
    // 2026-12-19 (طلب محمد): سلسلة اعتماد بنود الخطة — بلا دليل → بانتظار مراجعة كلود → بانتظار اعتماد المالك → معتمد ومنفّذ.
    // كل خطوة تتسجل في action_log: مين، امتى، والدليل. الحالة النهائية مش بتوصل غير بعد المراجعة والاعتماد الاتنين.
    const b = await readBody(req);
    const code = String(b.code || '').trim(); const act = String(b.action || '').trim(); const note = String(b.note || '').trim(); const ev = String(b.evidence || '').trim();
    if (!code) throw bad('كود البند مطلوب');
    const row = D.db.prepare("SELECT * FROM tasks WHERE code = ? AND auto_key LIKE 'plan:%'").get(code);
    if (!row) throw bad('البند مش موجود');
    const PF = require('./planflow');
    const cur = String(row.proof_kind || 'none');
    const who = u.name || u.username; const at = D.now();
    let pf;
    try { pf = PF.apply(row, { action: act, note: note, evidence: ev, role: u.role, who: who, at: at }); }
    catch (e) { if (e.pf === 'forbidden') throw forbid(e.message); throw bad(e.message); }
    { const ks = Object.keys(pf.set); D.db.prepare('UPDATE tasks SET ' + ks.map((k) => k + '=?').join(',') + ' WHERE code=?').run(...ks.map((k) => pf.set[k]), code); }
    const after = D.db.prepare("SELECT code, status, proof_kind, proof_url, review_state, reviewer_name, reviewed_at, review_note, approved_by, approved_at, approval_note, reject_reason FROM tasks WHERE code=?").get(code);
    try { D.audit(u.username, 'planflow_' + act, 'tasks', code, { from: cur, to: String(after.proof_kind || 'none'), note: note.slice(0, 300), evidence: ev.slice(0, 300), at }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3878' });}
    return send(res, 200, { ok: true, task: after }), true;
  }
  if (p[0] === 'diag' && p[1] === 'tasks' && method === 'GET') {
    // 2026-12-19 (طلب المالك): تشخيص محمي — أول ٣ صفوف بأنواع الحقول
    const _own = (() => { try { return require('./backupx').ownerNames().includes(String(u.username || '').toLowerCase()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3883' }); return false; } })();
    if (!_own && !['admin', 'executive'].includes(String(u.role))) throw forbid('التشخيص للمالك والأدمن');
    const rows = D.db.prepare("SELECT code, title, status, dept, assignee, created_by, project, proof_kind, review_state FROM tasks ORDER BY id DESC LIMIT 3").all();
    const emp = {}; try { for (const e of D.db.prepare('SELECT code,name FROM employees').all()) emp[e.code] = e.name; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3855' });}
    const prj = {}; try { for (const pj of D.db.prepare('SELECT code,name FROM projects').all()) prj[pj.code] = pj.name; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3856' });}
    const shape = rows.map((r) => { const o = {}; for (const k of Object.keys(r)) o[k] = { type: r[k] === null ? 'null' : typeof r[k], value: r[k] === null ? null : String(r[k]).slice(0, 140) }; o.assignee_name = { type: typeof (emp[r.assignee] || r.assignee || ''), value: emp[r.assignee] || r.assignee || '' }; o.project_name = { type: typeof (prj[r.project] || r.project || ''), value: prj[r.project] || r.project || '' }; return o; });
    return send(res, 200, { count: rows.length, rows: shape, note: 'assignee و project حقول ref — بيتوسّعوا لكائن في طبقة القايمة، والاسم النصي بيتحسب هنا' }), true;
  }
// 2026-12-20 (أمر main): مفاتيح في KNOWN مالهاش معالج حفظ. كانت بترجع 200 {"ok":true,"changed":false}
// والمستخدم يفتكرها اتحفظت. دلوقتي بترجع 400 صريحة. لما يتضاف معالج لمفتاح، يتشال من القايمة دي
// (test/settings-handlers.test.js بيفشل لو القايمة اختلفت عن الواقع).
// UJ-SET-01 (2026-12-22): القايمة بقت فاضية — الخمسة ليهم معالج حفظ تحت، وaccount_password مش إعداد أصلًا
// (دي كلمة سر stepup بتتبعت مع الإجراءات الحساسة؛ وجودها هنا كان بيرفض ٤٠٠ أي حفظ إعدادات معاه كلمة السر).
const SETTINGS_NOT_SAVED = [];
  // 2026-12-26 (قرار محمد 268694572 عبر Main): نسبة الرسوم الإدارية لها مسار مستقل، لأن قسم «الإعدادات»
  // كله مقفول بمنحة IT — وفتحه لمدير الحسابات بيفتح معاه ضرائب وخصومات وعمولات مش من حقه.
  // المسار ده بيكتب مفتاح واحد بس: admin_fee_pct، وللمالك + مدير الحسابات (acc_mgr). أي دور تاني: رفض صريح.
  if (p[0] === 'settings' && p[1] === 'admin-fee' && (method === 'PUT' || method === 'POST')) {
    const _own = require('./itperms').isOwner(u);
    // acc_mgr دور مركّب: SC.norm بيرجّع u.role='accountant' و u.role_full='acc_mgr' — بنفحص الاتنين
    const _roleFull = String(u.role_full || '');
    const _accMgr = _roleFull === 'acc_mgr' || String(u.role || '') === 'acc_mgr';
    if (!_own && !_accMgr) {
      try { D.audit(u.username, 'money_settings_denied', 'settings', 'admin_fee_pct', { role: String(u.role || ''), role_full: String(u.role_full || ''), path: 'admin-fee' }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3906' });}
      throw forbid('نسبة الرسوم الإدارية للمالك أو مدير الحسابات فقط — الدور «' + String(u.role || '') + '» مش مسموح.');
    }
    const b = await readBody(req);
    const raw = b && (b.admin_fee_pct != null ? b.admin_fee_pct : b.value);
    const v = (typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '')) && Number.isFinite(+raw) ? +raw : NaN;
    if (!(v >= 0 && v <= 0.5)) throw bad('المصاريف الإدارية على العميل: اكتب نسبة من 0 لـ 0.5 (مثال 0.03 يعني 3%)');
    const before = (D.getSettings() || {}).admin_fee_pct;
    D.setSetting('admin_fee_pct', v);
    try { D.audit(u.username, 'settings_admin_fee_pct', 'settings', 'admin_fee_pct', { before: before == null ? null : +before, after: v, role: String(u.role || ''), role_full: _roleFull }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3915' });}
    return send(res, 200, { ok: true, admin_fee_pct: v, before: before == null ? null : +before });
  }
  // PAY_SCHED-SETTINGS-SCREEN (صف ٢٤٤٠): قراءة جدول السداد الحالي لشاشة الإعدادات.
  //   قبل كده مفيش أي مسار بيرجّع النسب، والشاشة مش موجودة أصلًا — فالحفظ كان بلا مستخدم.
  if (p[0] === 'settings' && p[1] === 'pay-sched' && method === 'GET') {
    if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!(require('./itperms').isOwner(u) || ['admin', 'executive'].includes(u.role))) throw forbid('جدول السداد للمالك والإدارة فقط');
    // قراءة مباشرة من الإعدادات (مش paysched.pcts) — pcts عندها كاش ٣٠ ثانية، فالشاشة كانت
    // هتقرا القيمة القديمة بعد الحفظ على طول. نفس الافتراضي من meta.
    const _s = D.getSettings() || {}, _d0 = (() => { try { return require('./meta').DEFAULT_SETTINGS || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:3925' }); return {}; } })();
    const _n = (v) => { const x = Number(String(v == null ? '' : v).replace(/[^\d.\-]/g, '')); return Number.isFinite(x) ? x : NaN; };
    const pick = (k, fb) => { const x = _n(_s[k] == null || _s[k] === '' ? _d0[k] : _s[k]); return Number.isFinite(x) ? x : fb; };
    return send(res, 200, { deposit: pick('pay_sched_deposit', 10), after_load: pick('pay_sched_after_load', 50), before_unload: pick('pay_sched_before_unload', 40), note: 'النسب اللي بتحكم جدول سداد النقلات وبوابة العربون' });
  }
  if (p[0] === 'settings' && method === 'PUT') {
    if (!PERM.can(u, 'settings:write')) throw forbid(); if (u.role === 'admin') ITG('settings'); const b = await readBody(req);   // PERM-SINGLE-SOURCE
    // 2026-12-25 (قرار main): account_password حقل تأكيد هوية (stepup) في الـbody — مش إعداد.
    // بيتشال قبل فحص المفاتيح عشان إعادة الطلب بعد need_stepup (public/app.js:193-197) تعدّي،
    // وبنحفظه في متغير عشان stepup() يقراه — فحص المفاتيح غير المعروفة يفضل صارم زي ما هو.
    const _spPw = (b && typeof b === 'object') ? b.account_password : undefined;
    if (b && typeof b === 'object' && 'account_password' in b) delete b.account_password;
    const _spB = _spPw ? Object.assign({}, b, { account_password: _spPw }) : b;
    {   // UJ-SET-02 (2026-12-22 · أمر-036 ب): كل فحوص الصلاحيات قبل أي كتابة — التنفيذي كان بياخد 403 في نص الحفظ بعد ما جزء من الإعدادات اتحفظ فعلاً
      const _own = require('./itperms').isOwner(u); const _adm = u.role === 'admin';
      const _deny = (msg, act, ks) => { try { D.audit(u.username, act, 'settings', String(ks).slice(0, 80), { role: u.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3940' });} throw forbid(msg); };
      const _money = ['credit_gate_off', 'vat_rate','wht_client_rate','wht_supplier_rate','dzl_comm_pct','admin_fee_pct','commission_pct','commission_base','driver_pct','price_component_bearers','det_hourly','paper_bol_fee','agent_commission_pct','insurance_pct'].filter((k) => k in b);
      if (_money.length && !_own) _deny('الأرقام المالية للمالك فقط: ' + _money.join(' · '), 'money_settings_denied', _money.join(','));
      const _oa = ['sos_phone', 'truck_photos_required', 'lists', 'fine_base_mode', 'axle_limits', 'axle_gate_mode', 'discount_cap', 'maint_intervals', 'equip_kinds', 'equip_check_days', 'dead_email_domains', 'late_delivery', 'decree_907', 'reftariff_spread','min_trip_price','weather_alerts'].filter((k) => k in b);   // UJ-SET-02: عتبات الطقس مالك أو أدمن (زي فحصها تحت) — قبل أي كتابة
      if (_oa.length && !(_own || _adm)) _deny('الإعداد ده للمالك أو الأدمن فقط: ' + _oa.join(' · '), 'settings_owner_admin_denied', _oa.join(','));
      if ('pay_sched' in b && !_own) _deny('جدول السداد للمالك فقط', 'pay_sched_denied', 'pay_sched');
      if ('company_tax_id' in b && !_own) _deny('الرقم الضريبي للشركة للمالك فقط', 'company_tax_id_denied', 'company_tax_id');   // UJ-SET-02: فحصه تحت للمالك فقط
      // UJ-SET-02: المفاتيح اللي فحصها تحت «u.role !== 'admin' ⇒ forbid» بتتفحص هنا كمان قبل أي كتابة.
      const _ad = ['require_2fa','insurance_mode','insurance_fixed_amount','diesel_commission_pct','client_markup_pct','insurance_reserve_pct','password_policy','price_units','sales_enabled', 'gps_required_on_pod', 'pricing_factor', 'ai_staff_block', 'otp_channel', 'casual_leave_cap', 'gl_approve_limit', 'truck_type_factor', 'truck_type_min_tons', 'device_single_account', 'drvgate_enabled', 'iscore_cfg', 'drvgate_drivers', 'emergency_whatsapp', 'google_client_id', 'discount_cap', 'maint_intervals', 'equip_kinds', 'equip_check_days', 'dead_email_domains', 'install_ledger_mode'].filter((k) => k in b);
      if (_ad.length && !_adm) _deny('الإعداد ده لمدير النظام فقط: ' + _ad.join(' · '), 'settings_admin_denied', _ad.join(','));
    }
    {   // 2026-12-14: لا 200 كاذبة — أي مفتاح غير معروف يُرفض باسمه، ولا صف تدقيق ولا رد «نجح» بدون تغيير فعلي
      const KNOWN = ['min_trip_price','ai_staff_block','otp_channel','late_delivery','decree_907','docs_gate_min_trucks', 'docs_gate_min_drivers','reftariff_rows', 'reftariff_spread','weather_alerts','vat_rate','wht_client_rate','wht_supplier_rate','alert_days','idle_days','credit_warn','quote_commission_pct','dzl_comm_pct','admin_fee_pct','det_hourly','pay_sched','licgate_allow','gps_required_on_pod','pricing_factor','truck_type_factor','truck_type_min_tons','quote_cancel_minutes','quote_valid_days','discount_cap','maint_intervals','equip_kinds','equip_check_days','device_single_account','drvgate_enabled','drvgate_drivers','leave_days_default','company_name','company_address','company_phone','company_tax_id','company_cr','company_hours','waybill_terms','agreement_terms','vehicle_required_docs','docs_gate_enforce','owner_gate_enforce','price_confirm_enforce','data_confirm_enforce','brand_name','emergency_whatsapp','sos_phone','google_client_id','require_2fa','dead_email_domains','lists','fine_base_mode','axle_allow_pct','axle_grace_pct','axle_fine_egp_per_ton','axle_block_pct','axle_susp_single_tons','axle_susp_bogie_tons','axle_default_limit_ton','axleload_gate_mode','axleweigh_gate_mode','credithold_gate_mode','sos_escalate1_seconds','sos_escalate2_seconds','casual_leave_cap','otp_breakglass_until','eta_enabled','ETA_MODE','ETA_DRY_RUN','ETA_LIVE_SEND_CONFIRMED','ETA_SELLER_TRN','ETA_SELLER_NAME','ETA_SELLER_BRANCH_ID','ETA_ACTIVITY_CODE','ETA_SELLER_ADDRESS','gl_approve_limit','install_ledger_mode','insure_policy_gate','pi_insurer','pi_policy_no','pi_exp','sales_enabled','custody_client_ack_mode','custody_client_ack_signer','custody_client_ack_gate','custody_client_ack_decided','truck_photos_required','whatsapp_enabled','eta_receipt_enabled','contract_esign_enabled','insurance_sale_enabled','telematics_enabled','iscore_enabled','wallet_payout_enabled','invoice_factoring_enabled','iscore_cfg','notif_priority','notif_quiet','notif_whatsapp','move_pay_gate_mode','load_pay_gate_mode','payout_gate_mode','payplan_gate_mode','credit_gate_mode','paper_bol_fee','commission_pct','commission_base','price_component_bearers','agent_commission_pct','insurance_pct','insurance_base','credit_gate_off','truck_pct','diesel_pct','driver_pct','client_markup_pct','dwell_fee_invoice','password_policy','price_units','expense_approve_limit','sales_commission_pct'];   // بند 500: سقف اعتماد ترحيل قيود اليومية (gl.js) — موجود على برود بقيمة افتراضية، الناقص عرضه/تعديله من شاشة الإعدادات   // بند 340 (الموانع): مفتاح طوارئ مؤقت وقت عطل البريد — بديل آمن عن تعطيل staff_login_otp للأبد ؛ بند 465 (فاتورة إلكترونية ETA، وضع sandbox): مفاتيح الإعداد فقط — مفيش سر مكتوب هنا، الأسرار (ETA_CLIENT_ID/SECRET) من خزنة secrets.js
      var _knownKeys = KNOWN;   // DEF-096 (٣١ ديسمبر ٢٠٢٦): KNOWN معرّف جوه بلوك — بنرفعه لسكوب الفنكشن عشان فحص «مفتاح من غير معالج» تحت
      const unknown = Object.keys(b || {}).filter((k) => !KNOWN.includes(k));
      if (unknown.length) { try { D.audit(u.username, 'settings_unknown_key', 'settings', unknown.slice(0, 5).join(','), { keys: unknown }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3953' });} throw bad('مفتاح إعداد غير معروف: ' + unknown.slice(0, 5).join('، ') + ' — لم يتغير أي شيء.'); }
      { const _ns = Object.keys(b || {}).filter((k) => SETTINGS_NOT_SAVED.includes(k)); if (_ns.length) { try { D.audit(u.username, 'settings_not_saved', 'settings', _ns.slice(0, 5).join(','), { keys: _ns }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3954' });} throw bad('الإعداد ده مش بيتحفظ لسه — محتاج كود: ' + _ns.join('، ') + '. مفيش أي حاجة اتغيرت.'); } }
      var _beforeSnap = JSON.stringify(D.getSettings());
    }
    { const cur0 = D.getSettings(); const chg0 = ['quote_commission_pct','dzl_comm_pct','admin_fee_pct','wht_client_rate','wht_supplier_rate','vat_rate','agent_commission_pct','insurance_pct','truck_pct','diesel_pct','driver_pct','client_markup_pct'].filter(k => k in b && String(+b[k]) !== String(+cur0[k])); if ('det_hourly' in b && JSON.stringify(b.det_hourly) !== JSON.stringify(cur0.det_hourly)) chg0.push('det_hourly'); if ('late_delivery' in b && JSON.stringify(b.late_delivery) !== JSON.stringify(cur0.late_delivery || {})) chg0.push('late_delivery'); if ('reftariff_spread' in b && String(+b.reftariff_spread) !== String(+cur0.reftariff_spread)) chg0.push('reftariff_spread'); if ('decree_907' in b && JSON.stringify(b.decree_907) !== JSON.stringify(cur0.decree_907 || {})) chg0.push('decree_907'); if (chg0.length) stepup(u, _spB); }   // PH-14-F05: تعديل نسب العمولة والضرائب
    { // 2026-12-14 (قرار محمد: الأرقام المالية للمالك وحده — لا وكيل ولا موظف ولا أدمن يغيرها)
      const OWNER_ONLY = ['vat_rate','wht_client_rate','wht_supplier_rate','dzl_comm_pct','det_hourly','paper_bol_fee','commission_pct','commission_base','price_component_bearers','agent_commission_pct','insurance_pct','insurance_base','truck_pct','diesel_pct','driver_pct','client_markup_pct'];
      // admin_fee_pct خرجت من OWNER_ONLY بقرار محمد 268694572: المالك + مدير الحسابات (acc_mgr).
      if ('admin_fee_pct' in b && !(require('./itperms').isOwner(u) || String(u.role) === 'acc_mgr')) {
        try { D.audit(u.username, 'money_settings_denied', 'settings', 'admin_fee_pct', { role: u.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3962' });}
        throw forbid('نسبة الرسوم الإدارية للمالك أو مدير الحسابات فقط — الدور «' + String(u.role || '') + '» مش مسموح.');
      }
      const hitKeys = OWNER_ONLY.filter((k) => k in b);
      if (hitKeys.length && !require('./itperms').isOwner(u)) {
        try { D.audit(u.username, 'money_settings_denied', 'settings', hitKeys.join(','), { role: u.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:3967' });}
        throw forbid('الأرقام المالية للمالك فقط: ' + hitKeys.join(' · '));
      }
    }
    const numIn = (raw) => (typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '')) && Number.isFinite(+raw) ? +raw : NaN;
    if ('sos_phone' in b) {   // 2026-12-15 (قرار محمد): رقم طوارئ منفصل عن رقم التواصل — زرار اتصال في تطبيق السواق والوكيل
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('رقم الطوارئ للمالك أو الأدمن فقط');
      const rawIn = String(b.sos_phone == null ? '' : b.sos_phone).trim();
      const raw = rawIn.replace(/[^\d+]/g, '').trim();
      if (raw && !/^\+?\d{8,15}$/.test(raw)) throw bad('رقم الطوارئ يجب أن يكون أرقام فقط (٨ إلى ١٥ رقم)، ويقبل + في الأول');
      // UJ-SET-01: قيمة غير فارغة بتتفضّى للأرقام وتطلع فاضية = مرفوضة صريحة، مش ٢٠٠ من غير حفظ
      if (rawIn && !raw) throw bad('رقم الطوارئ يجب أن يكون أرقام فقط (٨ إلى ١٥ رقم)، ويقبل + في الأول');
      const _before = String(D.getSettings().sos_phone || '');
      if (_before !== raw) { D.setSetting('sos_phone', raw); D.audit(u.username, 'settings_sos_phone', 'settings', 'sos_phone', { before: _before, after: raw }); }
    }
    if ('paper_bol_fee' in b) {   // 273: رسم البوليصة الورقية — بيتحصّل بس لما العميل يطلب توصيل الورق
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('رسم البوليصة الورقية للمالك أو الأدمن فقط');
      const raw = numIn(b.paper_bol_fee);
      if (!(raw >= 0)) throw bad('رسم البوليصة الورقية يجب أن يكون رقم صفر أو أكثر');
      const _bfee = Number((D.getSettings() || {}).paper_bol_fee);
      const _bfee0 = Number.isFinite(_bfee) ? _bfee : require('./bolfee').defaultFee();
      if (_bfee0 !== raw) { D.setSetting('paper_bol_fee', raw); D.audit(u.username, 'settings_paper_bol_fee', 'settings', 'paper_bol_fee', { before: _bfee0, after: raw }); }
    }
    // COMMISSION-SETTINGS (قرار محمد 281954815 · ٢٨ ديسمبر ٢٠٢٦): نسبة العمولة الافتراضية وأساسها — إعدادين للمالك
    // MODEL-RATES (١ يناير ٢٠٢٧ — أمر main): نسب الموديل الأربعة كانت مكتوبة في meta.js وبس، ومفيش مسار
    //   يغيّرها من النظام (مش في KNOWN ولا في الشاشة). دلوقتي: المالك فقط + stepup + تدقيق قبل/بعد + مدى لكل نسبة.
    //   المدى: truck_pct من ٠٫٥ لـ٠٫٩٥ (نصيب المالك من الأساس B، والقيمة السائدة ٠٫٨٠)، والباقي صفر لحد ٠٫٥.
    //   ممنوع قبول ٨٠ بدل ٠٫٨٠ بالسكوت — أي قيمة ≥ ١ بترفض برسالة بتقول الصيغة الصح.
    {
      const MODEL_RATES = {
        truck_pct: { min: 0.5, max: 0.95, ar: 'نسبة المالك — الأساس B في التسعير (مش نصيب المالك من الفلوس)', ex: '0.80' },
        diesel_pct: { min: 0, max: 0.5, ar: 'إجمالي نصيب ديزل من الأساس B', ex: '0.08' },
        driver_pct: { min: 0, max: 0.5, ar: 'أجرة السواق من النولون', ex: '0.15' },
        client_markup_pct: { min: 0, max: 0.5, ar: 'فرق سعر العربية للعميل (عرض فقط — السعر بيتبني +٣٪ إداري)', ex: '0.03' },
      };
      for (const _k of Object.keys(MODEL_RATES)) {
        if (!(_k in b)) continue;
        const _def = MODEL_RATES[_k];
        if (!require('./itperms').isOwner(u)) {
          try { D.audit(u.username, 'money_settings_denied', 'settings', _k, { role: u.role }); } catch (e) {}
          throw forbid('«' + _def.ar + '» للمالك فقط — الدور «' + String(u.role || '') + '» مش مسموح.');
        }
        const _raw = b[_k];
        const _v = numIn(String(_raw == null ? '' : _raw).replace('%', '').trim());
        if (!Number.isFinite(_v)) throw bad('«' + _def.ar + '»: اكتب نسبة ككسر (مثال ' + _def.ex + ') — مفيش أي حاجة اتغيرت.');
        if (_v >= 1) throw bad('«' + _def.ar + '»: اكتب الكسر مش النسبة المئوية — ' + _def.ex + ' مش ' + Math.round(_v) + '. مفيش أي حاجة اتغيرت.');
        if (_v < _def.min || _v > _def.max) throw bad('«' + _def.ar + '» لازم تكون بين ' + _def.min + ' و' + _def.max + ' (مثال ' + _def.ex + ') — مفيش أي حاجة اتغيرت.');
        const _before = Number((D.getSettings() || {})[_k]);
        if (!Number.isFinite(_before) || Math.abs(_before - _v) > 1e-9) {
          D.setSetting(_k, _v);
          try { D.audit(u.username, 'settings_' + _k, 'settings', _k, { before: Number.isFinite(_before) ? _before : null, after: _v, role: String(u.role || '') }); } catch (e) {}
        }
      }
    }
    if ('commission_pct' in b) {
      if (!require('./itperms').isOwner(u)) throw forbid('نسبة العمولة للمالك فقط');
      const raw = numIn(String(b.commission_pct).replace('%', '').trim());
      if (!(raw >= 0 && raw < 0.5)) throw bad('نسبة العمولة لازم تكون من 0 لأقل من 0.5 (مثال 0.2 يعني 20%) — مفيش أي حاجة اتغيرت.');
      const cur = require('./pricelayer').settingsCommissionPct();
      const eff = cur == null ? require('./pricelayer').ratesFor('single').comm_pct : cur;
      if (Math.abs(+eff - raw) > 1e-9) { D.setSetting('commission_pct', raw); D.audit(u.username, 'settings_commission_pct', 'settings', 'commission_pct', { before: cur, effective_before: eff, after: raw }); }
    }
    // CLIENT-PRICE-BEARERS (قرار محمد 282143390): الافتراضي «على مين» لكل مكوّن من الأربعة — للمالك
    if ('price_component_bearers' in b) {
      if (!require('./itperms').isOwner(u)) throw forbid('افتراضيات المتحمّلين للمالك فقط');
      const raw = b.price_component_bearers;
      if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) throw bad('افتراضيات المتحمّلين لازم تكون كائن: مكوّن ← على مين — مفيش أي حاجة اتغيرت.');
      const ALLOW = ['العميل', 'المالك', 'ديزل'];
      const next = {};
      for (const k of ['loading_fee', 'unloading_fee', 'loading_detention', 'unloading_detention']) {
        const v = String(raw[k] == null ? '' : raw[k]).trim();
        if (!v) continue;
        if (!ALLOW.includes(v)) throw bad('متحمّل غير معروف للمكوّن ' + k + ': ' + v.slice(0, 20) + ' — المسموح: ' + ALLOW.join(' · '));
        next[k] = v;
      }
      const cur = require('./clientprice').settingsBearers();
      if (JSON.stringify(cur) !== JSON.stringify(next)) { D.setSetting('price_component_bearers', next); D.audit(u.username, 'settings_component_bearers', 'settings', 'price_component_bearers', { before: cur, after: next }); }
    }
    if ('commission_base' in b) {
      if (!require('./itperms').isOwner(u)) throw forbid('أساس العمولة للمالك فقط');
      const raw = String(b.commission_base == null ? '' : b.commission_base).trim();
      if (!require('./pricelayer').COMMISSION_BASES.includes(raw)) throw bad('أساس العمولة يجب أن يكون واحد من: ' + require('./pricelayer').COMMISSION_BASES.join(' · ') + ' — مفيش أي حاجة اتغيرت.');
      const cur = require('./pricelayer').commissionBaseCfg();
      if (cur !== raw) { D.setSetting('commission_base', raw); D.audit(u.username, 'settings_commission_base', 'settings', 'commission_base', { before: cur, after: raw }); }
    }
    if ('truck_photos_required' in b) {   // UJ-OWNER-13-4: إجبارية صور العربية والمقطورة — محمد بيفتحها من الإعدادات
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('إجبارية الصور للمالك أو الأدمن فقط');
      const raw = b.truck_photos_required;
      const on = raw === true || raw === 1 || ['1', 'true', 'on', 'yes'].includes(String(raw == null ? '' : raw).trim().toLowerCase());
      const _bf = (D.getSettings() || {}).truck_photos_required === true;
      if (_bf !== on) { D.setSetting('truck_photos_required', on); D.audit(u.username, 'settings_truck_photos_required', 'settings', 'truck_photos_required', { before: _bf, after: on }); }
    }
    if ('lists' in b) {   // UJ-SET-01 (2026-12-22): شاشة الإعدادات بتبعت lists مع كل حفظ، وكانت بترجع 400 فـ٧ إعدادات عمرها ما اتحفظت
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('قوايم الشاشات للمالك أو الأدمن فقط');
      const rawL = b.lists;
      if (rawL == null || typeof rawL !== 'object' || Array.isArray(rawL)) throw bad('القوايم لازم تكون كائن: اسم القايمة ← سطر لكل قيمة. مفيش أي حاجة اتغيرت.');
      const curL = Object.assign({}, (D.getSettings() || {}).lists || {});
      const nextL = {}; let nL = 0;
      for (const kL of Object.keys(rawL)) {
        if (!/^[a-z0-9_]{2,40}$/.test(kL)) throw bad('اسم قايمة غير مسموح: ' + String(kL).slice(0, 20) + ' — مفيش أي حاجة اتغيرت.');
        const arrL = rawL[kL];
        if (!Array.isArray(arrL)) throw bad('القايمة «' + kL + '» لازم تكون سطر لكل قيمة — مفيش أي حاجة اتغيرت.');
        nextL[kL] = arrL.map((xL) => String(xL == null ? '' : xL).trim().slice(0, 120)).filter((xL) => xL).slice(0, 500);
        nL += nextL[kL].length;
      }
      if (nL > 3000) throw bad('مجموع القوايم أكبر من الحد المسموح (٣٠٠٠ قيمة) — مفيش أي حاجة اتغيرت.');
      const mergedL = Object.assign(curL, nextL);
      if (JSON.stringify(mergedL) !== JSON.stringify(curL)) { D.setSetting('lists', mergedL); try { D.audit(u.username, 'settings_lists', 'settings', Object.keys(nextL).join(','), { keys: Object.keys(nextL), count: nL }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4045' });} }
    }
    // LATE-PENALTY-SETTINGS (٢٥ ديسمبر ٢٠٢٦): الثلاثة (٠٫٥٪/يوم · سقف ١٠٪ · سماح ٤ ساعات) من الشاشة، وكل تعديل متدقّق.
    if ('late_delivery' in b) {
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('إعداد غرامة التأخير للمالك أو الأدمن فقط');
      const raw = b.late_delivery;
      if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) throw bad('إعداد غرامة التأخير لازم يكون كائن {pct_per_day, cap_pct, grace_hours} — مفيش أي حاجة اتغيرت.');
      const numL = (k, min, max) => { const v = Number(raw[k]); if (!Number.isFinite(v) || v < min || v > max) throw bad('قيمة غير صالحة في غرامة التأخير: ' + k + ' — يجب أن يكون رقمًا بين ' + min + ' و' + max + '. مفيش أي حاجة اتغيرت.'); return v; };
      const nextL = { pct_per_day: numL('pct_per_day', 0, 100), cap_pct: numL('cap_pct', 0, 100), grace_hours: numL('grace_hours', 0, 720) };
      const curL2 = (D.getSettings() || {}).late_delivery || {};
      if (JSON.stringify(curL2) !== JSON.stringify(nextL)) { D.setSetting('late_delivery', nextL); D.audit(u.username, 'settings_late_delivery', 'settings', 'late_delivery', { before: curL2, after: nextL }); }
    }
    // OVERLOAD-DECREE-907 (٣٠ ديسمبر ٢٠٢٦): شرائح قرار ٩٠٧/٢٠٢٦ وسقف منع الكوبري إعداد — بدل ما يكونوا أرقام ثابتة في axleload.js.
    //   الأرقام المعتمدة (محمد ٢٩ ديسمبر ٢٠٢٦ — استرشادي) هي الافتراضي في الكود؛ البلوك ده بيخليها تتعدل من غير نشر، وكل تعديل متدقّق.
    //   axleload.decree() بيقرا settings.decree_907 ويدمجها فوق الافتراضي — مفيش منطق حساب جديد هنا.
    if ('decree_907' in b) {
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('شرائح الحمولة الزائدة للمالك أو الأدمن فقط');
      const raw = b.decree_907;
      if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) throw bad('إعداد قرار ٩٠٧ لازم يكون كائن {enabled, advisory, brackets, bridge_ban_pct} — مفيش أي حاجة اتغيرت.');
      const cur907 = (D.getSettings() || {}).decree_907 || {};
      const brackets = Array.isArray(raw.brackets) ? raw.brackets : (cur907.brackets || []);
      if (!brackets.length) throw bad('قرار ٩٠٧: لازم شريحة واحدة على الأقل. مفيش أي حاجة اتغيرت.');
      let prevTop = -1;
      const bks = brackets.map((x, i) => {
        const from = Number(x && x.from_pct); const to = (x && x.to_pct == null) ? null : Number(x && x.to_pct); const egp = Number(x && x.egp_per_ton);
        if (!Number.isFinite(from) || from < 0 || from > 100) throw bad('قرار ٩٠٧: بداية الشريحة ' + (i + 1) + ' يجب أن يكون من ٠ إلى ١٠٠.');
        if (to != null && (!Number.isFinite(to) || to <= from || to > 100)) throw bad('قرار ٩٠٧: نهاية الشريحة ' + (i + 1) + ' يجب أن أكبر من بدايتها وحتى ١٠٠ (أو فاضية لآخر شريحة).');
        if (!Number.isFinite(egp) || egp < 0 || egp > 100000) throw bad('قرار ٩٠٧: جنيه/طن في الشريحة ' + (i + 1) + ' يجب أن يكون رقمًا من ٠ إلى ١٠٠٬٠٠٠.');
        if (from < prevTop) throw bad('قرار ٩٠٧: الشرائح يجب أن تكون تصاعدية ومش متداخلة.');
        prevTop = (to == null) ? 100 : to;
        return { from_pct: from, to_pct: to, egp_per_ton: egp };
      });
      const n907 = (k, min, max, dflt) => { if (!(k in raw) || raw[k] === '' || raw[k] == null) return dflt; const v = Number(raw[k]); if (!Number.isFinite(v) || v < min || v > max) throw bad('قرار ٩٠٧: ' + k + ' يجب أن يكون الرقم بين ' + min + ' و' + max + '.'); return v; };
      const next907 = {
        enabled: ('enabled' in raw) ? !!raw.enabled : (cur907.enabled !== false),
        advisory: ('advisory' in raw) ? !!raw.advisory : (cur907.advisory !== false),
        brackets: bks,
        bridge_ban_pct: n907('bridge_ban_pct', 0, 60, cur907.bridge_ban_pct == null ? 25 : cur907.bridge_ban_pct),
      };
      if (JSON.stringify(cur907) !== JSON.stringify(next907)) { D.setSetting('decree_907', next907); D.audit(u.username, 'settings_decree_907', 'settings', 'decree_907', { before: cur907, after: next907 }); }
    }
    // REFTARIFF-SPREAD-SETTING: هامش ±حوالين تعريفة مرادكو — إعداد (كسر ٠..١) بدل const في الكود.
    if ('reftariff_spread' in b) {
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('هامش التعريفة المرجعية للمالك أو الأدمن فقط');
      const v = Number(b.reftariff_spread);
      if (!Number.isFinite(v) || v < 0 || v > 1) throw bad('هامش التعريفة المرجعية لازم كسر بين ٠ و١ (٠٫١٥ = ١٥٪) — مفيش أي حاجة اتغيرت.');
      const curS = Number((D.getSettings() || {}).reftariff_spread);
      const beforeS = Number.isFinite(curS) ? curS : 0.15;
      if (beforeS !== v) { D.setSetting('reftariff_spread', v); D.audit(u.username, 'settings_reftariff_spread', 'settings', 'reftariff_spread', { before: beforeS, after: v }); }
    }
    // REFTARIFF-FROM-SETTINGS (قرار محمد ٢٨٤ · ٢ يناير ٢٠٢٧): جدول ٤٠ طن من الإعداد بدل الكود.
    if ('reftariff_rows' in b) {
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('جدول التعريفة المرجعية للمالك أو الأدمن فقط');
      let arr = b.reftariff_rows;
      if (typeof arr === 'string') { try { arr = JSON.parse(arr); } catch (e) { throw bad('جدول التعريفة لازم يكون مصفوفة JSON — مفيش أي حاجة اتغيرت.'); } }
      if (!Array.isArray(arr) || !arr.length) throw bad('جدول التعريفة لازم يكون مصفوفة فيها صف واحد على الأقل — مفيش أي حاجة اتغيرت.');
      const clean = [];
      for (const r of arr) {
        const name = String((r && r.name) || '').trim();
        const price = Number(r && r.price);
        if (!name) throw bad('كل صف في جدول التعريفة لازم يكون له اسم وجهة — مفيش أي حاجة اتغيرت.');
        if (!Number.isFinite(price) || price <= 0) throw bad('سعر الوجهة «' + name + '» لازم يكون رقم أكبر من صفر — مفيش أي حاجة اتغيرت.');
        const alias = Array.isArray(r && r.alias) && r.alias.length ? r.alias.map((a) => String(a).trim()).filter(Boolean) : [name];
        clean.push({ name, km: Number(r && r.km) || 0, price: Math.round(price * 100) / 100, alias });
      }
      const beforeR = JSON.stringify((D.getSettings() || {}).reftariff_rows || null);
      D.setSetting('reftariff_rows', JSON.stringify(clean));
      D.audit(u.username, 'settings_reftariff_rows', 'settings', 'reftariff_rows', { before: beforeR.slice(0, 400), after: JSON.stringify(clean).slice(0, 400) });
    }
    // DOC-GATE-THRESHOLDS-ZERO (٢ يناير ٢٠٢٧): المفتاحين كانوا مقروءين من docscore بس ومش في KNOWN،
    //   فمفيش شاشة ولا API بتكتبهم — والقيمة على برود صفر ⇒ بوابة المستندات مفتوحة.
    //   القيم الحالية على برود ما تتغيّرش من الكود؛ الإعداد بيسمح بتعديلها من الشاشة بس.
    for (const _k of ['docs_gate_min_trucks', 'docs_gate_min_drivers']) {
      if (!(_k in b)) continue;
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('الحد الأدنى للمستندات للمالك أو الأدمن فقط');
      const v = Number(b[_k]);
      if (!Number.isInteger(v) || v < 0 || v > 1000) throw bad('الحد الأدنى للمستندات لازم رقم صحيح من ٠ لـ١٠٠٠ — مفيش أي حاجة اتغيرت.');
      const beforeD = Number((D.getSettings() || {})[_k]);
      D.setSetting(_k, v);
      D.audit(u.username, 'settings_' + _k, 'settings', _k, { before: Number.isFinite(beforeD) ? beforeD : null, after: v });
    }
    // SETTINGS-SAVE-SIX (أمر main ١ يناير ٢٠٢٧): الستة دول كانوا في KNOWN بس ومفيش معالج حفظ —
    //   الشاشة كانت بترجّع 200 «تم» والقيمة مش بتتحفظ، والنظام بيحسب بالقديم. دلوقتي بيتحققوا ويتحفظوا فعلاً.
    {
      // agent_commission_pct (١ يناير ٢٠٢٧، أمر main): كان في KNOWN وعليه بوابة مالك بس **مفيش معالج حفظ** —
      //   الشاشة كانت بترد ٢٠٠ والقيمة مش بتتحفظ، والمحرك بيحسب بالنسبة القديمة. نفس عيلة SETTINGS-SAVE-SIX.
      const _pctKeys = ['truck_pct', 'diesel_pct', 'driver_pct', 'sales_commission_pct', 'agent_commission_pct'];
      const _amtKeys = ['min_trip_price', 'expense_approve_limit'];
      const _hit = _pctKeys.concat(_amtKeys).filter((k) => k in b);
      if (_hit.length) {
        if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('إعدادات النسب والحدود المالية للمالك أو الأدمن فقط');
        const _before = D.getSettings() || {};
        const _next = {};
        for (const k of _pctKeys) {
          if (!(k in b)) continue;
          const v = Number(b[k]);
          // بتتخزن كسر (٠٫٠٨). الشاشة ممكن تبعت ٨ يعني ٨٪ — بنقبل الاتنين وبنوحّد.
          const frac = Number.isFinite(v) && v > 1 ? v / 100 : v;
          if (!Number.isFinite(frac) || frac < 0 || frac > 1) throw bad('النسبة «' + k + '» لازم تكون بين ٠ و١٠٠ (٨ = ٨٪) — مفيش أي حاجة اتغيرت.');
          _next[k] = Math.round(frac * 1e6) / 1e6;
        }
        for (const k of _amtKeys) {
          if (!(k in b)) continue;
          const v = Number(b[k]);
          if (!Number.isFinite(v) || v < 0) throw bad('المبلغ «' + k + '» لازم يكون رقم أكبر من أو يساوي ٠ — مفيش أي حاجة اتغيرت.');
          _next[k] = Math.round(v * 100) / 100;
        }
        for (const k of Object.keys(_next)) {
          if (Number(_before[k]) !== _next[k]) {
            D.setSetting(k, _next[k]);
            try { D.audit(u.username, 'settings_' + k, 'settings', k, { before: _before[k] == null ? null : _before[k], after: _next[k] }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:settings_six' }); }
          }
        }
      }
    }
    // UJ-NOTIF-11 (٢٨ ديسمبر ٢٠٢٦ — قرار محمد 282187827): عتبات تنبيه الطقس من الشاشة.
    // كل عتبة لوحدها، والأرقام بتتحقق قبل أي كتابة. غياب المفتاح = مفيش تغيير.
    if ('weather_alerts' in b) {
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('عتبات تنبيه الطقس للمالك أو الأدمن فقط');
      const raw = b.weather_alerts;
      if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) throw bad('إعداد تنبيه الطقس لازم يكون كائن {wind_kmh, rain_mm, temp_high, temp_low} — مفيش أي حاجة اتغيرت.');
      const W = require('./weather');
      const curW = W.cfg();
      const numW = (k, min, max) => { const v = Number(raw[k]); if (!Number.isFinite(v) || v < min || v > max) throw bad('قيمة غير صالحة في تنبيه الطقس: ' + k + ' — يجب أن يكون رقمًا بين ' + min + ' و' + max + '. مفيش أي حاجة اتغيرت.'); return v; };
      const nextW = { enabled: raw.enabled === undefined ? curW.enabled : !!raw.enabled, wind_kmh: numW('wind_kmh', 1, 200), rain_mm: numW('rain_mm', 0, 200), temp_high: numW('temp_high', -20, 60), temp_low: numW('temp_low', -30, 60), horizon_h: raw.horizon_h === undefined ? curW.horizon_h : numW('horizon_h', 1, 48) };
      if (nextW.temp_low >= nextW.temp_high) throw bad('حد البرودة لازم يكون أقل من حد الحرارة — مفيش أي حاجة اتغيرت.');
      if (JSON.stringify(curW) !== JSON.stringify(nextW)) { D.setSetting('weather_alerts', nextW); try { D.audit(u.username, 'settings_weather_alerts', 'settings', 'weather_alerts', { before: curW, after: nextW }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4106' }); } }
    }
    // UJ-SET-01 (2026-12-22): الخمسة دول كانوا في KNOWN وبيترفضوا 400 من SETTINGS_NOT_SAVED.
    // كلهم ليهم قارئ على السيرفر (salesquotes:240 · truckmaint:30 · carrierequip:30,34 · email:14) — الحفظ بس كان الناقص.
    // الشكل اللي كل قارئ متوقعه هو اللي بيتحقق هنا، وأي قيمة غلط = 400 برسالة عربية ومفيش أي حاجة بتتغير.
    if ('discount_cap' in b) {   // سقف الخصم: {on, pct 0..1, egp, mode: block|warn}
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('سقف الخصم للمالك أو الأدمن فقط');
      const raw = b.discount_cap;
      if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) throw bad('سقف الخصم لازم يكون كائن {on, pct, egp, mode} — مفيش أي حاجة اتغيرت.');
      const pct = (raw.pct == null || raw.pct === '') ? 0 : numIn(raw.pct);
      const egp = (raw.egp == null || raw.egp === '') ? 0 : numIn(raw.egp);
      if (!(pct >= 0 && pct < 1)) throw bad('سقف الخصم بالنسبة: رقم من 0 لأقل من 1 (0.05 يعني 5%). مفيش أي حاجة اتغيرت.');
      if (!(egp >= 0 && egp <= 10000000)) throw bad('سقف الخصم بالمبلغ: رقم من 0 لـ 10,000,000. مفيش أي حاجة اتغيرت.');
      const mode = String(raw.mode == null ? 'block' : raw.mode).trim().toLowerCase();
      if (!['block', 'warn'].includes(mode)) throw bad('طريقة السقف: block (يمنع) أو warn (تحذير) — مفيش أي حاجة اتغيرت.');
      const next = { on: raw.on === undefined ? true : !!raw.on, pct, egp, mode };
      const before = (D.getSettings() || {}).discount_cap || null;
      if (JSON.stringify(before) !== JSON.stringify(next)) { D.setSetting('discount_cap', next); try { D.audit(u.username, 'settings_discount_cap', 'settings', 'discount_cap', { before, after: next }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4123' }); } }
    }
    if ('maint_intervals' in b) {   // فواصل الصيانة بالكم: {نوع الصيانة: كم}
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('فواصل الصيانة للمالك أو الأدمن فقط');
      const raw = b.maint_intervals;
      if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) throw bad('فواصل الصيانة لازم تكون كائن: نوع الصيانة ← كل كام كم. مفيش أي حاجة اتغيرت.');
      const ks = Object.keys(raw);
      if (!ks.length) throw bad('فواصل الصيانة: لازم نوع واحد على الأقل. مفيش أي حاجة اتغيرت.');
      if (ks.length > 30) throw bad('فواصل الصيانة: 30 نوع كحد أقصى. مفيش أي حاجة اتغيرت.');
      const next = {};
      for (const k of ks) {
        const v = numIn(raw[k]);
        if (!Number.isFinite(v) || v < 1 || v > 1000000) throw bad('فواصل الصيانة — «' + String(k).slice(0, 30) + '»: رقم من 1 لـ 1,000,000 كم. مفيش أي حاجة اتغيرت.');
        next[String(k).trim().slice(0, 40)] = v;
      }
      const before = (D.getSettings() || {}).maint_intervals || null;
      if (JSON.stringify(before) !== JSON.stringify(next)) { D.setSetting('maint_intervals', next); try { D.audit(u.username, 'settings_maint_intervals', 'settings', Object.keys(next).join(','), { before, after: next }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4139' }); } }
    }
    if ('equip_kinds' in b) {   // أنواع تجهيزات الناقل (carrierequip): قايمة أسماء
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('أنواع التجهيزات للمالك أو الأدمن فقط');
      const raw = b.equip_kinds;
      if (!Array.isArray(raw)) throw bad('أنواع التجهيزات لازم تكون قايمة — مفيش أي حاجة اتغيرت.');
      const next = [...new Set(raw.map((x) => String(x == null ? '' : x).trim().slice(0, 60)).filter(Boolean))];
      if (!next.length) throw bad('أنواع التجهيزات: لازم نوع واحد على الأقل — مفيش أي حاجة اتغيرت.');
      if (next.length > 30) throw bad('أنواع التجهيزات: 30 نوع كحد أقصى — مفيش أي حاجة اتغيرت.');
      const before = (D.getSettings() || {}).equip_kinds || null;
      if (JSON.stringify(before) !== JSON.stringify(next)) { D.setSetting('equip_kinds', next); try { D.audit(u.username, 'settings_equip_kinds', 'settings', 'equip_kinds', { before, after: next }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4149' }); } }
    }
    if ('equip_check_days' in b) {   // صلاحية فحص التجهيزات بالأيام
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('صلاحية فحص التجهيزات للمالك أو الأدمن فقط');
      const v = Math.trunc(numIn(b.equip_check_days));
      if (!(v >= 1 && v <= 3650)) throw bad('صلاحية فحص التجهيزات: أيام من 1 لـ 3650 — مفيش أي حاجة اتغيرت.');
      const before = (D.getSettings() || {}).equip_check_days == null ? null : +(D.getSettings() || {}).equip_check_days;
      if (before !== v) { D.setSetting('equip_check_days', v); try { D.audit(u.username, 'settings_equip_check_days', 'settings', 'equip_check_days', { before, after: v }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4156' }); } }
    }
    if ('dead_email_domains' in b) {   // النطاقات الميتة (email.js:14) — أي إرسال لعنوان نطاقه ميت بيترفض
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('النطاقات الميتة للمالك أو الأدمن فقط');
      const raw = b.dead_email_domains;
      if (!Array.isArray(raw)) throw bad('النطاقات الميتة لازم تكون قايمة — مفيش أي حاجة اتغيرت.');
      const next = [...new Set(raw.map((x) => String(x == null ? '' : x).trim().toLowerCase().replace(/^@/, '')).filter(Boolean))];
      for (const d of next) if (!/^[a-z0-9][a-z0-9.-]{1,80}\.[a-z]{2,20}$/.test(d)) throw bad('نطاق غير صحيح: ' + d.slice(0, 60) + ' — مفيش أي حاجة اتغيرت.');
      if (next.length > 200) throw bad('النطاقات الميتة: 200 نطاق كحد أقصى — مفيش أي حاجة اتغيرت.');
      const before = (D.getSettings() || {}).dead_email_domains || null;
      if (JSON.stringify(before) !== JSON.stringify(next)) { D.setSetting('dead_email_domains', next); try { D.audit(u.username, 'settings_dead_email_domains', 'settings', 'dead_email_domains', { before, after: next }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4166' }); } }
    }
    if ('sales_enabled' in b) {   // أمر محمد ١٨ ديسمبر: فتح دور المبيعات من الإعدادات، أدمن بس، ومسجّل في التدقيق
      if (u.role !== 'admin') throw forbid('فتح دور المبيعات للأدمن فقط');
      const raw = b.sales_enabled;
      const on = raw === true || raw === 1 || ['1', 'true', 'on', 'yes'].includes(String(raw == null ? '' : raw).trim().toLowerCase());
      require('./salesflag').set(on, u.username);   // salesflag.set بيسجّل التدقيق (قبل/بعد + مين + امتى)
    }
    if ('fine_base_mode' in b) { const _fm = String(b.fine_base_mode || ''); if (require('./axleload').FINE_BASE_MODES.indexOf(_fm) < 0) throw bad('أساس الغرامة يجب أن يكون over_legal أو over_grace'); if (!(require('./itperms').isOwner(u) || u.role === 'admin')) throw forbid('أساس حساب الغرامة للمالك أو الأدمن فقط'); D.setSetting('fine_base_mode', _fm); }   // 2026-12-15 (قرار محمد): أساس الغرامة إعداد وليس كودًا // الخانة الفارغة ليست صفرًا
    if (['axle_allow_pct', 'axle_grace_pct', 'axle_fine_egp_per_ton', 'axle_block_pct', 'axle_susp_single_tons', 'axle_susp_bogie_tons', 'axle_default_limit_ton'].some(function (k) { return k in b; })) {   // 2026-12-21 (قرار محمد): الحدود القانونية إعداد من الشاشة مش أرقام مدفونة في الكود
      if (!(require('./itperms').isOwner(u) || u.role === 'admin')) { try { D.audit(u.username, 'axle_limits_denied', 'settings', 'axle_limits', { role: u.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4176' }); } throw forbid('حدود الحمولة القانونية للمالك أو الأدمن فقط'); }
      const LIM = { axle_allow_pct: [0, 60], axle_grace_pct: [0, 40], axle_fine_egp_per_ton: [0, 5000], axle_block_pct: [0, 100], axle_susp_single_tons: [0, 60], axle_susp_bogie_tons: [0, 80], axle_default_limit_ton: [1, 80] };
      const LAB = { axle_allow_pct: 'أقصى زيادة بغرامة (%)', axle_grace_pct: 'السماح المجاني (%)', axle_fine_egp_per_ton: 'الغرامة لكل طن زيادة (جنيه)', axle_block_pct: 'حد المنع (%)', axle_susp_single_tons: 'حد التعليق — محور مفرد (طن)', axle_susp_bogie_tons: 'حد التعليق — محور مزدوج (طن)', axle_default_limit_ton: 'الحد الافتراضي للعربية بدون تكوين محاور (طن)' };
      const _axb = D.getSettings() || {}; const _axCh = {};
      for (const k of ['axle_allow_pct', 'axle_grace_pct', 'axle_fine_egp_per_ton', 'axle_block_pct', 'axle_susp_single_tons', 'axle_susp_bogie_tons', 'axle_default_limit_ton']) {
        if (!(k in b)) continue;
        const v = numIn(b[k]); const lim = LIM[k];
        if (!Number.isFinite(v) || v < lim[0] || v > lim[1]) throw bad(LAB[k] + ': اكتب رقم بين ' + lim[0] + ' و ' + lim[1] + '. الخانة لا تُترك فارغة — ومفيش أي حاجة اتغيرت.');
        _axCh[k] = { before: _axb[k] == null ? null : _axb[k], after: v };
      }
      const _eff = (k) => { if (_axCh[k]) return _axCh[k].after; const x = numIn(_axb[k]); return Number.isFinite(x) ? x : null; };
      const _ag = _eff('axle_grace_pct'), _aa = _eff('axle_allow_pct'), _ab = _eff('axle_block_pct');
      if (_ag != null && _aa != null && _ag > _aa) throw bad('السماح المجاني (' + _ag + '%) يجب أن يكون أصغر من أو يساوي أقصى زيادة بغرامة (' + _aa + '%) — ومفيش أي حاجة اتغيرت.');
      if (_aa != null && _ab != null && _ab < _aa) throw bad('حد المنع (' + _ab + '%) يجب أن يكون أكبر من أو يساوي أقصى زيادة بغرامة (' + _aa + '%) — ومفيش أي حاجة اتغيرت.');
      if (Object.keys(_axCh).length) {
        for (const k of Object.keys(_axCh)) D.setSetting(k, _axCh[k].after);
        try { D.audit(u.username, 'settings_axle_limits', 'settings', Object.keys(_axCh).join(','), _axCh); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4192' }); }
      }
    }
    if (['axleload_gate_mode', 'axleweigh_gate_mode', 'credithold_gate_mode', 'move_pay_gate_mode', 'load_pay_gate_mode', 'payout_gate_mode', 'payplan_gate_mode', 'credit_gate_mode'].some(function (k) { return k in b; })) {   // ٢٢ ديسمبر: البوابة كانت مفتوحة على ٣ مفاتيح بس، فأي مفتاح تاني كان بيرجع ٢٠٠ من غير حفظ   // 2026-12-21 (قرار محمد): وضع البوابة من الإعدادات — off افتراضي، مالك/أدمن بس، وكل تغيير متسجل
      // ٢٥ ديسمبر ١١:٣٨م (مراجعة كلود + أمر محمد): القايمة في paygateauth.js كانت ديكور — الراوت الحقيقي
      // كان بيسمح لأي admin/owner. دلوقتي القرار من paygateauth.canChange (pay_gate_mode_authorized، seed [3,159]).
      // غير المصرّح له ⇒ 403 من الراوت نفسه + سطر تدقيق pay_gate_mode_denied.
      if (!require('./paygateauth').canChange(u)) { try { D.audit(u.username, 'pay_gate_mode_denied', 'settings', 'pay_gate_mode', { role: u.role, user_id: Number(u && u.id) || null }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4199' }); } throw forbid('تغيير وضع بوابة الفلوس لمحمد أو المصرّح له بس (pay_gate_mode_authorized)'); }
      const _WM = require('./warngate');
      for (const k of ['axleload_gate_mode', 'axleweigh_gate_mode', 'credithold_gate_mode', 'move_pay_gate_mode', 'load_pay_gate_mode', 'payout_gate_mode', 'payplan_gate_mode', 'credit_gate_mode']) {   // twofa_enforce_mode مش هنا: مفرداتها now/grace/deadline   // ٢٢ ديسمبر: بوابات بتقرا إعداد مكنش مسموح بكتابته = بوابة مطفية في المنتج
        if (!(k in b)) continue;
        const v = String(b[k] == null ? '' : b[k]).trim().toLowerCase();
        if (!_WM.MODES.includes(v)) throw bad('وضع البوابة لازم يكون off أو warn أو block — ومفيش أي حاجة اتغيرت.');
        if (k === 'bol_gate_mode' && v === 'off') throw bad('بوابة البوليصة مالهاش وضع «مقفولة» — البوليصة ماتطلعش من غير تأمين الناقل. اختار warn أو block.');   // 2026-12-22 (قرار محمد)
        const _before = String((D.getSettings() || {})[k] || 'off');
        if (_before !== v) { D.setSetting(k, v); try { D.audit(u.username, 'settings_axle_gate_mode', 'settings', k, { before: _before, after: v, reason: String(b.pay_gate_reason || b.reason || '').trim() || null, user_id: Number(u && u.id) || null }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4207' }); } }
      }
    }
    // CREDIT-GATE-REMOVED-UNLOGGED (٢٥ ديسمبر ٢٠٢٦، أمر main): تعطيل بوابة الائتمان بقى تحويل صريح من هنا بس.
    //   المفتاح credit_gate_off ('off' افتراضي = البوابة شغالة · 'on' = مطفية)، والصلاحية owner/admin،
    //   وكل تحويل بيتسجل في audit — وأي تخطي بعد كده بيتسجل كمان من credit-gate.js.
    // DWELL-FEE-NOT-INVOICED (٢٥ ديسمبر ٢٠٢٦ — قرار محمد): مفتاح دخول العطلة في الفاتورة **للمالك لوحده**،
    //   أو لشخص مفوّض بالاسم بمنحة صريحة (نفس قاعدة أمر-٢٧٧: مفيش حق تلقائي لأي دور، ولا للأدمن).
    //   وكل فتح/قفل بيتسجل في التدقيق بالاسم والوقت ومصدر الصلاحية.
    if ('dwell_fee_invoice' in b) {
      const _CAP_DW = 'settings:dwell_fee_invoice';
      let _isOwner = false, _byCap = false;
      try { _isOwner = require('./itperms').isOwner(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4219' }); _isOwner = false; }
      if (!_isOwner) { try { _byCap = require('./caps').can(u, _CAP_DW); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4220' }); _byCap = false; } }
      if (!(_isOwner || _byCap)) {
        try { D.audit(u.username, 'dwell_fee_invoice_denied', 'settings', 'dwell_fee_invoice', { role: u.role, cap: _CAP_DW }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4222' }); }
        throw forbid('مفتاح عطلة الفاتورة للمالك، أو لشخص مفوّض بالاسم (' + _CAP_DW + ') — الأدمن مش داخل فيهم.');
      }
      const _raw2 = b.dwell_fee_invoice;
      const _v2 = (typeof _raw2 === 'boolean') ? (_raw2 ? 'on' : 'off') : String(_raw2 == null ? '' : _raw2).trim().toLowerCase();
      if (!['on', 'off'].includes(_v2)) throw bad('dwell_fee_invoice يقبل on أو off بس — ومفيش أي حاجة اتغيرت.');
      const _was2 = String((D.getSettings() || {}).dwell_fee_invoice || 'off').toLowerCase();
      if (_was2 !== _v2) {
        D.setSetting('dwell_fee_invoice', _v2, u.username);
        try { D.audit(u.username, 'dwell_fee_invoice_set', 'settings', 'dwell_fee_invoice', { before: _was2, after: _v2, at: new Date().toISOString(), by_owner: _isOwner, by_cap: _byCap, cap: _CAP_DW, role: u.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4231' }); }
      }
    }
    if ('credit_gate_off' in b) {
      // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد ٢:٠٨ص): كل مفاتيح البوابات تحت paygateauth.canChange (٣ و١٥٩ بس) — أي حد تاني ٤٠٣ + تدقيق.
      if (!require('./paygateauth').canChange(u)) {
        try { D.audit(u.username, 'pay_gate_mode_denied', 'settings', 'credit_gate_off', { role: u.role, user_id: Number(u && u.id) || null }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4237' }); }
        throw forbid('تعطيل بوابة الائتمان لمحمد أو المصرّح له بس (pay_gate_mode_authorized)');
      }
      const _raw = b.credit_gate_off;
      const _v = (typeof _raw === 'boolean') ? (_raw ? 'on' : 'off') : String(_raw == null ? '' : _raw).trim().toLowerCase();
      if (!['on', 'off'].includes(_v)) throw bad('credit_gate_off يقبل on أو off بس — ومفيش أي حاجة اتغيرت.');
      const _was = String((D.getSettings() || {}).credit_gate_off || 'off').toLowerCase();
      // setGateOff بتحفظ الإعداد (setSetting بيسجل setting_update) وبعدها بتسجل credit_gate_disabled/enabled
      if (_was !== _v) require('./credit-gate').setGateOff(_v === 'on', u.username);
    }
    // UJ-NT-01 / UJ-NT-03 / UJ-NT-04 / UJ-NT-07 (2026-12-22): سياسة الإشعارات من الـAPI.
    //   المفاتيح الثلاثة كانت مش في KNOWN فكل PUT كان بيرجع 400 «مفتاح إعداد غير معروف»،
    //   والميزة كلها (أولويات · مواعيد صمت · واتساب) كانت مش قابلة للتفعيل غير بكتابة مباشرة في القاعدة.
    //   التحقق في notify.validatePolicyPatch — يا يتحفظ صح يا العملية كلها تترفض برسالة.
    if (('notif_priority' in b) || ('notif_quiet' in b) || ('notif_whatsapp' in b)) {
      if (!(require('./itperms').isOwner(u) || ['admin', 'executive'].includes(u.role))) throw forbid('سياسة الإشعارات للمالك أو الإدارة فقط');
      const NT0 = require('./notify');
      const vr = NT0.validatePolicyPatch(b);
      if (!vr.ok) throw bad(vr.error);
      const _before0 = D.getSettings() || {};
      for (const k of ['notif_priority', 'notif_quiet', 'notif_whatsapp']) {
        if (!(k in vr.patch)) continue;
        const bf = JSON.stringify(_before0[k] || {});
        if (bf === JSON.stringify(vr.patch[k])) continue;
        D.setSetting(k, vr.patch[k]);
        try { D.audit(u.username, 'settings_' + k, 'settings', k, { before: _before0[k] || {}, after: vr.patch[k] }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4262' }); }
      }
      if (vr.patch.wa_token) {   // التوكن سر: خزنة مشفّرة، وعمره ما بيرجع في أي رد
        try { require('./secrets').set('NOTIF_WA_TOKEN', vr.patch.wa_token, { actor: u.username, why: 'notif_whatsapp' }); D.audit(u.username, 'settings_notif_wa_token', 'settings', 'notif_whatsapp', { set: true }); } catch (e) { throw bad('تعذر حفظ توكن واتساب في الخزنة: ' + String(e && e.message || e).slice(0, 80)); }
      }
    }
    if ('vat_rate' in b) { const v = numIn(b.vat_rate); if (!(v >= 0 && v < 1)) throw bad('نسبة الضريبة: اكتب رقم بين 0 و 1 (مثال 0.14). الخانة لا تُترك فارغة.'); D.setSetting('vat_rate', v); }
    for (const k of ['wht_client_rate', 'wht_supplier_rate']) if (k in b) { const v = numIn(b[k]); if (!(v >= 0 && v < 1)) throw bad('نسبة الخصم الضريبي: اكتب رقم بين 0 و 1 (مثال 0.03 يعني 3%)'); D.setSetting(k, v); }
    if ('install_ledger_mode' in b) { if (u.role !== 'admin') throw forbid('طريقة قيود التقسيط للأدمن فقط'); require('./installmode').set(b.install_ledger_mode, u); }   // UJ-ILM-01
    if ('alert_days' in b) { const v = Math.trunc(numIn(b.alert_days)); if (!(v >= 0 && v <= 365)) throw bad('أيام التنبيه 0-365'); D.setSetting('alert_days', v); }
    if ('idle_days' in b) { const v = Math.trunc(numIn(b.idle_days)); if (!(v >= 1 && v <= 365)) throw bad('أيام الخمول 1-365'); D.setSetting('idle_days', v); }
    if ('credit_warn' in b) { const v = numIn(b.credit_warn); if (!(v > 0 && v <= 1)) throw bad('حد التحذير بين 0 و 1'); D.setSetting('credit_warn', v); }
    if ('quote_commission_pct' in b) throw bad('عمولة ديزل بقت نسبتين: عمولة ديزل من سعر العربية والمصاريف الإدارية على العميل');
    if ('dzl_comm_pct' in b) { const v = numIn(b.dzl_comm_pct); if (!(v >= 0 && v < 0.5)) throw bad('عمولة ديزل من سعر العربية: اكتب نسبة من 0 لأقل من 0.5 (مثال 0.07 يعني 7%)'); D.setSetting('dzl_comm_pct', v); }
    if ('det_hourly' in b) { const v = b.det_hourly; const err = M.detHourlyError(v); if (err) throw bad('العطلة بالساعات: ' + err); D.setSetting('det_hourly', { free_hours: v.free_hours, band1_end: v.band1_end, band2_end: v.band2_end, night: v.night, rate: Object.fromEntries(M.DET_KINDS.map(k => [k, v.rate[k]])), cap: Object.fromEntries(M.DET_KINDS.map(k => [k, v.cap[k]])) }); D.audit(u.username, 'settings_det_hourly', 'settings', 'det_hourly', v); }
    let _paySchedSaved = null;
    if ('pay_sched' in b) {   // قرار محمد 2026-12-21: جدول السداد للمالك وحده — ١٠٪ حجز · ٥٠٪ تحميل · ٤٠٪ تفريغ
      if (!require('./itperms').isOwner(u)) { try { D.audit(u.username, 'pay_sched_denied', 'settings', 'pay_sched', { role: u.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4279' });} throw forbid('جدول السداد للمالك فقط'); }
      const v = b.pay_sched || {};
      // SETTINGS-NAN-SILENT-DEFAULT: أي قيمة مش رقم كانت بترجع الافتراضي في السكوت — {deposit:'عشرة'}
      //   بيتحفظ ١٠ ويرد ٢٠٠ «تم». دلوقتي: الغياب وحده بياخد الافتراضي، وأي قيمة مكتوبة لازم تكون رقم.
      const g = (k, d) => { const raw = v[k]; if (raw == null || String(raw).trim() === '') return d; const x = numIn(raw); if (!Number.isFinite(x) || x < 0) throw bad('جدول السداد: ' + k + ' لازم يكون رقم من ٠ لـ ١٠٠ — مفيش أي حاجة اتغيرت.'); return x; };
      // SETTINGS-DEFAULTS-DUPLICATED-3842: الافتراضي من مكانه الوحيد meta.DEFAULT_SETTINGS (زي paysched.js:9)،
      //   مش ١٠/٥٠/٤٠ مكتوبة هنا تاني — قبل كده تغيير الافتراضي من مكانه الصح ماكانش بيوصل للراوت.
      const _D0 = (() => { try { return require('./meta').DEFAULT_SETTINGS || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4286' }); return {}; } })();
      const _dflt = (k, fb) => { const x = numIn(_D0[k]); return Number.isFinite(x) ? x : fb; };
      const dep = g('deposit', _dflt('pay_sched_deposit', 10)), lo = g('after_load', _dflt('pay_sched_after_load', 50)), un = g('before_unload', _dflt('pay_sched_before_unload', 40));
      if (Math.abs(dep + lo + un - 100) > 1e-9) throw bad('مجموع جدول السداد يجب أن يساوي ١٠٠٪ (حجز + تحميل + تفريغ)');
      const cur = D.getSettings();
      // SETTINGS-NO-TRANSACTION-3844: التاريخ + المفاتيح التلاتة + التدقيق في معاملة واحدة —
      //   فشل في النص كان بيسيب عربون جديد وتحميل قديم (حالة جزئية) وصف تاريخ لمعاملة فشلت.
      // SETTINGS-CREATE-TABLE-IN-ROUTE-3849: الجدول بقى في schemafix، مش هنا.
      // PAY_SCHED_HISTORY-STORES-OLD-VALUES: بنسجّل القديم والجديد مع بعض.
      D.tx(() => {
        D.db.prepare('INSERT INTO pay_sched_history(at,by_user,deposit,after_load,before_unload,new_deposit,new_after_load,new_before_unload,note) VALUES(?,?,?,?,?,?,?,?,?)').run(D.now(), u.username, cur.pay_sched_deposit == null ? null : +cur.pay_sched_deposit, cur.pay_sched_after_load == null ? null : +cur.pay_sched_after_load, cur.pay_sched_before_unload == null ? null : +cur.pay_sched_before_unload, dep, lo, un, 'قبل التغيير');
        D.setSetting('pay_sched_deposit', dep); D.setSetting('pay_sched_after_load', lo); D.setSetting('pay_sched_before_unload', un);
        D.audit(u.username, 'pay_sched_set', 'settings', 'pay_sched', { deposit: dep, after_load: lo, before_unload: un });
      });
      // SETTINGS-EARLY-RETURN-3849: كان هنا `return send(...)` — أي PUT فيه pay_sched كان بيرجع 200
      //   ويسقط كل مفتاح إعداد بعد البلوك ده (تأمين المالك، عمولة الوكيل، معاملات العربيات، حد اعتماد القيود…)
      //   من غير أي رسالة. بنكمل لباقي المفاتيح والرد بيطلع من آخر الهاندلر مرة واحدة.
      _paySchedSaved = { deposit: dep, after_load: lo, before_unload: un };
    }
    if ('admin_fee_pct' in b) {   // 2026-12-27 (قرار محمد عبر Main): مسار واحد بس لنسبة الرسوم الإدارية
      try { D.audit(u.username, 'settings_admin_fee_denied_old_path', 'settings', 'admin_fee_pct', { role: String(u.role || ''), path: '/api/settings' }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4306' });}
      throw bad('نسبة الرسوم الإدارية ليها مسار واحد بس: /api/settings/admin-fee (المالك ومدير الحسابات). مفيش أي حاجة اتغيرت.');
    }
    // ٢٣ ديسمبر ٢٠٢٦ (قرار محمد): عمولة الوكيل إعداد واحد في نفس مكان باقي نسب التقسيم.
    // الكتابة بتمر من tripsplit.saveCfg — نفس الكاتب الوحيد، مش مفتاح تاني بيتحسب لوحده.
    if ('insurance_pct' in b || 'insurance_base' in b) {
      // ٢٥ ديسمبر ٢٠٢٦ (قرار محمد): نسبة تأمين على مبلغ المالك + أساسها. افتراضي صفر = مفيش خصم.
      const _curI = require('./tripsplit').insuranceCfg();
      let pctI = _curI.pct, baseI = _curI.base;
      if ('insurance_pct' in b) { const v = numIn(b.insurance_pct); if (!(v >= 0 && v < 0.5)) throw bad('تأمين المالك: اكتب نسبة من 0 لـ 0.5 (مثال 0.01 يعني 1%)'); pctI = v; }
      if ('insurance_base' in b) { const v = String(b.insurance_base || '').trim(); if (v !== 'trip' && v !== 'cargo') throw bad('أساس تأمين المالك: trip أو cargo'); baseI = v; }
      require('./tripsplit').saveInsurance({ pct: pctI, base: baseI });
      try { D.audit(u.username, 'insurance_pct', 'settings', 'pricing.sales_layer.insurance_pct', { before: _curI, after: { pct: pctI, base: baseI } }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4318' });}
    }
    // ٢٩ ديسمبر ٢٠٢٦ (قاعدة الفلوس — moneyrule.js): الفرق اللي بيتزود على سعر العربية، والتأمينات المحجوزة من الفرق.
    //   إعدادين للـowner بس، وكل كتابة مسجّلة في التدقيق بالقديم والجديد.
    // ٢٩ ديسمبر ٢٠٢٦ (شرط محمد 302647849): التأمينات نسبة أو مبلغ ثابت بالجنيه — إعداد مالك، وكل كتابة مسجّلة.
    if ('insurance_mode' in b) { if (u.role !== 'admin') throw forbid('وضع التأمينات: إعداد مالك فقط'); const v = String(b.insurance_mode || '').trim(); if (v !== 'percent' && v !== 'fixed') throw bad('وضع التأمينات: percent (نسبة) أو fixed (مبلغ ثابت)'); const _before = require('./pricelayer').insuranceMode(); D.setSetting('insurance_mode', v); try { D.audit(u.username, 'insurance_mode', 'settings', 'insurance_mode', { before: _before, after: v }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4323' });} }
    if ('insurance_fixed_amount' in b) { if (u.role !== 'admin') throw forbid('مبلغ التأمينات الثابت: إعداد مالك فقط'); const v = numIn(b.insurance_fixed_amount); if (!(v >= 0 && v <= 1000000)) throw bad('مبلغ التأمينات الثابت: رقم من 0 لـ 1,000,000 جنيه'); const _before = require('./pricelayer').insuranceFixedAmount(); D.setSetting('insurance_fixed_amount', v); try { D.audit(u.username, 'insurance_fixed_amount', 'settings', 'insurance_fixed_amount', { before: _before, after: v }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4324' });} }
    if ('diesel_commission_pct' in b) { if (u.role !== 'admin') throw forbid('نسبة ديزل المتوقعة: إعداد مالك فقط'); const v = numIn(b.diesel_commission_pct); if (!(v >= 0 && v < 0.9)) throw bad('نسبة ديزل: اكتب نسبة من 0 لـ 0.9 (مثال 0.08 يعني 8%)'); const _before = require('./pricelayer').dieselCommissionPct(); D.setSetting('diesel_commission_pct', v); try { D.audit(u.username, 'diesel_commission_pct', 'settings', 'diesel_commission_pct', { before: _before, after: v }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4325' });} }
    if ('client_markup_pct' in b) { if (u.role !== 'admin') throw forbid('الفرق على سعر العربية: إعداد مالك فقط'); const v = numIn(b.client_markup_pct); if (!(v >= 0 && v < 0.9)) throw bad('الفرق على سعر العربية: اكتب نسبة من 0 لـ 0.9 (0.03 يعني 3٪ — القيمة دي للعرض ومابتحركش السعر)'); const _before = require('./pricelayer').clientMarkupPct(); D.setSetting('client_markup_pct', v); try { D.audit(u.username, 'client_markup_pct', 'settings', 'client_markup_pct', { before: _before, after: v }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4326' });} }
    if ('insurance_reserve_pct' in b) { if (u.role !== 'admin') throw forbid('التأمينات المحجوزة: إعداد مالك فقط'); const v = numIn(b.insurance_reserve_pct); if (!(v >= 0 && v < 0.9)) throw bad('التأمينات المحجوزة: اكتب نسبة من 0 لـ 0.9 (مثال 0.10 يعني 10%)'); const _before = require('./pricelayer').insuranceReservePct(); D.setSetting('insurance_reserve_pct', v); try { D.audit(u.username, 'insurance_reserve_pct', 'settings', 'insurance_reserve_pct', { before: _before, after: v }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4327' });} }
    if ('agent_commission_pct' in b) { const v = numIn(b.agent_commission_pct); if (!(v >= 0 && v < 0.5)) throw bad('عمولة الوكيل: اكتب نسبة من 0 لـ 0.5 (مثال 0.02 يعني 2%)'); const _cur = require('./pricelayer').ratesFor('single'); require('./tripsplit').saveCfg({ admin_fee_pct: _cur.admin_pct, diesel_margin_pct: _cur.comm_pct, agent_commission_pct: v }); try { D.audit(u.username, 'agent_commission_pct', 'settings', 'pricing.sales_layer.cases.single.agent_pct', { before: _cur.agent_pct, after: v }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4328' });} }
    // بند 340 (الموانع): مفتاح طوارئ مؤقت لعطل البريد — ساعتين لحد 6 ساعات من دلوقتي بس، ومسجّل في التدقيق وقت الضبط
    if ('otp_breakglass_until' in b) { const raw = b.otp_breakglass_until; if (!raw) { D.setSetting('otp_breakglass_until', ''); D.audit(u.username, 'otp_breakglass_cleared', 'settings', 'otp_breakglass_until', {}); } else { const t = Date.parse(raw); if (!isFinite(t)) throw bad('مفتاح طوارئ البريد: تاريخ ووقت غير صالح'); const maxT = Date.now() + 6 * 3600 * 1000; if (!(t > Date.now() && t <= maxT)) throw bad('مفتاح طوارئ البريد: يجب أن يكون في المستقبل وبحد أقصى 6 ساعات من الآن'); const iso = new Date(t).toISOString(); D.setSetting('otp_breakglass_until', iso); D.audit(u.username, 'otp_breakglass_set', 'settings', 'otp_breakglass_until', { until: iso }); } }
    if ('licgate_allow' in b) { const raw = b.licgate_allow; const list = (Array.isArray(raw) ? raw : String(raw == null ? '' : raw).split(/[\s,]+/)).map((x) => String(x == null ? '' : x).trim()).filter(Boolean); if (list.length > 200) throw bad('قايمة السماح المؤقت: 200 كود كتير'); const bad0 = list.filter((c) => !/^[A-Za-z0-9_.-]{2,24}$/.test(c)); if (bad0.length) throw bad('كود غير صالح في قايمة السماح: ' + bad0.slice(0, 3).join('، ')); const prev = (D.getSettings().licgate_allow || []); D.setSetting('licgate_allow', list); D.audit(u.username, 'licgate_allow_set', 'settings', 'licgate_allow', { from: prev, to: list }); }   // قرار محمد 88092791: سماح مؤقت بكودات بأسمائها والباقي مقفول
    if ('gps_required_on_pod' in b) { if (u.role !== 'admin') throw forbid('مفتاح تصريح الموقع لمدير النظام فقط'); const v = b.gps_required_on_pod === true || b.gps_required_on_pod === 1 || b.gps_required_on_pod === '1'; D.setSetting('gps_required_on_pod', v); D.audit(u.username, 'gps_required_on_pod', 'settings', 'gps_required_on_pod', { value: v }); }
    if ('pricing_factor' in b) { if (u.role !== 'admin') throw forbid('معامل معادلة التسعير لمدير النظام فقط'); const v = numIn(b.pricing_factor); if (!(v > 0 && v <= 1000)) throw bad('معامل المعادلة يجب أن يكون أكبر من صفر'); D.setSetting('pricing_factor', v); D.audit(u.username, 'pricing_factor', 'settings', 'pricing_factor', { value: v }); }
    // بند 65: قناة إرسال كود الدخول — الإيميل شغال، وSMS/واتساب مقفولين لحد ما يوفر المالك مزود
    // بند 481-ب: قايمة حسابات الـAI الممنوعة من الدخول التفاعلي — تتدار من الإعدادات مش من الكود
    if ('ai_staff_block' in b) { if (u.role !== 'admin') throw forbid('قايمة حسابات الـAI لمدير النظام فقط'); const _raw = b.ai_staff_block; const _arr = Array.isArray(_raw) ? _raw : String(_raw == null ? '' : _raw).split(/[,\n]/); const _clean = [...new Set(_arr.map((x) => String(x || '').trim().toLowerCase()).filter(Boolean))].slice(0, 200); D.setSetting('ai_staff_block', _clean); D.audit(u.username, 'ai_staff_block', 'settings', 'ai_staff_block', { value: _clean }); }
    if ('otp_channel' in b) { if (u.role !== 'admin') throw forbid('قناة إرسال كود الدخول لمدير النظام فقط'); const v = String(b.otp_channel || '').trim().toLowerCase(); if (!['email','sms','whatsapp'].includes(v)) throw bad('قناة غير معروفة — email أو sms أو whatsapp'); const CH = require('./channels'); const c = CH.CHANNELS[v]; if (!(c && c.enabled())) throw bad('هذه القناة غير مفعّلة بعد — تحتاج مزودًا من المالك'); D.setSetting('otp_channel', v); D.audit(u.username, 'otp_channel', 'settings', 'otp_channel', { value: v }); }
    if ('casual_leave_cap' in b) { if (u.role !== 'admin') throw forbid('سقف الإجازة العارضة لمدير النظام فقط'); const v = Math.trunc(numIn(b.casual_leave_cap)); if (!(v >= 0 && v <= 60)) throw bad('سقف الإجازة العارضة: رقم من 0 إلى 60 يوم'); D.setSetting('casual_leave_cap', v); D.audit(u.username, 'casual_leave_cap', 'settings', 'casual_leave_cap', { value: v }); }   // بند 449: إعداد مش ثابت، افتراضي 6، والقرار القانوني موقوف على المحامي (راجع hr.js) — استرجاع بعد ما فرع وكيل النشر (a7633f7) محاه بالغلط
    // بند 500 (محمد 2026-12-18): gl_approve_limit موجود فعلاً في gl.js بقيمة 5000 على برود، بس مش معروض في شاشة الإعدادات —
    // هنا بس بيضيف حقل قراءة/حفظ له؛ منطق الاعتماد والترحيل في gl.js نفسه ما اتلمسش خالص
    if ('gl_approve_limit' in b) { if (u.role !== 'admin') throw forbid('سقف اعتماد ترحيل القيود لمدير النظام فقط'); const v = numIn(b.gl_approve_limit); if (!(v >= 0)) throw bad('سقف اعتماد الترحيل: رقم صفر أو أكبر (صفر = السقف غير مضبوط، الترحيل مقفول زي ما gl.js بيطلب)'); D.setSetting('gl_approve_limit', v); D.audit(u.username, 'gl_approve_limit', 'settings', 'gl_approve_limit', { value: v }); }
    if ('truck_type_factor' in b) { if (u.role !== 'admin') throw forbid('معاملات أنواع العربيات لمدير النظام فقط'); const src = (b.truck_type_factor && typeof b.truck_type_factor === 'object') ? b.truck_type_factor : {}; const map = {}; for (const k of Object.keys(src)) { const v = +src[k]; if (k && Number.isFinite(v) && v > 0) map[String(k).slice(0, 60)] = v; } D.setSetting('truck_type_factor', map); D.audit(u.username, 'truck_type_factor', 'settings', 'truck_type_factor', map); }
    if ('truck_type_min_tons' in b) { if (u.role !== 'admin') throw forbid('حمولة أنواع العربيات لمدير النظام فقط'); const src = (b.truck_type_min_tons && typeof b.truck_type_min_tons === 'object') ? b.truck_type_min_tons : {}; const map = {}; for (const k of Object.keys(src).slice(0, 60)) { const t = String(k || '').trim().slice(0, 40); const n = Number(src[k]); if (t && Number.isFinite(n) && n > 0 && n <= 200) map[t] = Math.round(n * 100) / 100; } D.setSetting('truck_type_min_tons', map); D.audit(u.username, 'settings_truck_min_tons', 'settings', 'truck_type_min_tons', { map }); }   // 2026-12-09: حمولة كل نوع عربية بتتحدد من الإعدادات — الحاسبة بتستخدمها
    if ('quote_cancel_minutes' in b) { const v = Math.trunc(numIn(b.quote_cancel_minutes)); if (!(v >= 0 && v <= 1440)) throw bad('مهلة انسحاب المورد بالدقايق من 0 إلى 1440'); D.setSetting('quote_cancel_minutes', v); }
    if ('quote_valid_days' in b) { const v = Math.trunc(numIn(b.quote_valid_days)); if (!(v >= 1 && v <= 365)) throw bad('صلاحية العرض: من 1 إلى 365 يوم'); D.setSetting('quote_valid_days', v); }
    if ('device_single_account' in b) D.setSetting('device_single_account', b.device_single_account === true || b.device_single_account === 1 || b.device_single_account === '1');   // p54h20 (51764987): تقييد الجهاز بحساب واحد — مقفول أثناء التجربة، يتفعل بعدها
    if ('drvgate_enabled' in b) { if (!require('./paygateauth').canChange(u)) { try { D.audit(u.username, 'pay_gate_mode_denied', 'settings', 'drvgate_enabled', { role: u.role, user_id: Number(u && u.id) || null }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4347' }); } throw forbid('مفتاح بوابة السواق لمحمد أو المصرّح له بس (pay_gate_mode_authorized)'); } const v = b.drvgate_enabled === true || b.drvgate_enabled === 1 || b.drvgate_enabled === '1'; D.setSetting('drvgate_enabled', v); D.audit(u.username, 'drvgate_switch', 'settings', 'drvgate_enabled', { on: v }); }   // 2026-12-08 (قرار محمد): بوابة السواق بتتفعل وتتقفل من الإعدادات من غير نشر — مقفولة افتراضيًا
    // 2026-12-20 (قرار محمد): مفتاح بوابة بيانات المالك كان في KNOWN بس مفيش معالج ليه —
    // أي PUT ليه كان بيرجع 200 «لم يتغير أي إعداد» من غير ما يحفظ. ده المعالج الناقص.
    // 2026-12-20 (أمر main): معالجات الإعدادات اللي كانت بتقبل PUT وما بتتحفظش.
    { const _bool = (v) => v === true || v === 1 || v === '1' || v === 'true';
      for (const _k of ['docs_gate_enforce', 'price_confirm_enforce', 'data_confirm_enforce', 'insure_policy_gate', 'custody_client_ack_gate', 'bol_driver_joint_sig_gate']) {   // 2026-12-22: بوابة توقيع السواق على إقرار التضامن
        if (_k in b) { if (!require('./paygateauth').canChange(u)) { try { D.audit(u.username, 'pay_gate_mode_denied', 'settings', _k, { role: u.role, user_id: Number(u && u.id) || null }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4353' }); } throw forbid('بوابات التأكيد لمحمد أو المصرّح له بس (pay_gate_mode_authorized)'); } const v = _bool(b[_k]); D.setSetting(_k, v); D.audit(u.username, 'settings_switch', 'settings', _k, { on: v }); } }
      for (const _k of ['sos_escalate1_seconds', 'sos_escalate2_seconds']) {
        if (_k in b) { if (!['admin', 'executive'].includes(u.role)) throw forbid('توقيت تصعيد الطوارئ للمدير والتنفيذي فقط'); const v = Math.trunc(numIn(b[_k])); if (!(v >= 0 && v <= 7200)) throw bad('توقيت تصعيد الطوارئ: ثواني من ٠ لـ 7200'); D.setSetting(_k, v); D.audit(u.username, 'settings_sos', 'settings', _k, { seconds: v }); } }
      for (const _k of ['custody_client_ack_mode', 'custody_client_ack_signer', 'pi_insurer', 'pi_policy_no', 'pi_exp', 'custody_client_ack_decided']) {
        if (_k in b) { if (!['admin', 'executive'].includes(u.role)) throw forbid('إعدادات العهدة والتأمين للمدير والتنفيذي فقط'); const v = String(b[_k] == null ? '' : b[_k]).trim().slice(0, 120);
          // 2026-12-23: قيمة إعداد عهدة غلط كانت بتتحفظ وتتقري بعدها كأنها الافتراضي بصمت — بقت مرفوضة عند الحفظ
          if (_k === 'custody_client_ack_mode' && !require('./custodyflow').MODES.includes(v)) throw bad('مسار إقرار العميل لازم يكون: ' + require('./custodyflow').MODES.join(' / '));
          if (_k === 'custody_client_ack_signer' && !require('./custodyflow').SIGNERS.includes(v)) throw bad('اللي بيقر لازم يكون: ' + require('./custodyflow').SIGNERS.join(' / '));
          D.setSetting(_k, v); D.audit(u.username, 'settings_text', 'settings', _k, {}); } } }
    // ٢١ ديسمبر ٢٠٢٦ (أمر main): مفاتيح الميزات الخارجية التسع — كل واحدة مقفولة افتراضيًا،
    // والفتح أدمن بس ومسجّل في التدقيق (extgates.set بيكتب ext_gate_on/off + setting_update).
    // eta_enabled (الفاتورة الإلكترونية) ليه معالجه فوق للمالك — مش في اللوب ده، ومفيش كتابة مزدوجة.
    for (const _k of ['whatsapp_enabled', 'eta_receipt_enabled', 'contract_esign_enabled', 'insurance_sale_enabled', 'telematics_enabled', 'iscore_enabled', 'wallet_payout_enabled', 'invoice_factoring_enabled']) {
      if (_k in b) { if (u.role !== 'admin') throw forbid('مفاتيح الميزات الخارجية لمدير النظام فقط: ' + _k); const v = b[_k] === true || b[_k] === 1 || b[_k] === '1' || b[_k] === 'true'; require('./extgates').set(_k, v, u.username); } }
    // UJ-NEW-17: إعدادات ربط I-Score كائن واحد (عنوان + مسارات + حدود الشريحة). المفتاح السري من الخزنة مش من هنا.
    if ('iscore_cfg' in b) {
      if (u.role !== 'admin') throw forbid('إعدادات ربط I-Score لمدير النظام فقط');
      const src = (b.iscore_cfg && typeof b.iscore_cfg === 'object') ? b.iscore_cfg : {};
      const out = {};
      for (const k of ['api_url', 'submit_path', 'result_path', 'product', 'id_type', 'score_field', 'grade_field']) if (src[k] != null) out[k] = String(src[k]).trim().slice(0, 300);
      for (const k of ['good_min', 'fair_min', 'timeout_ms', 'max_age_days']) if (src[k] != null && src[k] !== '') { const n = Number(src[k]); if (!Number.isFinite(n) || n < 0) throw bad('ربط I-Score: قيمة غير صالحة لـ' + k); out[k] = n; }
      if (out.id_type && !['national', 'commercial'].includes(out.id_type)) throw bad('ربط I-Score: نوع المستند يجب national أو commercial');
      D.setSetting('iscore_cfg', out); D.audit(u.username, 'iscore_cfg', 'settings', 'iscore_cfg', out);
    }
    // ٢٦ ديسمبر ٢٠٢٦ (صف النشر): مفتاحان كانوا في KNOWN من غير معالج حفظ — أي PUT كان بيرجع 200 «مفيش تغيير».
    if ('password_policy' in b) { if (u.role !== 'admin') throw forbid('سياسة طول كلمة المرور لمدير النظام فقط'); const src = (b.password_policy && typeof b.password_policy === 'object') ? b.password_policy : {}; const out = {}; for (const k of ['partner', 'staff']) { const n = Math.trunc(+src[k]); if (!(n >= 6 && n <= 128)) throw bad('سياسة كلمة المرور: ' + k + ' رقم من ٦ لـ١٢٨'); out[k] = n; } D.setSetting('password_policy', out); D.audit(u.username, 'password_policy', 'settings', 'password_policy', out); }
    if ('price_units' in b) { if (u.role !== 'admin') throw forbid('وحدات السعر لمدير النظام فقط'); const raw = Array.isArray(b.price_units) ? b.price_units : String(b.price_units || '').split(/[\s,،]+/); const list = [...new Set(raw.map((x) => String(x || '').trim()).filter(Boolean))].slice(0, 20); if (!list.length) throw bad('وحدات السعر: اكتب وحدة واحدة على الأقل'); if (list.some((x) => x.length > 40)) throw bad('وحدات السعر: اسم الوحدة أطول من ٤٠ حرف'); const ls = D.getSettings().lists || {}; D.setSetting('lists', Object.assign({}, ls, { price_units: list })); D.audit(u.username, 'settings_price_units', 'settings', 'price_units', { list }); }
    if ('owner_gate_enforce' in b) { if (!require('./paygateauth').canChange(u)) { try { D.audit(u.username, 'pay_gate_mode_denied', 'settings', 'owner_gate_enforce', { role: u.role, user_id: Number(u && u.id) || null }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4380' }); } throw forbid('مفتاح بوابة بيانات المالك لمحمد أو المصرّح له بس (pay_gate_mode_authorized)'); } const v = b.owner_gate_enforce === true || b.owner_gate_enforce === 1 || b.owner_gate_enforce === '1'; D.setSetting('owner_gate_enforce', v); D.audit(u.username, 'owner_gate_switch', 'settings', 'owner_gate_enforce', { on: v }); }
    if ('drvgate_drivers' in b) { if (u.role !== 'admin') throw forbid('قايمة سواقين البوابة لمدير النظام فقط'); const raw = Array.isArray(b.drvgate_drivers) ? b.drvgate_drivers : String(b.drvgate_drivers || '').split(/[\s,،]+/); const codes = [...new Set(raw.map(x => String(x || '').trim()).filter(Boolean))].slice(0, 500); for (const cd of codes) if (!D.db.prepare('SELECT 1 FROM drivers WHERE code=?').get(cd)) throw bad('كود سواق غير موجود: ' + cd); D.setSetting('drvgate_drivers', codes); D.audit(u.username, 'drvgate_drivers', 'settings', 'drvgate_drivers', { codes }); }   // فاضية = البوابة على الكل
    if ('leave_days_default' in b) { const v = numIn(b.leave_days_default); if (!(v >= 0 && v <= 60)) throw bad('رصيد الإجازات السنوية العام: من 0 إلى 60 يوم'); D.setSetting('leave_days_default', v); }
    if ('company_name' in b) D.setSetting('company_name', String(b.company_name).slice(0, 120));
    // 2026-12-27 (قرار محمد عبر Main): الرقم الضريبي مفتاح مستند/فلوس — المالك وحده + stepup.
    if ('company_tax_id' in b) {
      if (!require('./itperms').isOwner(u)) { try { D.audit(u.username, 'company_tax_id_denied', 'settings', 'company_tax_id', { role: String(u.role || '') }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4386' });} throw forbid('الرقم الضريبي للمالك وحده — الدور «' + String(u.role || '') + '» مش مسموح.'); }
      stepup(u, _spB);
      const raw = String(b.company_tax_id == null ? '' : b.company_tax_id).trim();
      if (raw && !/^\d{9}$/.test(raw.replace(/\s|-/g, ''))) throw bad('الرقم الضريبي يجب ٩ أرقام (أو فاضي للمسح).');
      const v = raw.replace(/\s|-/g, '');
      const before = String((D.getSettings() || {}).company_tax_id || '');
      if (before !== v) {
        D.setSetting('company_tax_id', v);
        try { D.audit(u.username, 'company_tax_id_change', 'settings', 'company_tax_id', { before: before, after: v }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4394' });}
        try {
          const VG = require('./vatgate');
          if (VG && VG.status().active && VG.trustedOn() === false) {
            const det = { before: before, after: v, effect: 'vatOn=false — الفواتير الجديدة بضريبة توقف لحد ما الرقم يرجع أو التفعيل يتعاد' };
            try { D.audit(u.username, 'vat_tax_number_changed', 'settings', 'vat_registered', det); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4399' });}
            try {
              D.db.prepare('INSERT INTO alerts(at,kind,entity,code,field,before,after,task_ref,reason,actor,executor,fields,summary,client_name,task_title) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
                .run(new Date().toISOString(), 'vat_tax_number_changed', 'settings', 'vat_registered', 'company_tax_id', String(before), String(v), null, 'الرقم الضريبي اتغيّر بعد تفعيل الضريبة — الفواتير الجديدة بضريبة وقفت', String(u.username || ''), null, JSON.stringify(det), 'الضريبة وقفت: الرقم الضريبي المسجل اتغيّر بعد التفعيل', null, null);
            } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4403' }); }
          }
        } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4405' });}
      }
    }
    for (const k of ['company_address', 'company_phone', 'company_cr', 'company_hours']) if (k in b) D.setSetting(k, String(b[k] || '').trim().slice(0, 200));
    { const nz = (x) => String(x || '').replace(/\r/g, '').split('\n').map(y => y.trim()).filter(Boolean).slice(0, 20).join('\n').slice(0, 4000); const cur = (k) => { try { const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(k); let v = r && r.v; try { v = JSON.parse(v); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4409' });} return v == null ? '' : String(v); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4409' }); return ''; } };
      if (['waybill_terms', 'agreement_terms'].some(k => k in b && nz(b[k]) !== nz(cur(k)))) {
        // بند 173 (١٨ ديسمبر ٢٠٢٦): تعديل الشروط صلاحية مستقلة (terms_edit) — مش أي موظف عنده حق الإعدادات.
        // ومع رحلة جارية: ممنوع تعديل صامت — لازم سبب مكتوب (terms_reason) وبيتسجل في التدقيق بعدد الرحلات الجارية.
        let _tc = null; try { _tc = require('./caps'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4413' }); _tc = null; }
        if (_tc && !_tc.can(u, 'terms_edit')) throw forbid('تعديل شروط النقل والبوليصة صلاحية مستقلة (terms_edit) — ليس من صلاحيات الإعدادات العامة.');
        let _act = 0; try { _act = +D.db.prepare("SELECT COUNT(*) c FROM operations WHERE status IN ('جاري التنفيذ','تم التحميل','في الطريق')" + D.noTest('operations')).get().c || 0; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4415' }); _act = 0; }
        if (_act > 0) {
          const _why = String(b.terms_reason || '').trim();
          if (_why.length < 5) throw bad(`هناك ${_act} رحلة جارية. تعديل الشروط يجب أن يكون مسجلًا بسبب مكتوب (terms_reason، ٥ أحرف على الأقل) — لا تعديل صامت والشروط تتغير على رحلات شغالة.`);
          D.audit(u.username, 'terms_edit_with_active_trips', 'settings', 'terms', { reason: _why.slice(0, 300), active_trips: _act, version_before: cur('terms_version') || null });
        }
        if (!require('./scope').termsEdit(u)) throw forbid('تعديل شروط النقل للمالك والتنفيذي فقط'); const _openN = (() => { try { return D.db.prepare("SELECT COUNT(*) c FROM operations WHERE status IN ('جاري التنفيذ','تم التحميل','في الطريق') AND COALESCE(is_archived,0)=0").get().c; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4421' }); return 0; } })(); const _pe = require('./termsperm').termsEditError(_openN); if (_pe) throw bad(_pe); const _ts = require('./termsstamp').nextTermsStamp(cur('terms_version')); D.setSetting('terms_version', _ts.terms_version); D.setSetting('terms_version_date', _ts.terms_version_date); D.setSetting('terms_date', require('./dzday').today()); D.setSetting('terms_version_date', require('./dzday').today()); } }   // p81: أي تعديل في شروط النقل يرفع رقم الإصدار ويحدّث التاريخ لوحده (بيظهر في سطر الشروط على البوليصة)
    for (const k of ['waybill_terms', 'agreement_terms']) if (k in b) D.setSetting(k, String(b[k] || '').replace(/\r/g, '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 20).join('\n').slice(0, 4000));
    if ('vehicle_required_docs' in b) {   // PH-06-F10: المستندات المطلوبة لكل نوع مركبة (يعدّلها الأدمن والتنفيذي)
      const src = b.vehicle_required_docs && typeof b.vehicle_required_docs === 'object' ? b.vehicle_required_docs : {}; const types = D.getSettings().lists.truck_types || M.DEFAULT_LISTS.truck_types || []; const out = {};
      for (const [t, ks] of Object.entries(src)) { if (t !== '*' && !types.includes(t)) throw bad('نوع مركبة غير معروف: ' + t); if (!Array.isArray(ks)) throw bad('قائمة المستندات غير صحيحة'); const ok = [...new Set(ks.map(String))]; for (const k of ok) if (!M.FIXED.attach_kinds.includes(k)) throw bad('نوع مستند غير معروف: ' + k); out[t] = ok; }
      if (!out['*']) out['*'] = ['ترخيص']; D.setSetting('vehicle_required_docs', out); }
    if ('brand_name' in b) { const bn = String(b.brand_name || '').trim().slice(0, 40); if (!bn) throw bad('اسم الموقع لا يكون فارغاً'); D.setSetting('brand_name', bn); }
    if ('emergency_whatsapp' in b) { const w = EX.waNumber(b.emergency_whatsapp); if (w === null) throw bad('رقم واتساب الطوارئ غير صحيح. اكتبه بالأرقام فقط، مثال: 01XXXXXXXXX'); D.setSetting('emergency_whatsapp', w); }
    if ('google_client_id' in b) { if (u.role !== 'admin') throw forbid('إعداد الدخول بجوجل لمدير النظام فقط'); const g = String(b.google_client_id || '').trim(); if (g && !/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(g)) throw bad('معرّف جوجل غير صحيح. يجب أن ينتهي بـ .apps.googleusercontent.com'); D.setSetting('google_client_id', g); }
    if ('require_2fa' in b) {   // UJ-SET-01: مفتاح مقفول بميزة مش مفعّلة كان بيرد ٢٠٠ من غير حفظ
      if (!EX.FEATURES.twofa) throw bad('الدخول بخطوتين (2FA) مش مفعّل في النسخة دي — الإعداد ده مش بيتحفظ.');
      if (u.role !== 'admin') throw forbid(); D.setSetting('require_2fa', !!b.require_2fa); }
    if (b.lists) { const cur = D.getSettings().lists; for (const k of Object.keys(M.DEFAULT_LISTS)) if (k !== 'weight_ranges' && k !== 'trip_types' && Array.isArray(b.lists[k])) { const v = [...new Set(b.lists[k].map(x => String(x).trim()).filter(Boolean))]; if (!v.length) throw bad('القائمة لا تكون فارغة'); if (k === 'currencies' && v[0] !== M.BASE_CUR) { const i = v.indexOf(M.BASE_CUR); if (i > 0) v.splice(i, 1); v.unshift(M.BASE_CUR); } cur[k] = v; }
      //       2026-12-14: أنواع النقل كائنات (اسم + أنواع فرعية) — تُحفظ كما هي بعد التحقق
      if (Array.isArray(b.lists.trip_types)) { const tt = [...new Set(b.lists.trip_types.map(x => String((x && x.label) || x || '').trim()).filter(Boolean))]; if (tt.length) cur.trip_types = tt; }   // 2026-12-14: نصوص وليست كائنات
      // 2026-12-14: شرائح الوزن كائنات (اسم + طن) وليست نصوصًا — تُحفظ كما هي بعد التحقق
      if (Array.isArray(b.lists.weight_ranges)) { const wr = b.lists.weight_ranges.map(x => ({ label: String((x && x.label) || '').trim(), tons: Number(x && x.tons) })).filter(x => x.label && isFinite(x.tons) && x.tons > 0).sort((x, y) => x.tons - y.tons); if (wr.length) cur.weight_ranges = wr; }
      D.setSetting('lists', cur); }
    // بند 465 (الفاتورة الإلكترونية ETA — وضع sandbox): المفتاح الرئيسي + مفتاحا الإرسال الحي للمالك وحده (قرار مالي/قانوني بحت).
    // eta_enabled مقفول افتراضيًا (false). الإرسال الحي مش بيحصل إلا لو: ETA_MODE=live + ETA_LIVE_SEND_CONFIRMED=true + ETA_DRY_RUN=false مع بعض —
    // وده دفاع على مستوى الكود (eta-invoice-service.js + invoices.js)، مش بس على مستوى الإعداد.
    for (const k of ['eta_enabled', 'ETA_DRY_RUN', 'ETA_LIVE_SEND_CONFIRMED']) {
      if (k in b) {
        if (!require('./itperms').isOwner(u)) { try { D.audit(u.username, 'eta_switch_denied', 'settings', k, { role: u.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4444' });} throw forbid('مفاتيح الفاتورة الإلكترونية (ETA) للمالك فقط: ' + k); }
        const v = b[k] === true || b[k] === 1 || b[k] === '1';
        D.setSetting(k, v);
        D.audit(u.username, 'eta_setting', 'settings', k, { value: v });
      }
    }
    if ('ETA_MODE' in b) {
      if (!require('./itperms').isOwner(u)) { try { D.audit(u.username, 'eta_switch_denied', 'settings', 'ETA_MODE', { role: u.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4451' });} throw forbid('وضع الفاتورة الإلكترونية (ETA) للمالك فقط'); }
      const mv = String(b.ETA_MODE || 'off').toLowerCase();
      if (!['off', 'sandbox', 'live'].includes(mv)) throw bad('وضع ETA يجب أن يكون off أو sandbox أو live');
      D.setSetting('ETA_MODE', mv);
      D.audit(u.username, 'eta_setting', 'settings', 'ETA_MODE', { value: mv });
    }
    if ('ETA_SELLER_TRN' in b) { if (u.role !== 'admin' && !require('./itperms').isOwner(u)) throw forbid('رقم التسجيل الضريبي لإرسال ETA للإدارة فقط'); const tx = String(b.ETA_SELLER_TRN || '').replace(/[-\s]/g, ''); if (tx && !/^\d{9}$/.test(tx)) throw bad('رقم تسجيل البائع لـ ETA: يجب أن يكون 9 أرقام'); D.setSetting('ETA_SELLER_TRN', tx); }
    if ('ETA_SELLER_NAME' in b) { if (u.role !== 'admin' && !require('./itperms').isOwner(u)) throw forbid('اسم البائع لإرسال ETA للإدارة فقط'); D.setSetting('ETA_SELLER_NAME', String(b.ETA_SELLER_NAME || '').trim().slice(0, 200)); }
    if ('ETA_SELLER_BRANCH_ID' in b) { if (u.role !== 'admin' && !require('./itperms').isOwner(u)) throw forbid('كود الفرع لإرسال ETA للإدارة فقط'); D.setSetting('ETA_SELLER_BRANCH_ID', String(b.ETA_SELLER_BRANCH_ID || '0').trim().slice(0, 20)); }
    if ('ETA_ACTIVITY_CODE' in b) { if (u.role !== 'admin' && !require('./itperms').isOwner(u)) throw forbid('كود النشاط لإرسال ETA للإدارة فقط'); const ac = String(b.ETA_ACTIVITY_CODE || '').replace(/\D/g, '').slice(0, 10); D.setSetting('ETA_ACTIVITY_CODE', ac); }
    if ('ETA_SELLER_ADDRESS' in b) {
      if (u.role !== 'admin' && !require('./itperms').isOwner(u)) throw forbid('عنوان البائع لإرسال ETA للإدارة فقط');
      const src = (b.ETA_SELLER_ADDRESS && typeof b.ETA_SELLER_ADDRESS === 'object') ? b.ETA_SELLER_ADDRESS : {};
      const addr = {};
      for (const k of ['governate', 'regionCity', 'street', 'buildingNumber']) if (src[k] != null) addr[k] = String(src[k]).trim().slice(0, 120);
      D.setSetting('ETA_SELLER_ADDRESS', addr);
    }
    { const _afterSnap = JSON.stringify(D.getSettings()); if (_afterSnap === _beforeSnap) {
      // DEF-096 (٣١ ديسمبر ٢٠٢٦): كان بيرجع ٢٠٠ كاذبة «لم يتغير أي إعداد» لمفاتيح في KNOWN مفيش لها معالج،
      // فالعميل بيفتكر إنه حفظ والقيمة زي ما هي. بقى بيرد ٤٠٠ صريحة بالمفاتيح اللي مفيش لها معالج.
      let _prev = {}; try { _prev = JSON.parse(_beforeSnap || '{}') || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4471' }); _prev = {}; }
      const _normV = (v) => (v === undefined || v === null ? '' : (typeof v === 'object' ? JSON.stringify(v) : String(v)));
      const _lost = Object.keys(b || {}).filter((k) => (typeof _knownKeys !== 'undefined' && _knownKeys.includes(k)) && _normV(b[k]) !== _normV(_prev[k]));
      if (_lost.length) return send(res, 400, { error: 'الإعداد ده مش بيتحفظ لسه: ' + _lost.join(', '), error_en: 'This setting has no save handler yet: ' + _lost.join(', '), code: 'SETTINGS_NOT_SAVED', keys: _lost }), true;
      return send(res, 200, { ok: true, changed: false, note: 'لم يتغير أي إعداد — لم يُحفظ شيء.' });
    } }
    D.audit(u.username, 'settings', 'settings', '', b); return send(res, 200, { ok: true, changed: true });
  }
  // ٢١ ديسمبر ٢٠٢٦: GET /api/ext/status — حالة الميزات التسع للمستخدم (قراءة بس، والكتابة من الإعدادات)
  if (p[0] === 'ext' && method === 'GET') { if (await require('./extgates').route({ res, p, method, u, send })) return; }
  if (p[0] === 'audit') { const q = url.searchParams; if (u.role !== 'admin' && u.role !== 'reviewer' && !(q.get('code') && EX.isMgr(u) && M.entities[q.get('entity')] && M.entities[q.get('entity')].read.includes(u.role))) throw forbid('سجل التدقيق لمدير النظام فقط'); if (u.role === 'admin' && !(q.get('code') && q.get('entity'))) ITG('actlog'); const _w = [], _a = [];   // 2026-12-13: فلاتر السجل — فترة + مستخدم + إجراء + كيان/كود
  if (q.get('code')) { _w.push('entity=?', 'code=?'); _a.push(q.get('entity'), q.get('code')); }
  if (q.get('entity') && !q.get('code')) { _w.push('entity=?'); _a.push(q.get('entity')); }
  if (q.get('user')) { _w.push('user=?'); _a.push(String(q.get('user'))); }
  if (q.get('action')) { _w.push('action=?'); _a.push(String(q.get('action'))); }
  if (q.get('from')) { _w.push('at >= ?'); _a.push(String(q.get('from'))); }
  if (q.get('to')) { _w.push('at <= ?'); _a.push(String(q.get('to')) + 'T23:59:59.999Z'); }
  // AUDIT-NO-WIDE-1229 (٣٠ ديسمبر ٢٠٢٦ — قرار محمد): المراجع مايسحبش السجل كله، والاستعلام مايتكوّنش بلا WHERE.
  //   admin: افتراضي آخر ٣٠ يوم. reviewer: لازم يحدد فلتر صفوف بنفسه.
  if (u.role === 'reviewer' && !_w.length) throw forbid('المراجع لازم يحدد فلتر صفوف (كيان/كود/مستخدم/إجراء/فترة) — مفيش سحب للسجل كله');
  if (!_w.length) { _w.push('at >= ?'); _a.push(new Date(Date.now() - 30 * 86400000).toISOString()); }
  const _lim = Math.min(500, Math.max(1, parseInt(q.get('limit') || '200', 10) || 200));
  const rows = D.db.prepare('SELECT * FROM audit' + (_w.length ? ' WHERE ' + _w.join(' AND ') : '') + ' ORDER BY id DESC LIMIT ' + _lim).all(..._a); return send(res, 200, rows); }
  if (p[0] === 'actlog' && method === 'GET') { if (u.role !== 'admin' && u.role !== 'reviewer') throw forbid('سجل النشاط لمدير النظام والمراجع المستقل فقط'); ITG('actlog'); return send(res, 200, require('./actlog').list(u, url.searchParams)); }   // سجل النشاط الموحد (قرار 50242112/50271174، تنفيذ p54h17)

  // ---- المرحلة 1: مرفقات / مهام / مصروفات / صفحة الطرف ----
  if (await EX.route({ req, res, url, p, method, u, send, readBody, HttpErr, bad, forbid, nf, visibleRow, canSeeFin, dropMeta })) return;
  if (await require('./moneyreview').route({ res, p, method, u, send, readBody, forbid, nf, bad })) return;   // 2026-12-18: قائمة مراجعة اعتمادات المحاسبين
  if (await require('./custodyflow').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // WP-13: إقرارات العهدة وتفويضها وحالة البوابة
  if (await require('./roadexp').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // 2026-12-20: كشف مصاريف النقلة والعربية + سقف النثريات
  if (await require('./expbearer').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // UJ-EXP-07 (بند ٧٩): مين يتحمل المصروف — افتراضي لكل نوع + تحويل بموافقة + سجل مين حوّل لمين وامتى
  if (await require('./podreport').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // UJ-RP-11 (بند ٢٢٤): تقرير إثبات التسليم — جاهزية + إصدار + كود تحقق + صفحة طباعة A4
  if (await CLM.route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf, canSeeFin })) return;
  // تفعيل أحداث المراحل لرحلة (أدمن)
  if (await require('./driver-stage-events').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;
  if (await require('./custodyack').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;
  if (await require('./depositexempt-route').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // إعفاء الديبوزيت اليدوي (محمد ٢٨ ديسمبر ٨:٠٧م)
  if (await require('./creditapproval-route').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // موافقة تأخير المستحقات (محمد ٢٨ ديسمبر — main ٧:٢١م و٩:٣٨م)
  if (await require('./collect').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;
  if (await require('./origdocs').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;
  if (await require('./shares').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;
  if (await require('./insurance').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // 2026-12-19: مطالبة التأمين كملف — رقم وشركة وقيمة وحالة ومهلة ومستندات   // 2026-12-19: الحصص في الفاتورة — عمولة ديزل ونصيب الوكيل ونصيب مزود الخدمة   // 2026-12-19: المستندات الأصلية — نوع الشحن ورقم الإرسالية والمسؤول عنها ورسومها   // 2026-12-19: حالات السداد والمطالبة (محسوبة أوتوماتيك) + مسؤول المطالبة + مهل التصعيد   // 2026-12-19 (قرار محمد): العهدة — إقرار مزدوج + تفويض + التحرك بعد اكتمال الإقرارين
  if (await require('./twoway').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // twoway-rating-v1: تقييم في الاتجاهين بعد كل رحلة (عميل ↔ سواق)
  if (await require('./rating').route({ res, url, p, method, u, send, forbid, nf })) return;        // تقييم القوة والالتزام
  if (await require('./analysis').route({ res, p, method, u, send, forbid })) return;                  // تحليل الأسعار والأرباح
  if (await QT.route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;
  if (await require('./workorder').route({ res, p, method, u, send, forbid, nf })) return;            // حساب أمر الشغل + تقرير الربحية للإدارة
  if (await PL.route({ req, res, url, p, method, u, send, forbid, nf })) return;
  if (await SQ.route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf,
    createOffer: (body) => { const { out, after } = prepare('offers', body, u, null); const c = D.insert('offers', out, u.username); try { require('./orgteam').stampRole(c, 'ops'); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'server.js:createOffer-stampRole' }); } catch (e2) {} } if (after) after(c);
      // TG-05 (2026-12-25): تنبيه غرفة التحكم على طلب جديد. الموديول كان موجود (ops/offeralert.js) ومحدش بيناديه،
      // فالطلب ممكن يقعد ساعات من غير ما حد في التشغيل يشوفه. تقريري: فشل التنبيه مايوقفش حفظ الطلب.
      try { Promise.resolve(require('./ops/offeralert').notifyNewOffer({ code: c, row: Object.assign({}, out, { code: c }) })).catch(() => { }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4523' }); }
      return c; } })) return;   // التحويل للعمليات: الطلب يمر على التحقق والاعتماد نفسه الخاص بالطلب العادي // عروض الأسعار للعملاء (المبيعات)
  if (await require('./site').route({ res, p, method, u, send, forbid })) return;   // استخدام الموقع العام (للإدارة)
  if (await require('./automation').route({ req, res, p, method, u, send, readBody, bad, forbid, nf })) return;   // الأتمتة: رسايل مجدولة وتلقائية (للإدارة)
  if (await require('./activity').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // نشاطات وتذكيرات الفرص والمهام
  if (await HR.route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // شؤون الموظفين: الراتب والمؤثرات والترحيل والحضور والإجازات
  if (await require('./journal').route({ res, url, p, method, u, send, forbid })) return;
  if (await require('./gl').route({ req, res, p, method, u, send, readBody, bad, forbid, nf })) return;
  if (await require('./bank').route({ req, res, p, method, u, send, readBody, bad, forbid, nf })) return;   // المطابقة البنكية
  if (await require('./payfields').route({ req, res, p, method, u, send, readBody, bad, forbid, nf })) return;   // وسيلة الدفع وشرط السداد   // دفتر الأستاذ: القيود اليدوية (إضافة فوق الدفتر المشتق)
  if (await require('./statements').route({ res, url, p, method, u, send, forbid })) return;   // القوائم المالية
  if (await require('./creditscore').route({ req, res, url, p, method, u, send, readBody, bad, forbid })) return;   // التقييم الائتماني (بند ٢٤)
  if (await require('./creditlimits').route({ req, res, url, p, method, u, send, readBody, bad, forbid })) return;   // قايمة حدود الائتمان — قراءة بس (CREDIT-GATE-IS-DOC-NOT-GATE)
  if (await require('./cashproj').route({ req, res, url, p, method, u, send, readBody, bad, forbid })) return;   // التوقعات النقدية (cash projection): ١٢ شهر — إيرادات/التزامات/صافي/رصيد تراكمي
  if (await require('./tax').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;
  if (await require('./exportkit').route({ req, res, url, p, method, u, send, bad, forbid })) return;   // UJ-CORE-03: تصدير موحّد Excel/CSV + الملف الشهري الشامل
  if (await require('./backup').route({ req, res, url, p, method, u, send, forbid })) return;
  if (await require('./rent').route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf, visibleRow })) return;
  if (await AS.route({ req, res, url, p, method, u, send, nf, bad, forbid, readBody, canSeeFin })) return;   // المساعد الداخلي: بحث / أسئلة جاهزة / دليل خطوات + إجراءات وتقرير وسجل ومصادر (assist2)
  if (await require('./docscore').route({ req, res, url, p, method, u, send, readBody, nf })) return;   // نسبة التوثيق: البوابات · النواقص · المشروع · الاعتماد قبل الاحتساب
  if (await require('./notiftypes').route({ req, res, url, p, method, u: getUser(req), send, forbid, nf })) return;   // أنواع الإشعارات: سجل واحد + عدّاد (UJ-NT-02)
  if (await require('./closedocs').route({ req, res, p, method, u: getUser(req), send, forbid, nf })) return;   // مراجعة مستندات الإقفال + أثر النزاع (UJ-CLOSE-04-2 · UJ-DISP-10-1)
  if (await require('./assist-voice').route({ req, res, url, p, method, u, send, nf, bad, forbid, readBody, canSeeFin })) return;   // المساعد الصوتي: كلام→نص + رد + صوت
  if (await TR.route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf })) return;   // التتبع المباشر على الخريطة

  // ---- supplier change requests (custom) ----
  if (p[0] === 'supplier_change_requests') {
    const def = M.entities.supplier_change_requests; if (!def.read.includes(u.role)) throw forbid();
    if (method === 'GET') { const _rows = K.computeAll().R.supplier_change_requests.filter(r => EX.canSeeRow('supplier_change_requests', r, u)).map(r => visibleRow('supplier_change_requests', r, u)); if (!_rows.length && typeof D.sampleRows === 'function') { const _s = D.sampleRows('supplier_change_requests'); if (_s && _s.length) return send(res, 200, _s.map((r) => Object.assign({}, r, { _sample: 1 })), { 'X-Sample': '1' }); } return send(res, 200, _rows); }
    if (method === 'POST' && !p[1]) {
      if (!def.create.includes(u.role)) throw forbid(); const b = await readBody(req); const c = K.computeAll(); const t = c.maps.trk.get(b.truck); if (!t) throw bad('الشاحنة غير موجودة');
      const ns = c.maps.par.get(b.new_supplier); if (!ns || ns.type !== 'مورد') throw bad('المورد الجديد غير صحيح'); if (!AP.isApproved(ns)) throw bad('المورد الجديد غير معتمد من الإدارة بعد'); if (ns.code === t.supplier) throw bad('هذا هو المورد الحالي بالفعل'); if (!String(b.reason || '').trim()) throw bad('اكتب سبب التغيير');
      if (c.R.supplier_change_requests.some(r => r.truck === t.code && r.status === 'قيد المراجعة')) throw bad('يوجد طلب قيد المراجعة لهذه الشاحنة بالفعل');
      const code = D.insert('supplier_change_requests', { truck: t.code, new_supplier: ns.code, reason: b.reason.trim(), status: 'قيد المراجعة', requested_by: u.name || u.username, old_supplier: t.supplier }, u.username); return send(res, 200, { code });
    }
    if (method === 'POST' && p[1] && ['approve', 'reject'].includes(p[2])) {
      if (!(['admin', 'executive'].includes(u.role) || (u.role === 'data' && u.lead))) throw forbid('الموافقة للإدارة ومدير الموردين والأسطول'); const c = K.computeAll(); const r = c.R.supplier_change_requests.find(x => x.code === p[1]); if (!r) throw nf(); if (r.status !== 'قيد المراجعة') throw bad('تم البتّ في الطلب بالفعل');
      const _bd = await readBody(req); const _dnote = String((_bd && _bd.note) || '').trim();   // UI-258: سبب القرار — عمود مستقل، reason ما بيتكتبش فوقه
      D.tx(() => { if (p[2] === 'approve') { const t = c.maps.trk.get(r.truck); const ns = c.maps.par.get(r.new_supplier); if (!ns || !AP.isApproved(ns)) throw bad('المورد الجديد غير معتمد من الإدارة'); const act = c.R.operations.filter(o => o.truck === r.truck && ['جاري التنفيذ', 'تم التحميل', 'في الطريق'].includes(o.status)); if (act.length) throw bad(`الشاحنة في عملية جارية (${act[0].code})، أنهِها أولاً`); D.update('trucks', r.truck, { supplier: r.new_supplier }, u.username); D.audit(u.username, 'supplier_change', 'trucks', r.truck, { from: t.supplier, to: r.new_supplier, request: r.code }); }
        D.update('supplier_change_requests', r.code, Object.assign({ status: p[2] === 'approve' ? 'موافق عليه' : 'مرفوض', decided_by: u.name || u.username, decided_at: K.todayISO() }, _dnote ? { decision_note: _dnote } : {}), u.username); });   // UI-258
      return send(res, 200, { ok: true });
    }
    throw nf();
  }

  // ---- CRM: تحويل عميل محتمل إلى عميل ----
  if (p[0] === 'leads' && p[1] && p[2] === 'convert' && method === 'POST') {
    if (!M.entities.leads.update.includes(u.role) || !M.entities.parties.create.includes(u.role)) throw forbid();
    const b = await readBody(req); if (!['عميل مباشر', 'عميل باطن'].includes(b.type)) throw bad('اختر نوع العميل (مباشر أو باطن)');
    const ex = D.getRow('leads', p[1]); if (!ex || !SC.seeRow('leads', ex, u)) throw nf(); if (ex.client) throw bad(`تم تحويله بالفعل إلى ${ex.client}`); if (ex.stage === 'مفقودة') throw bad('هذا العميل المحتمل مصنّف (مفقودة)، غيّر المرحلة أولاً');
    const code = leadToClient(ex, b.type, u);
    return send(res, 200, { code });
  }

  // ٣١ ديسمبر ٢٠٢٦ (قرار محمد 322XXXXXX «ايوا مايظهرش ميزه ليه»): الباب اللي كان بيخلي العميل
  //   يطلب تقسيط (installment_request ← installment-decision) اتشال. التقسيط بيتفتح من الشركة،
  //   وشروطه بتتكتب في إعدادات الطلب. أي طلب على المسار القديم بقى 404 زي أي مسار مش موجود.

  // OFFER-IS-TEST-NO-UI (بند الشيت ٢٩ ديسمبر ٢٠٢٦): تعليم الطلب كتيست من الواجهة — إدارة فقط وبسبب مكتوب.
  // العلامة كانت موجودة في الداتابيز والقراءات، بس مفيش مسار من الشاشة بيعلّمها.
  if (p[0] === 'offer-presentations' && method === 'GET') {   // OFFER-PRESENTED-LOG (١ يناير ٢٠٢٧): سجل كل سعر اتعرض على العميل — للإدارة والمالك
    if (!u) throw new HttpErr(401, 'سجّل الدخول', { code: 'AUTH_REQUIRED' });
    if (!(require('./itperms').isOwner(u) || ['admin', 'executive'].includes(u.role))) throw forbid('سجل العروض المعروضة للإدارة والمالك فقط');
    const _op = String((url && url.searchParams && url.searchParams.get('offer')) || '').trim().toUpperCase() || null;
    const _lim = Math.min(500, Math.max(1, +(url && url.searchParams && url.searchParams.get('limit')) || 100));
    const rows = require('./offerpresent').list(D, { offer: _op, limit: _lim });
    return send(res, 200, { ok: true, count: rows.length, rows });
  }
  if (p[0] === 'offers' && p[1] && p[2] === 'test-flag' && method === 'POST') {
    if (!['admin', 'executive'].includes(u.role)) throw forbid('تعليم الطلب كتيست للإدارة فقط');
    // withTest: الطلب المعلَّم تيست بيختفي من القراءات العادية — من غير التخطي ده مفيش طريقة نشيل العلامة
    const _wt = (fn) => (typeof D.withTest === 'function' ? D.withTest(fn) : fn());
    const of_ = _wt(() => D.getRow('offers', p[1])); if (!of_ || !SC.seeRow('offers', of_, u)) throw nf('العرض غير موجود');
    const b = await readBody(req); const on = (b.on === true || String(b.on) === '1' || String(b.on) === 'true');
    const why = String(b.why || '').trim();
    if (!why) throw bad('اكتب سبب تعليم الطلب كتيست (بيتسجل في سجل التدقيق)');
    _wt(() => D.db.prepare('UPDATE offers SET is_test=? WHERE code=?').run(on ? 1 : 0, String(of_.code)));
    D.audit(u.username, on ? 'offer_test_on' : 'offer_test_off', 'offers', String(of_.code), { why: why.slice(0, 200), was: D.isTestVal(of_.is_test) ? 1 : 0 });
    D.bump();
    return send(res, 200, { ok: true, code: of_.code, is_test: on ? 1 : 0 });
  }

  // ---- سجل التفاوض على سعر العرض ----
  if (p[0] === 'offers' && p[1] && p[2] === 'prices') {
    const def = M.entities.offers; if (!def.read.includes(u.role) || !canSeeFin(u)) throw forbid(); const of_ = D.getRow('offers', p[1]); if (!of_ || !SC.seeRow('offers', of_, u)) throw nf('العرض غير موجود');
    if (method === 'GET') return send(res, 200, D.db.prepare('SELECT id,price,side,channel,reason,final,by_name,at FROM offer_prices WHERE offer=? ORDER BY id').all(of_.code));
    if (method === 'POST') {   // رد العميل بسعر مقابل: يتسجل في السجل ولا يغيّر سعر العرض
      if (!def.update.includes(u.role)) throw forbid(); const b = await readBody(req); const price = coerce({ t: 'money', l: 'السعر' }, b.price); if (!(price > 0)) throw bad('اكتب السعر الذي طلبه العميل');
      const channel = b.channel ? String(b.channel) : null; if (channel && !M.FIXED.contact_types.includes(channel)) throw bad('وسيلة التواصل غير صحيحة');
      D.tx(() => { logPrice(of_.code, { price, side: 'رد العميل', channel, reason: String(b.reason || '').trim().slice(0, 300) }, u); D.audit(u.username, 'price_counter', 'offers', of_.code, { price, channel }); });
      return send(res, 200, { ok: true });
    }
    throw nf();
  }

  // ---- مراحل الرحلة (Timeline): أحداث الرحلة من سجل التدقيق، من غير مبالغ — لأي حد يقدر يشوف العمليات ----
  if (p[0] === 'operations' && p[1] === 'export' && method === 'GET') {   // 2026-12-09: تصدير النقلات CSV — المسار كان يرجع 404
    if (!M.entities.operations.read.includes(u.role)) throw forbid();
    const c = K.computeAll(); const allowed = new Set(c.R.operations.filter(o => EX.canSeeRow('operations', o, u)).map(o => o.code));
    const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
    const st = String(url.searchParams.get('status') || '').trim();
    const from = String(url.searchParams.get('from') || '').slice(0, 10), to = String(url.searchParams.get('to') || '').slice(0, 10);
    let rows = D.db.prepare("SELECT o.code,o.offer,o.start_date,o.status,o.driver,o.truck,o.tons,o.c_cur,o.c_rate,o.s_cur,o.s_rate,o.delivery_date,f.client,f.from_place,f.to_place,f.cargo FROM operations o LEFT JOIN offers f ON f.code=o.offer ORDER BY o.id DESC").all().filter(r => allowed.has(r.code));
    if (st) rows = rows.filter(r => String(r.status || '') === st);
    if (from) rows = rows.filter(r => String(r.start_date || '').slice(0, 10) >= from);
    if (to) rows = rows.filter(r => String(r.start_date || '').slice(0, 10) <= to);
    if (q) rows = rows.filter(r => [r.code, r.offer, r.client, r.driver, r.truck, r.from_place, r.to_place, r.cargo].some(v => String(v || '').toLowerCase().includes(q)));
    const cols = [['code', 'كود النقلة'], ['offer', 'الطلب'], ['start_date', 'تاريخ البدء'], ['client', 'العميل'], ['from_place', 'من'], ['to_place', 'إلى'], ['cargo', 'البضاعة'], ['tons', 'الوزن (طن)'], ['truck', 'الشاحنة'], ['driver', 'السائق'], ['status', 'الحالة'], ['c_cur', 'عملة العميل'], ['c_rate', 'سعر العميل'], ['s_cur', 'عملة المورد'], ['s_rate', 'سعر المورد'], ['delivery_date', 'تاريخ التسليم']];
    const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const csv = '\uFEFF' + [cols.map(x => cell(x[1])).join(',')].concat(rows.map(r => cols.map(x => cell(r[x[0]])).join(','))).join('\r\n');
    D.audit(u.username, 'export_csv', 'operations', '', { rows: rows.length, status: st || null, from: from || null, to: to || null, q: q || null });
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="operations-' + K.todayISO() + '.csv"', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    return res.end(csv), true;
  }
  if (p[0] === 'operations' && p[1] && p[2] === 'events' && method === 'GET') {
    if (!M.entities.operations.read.includes(u.role)) throw forbid(); const o = D.getRow('operations', p[1]); if (!o || !SC.seeRow('operations', o, u)) throw nf('العملية غير موجودة');
    const names = new Map(D.db.prepare('SELECT username, name FROM users').all().map(r => [r.username, r.name || r.username]));
    const like = '%"operation":"' + o.code.replace(/[%_"]/g, '') + '"%';
    const rows = D.db.prepare("SELECT at, user, action, entity, code, detail FROM audit WHERE (entity='operations' AND code=?) OR (entity IN ('custody','shortages','incidents') AND detail LIKE ?) ORDER BY id").all(o.code, like);
    const ST = { 'تم التحميل': 'load', 'في الطريق': 'road', 'تم التسليم': 'deliver', 'مقفلة مالياً': 'close', 'ملغاة': 'cancel', 'جاري التنفيذ': 'start' }; const out = [];
    for (const r of rows) { let d = {}; try { d = JSON.parse(r.detail || '{}') || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4635' });} const ev = (kind, text) => out.push({ at: r.at, by: names.get(r.user) || r.user, kind, text });
      if (r.entity === 'operations') {
        if (r.action === 'create') ev('open', 'فتح الرحلة');
        else if (r.action === 'update') { if (d.status) ev(ST[d.status] || 'status', 'الحالة: ' + d.status); if (d.truck || d.driver) ev('swap', d.truck && d.driver ? 'تغيير الشاحنة والسائق' : d.truck ? 'تغيير الشاحنة' : 'تغيير السائق'); if (d.trailer_code) ev('swap', 'تغيير المقطورة'); if (d.qty_review && d.tons != null) ev('doc', 'تسجيل الكمية الفعلية بعد التحميل: ' + d.tons); }
        else if (r.action === 'quantity_approve') ev('ok', 'اعتماد الكمية الفعلية' + (d.qty != null ? ': ' + d.qty + (d.unit ? ' ' + d.unit : '') : '')); else if (r.action === 'quantity_reject') ev('bad', 'رفض الكمية الفعلية');
        else if (r.action === 'approval_approve') ev('ok', 'موافقة الإدارة'); else if (r.action === 'approval_reject') ev('bad', 'رفض الإدارة');
        else if (/^client_tr/.test(r.action)) ev(/reject/.test(r.action) ? 'bad' : 'ok', /reject/.test(r.action) ? 'العميل رفض السيارة' : 'العميل وافق على السيارة');
        else if (r.action === 'attach') ev(d.kind === K.POD_KIND ? 'pod' : 'doc', (d.kind === K.POD_KIND ? 'رفع إثبات التسليم' : 'رفع مستند') + (d.kind && d.kind !== K.POD_KIND ? ': ' + d.kind : ''));
        else if (r.action === 'settle') ev('settle', 'اعتماد تسوية المورد'); else if (r.action === 'unsettle') ev('bad', 'إلغاء اعتماد التسوية');
        else if (r.action === 'track_link_create' || r.action === 'track_link_renew') ev('track', 'إنشاء رابط التتبع للسائق'); else if (r.action === 'track_link_stop') ev('track', 'إيقاف رابط التتبع');
      } else if (r.action === 'create') ev(r.entity === 'custody' ? 'custody' : r.entity === 'shortages' ? 'short' : 'incident', r.entity === 'custody' ? 'تسجيل عهدة' : r.entity === 'shortages' ? 'بلاغ عجز' : 'تسجيل نزاع / حادث');
      else if (/^shortage_(approve|reject|void)$/.test(r.action)) ev('short', { shortage_approve: 'اعتماد قرار العجز', shortage_reject: 'رفض بلاغ العجز', shortage_void: 'إلغاء قرار العجز' }[r.action]);
      else if (r.action === 'void' && r.entity === 'custody') ev('custody', 'إلغاء عهدة');
      else if (r.action === 'custody_approve') ev('custody', 'الحسابات اعتمدت العهدة'); else if (r.action === 'custody_reject') ev('custody', 'الحسابات رفضت العهدة'); }
    const SG = require('./stages');
    for (const r of SG.view(o.code)) out.push({ at: r.event_at, by: r.by_user || r.by_role || '', kind: 'stage', text: 'المرحلة: ' + r.name + (r.reason ? ' — ' + r.reason : '') + (r.approx ? ' (وقت تقريبي)' : ''), stage: r.stage, recorded_at: r.recorded_at, approx: !!r.approx });
    const tp = D.db.prepare('SELECT MIN(ts) a, MAX(ts) b, COUNT(*) n FROM track_points WHERE operation=?').get(o.code);
    if (tp && tp.n) { out.push({ at: new Date(tp.a).toISOString(), by: '', kind: 'track', text: 'أول موقع من السائق' }); if (tp.n > 1) out.push({ at: new Date(tp.b).toISOString(), by: '', kind: 'track', text: 'آخر موقع من السائق' }); }
    out.sort((a, b) => String(a.at).localeCompare(String(b.at))); return send(res, 200, out);
  }

  // ---- بروفايل عطلة خاص بعميل: بيحدد مبلغ العميل بس، ومش بيأثر على الشاحنة ولا على عملاء تانيين. null = يرجع لمعادلة النقلة ----
  //   POST /api/parties/<code>/det-profile   { profile: {...} | null }
  if (await require('./contactlog').route({ req, res, p, method, u, send, readBody, bad, forbid })) return;   // أزرار واتساب/اتصال للموظفين + تسجيل الضغطات (64621500)
  if (p[0] === 'parties' && p[1] && p[2] === 'det-profile' && method === 'POST') {
    if (!['admin', 'executive'].includes(u.role)) throw forbid('بروفايل العطلة للإدارة فقط'); const pty = D.db.prepare('SELECT code, det_profile_c FROM parties WHERE code=?').get(p[1]); if (!pty) throw nf('الطرف غير موجود');
    const b = await readBody(req); const pr = b.profile == null ? null : b.profile; if (pr) { const err = M.detProfileError(pr, lists().currencies); if (err) throw bad('بروفايل العطلة: ' + err); }
    const v = pr ? JSON.stringify(M.detProfileClean(pr)) : null; D.tx(() => { D.update('parties', pty.code, { det_profile_c: v }, u.username); D.audit(u.username, 'det_profile_client', 'parties', pty.code, { from: pty.det_profile_c ? JSON.parse(pty.det_profile_c) : null, to: v ? JSON.parse(v) : null }); });
    return send(res, 200, { ok: true, profile: v ? JSON.parse(v) : null });
  }

  // ---- العطلات: الأوبريشن يسجل أيام الانتظار في التحميل والتعتيق، ومدير التشغيل (أو الإدارة) يعتمد. بعد الاعتماد تدخل حساب العميل والمورد ----
  //   POST /api/operations/<code>/detention            { load_days, unload_days, note }  أو  { load_hours, unload_hours, note } (بالساعات، لازم det_kind على النقلة)
  //   POST /api/operations/<code>/detention/approve    |  /reject { note }
  // BOL-FEE-PER-ORDER-OVERRIDE (بند 2649، ٢٨ ديسمبر — فك تجميد على المسار ده بس بأمر main):
  //   تجاوز رسم البوليصة الورقية لكل نقلة فوق الإعداد العام. صفر/فاضي = الإعداد العام (مش مجانًا).
  //   داخلي: مبيظهرش في أي رد بيشوفه العميل. صلاحية المالك/المالية، وتدقيق بالقيمة القديمة والجديدة والسبب.
  if (p[0] === 'operations' && p[1] && p[2] === 'bol-fee' && method === 'POST') {
    const c = K.computeAll(); const o = c.maps.ops.get(p[1]);
    if (!o || !SC.see('operations', o, u, c) || !M.entities.operations.read.includes(u.role)) throw nf('العملية غير موجودة');
    let _boss = false; try { _boss = require('./scope').moneyBoss(u); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4675' }); _boss = false; }
    if (!(_boss || ['admin', 'executive', 'accountant', 'fin_mgr', 'fin_manager'].includes(u.role))) throw forbid('تعديل رسم البوليصة للمالك أو المالية');
    const b = await readBody(req);
    const raw = (b.fee == null || b.fee === '') ? null : Number(b.fee);
    if (raw != null && (!Number.isFinite(raw) || raw < 0 || raw > 100000)) throw bad('قيمة رسم البوليصة غير صحيحة');
    const why = String(b.reason || '').trim().slice(0, 300);
    if (raw != null && raw > 0 && why.length < 3) throw bad('اكتب سبب تجاوز رسم البوليصة');
    const before = (o.paper_bol_fee_override == null || o.paper_bol_fee_override === '') ? null : Number(o.paper_bol_fee_override);
    const after = (raw != null && raw > 0) ? raw : null;
    D.update('operations', o.code, { paper_bol_fee_override: after }, u.username);
    D.audit(u.username, 'bol_fee_override', 'operations', o.code, { before: before, after: after, reason: why || null });
    return send(res, 200, { ok: true, paper_bol_fee_override: after, fallback_to_settings: after == null });
  }
  // OUT-BOL-01 (٢٨ ديسمبر ٢٠٢٦): أرقام مستندات النقلة — رقم بوليصة العميل + اسم ورقم بوليصة المقاول.
  // أرقام مستندات مش فلوس: المسار بيقبل التلاتة دول بس (whitelist) ومفيش فيه أي مبلغ.
  if (p[0] === 'operations' && p[1] && p[2] === 'doc-refs' && (method === 'POST' || method === 'PATCH')) {
    const c = K.computeAll(); const o = c.maps.ops.get(p[1]);
    if (!o || !SC.see('operations', o, u, c) || !M.entities.operations.read.includes(u.role)) throw nf('العملية غير موجودة');
    const b = await readBody(req) || {};
    const clean = (v, n) => { const t = String(v == null ? '' : v).trim(); return t ? t.slice(0, n) : null; };
    const before = { client_bol_no: o.client_bol_no || null, contractor_name: o.contractor_name || null, contractor_bol_no: o.contractor_bol_no || null };
    const after = Object.assign({}, before);
    if ('client_bol_no' in b) after.client_bol_no = clean(b.client_bol_no, 60);
    if ('contractor_name' in b) after.contractor_name = clean(b.contractor_name, 120);
    if ('contractor_bol_no' in b) after.contractor_bol_no = clean(b.contractor_bol_no, 60);
    const changed = Object.keys(after).filter((k) => String(before[k] || '') !== String(after[k] || ''));
    if (!changed.length) throw bad('مفيش أي حقل مستندات اتغيّر');
    D.update('operations', o.code, after, u.username);
    D.audit(u.username, 'operation_doc_refs', 'operations', o.code, { before: before, after: after, changed: changed });
    return send(res, 200, { ok: true, doc_refs: after, changed: changed });
  }
  if (p[0] === 'operations' && p[1] && p[2] === 'detention' && method === 'POST') {
    const c = K.computeAll(); const o = c.maps.ops.get(p[1]); if (!o || !SC.see('operations', o, u, c) || !M.entities.operations.read.includes(u.role)) throw nf('العملية غير موجودة'); const b = await readBody(req); const who = u.name || u.username; const boss = SC.canApprove(u, 'operations', o);
    if (!AP.isApproved(o)) throw bad(`النقلة ${o.code} ما زالت تنتظر موافقة الإدارة`); if (o.status === 'ملغاة') throw bad(`النقلة ${o.code} ملغاة`); if (o.status === 'مقفلة مالياً') throw bad(`النقلة ${o.code} مقفلة مالياً. الحسابات تفتحها أولاً لو هناك تصحيح.`);
    if (o._settled) throw bad(`النقلة ${o.code} معتمدة للصرف وحساب المورد عليها اتقفل. الإدارة تلغي اعتماد التسوية أولاً.`);
    // تثبيت مبلغ العطلة بالساعات وأسعارها على النقلة وقت الاعتماد
    // بيرجّع الحسبة. ناقص = missing فيه أسباب، والمبلغ ما يتثبتش
    const detCalc = (x, lh, uh) => K.detHoursCalc(Object.assign({}, x, { det_load_hours: lh, det_unload_hours: uh }), { S: D.getSettings(), par: c.maps.par, trk: c.maps.trk });
    // تثبيت المبلغين وعملتهم والبروفايلات المستخدمة على النقلة وقت اعتماد التشغيل، والعطلة تروح للعميل يوافق
    const detSnap = (r) => ({ det_hours_amt: r.amount, det_hours_c_amt: r.c_amount, det_hours_nights: r.nights, det_hours_s_cur: r.s_cur, det_hours_c_cur: r.c_cur, det_hours_cfg: JSON.stringify({ kind: r.kind, kind_src: r.kindSrc, c_src: r.c_src, markup: r.markup, sites: r.sites }), det_client: M.DETC_WAIT, det_client_by: null, det_client_at: null, det_client_note: null });
    const tellClient = (r) => NT.safe(() => NT.notify(NT.party(o.client), { type: 'trip', title: 'عطلة محتاجة موافقتك', title_en: 'Dwell awaiting your approval', body: `عطلة استرشادية على الرحلة ${o.code}: ${r.c_amount} ${r.c_cur}. راجعها ووافق أو ارفض.`, body_en: `Indicative dwell on trip ${o.code}: ${r.c_amount} ${r.c_cur}. Review it and approve or reject.`, url: '/client/#/shipment/' + o.code, tag: 'det-' + o.code + '-need' }));
    const hrsTxt = (lh, uh) => `عطلة بالساعات (التحميل ${+lh || 0} ساعة، التعتيق ${+uh || 0} ساعة)`;
    const tellParties = (dc, dsp) => { const body = (days) => `اتسجّل ${typeof days === 'string' ? days : days + ' يوم عطلة'} على الرحلة ${o.code} (${o.from_place || ''} ← ${o.to_place || ''}).`; if (typeof dc === 'string' || dc > 0) NT.safe(() => NT.notify(NT.party(o.client), { title: 'عطلة على رحلتك', body: body(dc), url: '/client/#/shipment/' + o.code, tag: 'det-' + o.code + '-trip' , type: 'trip' })); if (typeof dsp === 'string' || dsp > 0) NT.safe(() => NT.notify(NT.party(o.supplier), { title: 'عطلة على رحلتك', body: body(dsp), url: '/supplier/#/shipment/' + o.code, tag: 'det-' + o.code , type: 'trip'})); if (typeof dsp === 'string' || dsp > 0) NT.safe(() => NT.notify(NT.party(o.supplier), { title: 'عطلة على رحلتك', body: body(dsp), url: '/supplier/#/shipment/' + o.code, tag: 'det-' + o.code , type: 'trip'})); };
    if (!p[3]) {
      if (!['admin', 'executive', 'operations'].includes(u.role)) throw forbid('تسجيل العطلات للتشغيل والإدارة');
      if ((o._det_on || (K.detHoursRec(o) && o.det_review === M.DET_OK)) && !boss) throw forbid('العطلة معتمدة. مدير التشغيل هو من يعدّلها أو يلغيها.');
      const day = (v, l) => { const s = String(v ?? '').trim(); if (s === '') return 0; const n = Number(s); if (!Number.isFinite(n) || n < 0 || n > 60 || Math.round(n * 2) !== n * 2) throw bad(`${l}: اكتب عدد الأيام (صفر إلى 60، ويُقبل نصف يوم)`); return n; };
      const hour = (v, l) => { const s = String(v ?? '').trim(); if (s === '') return 0; const n = Number(s); if (!Number.isFinite(n) || n < 0 || n > 720 || Math.round(n * 4) !== n * 4) throw bad(`${l}: اكتب عدد الساعات (صفر إلى 720، ويُقبل ربع ساعة)`); return n; };
      const byHours = ['load_hours', 'unload_hours'].some(k => String(b[k] ?? '').trim() !== '');
      if (byHours && ['load_days', 'unload_days'].some(k => String(b[k] ?? '').trim() !== '')) throw bad('سجّل العطلة بالساعات أو بالأيام، وليس الاثنين معًا');
      const lh = byHours ? hour(b.load_hours, 'ساعات الانتظار في التحميل') : 0, uh = byHours ? hour(b.unload_hours, 'ساعات الانتظار في التعتيق') : 0;
      const ld = byHours ? 0 : day(b.load_days, 'أيام الانتظار في التحميل'), ud = byHours ? 0 : day(b.unload_days, 'أيام الانتظار في التعتيق'); const note = String(b.note || '').trim().slice(0, 300); const none = ld === 0 && ud === 0 && lh === 0 && uh === 0;
      if (none && !o.det_status) throw bad('اكتب أيام أو ساعات الانتظار في التحميل أو التعتيق');
      const hadH = K.N(o.det_load_hours) > 0 || K.N(o.det_unload_hours) > 0, hadD = K.N(o.det_load_days) > 0 || K.N(o.det_unload_days) > 0;
      if (!none && ((byHours && hadD) || (!byHours && hadH)) && b.replace !== true) throw bad(`العطلة على النقلة ${o.code} متسجلة ${hadH ? 'بالساعات' : 'بالأيام'}. التسجيل ${byHours ? 'بالساعات' : 'بالأيام'} هيمسحها، فأكّد الاستبدال الأول.`);
      const dd = K.detDays(o, ld, ud), ds = K.detDays(o, ld, ud, 's');
      const hc = !none && byHours ? detCalc(o, lh, uh) : null, ready = !!hc && !hc.missing.length;   // ناقص = يُسجل وينتظر (إعلام بدل منع)، والاعتماد ينتظر حتى يكتمل
      const snap = hc && boss && ready ? detSnap(hc) : { det_hours_amt: null, det_hours_c_amt: null, det_hours_nights: null, det_hours_cfg: null, det_hours_s_cur: null, det_hours_c_cur: null, det_client: null, det_client_by: null, det_client_at: null, det_client_note: null }; const ok1 = boss && (!byHours || ready);
      const patch = none ? Object.assign({ det_load_days: null, det_unload_days: null, det_load_hours: null, det_unload_hours: null, det_note: null, det_review: null, det_by: null, det_at: null, det_review_by: null, det_review_at: null, det_review_note: null }, { det_hours_amt: null, det_hours_c_amt: null, det_hours_nights: null, det_hours_cfg: null, det_hours_s_cur: null, det_hours_c_cur: null, det_client: null, det_client_by: null, det_client_at: null, det_client_note: null })
        : { ...snap, det_load_days: byHours ? null : ld, det_unload_days: byHours ? null : ud, det_load_hours: byHours ? lh : null, det_unload_hours: byHours ? uh : null, det_note: note || null, det_by: who, det_at: D.now(), det_review: ok1 ? M.DET_OK : M.DET_WAIT, det_review_by: ok1 ? who : null, det_review_at: ok1 ? K.todayISO() : null, det_review_note: null };
      D.tx(() => { D.update('operations', o.code, patch, u.username); D.audit(u.username, none ? 'detention_clear' : 'detention', 'operations', o.code, none ? null : Object.assign(byHours ? { load_hours: lh, unload_hours: uh, kind: hc && hc.kind, kind_src: hc && hc.kindSrc, status: patch.det_review, amount: snap.det_hours_amt ?? undefined, client_amount: snap.det_hours_c_amt ?? undefined, currency: snap.det_hours_s_cur ?? undefined, missing: hc && hc.missing.length ? hc.missing : undefined } : { load_days: ld, unload_days: ud, days: dd.total, days_supplier: ds.total, status: patch.det_review }, (byHours && hadD) || (!byHours && hadH) ? { replaced: hadH ? { load_hours: o.det_load_hours, unload_hours: o.det_unload_hours } : { load_days: o.det_load_days, unload_days: o.det_unload_days } } : {})); });
      if (!none && !ok1) NT.safe(() => NT.notify(NT.staff(['operations', 'admin', 'executive']), { title: 'عطلة بانتظار الاعتماد', title_en: 'Dwell awaiting approval', body: `${who} سجّل ${byHours ? hrsTxt(lh, uh) : dd.total + ' يوم عطلة محتسب'} على النقلة ${o.code}.${hc && hc.missing.length ? ' ناقص: ' + hc.missing.join('، ') + '.' : ''} اعتمدها أو ارفضها.`, body_en: `${who} recorded dwell on trip ${o.code}. Approve it or reject it.`, url: '/staff/#/operations/' + o.code, tag: 'det-' + o.code + '-wait' , type: 'trip'}));
      if (!none && ok1) { if (byHours) tellClient(hc); else tellParties(dd.total, ds.total); }
      return send(res, 200, byHours && !none ? { ok: true, status: patch.det_review, client: patch.det_client || null, hours: { load: lh, unload: uh }, missing: hc.missing }  : { ok: true, status: patch.det_review, days: none ? 0 : dd.total });
    }
    if (['approve', 'reject'].includes(p[3])) {
      if (!boss) throw forbid('اعتماد العطلات لمدير التشغيل والإدارة'); if (!o._det_wait) throw bad('لا توجد عطلة بانتظار الاعتماد على هذه النقلة');
      const note = String(b.note || '').trim().slice(0, 300); if (p[3] === 'reject' && !note) throw bad('اكتب سبب الرفض');
      const isH = K.detHoursRec(o), hc = isH && p[3] === 'approve' ? detCalc(o, o.det_load_hours, o.det_unload_hours) : null; if (hc && hc.missing.length) throw bad('العطلة ناقصة ولا يمكن اعتمادها: ' + hc.missing.join('، '));
      const snap = hc ? detSnap(hc) : { det_hours_amt: null, det_hours_c_amt: null, det_hours_nights: null, det_hours_cfg: null, det_hours_s_cur: null, det_hours_c_cur: null, det_client: null, det_client_by: null, det_client_at: null, det_client_note: null };
      D.tx(() => { D.update('operations', o.code, Object.assign({ det_review: p[3] === 'approve' ? M.DET_OK : M.DET_NO, det_review_by: who, det_review_at: K.todayISO(), det_review_note: p[3] === 'reject' ? note : null }, snap), u.username); D.audit(u.username, 'detention_' + p[3], 'operations', o.code, isH ? { load_hours: o.det_load_hours, unload_hours: o.det_unload_hours, kind: hc ? hc.kind : undefined, kind_src: hc ? hc.kindSrc : undefined, amount: snap.det_hours_amt ?? undefined, client_amount: snap.det_hours_c_amt ?? undefined, currency: snap.det_hours_s_cur ?? undefined, note: note || undefined } : { days: o.det_days, note: note || undefined }); });
      const row = D.db.prepare('SELECT id FROM users WHERE active=1 AND (name=? OR username=?)').get(o.det_by || '', o.det_by || ''); if (row && row.id !== u.id) NT.safe(() => NT.notify([row.id], { title: p[3] === 'approve' ? 'العطلة اتعتمدت' : 'العطلة اترفضت', title_en: p[3] === 'approve' ? 'Dwell approved' : 'Dwell rejected', body_en: p[3] === 'approve' ? ('Dwell on trip ' + o.code + ' was approved.') : ('Dwell on trip ' + o.code + ' was rejected: ' + note), body: p[3] === 'approve' ? `عطلة النقلة ${o.code} (${K.detHoursRec(o) ? hrsTxt(o.det_load_hours, o.det_unload_hours) : o.det_days + ' يوم'}) ${K.detHoursRec(o) ? 'اتعتمدت وراحت للعميل يوافق عليها.' : 'اتعتمدت ودخلت الحساب.'}` : `عطلة النقلة ${o.code}: ${note}`, url: '/staff/#/operations/' + o.code, tag: 'det-' + o.code + '-info' , type: 'trip'}));
      if (p[3] === 'approve') { if (hc) tellClient(hc); else tellParties(o.det_days, o.det_days_s); }
      return send(res, 200, { ok: true });
    }
    throw nf();
  }

  // ---- الكمية الفعلية بعد التحميل: التسجيل من خانة (الوزن / العدد الفعلي) على النقلة، والاعتماد أو الرفض هنا ----
  //   POST /api/operations/<code>/quantity/approve  |  /reject { note }
  if (p[0] === 'operations' && p[1] && p[2] === 'quantity' && ['approve', 'reject'].includes(p[3]) && method === 'POST') {
    const c = K.computeAll(); const o = c.maps.ops.get(p[1]); if (!o || !SC.see('operations', o, u, c) || !M.entities.operations.read.includes(u.role)) throw nf('العملية غير موجودة'); const b = await readBody(req); const who = u.name || u.username; const ok = p[3] === 'approve';
    if (!qtyBoss(u, o)) throw forbid('اعتماد الكمية الفعلية لمدير التشغيل أو مدير الحسابات أو الإدارة'); if (!o._qty_wait) throw bad('لا توجد كمية بانتظار الاعتماد على هذه النقلة');
    if (o._settled) throw bad(`النقلة ${o.code} معتمدة للصرف وحساب المورد عليها اتقفل. الإدارة تلغي اعتماد التسوية أولاً.`);
    const note = String(b.note || '').trim().slice(0, 300); if (!ok && !note) throw bad('اكتب سبب الرفض'); const unit = K.calcUnit(o);
    D.tx(() => { D.update('operations', o.code, { qty_review: ok ? M.QTY_OK : M.QTY_NO, qty_review_by: who, qty_review_at: K.todayISO(), qty_review_note: ok ? null : note }, u.username); D.audit(u.username, 'quantity_' + p[3], 'operations', o.code, { qty: o.tons, unit, plan: o.qty_plan ?? undefined, note: note || undefined }); try { if (EXT_MEV) EXT_MEV.record({ op: o.code, kind: 'qty_review', amount: o.tons, actor: u.username, ref: 'quantity', note: (ok ? 'اعتماد' : 'رفض') + ' الكمية الفعلية' + (note ? ': ' + note : '') }); } catch (e1) { require('./procsafe').note('swallowed_read', e1, { where: 'server.js:4760' });} });
    const row = D.db.prepare('SELECT id FROM users WHERE active=1 AND (name=? OR username=?)').get(o.qty_by || '', o.qty_by || ''); if (row && row.id !== u.id) NT.safe(() => NT.notify([row.id], { title: ok ? 'الكمية الفعلية اتعتمدت' : 'الكمية الفعلية اترفضت', body: ok ? `كمية النقلة ${o.code} (${o.tons} ${unit}) اتعتمدت ودخلت الحساب.` : `كمية النقلة ${o.code}: ${note}`, url: '/staff/#/operations/' + o.code, tag: 'qty-' + o.code + '-ops' , type: 'trip'}));
    if (ok) { const body = `الكمية الفعلية بعد التحميل على الرحلة ${o.code} (${o.from_place || ''} ← ${o.to_place || ''}): ${o.tons} ${unit}.`; NT.safe(() => NT.notify(NT.party(o.client), { title: 'الكمية الفعلية لرحلتك', body, url: '/client/#/shipment/' + o.code, tag: 'qty-' + o.code + '-client' , type: 'trip' })); NT.safe(() => NT.notify(NT.party(o.supplier), { title: 'الكمية الفعلية لرحلتك', body, url: '/supplier/#/shipment/' + o.code, tag: 'qty-' + o.code , type: 'trip'})); NT.safe(() => NT.notify(NT.party(o.supplier), { title: 'الكمية الفعلية لرحلتك', body, url: '/supplier/#/shipment/' + o.code, tag: 'qty-' + o.code , type: 'trip'})); }
    return send(res, 200, { ok: true });
  }

  // ---- تسوية المورد: اعتماد النقلة للصرف (الحسابات)، وإلغاء الاعتماد (الإدارة) ----
  // 2026-12-07 (قرار محمد): حسابات مالك السيارة المعتمدة لإدارة الحسابات — أي تغيير يتسجل بمين وامتى
  if (p[0] === 'owner-accounts') {
    // UI-114 (قرار محمد ٢٥ ديسمبر): الحساب بيتعتمد بموافقتين من شخصين مختلفين — العمود approved_by2 nullable وبيتضاف بـmigration.
    const ensure = () => { D.db.prepare("CREATE TABLE IF NOT EXISTS owner_pay_accounts(id INTEGER PRIMARY KEY AUTOINCREMENT, owner_code TEXT, label TEXT, bank TEXT, account_no TEXT, iban TEXT, active INTEGER DEFAULT 1, approved_by TEXT, approved_at TEXT, approved_by2 TEXT, created_by TEXT, created_at TEXT, changed_by TEXT, changed_at TEXT)").run(); D.db.prepare("CREATE TABLE IF NOT EXISTS owner_pay_accounts_log(id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER, owner_code TEXT, action TEXT, by_user TEXT, at TEXT, detail TEXT)").run(); };
    ensure();
    const S4 = D.getSettings(); const approvers = String(S4.owner_acct_approver_roles || 'admin,executive').split(',').map(x => x.trim()).filter(Boolean);
    // 2026-12-19 (مراجعة أمنية — بند ١٩ + قرار Main): قراءة حسابات بنك الملاك للمالية والإدارة العليا بس،
    //   وأي إضافة أو إلغاء لحساب صرف = المالك أو مدير النظام بس (التنفيذي يقرأ ولا يضيف).
    const _ownerAcct = (() => { try { return require('./backupx').ownerNames().includes(String(u.username || '').toLowerCase()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4775' }); return false; } })();
    const _acctRead = ['admin', 'executive', 'accountant', 'acc_mgr', 'fin_mgr'].includes(String(u.role || '')) || _ownerAcct;
    const _acctWrite = String(u.role || '') === 'admin' || _ownerAcct;
    if (!_acctRead) { try { D.audit(u.username, 'owner_accounts_denied', 'owner_pay_accounts', null, { ip: clientIp(req), method: method }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4778' });} throw forbid('حسابات مالك السيارة للمالية والإدارة العليا بس'); }
    if (method === 'GET') {
      const oc = String((p[1] || '') + '').trim();
      const rows = oc ? D.db.prepare('SELECT * FROM owner_pay_accounts WHERE owner_code=? ORDER BY active DESC, id DESC').all(oc) : D.db.prepare('SELECT * FROM owner_pay_accounts ORDER BY id DESC LIMIT 500').all();
      return send(res, 200, { accounts: rows }), true;
    }
    if (method === 'POST' && !p[1]) {
      if (!_acctWrite) { try { D.audit(u.username, 'owner_account_add_denied', 'owner_pay_accounts', null, { ip: clientIp(req), role: u.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4785' });} throw forbid('إضافة حساب صرف معتمد: المالك أو مدير النظام بس'); }
      const b = await readBody(req); const owner = String(b.owner_code || '').trim(); const acct = String(b.account_no || '').replace(/\s+/g, '');
      if (!owner) throw bad('كود مالك السيارة مطلوب'); if (!acct && !String(b.iban || '').trim()) throw bad('رقم الحساب أو الآيبان مطلوب');
      const now2 = D.now(); let id = null;
      D.tx(() => { const r = D.db.prepare("INSERT INTO owner_pay_accounts(owner_code,label,bank,account_no,iban,active,approved_by,approved_at,created_by,created_at,changed_by,changed_at) VALUES(?,?,?,?,?,0,?,?,?,?,?,?)").run(owner, String(b.label || '').slice(0, 80), String(b.bank || '').slice(0, 80), acct.slice(0, 40), String(b.iban || '').slice(0, 40), u.username, now2, u.username, now2, u.username, now2); id = r.lastInsertRowid; D.db.prepare("INSERT INTO owner_pay_accounts_log(account_id,owner_code,action,by_user,at,detail) VALUES(?,?,?,?,?,?)").run(id, owner, 'approved_first', u.username, now2, JSON.stringify({ label: b.label || null, bank: b.bank || null, waiting: 'الموافقة التانية من شخص تاني' })); D.audit(u.username, 'owner_account_approved_first', 'owner_pay_accounts', String(id), { owner }); });
      return send(res, 200, { ok: true, id, needs_second_approval: true }), true;
    }
    // UI-114: الموافقة التانية — من شخص غير اللي سجّل الحساب، وبعدها بس بيتفعّل.
    if (method === 'POST' && p[1] && p[2] === 'approve2') {
      const row = D.db.prepare('SELECT * FROM owner_pay_accounts WHERE id=?').get(+p[1]); if (!row) throw nf('الحساب غير موجود');
      const OA = require('./ownacct');
      // UI-114 + أمر-٢٧٧: الموافقة التانية للمالك من غير منحة، أو لحد عنده منحة صريحة بالاسم على owneracct:approve2.
      //   واللي سجّل الحساب يترفض دايمًا (حتى لو المالك) — الشرط ده جوه canSecondApprove وقبل شرط المالك.
      const CAPS = require('./caps');
      // OWNER-SELF-APPROVE (قرار محمد ١ يناير ٢٠٢٧): المالك يقدر يوافق على حسابه بسبب مكتوب يتسجل.
      const _b2 = await readBody(req).catch(() => ({})); const _why2 = String((_b2 && _b2.reason) || '').trim().slice(0, 300);
      const chk = OA.canSecondApprove(row, u, CAPS.isOwner, (uu) => CAPS.can(uu, OA.CAP), _why2); if (!chk.ok) { const _e = forbid(chk.why); if (chk.need_reason) _e.code = 'need_reason'; throw _e; }
      const cols = D.db.prepare('PRAGMA table_info(owner_pay_accounts)').all().map((c) => c.name);
      if (!cols.includes('approved_by2')) throw bad('عمود الموافقة التانية لسه ماتضافش على قاعدة البيانات — طبّق migration الحساب (ALTER TABLE owner_pay_accounts ADD COLUMN approved_by2 TEXT) الأول.');
      const now4 = D.now();
      D.tx(() => { D.db.prepare('UPDATE owner_pay_accounts SET approved_by2=?, active=1, changed_by=?, changed_at=? WHERE id=?').run(u.username, u.username, now4, row.id); D.db.prepare("INSERT INTO owner_pay_accounts_log(account_id,owner_code,action,by_user,at,detail) VALUES(?,?,?,?,?,?)").run(row.id, row.owner_code, 'approved_second', u.username, now4, JSON.stringify({ first: row.approved_by || null, via: chk.via, reason: chk.reason || null })); D.audit(u.username, chk.via === 'owner_self' ? 'owner_account_self_approved' : 'owner_account_approved_second', 'owner_pay_accounts', String(row.id), { owner: row.owner_code, first: row.approved_by || null, via: chk.via, reason: chk.reason || null }); });
      return send(res, 200, { ok: true, active: true }), true;
    }
    if (method === 'POST' && p[1] && p[2] === 'deactivate') {
      if (!_acctWrite) { try { D.audit(u.username, 'owner_account_deactivate_denied', 'owner_pay_accounts', String(p[1]), { ip: clientIp(req), role: u.role }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:4807' });} throw forbid('إلغاء حساب صرف معتمد: المالك أو مدير النظام بس'); }
      const row = D.db.prepare('SELECT * FROM owner_pay_accounts WHERE id=?').get(+p[1]); if (!row) throw nf('الحساب غير موجود');
      const b = await readBody(req); const why = String(b.reason || '').trim().slice(0, 300); const now3 = D.now();
      D.tx(() => { D.db.prepare('UPDATE owner_pay_accounts SET active=0, changed_by=?, changed_at=? WHERE id=?').run(u.username, now3, row.id); D.db.prepare("INSERT INTO owner_pay_accounts_log(account_id,owner_code,action,by_user,at,detail) VALUES(?,?,?,?,?,?)").run(row.id, row.owner_code, 'deactivated', u.username, now3, why || null); D.audit(u.username, 'owner_account_deactivated', 'owner_pay_accounts', String(row.id), { owner: row.owner_code, reason: why }); });
      return send(res, 200, { ok: true }), true;
    }
  }
  if (await POD.serve(p, method, u, req, res, { send, forbid, bad, nf, readBody, M, K })) return true;
  if (p[0] === 'operations' && p[1] && ['settle', 'unsettle'].includes(p[2]) && method === 'POST') {
    const o = K.computeAll().maps.ops.get(p[1]); if (!o) throw nf('العملية غير موجودة'); const b = await readBody(req); stepup(u, b);   // PH-14-F05: اعتماد الصرف
    if (p[2] === 'settle') {
      if (!SC.acctApprove(u)) throw forbid('اعتماد التسوية للمحاسب ومدير الحسابات ومدير النظام فقط');
      {   // P04 · LINKING-SELF-APPROVE (٣١ ديسمبر ٢٠٢٦): فصل المهام على الفلوس —
        //   canApprovePayment كانت مكتوبة ونداءاتها صفر، فسواق بدور «محاسب» كان بيقفل حسابه بإيده.
        //   الدور ملك البوابة اللي فوق؛ اللي هنا بيمنع اعتماد اللي سايق النقلة لصرفه هو نفسه.
        const _AP = require('./linking').canApprovePayment(o, u, { authority: 'role' });
        if (!_AP.ok) { const _e = forbid(_AP.why); _e.code = _AP.code || 'approve_denied'; throw _e; }
      }
      // DOCSCORE-ORDER (أمر main ٢ يناير ٢٠٢٧): «مين له حق يعمل ده» قبل «هل بياناته مكتملة».
      //   بوابة التوثيق كانت بتشتغل قبل فحص الصلاحية، فسواق توثيقه ناقص كان بياخد ٤٠٠ «وثّق نفسك»
      //   بدل ٤٠٣ «مش من حقك تعتمد صرفك» — الرسالة الغلط بتبلّغ عن العيب الغلط.
      { const _o = D.getRow('operations', p[1]); if (_o) docGateOp(null, _o); }
      if (o._periodic) throw bad('هذه النقلة إيجار بفاتورة شهرية: مستحق المورد يدخل رصيده مع اعتماد كل فاتورة إيجار، ولا توجد تسوية واحدة للنقلة.');
      if (o._settled) throw bad('النقلة معتمدة للصرف بالفعل'); if (!o._due) throw bad('النقلة ملغاة أو غير معتمدة من الإدارة بعد');
      { const pm = K.pendingMsg(o); if (pm) throw bad(pm); }   // فحص موحّد: كل البنود المعلّقة بتمنع التسوية، الرسالة بتسمي كل بند ومين مستنياه
      if (o.settle_status !== K.ST.ready) throw bad(`لا يمكن اعتماد التسوية الآن: ${o.settle_status}. المطلوب: تسليم الرحلة + نولون المورد + رفع إثبات التسليم${K.calcBasis(o) ? ' + اعتماد الكمية الفعلية بعد التحميل' : ''}.`);
      {   // 2026-12-07 (قرار محمد): التسوية ممنوعة إلا بثلاثة — البوليصة اتسلّمت، البضاعة سليمة، وموافقة العميل مسجّلة بمين وامتى. والصرف لحساب معتمد لمالك السيارة بس.
        const S3 = D.getSettings();
        const bl = D.db.prepare("SELECT bol_no,status FROM bols WHERE op_code=?").get(o.code);
        if (!bl || bl.status !== 'valid') throw bad('لا توجد بوليصة صادرة وسارية على النقلة — التسوية ممنوعة قبل إصدار البوليصة. أصدرها من شاشة العمليات (زر «إصدار البوليصة») أو من شاشة «بوالص الشحن المكتملة»، والإصدار لمدير النظام أو المدير التنفيذي.');
        if (!o._pod) throw bad('إثبات تسليم البوليصة غير مرفوع — التسوية ممنوعة.');
        if (o._qty_need) throw bad('لم يُتأكد بعد أن البضاعة سليمة: اعتماد الكمية الفعلية ناقص.');
        {   // EX-117 (2026-12-12): موافقة العميل على الصرف إلزامية — بدون مفتاح إلغاء، وبدون قبول موافقة «حجز العربية»
          const scOK = (String(o.settle_client_ok || '') === 'موافق' && o.settle_client_at && o.settle_client_by);   // D24: موافقة الصرف من بوابة العميل
          if (!scOK) throw bad('موافقة العميل على الصرف يجب أن تكون مسجلة في النظام بمن وافق ومتى — العميل يوافق على التسوية من بوابته. الموافقة الشفهية أو موافقة حجز العربية لا تكفي.');
        }
        {   // بند ٨٢ (UJ-PAY-03-3): بوابة صرف المورد — مفيش صرف قبل تحصيل يغطي المصروف نفسه.
          //   القديم كان بيمنع بس لما التحصيل = صفر (تحصيل ١٠٠ جنيه كان يفتح صرف ٥٠ ألف).
          //   الوضع من payout_gate_mode (block افتراضي) والاستثناء لمسؤول مالي بسبب مكتوب، مسجّل باسمه.
          const _pg = require('./payoutgate').enforce(o.code, u, b);
          if (!_pg.ok) throw bad(_pg.message);
        }
        {   // ٢٦ ديسمبر ٢٠٢٦ (قرار محمد): حارس حق صاحب العربية (ownerlock) بيتوصل بمسار الصرف الحقيقي —
          //   اعتماد التسوية هو اللي بيفتح صرف مستحق المالك. الحارس كان مبني ونداءاته صفر.
          //   الفشل = ٤٠٩ OWNERLOCK_* (مش ٤٠٠ ومش عدّي).
          const _SG = require('./spendgate');
          let _paid = 0;
          try { _paid = Number(D.db.prepare("SELECT COALESCE(SUM(net),0) n FROM ledger WHERE operation=? AND type='سداد لمورد' AND COALESCE(void,'')<>'نعم'").get(o.code).n) || 0; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4835' }); _paid = 0; }
          _SG.check({ entity: 'operations', code: o.code, amount: o.sinv, cur: 'EGP', requester: o.created_by || null, party: o.supplier || null, operation: o.code, user: u, bad: bad, NT: NT, payout: true, alreadyPaid: _paid });
        }
        {
          const owners = [o._o1, o._o2].filter(Boolean);
          if (!owners.length) throw bad('النقلة ليس لها مالك سيارة مسجل — لا يوجد حساب معتمد للصرف.');
          let has = null;
          try { has = D.db.prepare("SELECT 1 FROM owner_pay_accounts WHERE owner_code IN (" + owners.map(() => '?').join(',') + ") AND active=1 AND approved_at IS NOT NULL LIMIT 1").get(...owners); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4858' }); has = null; }
          if (!has) throw bad('مالك السيارة ملوش حساب معتمد لإدارة الحسابات — الصرف ممنوع لحد ما يتسجل حساب معتمد.');
        }
      }
      // GATES-196 (أمر main ٢٨ ديسمبر، فك تجميد على السطر ده بس): التسوية ما تتقفلش غير لما تكون
      // معتمدة والشحنة مسلّمة ومفيش نزاع مفتوح — القرار في gates.canCloseSettlement، مش بمقارنة نص هنا.
      { const _CL = require('./gates').canCloseSettlement({ approved: 'معتمد', remainder: 0, dispute_open: false }, o);
        if (!_CL.ok) { const _e = bad(_CL.message_ar); _e.code = _CL.code; throw _e; } }
      D.tx(() => { D.update('operations', o.code, { settled: 'نعم', settled_by: u.name || u.username, settled_at: K.todayISO() }, u.username); D.audit(u.username, 'settle', 'operations', o.code, { supplier: o.supplier, amount: o.sinv }); try { if (EXT_MEV) EXT_MEV.record({ op: o.code, kind: 'settle', amount: o.sinv, actor: u.username, ref: o.supplier, note: 'اعتماد التسوية' }); } catch (e1) { require('./procsafe').note('swallowed_read', e1, { where: 'server.js:4866' });} });
      NT.settled(o.code, o, u);   // التوسعة: التسوية اتقفلت — للمورد + المالية
      return send(res, 200, { ok: true, amount: o.sinv });
    }
    if (u.role !== 'admin') throw forbid('إلغاء اعتماد التسوية لمدير النظام فقط');
    { const _o = D.getRow('operations', p[1]); if (_o) docGateOp(null, _o); }   // DOCSCORE-ORDER: بعد الصلاحية زي settle if (!o._settled) throw bad('النقلة غير معتمدة للصرف');
    const reason = String(b.reason || b.note || '').trim().slice(0, 300); if (!reason) throw bad('اكتب سبب إلغاء اعتماد التسوية');
    if (o._slinked > 0) throw bad('توجد دفعات مسجلة للمورد على النقلة. الغِ قيودها أولاً من صفحة الحسابات.');
    D.tx(() => { D.update('operations', o.code, { settled: null, settled_by: null, settled_at: null }, u.username); D.audit(u.username, 'unsettle', 'operations', o.code, { reason }); try { if (EXT_MEV) EXT_MEV.record({ op: o.code, kind: 'unsettle', amount: o.sinv, actor: u.username, ref: o.supplier, note: 'إلغاء اعتماد التسوية: ' + reason }); } catch (e1) { require('./procsafe').note('swallowed_read', e1, { where: 'server.js:4873' });} });
    return send(res, 200, { ok: true });
  }

  // ---- إلغاء قيد مالي: القيد لا يُحذف، يُلغى بسبب ويفضل في السجل ----
  if (p[0] === 'ledger' && p[1] && ['approve', 'reject'].includes(p[2]) && method === 'POST') {   // PH-10-F03: اعتماد القيد اليدوي
    try { require('./finpermit').check(u, 'payments'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ١ مالي)
    if (!SC.moneyBoss(u)) throw forbid('اعتماد القيود لمدير الحسابات ومدير النظام فقط'); const r = D.getRow('ledger', p[1]); if (!r) throw nf('القيد غير موجود'); if (r.void === 'نعم') throw bad('القيد ملغى');
    if (r.review !== 'بانتظار الاعتماد') throw bad('القيد ليس بانتظار اعتماد');
    // UJ-RC-SOD (قرار محمد 2026-12-22): فصل المهام منع — نفس القاعدة، منقولة لموديول واحد قابل للاختبار
    require('./payduty').assertNotSelf(r, u);
    { const _mt = require('./moneytiers').check(u, (r.net != null ? r.net : r.total)); if (!_mt.ok) throw forbid(_mt.msg); }   // 2026-12-18: شرائح الاعتماد المعتمدة من محمد
    const b = await readBody(req); if (p[2] === 'approve') stepup(u, b); const note = String(b.note || b.reason || '').trim().slice(0, 300); if (p[2] === 'reject' && note.length < 3) throw bad('اكتب سبب الرفض');
    if (p[2] === 'approve' && r.operation && (r.type === 'فاتورة عميل' || M.PAY_C.includes(r.type))) { const o = K.computeAll().maps.ops.get(r.operation); if (o && !o._pod) throw bad(`العملية ${o.code} لا تزال بدون إثبات تسليم (POD) مرفوع — لا يمكن اعتماد تحصيل أو خصم من حساب العميل عليها قبل رفعه.`); }   // PH-04: دفاع إضافي وقت الاعتماد، للقيود اللي اتسجلت قبل الحارس ده
    const PP = require('./payproof'); let pp = { patch: {} }; if (p[2] === 'approve') { pp = PP.proofOf('ledger', r, b.verified === true, u); if (pp.missing) return send(res, 400, { error: pp.msg || PP.MSG, need_proof: true }); }
    const ok = p[2] === 'approve'; D.tx(() => { D.update('ledger', r.code, Object.assign({ review: ok ? 'معتمد' : 'مرفوض', review_by: u.name || u.username, review_at: K.todayISO(), review_note: ok ? null : note }, pp.patch), u.username); D.audit(u.username, ok ? 'ledger_approve' : 'ledger_reject', 'ledger', r.code, { type: r.type, party: r.party, net: r.net, note: ok ? null : note, proof: pp.patch.pay_proof || undefined }); });
    NT.safe(() => { const cr = D.db.prepare('SELECT id FROM users WHERE username=?').get(r.created_by); if (cr) NT.notify([cr.id], { title: ok ? 'القيد اتعتمد' : 'القيد اترفض', body: `${r.code} (${r.type}): ${ok ? 'اتعتمد واترحّل.' : 'اترفض. ' + note}`, url: '/staff/#/ledger', tag: 'ledrev-' + r.code , type: 'billing'}); });
    if (ok) { NT.payment(r.code, r, u); require('./moneyreview').addIfNeeded({ entity: 'ledger', code: r.code, amount: (r.net != null ? r.net : r.total), cur: r.currency || 'EGP', user: u, isTest: require('./db').isTestVal(r.is_test) }); }   // المرحلة ١ + مراجعة المدير لاعتماد المحاسب
    return send(res, 200, { ok: true });
  }
  if (p[0] === 'ledger' && p[1] && p[2] === 'void' && method === 'POST') {
    try { require('./finpermit').check(u, 'payments'); } catch (e) { throw forbid(String((e && e.message) || 'FIN_DENIED')); }   // 2026-12-08 (بند ١ مالي)
    if (!SC.moneyBoss(u)) throw forbid('إلغاء القيد لمدير الحسابات ومدير النظام فقط'); const r = D.getRow('ledger', p[1]); if (!r) throw nf('القيد غير موجود'); if (r.void === 'نعم') throw bad('القيد ملغى بالفعل');
    const b = await readBody(req); const reason = String(b.reason || b.note || '').trim().slice(0, 300); if (reason.length < 3) throw bad('اكتب سبب إلغاء القيد');
    D.tx(() => { D.update('ledger', r.code, { void: 'نعم', void_reason: reason, void_by: u.name || u.username, void_at: K.todayISO() }, u.username); D.audit(u.username, 'void', 'ledger', r.code, { reason, type: r.type, party: r.party, net: r.net }); });
    NT.paymentVoid(r.code, r, u);   // التوسعة: إلغاء قيد — لمنشئه + المالية
    return send(res, 200, { ok: true });
  }

  // ---- الأرشيف: السجل المؤرشف بيختفي من القوايم (ويتشاف من زرار الأرشيف)، لمدير النظام والمديرين ----
  if (p[0] === 'archive' && method === 'POST') { const b = await readBody(req); const ae = M.entities[b.e]; const code = String(b.code || '');
    if (!ae || ae.custom || !ae.read.includes(u.role)) throw forbid(); if (u.role !== 'admin' && !EX.isMgr(u)) throw forbid('الأرشفة لمدير النظام والمديرين فقط'); if (!D.getRow(b.e, code)) throw nf();
    if (b.on === false) D.db.prepare('DELETE FROM archived WHERE ref_e=? AND ref_code=?').run(b.e, code); else D.db.prepare('INSERT OR REPLACE INTO archived(ref_e,ref_code,at,by) VALUES(?,?,?,?)').run(b.e, code, new Date().toISOString(), u.name || u.username);
    try { D.db.prepare('UPDATE "' + b.e + '" SET is_archived=? WHERE code=?').run(b.on === false ? 0 : 1, code); } catch (err) { require('./procsafe').note('swallowed_write', err, { where: 'server.js:4906' }); }   // نفس الزرار يظبط عمود الأرشيف أيضًا
    D.audit(u.username, b.on === false ? 'unarchive' : 'archive', b.e, code, {}); D.bump(); return send(res, 200, { ok: true }), true; }
  // ---- h55: البحث الشامل والفلاتر المحفوظة ----
  if (await LS.route({ req, res, url, p, method, u, send, readBody, bad, comp: K.computeAll(), M, hideRow: (k, r) => !EX.canSeeRow(k, r, u), visibleRow })) return;

  // ---- generic CRUD ----
  // ---- نقطة توسعة (3 ديسمبر 2026): موديولات فريق dashboard في ملفات منفصلة. مكانها قبل مسار الجداول العام لأنه يرفض أي مسار ليس جدولًا. والملف إن لم يوجد يُتجاهل، وأي خطأ آخر داخله يظهر عاديًا ----
  //   /api/bol/*             → bol.js            route(ctx) بترجّع true لو خدمت الطلب
  //   /api/place-profiles/* → placeprofiles.js (وليس /api/places/* لأن places.js يأخذ كل GET /api/places/<أي شيء> ككود مكان)
  { const mod = p[0] === 'bol' ? EXT_BOL : p[0] === 'place-profiles' ? EXT_PLACEPROF : p[0] === 'deficit' ? EXT_DEFICIT : p[0] === 'invoices' ? EXT_INV : p[0] === 'kpi' ? EXT_KPI : p[0] === 'capacity' ? EXT_CAPACITY : p[0] === 'csdesk' ? EXT_CSDESK : p[0] === 'sop' ? EXT_SOP : p[0] === 'collect' ? EXT_COLLECT : p[0] === 'collect-tickets' ? EXT_CTICKETS : p[0] === 'optruck' ? EXT_OPTRUCK  : p[0] === 'bulk-orders' ? EXT_BULK : p[0] === 'pay-reminders' ? EXT_PAYREM : p[0] === 'route-index' ? EXT_RIDX : p[0] === 'fuel-deviation' ? EXT_FUELDEV : p[0] === 'tires' ? EXT_TIRES : p[0] === 'client-plans' ? EXT_CPLANS : p[0] === 'pallets' ? EXT_PALLETS : p[0] === 'money-events' ? EXT_MEV : p[0] === 'debt-plans' ? EXT_DEBT : p[0] === 'credit-notes' ? EXT_CN : p[0] === 'payment-demands' ? EXT_PDEM : p[0] === 'deposit-receipts' ? EXT_DR : p[0] === 'payment-receipts' ? EXT_PR : null;
    if (mod && await mod.route({ req, res, url, p, method, u, send, readBody, bad, forbid, nf, HttpErr })) return; }
  if (p[0] === 'tasks' && p[1] === 'by-emp' && method === 'GET') {   // عرض «بالموظف» في شاشة المهام: تجميع قراءة فقط من tasks (assignee · status · proof_kind · updated_at)
    const isOwnerT = (() => { try { return require('./backupx').ownerNames().includes(String(u.username || '').toLowerCase()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4918' }); return false; } })();
    const mgrT = isOwnerT || require('./roles').roleIn(u, ['admin', 'executive', 'ops_mgr']);
    const STG = ['جديدة', 'تم التنفيذ — بانتظار التوثيق', 'بانتظار مراجعة كلود', 'بانتظار اعتمادك', 'معتمد'];   // 2026-12-19: مراحل البورد الخمسة
    const rowsT = D.db.prepare('SELECT code,title,assignee,status,proof_url,proof_kind,updated_at,created_at,due FROM tasks').all();
    const roleOf = {}; try { for (const x of D.db.prepare('SELECT username,name,role FROM users').all()) roleOf[String(x.username || '').toLowerCase()] = { name: x.name || '', role: M.ROLES[x.role_full || x.role] || x.role || '' }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4906' });}
    const by = new Map();
    for (const t of rowsT) {
      const key = String(t.assignee || '').trim(); if (!key) continue;
      if (!mgrT && key.toLowerCase() !== String(u.username || '').toLowerCase()) continue;
      const name = String((roleOf[key.toLowerCase()] || {}).name || key).trim();
      if (!by.has(key)) by.set(key, { key, name, role: (roleOf[key.toLowerCase()] || {}).role || '', stages: { 'جديدة': 0, 'تم التنفيذ — بانتظار التوثيق': 0, 'بانتظار مراجعة كلود': 0, 'بانتظار اعتمادك': 0, 'معتمد': 0 }, total: 0, no_proof: [], last: null });
      const g = by.get(key); g.total++;
      const st = String(t.status || ''); if (STG.includes(st)) g.stages[st]++;
      const hasPf = !!(String(t.proof_url || '').trim() || String(t.proof_kind || '').trim());
      if (!hasPf && st !== 'معتمد') g.no_proof.push(String(t.code || ''));
      const at = String(t.updated_at || t.created_at || '');
      if (!g.last || at > g.last.at) g.last = { at, code: String(t.code || ''), title: String(t.title || '') };
    }
    const out = [...by.values()].map((g) => {
      const open = g.stages['جديدة'] + g.stages['تم التنفيذ — بانتظار التوثيق'] + g.stages['بانتظار مراجعة كلود'] + g.stages['بانتظار اعتمادك'];
      let dir;
      if (g.no_proof.length) dir = { stage: 'محتاج إثبات', text: 'مستني منه دليل على ' + g.no_proof.length + ' بند قبل ما يتقفل' };
      else if (g.stages['بانتظار اعتمادك']) dir = { stage: 'مستني اعتماد', text: g.stages['بانتظار اعتمادك'] + ' بند مستني اعتماد المالك' };
      else if (g.stages['بانتظار مراجعة كلود']) dir = { stage: 'مستني مراجعة', text: g.stages['بانتظار مراجعة كلود'] + ' بند مستني مراجعة كلود' };
      else if (g.stages['تم التنفيذ — بانتظار التوثيق']) dir = { stage: 'مستني توثيق', text: g.stages['تم التنفيذ — بانتظار التوثيق'] + ' بند خلص ومستني التوثيق' };
      else if (g.stages['جديدة']) dir = { stage: 'لسه مابدأش', text: g.stages['جديدة'] + ' بند جديدة محتاجة بدء' };
      else dir = { stage: 'خلص', text: 'مفيش حاجة مفتوحة عنده' };
      return { key: g.key, name: g.name, role: g.role, total: g.total, stages: g.stages, open, no_proof: g.no_proof.slice(0, 12), no_proof_count: g.no_proof.length, last: g.last, direction: dir };
    }).sort((a, b) => (b.no_proof_count - a.no_proof_count) || (b.open - a.open) || a.name.localeCompare(b.name, 'ar'));
    return send(res, 200, { rows: out, stages: STG, total: out.length, all: mgrT, read_at: new Date().toISOString() });
  }
  if (p[0] === 'tasks' && p[1] === 'no-login' && method === 'GET') {   // المهام المسندة لأكواد موظفين من غير حساب دخول — ورا فلتر الإشعار المجمّع
    if (!M.entities.tasks.read.includes(u.role)) throw forbid();
    const list = require('./notify').noLoginTasks();
    return send(res, 200, { count: list.length, codes: list.map((x) => x.code), tasks: list });
  }
  if (p[0] === 'offers' && p[1] && p[2] === 'expenses' && method === 'GET') {   // 2026-12-07: مصروفات الطلب (request_expenses) للستاف — قايمة + إجمالي على العميل وعلى الشركة
    const dO = M.entities.offers; if (!dO.read.includes(u.role)) throw forbid(); const of_ = D.getRow('offers', p[1]); if (!of_ || !SC.seeRow('offers', of_, u)) throw nf('العرض غير موجود');
    let rows = []; try { rows = D.db.prepare('SELECT kind,bearer,amount,created_at FROM request_expenses WHERE offer_code=? ORDER BY id').all(of_.code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4940' }); rows = []; }
    const r2 = (x) => Math.round(x * 100) / 100;
    const onC = r2(rows.filter((r) => (r.bearer || 'customer') !== 'company').reduce((s, r) => s + (+r.amount || 0), 0));
    const onCo = r2(rows.filter((r) => r.bearer === 'company').reduce((s, r) => s + (+r.amount || 0), 0));
    return send(res, 200, { rows, customer: onC, company: onCo, total: r2(onC + onCo) });
  }
  if (p[0] === 'drvgate' && p[1] === 'check' && method === 'GET') {   // 2026-12-09: فحص بوابة السواق من الشاشة (قراءة فقط) — بيثبت إن الرقم المؤقت بيعدّي على تيست وبس
    if (!M.entities.drivers.read.includes(u.role) && !require('./perms').can(u, 'drivers', 'view')) throw forbid('هذه الشاشة ليست من صلاحيتك');
    const code = String(url.searchParams.get('driver') || '').trim();
    const cc = K.computeAll(); const d = cc.maps.drv.get(code);
    if (!d) throw nf('السواق غير موجود');
    const NG = require('./nidguard'); const DG = require('./drvgate'); const g = DG.gate({ driver: code }, cc);
    // بند 14 (قرار محمد 2026-12-17): تأمين الناقل تحذير للستاف بس — مش بوابة، مش رفض، ومش بيظهر للعميل في أي شاشة
    const _trk = String(url.searchParams.get('truck') || '').trim();
    const _ins = _trk ? (() => { try { const r = require('./insure').startCheck({ truck: _trk, trailer_code: String(url.searchParams.get('trailer') || '').trim() }); return { ok: r.ok, why: r.why, warning_only: true }; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4954' }); return { ok: null, why: ['تعذّر فحص التأمين'], warning_only: true }; } })() : null;
    return send(res, 200, { insurance: _ins, driver: code, name: d.name || '', ok: !!g.ok, missing: g.missing, why: g.why, is_test: !!NG.IS_TEST, allows_placeholder: !!NG.allowsPlaceholder(), nid_placeholder: NG.isPh(d) ? 1 : 0, nid_shown: NG.shown(d), license_exp: d.license_exp || '', face: !!(String(d.face_ref_doc || '').trim() && String(d.face_ref_approved || '').trim()), gate_on: !!DG.applies(code) });
  }
  // ASSIGN-GATE-CHECK-500 (٣١ ديسمبر ٢٠٢٦): الدالة دي كانت معرّفة **جوه** بلوك /assign-gate/report
  // ومستخدمة في /assign-gate/check كمان ⇒ ReferenceError: _maskGateNid is not defined ⇒ ٥٠٠ دايمًا
  // وبوابة أوراق الإسناد مش قابلة للفحص من الشاشة. التعريف بقى قبل الفرعين (نفس نطاق الدالة).
  const _maskGateNid = (o) => {
    try {
      if (!o || typeof o !== 'object') return o;
      const NGm = require('./nidguard');
      const full = NGm.canSeeFull(u);
      return Object.assign({}, o, { nid: NGm.forDisplay(String(o.nid || ''), u), birth: full ? o.birth : null });
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:4982' }); return Object.assign({}, o || {}, { nid: '', birth: null }); }
  };
  if (p[0] === 'assign-gate' && p[1] === 'report' && method === 'GET') {   // 2026-12-17: شاشة بوابة الإسناد — كل سواق وحالته في التلاتة (رخصة · رقم قومي · صورة وجه) والناقص عنده
    if (!M.entities.drivers.read.includes(u.role) && !require('./perms').can(u, 'drivers', 'view')) throw forbid('هذه الشاشة ليست من صلاحيتك');
    const _agr = require('./assigngate').report({ today: K.todayISO(), all: url.searchParams.get('blocked') !== '1' });
    const _agrOut = Object.assign({}, _agr, {
      rows: (Array.isArray(_agr && _agr.rows) ? _agr.rows : []).map((r) => Object.assign({}, r, { nid: _maskGateNid(r && r.nid) })),
    });
    return send(res, 200, _agrOut);
  }
  if (p[0] === 'assign-gate' && p[1] === 'check' && method === 'GET') {   // فحص سائق واحد قبل الإسناد — نفس دالة البوابة التي ترفض الحفظ
    if (!M.entities.drivers.read.includes(u.role) && !require('./perms').can(u, 'drivers', 'view')) throw forbid('هذه الشاشة ليست من صلاحيتك');
    const _agc = String(url.searchParams.get('driver') || '').trim();
    if (!_agc) throw bad('اكتب كود السائق');
    const _AG = require('./assigngate'); const _agr2 = _AG.check(_agc, { today: K.todayISO() });
    if (!_agr2.driver) throw nf('السواق غير موجود');
    return send(res, 200, { driver: _agr2.code, name: _agr2.name, ok: _agr2.ok, missing: _agr2.missing, missing_labels: _agr2.missing.map((k) => _AG.WHY[k]), detail: _agr2.detail, message: _agr2.message, license: _agr2.license, nid: _maskGateNid(_agr2.nid), face: _agr2.face });
  }
  if (p[0] === 'operations' && p[1] === 'today' && method === 'GET') {   // كارت الموبايل: نقلات النهاردة بحقول قليلة من غير computeAll للصفوف (قرار Main 2026-12-10)
    if (!M.entities.operations.read.includes(u.role)) throw forbid();
    const c = K.computeAll();
    const allowed = new Set(c.R.operations.filter(o => EX.canSeeRow('operations', o, u)).map(o => o.code));
    const rows = D.db.prepare("SELECT o.code, o.status, COALESCE(f.from_place,'') AS from_place, COALESCE(f.to_place,'') AS to_place, COALESCE(f.cargo,'') AS cargo, o.tons, o.driver, o.truck FROM operations o LEFT JOIN offers f ON f.code = o.offer WHERE o.start_date = ? ORDER BY o.id DESC").all(K.todayISO()).filter(r => allowed.has(r.code));
    return send(res, 200, rows);
  }
  if (p[0] === 'opsagents') return require('./opsagents').route({ req, res, p, method, url, send, readBody, bad, forbid, nf, u });   // 2026-12-18: وكلاء التشغيل (بند 584/585) — اقتراحات مسجلة بسبابها، صفر إرسال تلقائي
  const e = p[0]; const def = M.entities[e]; if (!def || def.custom) throw nf('مسار غير موجود');
  // بند 380 (قرار main 2026-12-21): المراجع المستقل **يقرأ** كل الماليات، و**ممنوع من الكتابة**.
  //   (قبل كده كان ممنوع من الستة كيانات قراءة وكتابة — ده اللي البند بيصلحه.)
  const _revMoney = u.role === 'reviewer' && require('./moneyroles').blocksReviewer(e);
  if (_revMoney && method !== 'GET') { try { D.audit(u.username, 'reviewer_money_write_denied', e, '', { path: 'server', method: method }); } catch (er) { require('./procsafe').note('swallowed_write', er, { where: 'server.js:5012' });} throw forbid('حساب المراجع المستقل: قراءة الماليات مسموحة، والكتابة ممنوعة'); }
  if (_revMoney) { try { D.audit(u.username, 'reviewer_money_read', e, '', { path: 'server' }); } catch (er) { require('./procsafe').note('swallowed_write', er, { where: 'server.js:5013' });} }
  // 2026-12-07 (إجابة محمد): رسالة صلاحية واضحة بدل ما تبان كأنها صفحة ناقصة
  if (!PERM.can(u, 'screen:' + e + ':view', { method: method })) throw forbid(method === 'GET' ? 'هذه الشاشة ليست من صلاحيتك' : 'غير مسموح لك بهذه العملية');   // PERM-SINGLE-SOURCE: البوابة المركزية من الجدول الواحد (دور · مراجع مالي · H12)
  // OPS-CANNOT-CONFIRM-OFFER (٢ يناير ٢٠٢٧، أمر main): المكتب كان بياخد ٤٠٣ «غير مسموح لك بالكتابة على هذا الكيان»
  //   عند تحويل العرض لـ«تم الاتفاق» — صلاحية الكتابة على الكيان مش ممنوحة لدور التشغيل، فالطلب يقف على الأدمن.
  //   الاستثناء **ضيّق**: كيان العروض + دور التشغيل + PUT + الحالة «تم الاتفاق» بس. كل البوابات التانية
  //   (اعتماد السعر · وثائق العميل · الموافقات · حقول الحالة) بتفضل زي ما هي — مفيش توسيع أعمى.
  let _opsConfirm = false;
  if (method === 'PUT' && e === 'offers' && u && String(u.role) === 'operations') {
    try { const _b0 = await readBody(req, 4000); _opsConfirm = String((_b0 && _b0.status) || '') === 'تم الاتفاق'; } catch (x) { _opsConfirm = false; }
  }
  if (method !== 'GET' && !PERM.can(u, 'screen:' + e + ':write') && !_opsConfirm) throw forbid('غير مسموح لك بالكتابة على هذا الكيان');   // PERM-SINGLE-SOURCE
  const comp = K.computeAll();
  const hideRow = (r) => !EX.canSeeRow(e, r, u);
  const prow = require('./partners').rowFilter(u, e);   // WP-27: حساب الشريك يشوف صفوفه هو بس (فلتر سيرفر)
  const hideRowP = (r) => hideRow(r) || (prow ? !prow(r) : false);
  const arch = new Set(D.db.prepare('SELECT ref_code c FROM archived WHERE ref_e=?').all(e).map(x => x.c)); const withArch = (r, v) => (arch.has(r.code) ? Object.assign(v, { _arch: 1 }) : v);   // _arch: السجل مؤرشف
  // 2026-12-21 (أمر main): brief=1 على القايمة الكاملة — نفس الصفوف بنفس العدد، وأعمدة البورد بس.
  // الحقول دي هي اللي الكارت والأعمدة والفلاتر والبحث على لوحة العمليات بيقروا منها (public/app.js: BOARD_CFG.operations).
  // brief لوحده بس هو اللي بيتفعّل؛ مع أي باراميتر تاني (per/page/q/f./sort/flt) الرد زي ما هو بالحرف.
  const BRIEF_COLS = { operations: ['id', 'code', 'status', 'client', 'client_name', 'client_type', 'sales_emp_name', 'ops_emp_name', 'from_place', 'to_place', 'start_date', 'date', 'truck', 'trailer_code', 'plate', 'driver', 'driver_name', 'supplier', 'supplier_name', 'cargo', 'tons', 'client_price', 'is_test', '_arch', 'receiver_name'] };   // TRIP-RECEIVER-NAME-EMPTY-WARNING: التحذير محتاج الحقل في القايمة المختصرة
  if (method === 'GET' && !p[1]) {   // h55: من غير باراميتر الرد قايمة زي الأول؛ مع باراميتر رد مفلتر بصفحات
    // SAMPLE-ROWS-NOT-IN-MONEY (١ يناير ٢٠٢٧، قرار محمد عبر main): الصفوف التجريبية (`dash_sample`)
    //   ممنوعة في الكيانات المالية — «فاضية» أصدق من «صف مقترح». في غير المالي تفضل، والسيرفر بيوسمها
    //   بـ`_sample:1` + هيدر `X-Sample:1` (البند المتبقي عند وكيل الشاشات: SAMPLE-FLAG-IGNORED-BY-SCREENS).
    const SAMPLE_BLOCKED = new Set(['ledger', 'expenses', 'rent_bills', 'tax_payments', 'invoices', 'accounts', 'disputes', 'claims', 'settlements']);
    const rows = comp.R[e].filter(r => !hideRowP(r)).map(r => withArch(r, visibleRow(e, r, u))); if (!rows.length && !SAMPLE_BLOCKED.has(e) && typeof D.sampleRows === 'function') { const _smp = D.sampleRows(e); if (_smp && _smp.length) return send(res, 200, _smp.map((r) => Object.assign({}, r, { _sample: 1 })), { 'X-Sample': '1' }); }
    // TRUCK-LICENSE-VALID-BUT-NO-DOCS (١ يناير ٢٠٢٧، قرار محمد): التاريخ والمستند **حقيقتين مختلفتين** —
    //   ممنوع دمجهم في حكم واحد. الحالة مركّبة: «ساري — بمستند» · «ساري — بدون مستند» (تحذير) · «منتهي».
    //   ومفيش قفل على النقلات بسببها: التحذير يظهر والقرار للأوبريشن.
    if (e === 'trucks') { const _LG = require('./licgate'); const _today = K.todayISO();
      const _days = (v) => { const t = String(v == null ? '' : v).trim(); if (!t) return null; const d = Date.parse(t.slice(0, 10)); if (!Number.isFinite(d)) return null; return Math.round((d - Date.parse(_today)) / 864e5); };
      for (const r of rows) {
        const _lic = _days(r.head_exp), _ins = _days(r.insurance_exp);
        let _doc = { ok: false }; try { _doc = _LG.approvedDocState('trucks', r.code, _LG.TRUCK_INS_KINDS) || { ok: false }; } catch (er) { _doc = { ok: false }; }
        const _expired = (_lic != null && _lic < 0) || (_ins != null && _ins < 0);
        const _noDate = _lic == null || _ins == null;
        r.docs_state = _expired ? 'منتهي' : (_noDate ? 'ناقص تاريخ' : (_doc.ok ? 'ساري — بمستند' : 'ساري — بدون مستند'));
        r.docs_state_warn = !_expired && !_noDate && !_doc.ok;
      } }
    if (e === 'offers') for (const r of rows) { const _n = String(r.approval_note || ''); r.below_cost = _n.includes('قبول تحت التكلفة') ? 'نعم' : 'لا'; r.below_cost_reason = _n.includes('قبول تحت التكلفة') ? (_n.split('\n')[0].replace('قبول تحت التكلفة:', '').trim() || null) : null; }   // 2026-12-10 (قرار محمد): البيع تحت التكلفة ظاهر كعمود في تقرير العروض

    if (!LS.hasParams(url.searchParams)) { const _shown = rows.some((r) => K.TEST_FLAG(r)); const _hid = _shown ? 0 : comp.R[e].filter((r) => K.TEST_FLAG(r)).length;
      const _stq2 = url.searchParams.get('show_test'); const _stx = u.role === 'admin' && (_stq2 === '1' || (_stq2 == null && demoPrefFor(u).on));
      // 2026-12-21 (أمر main): brief=1 — نفس الصفوف (مفيش سقف ومفيش قص) بحقول البورد بس. القيمة بتتاخد زي ما هي من visibleRow.
      const _bf = BRIEF_COLS[e] && String(url.searchParams.get('brief') || '') === '1' ? BRIEF_COLS[e] : null;
      if (_bf) { const _briefRows = rows.map((r) => { const o = {}; for (const k of _bf) if (k in r) o[k] = r[k]; return o; });
        return send(res, 200, _briefRows, _hid > 0 ? { 'X-Test-Hidden': String(_hid) } : undefined); }
      return send(res, 200, rows, _hid > 0 ? { 'X-Test-Hidden': String(_hid) } : undefined); }
    // 2026-12-08 (قرار محمد): المؤرشف بعمود is_archived يدخل شاشة (الأرشيف) — الصف يبقى في الداتابيز وغير صالح للربط حتى يترجع
    try { const seen = new Set(rows.map(r => r.code)); for (const r of D.db.prepare('SELECT * FROM "' + e + '" WHERE is_archived=1').all()) { if (seen.has(r.code) || hideRow(r)) continue; rows.push(Object.assign(visibleRow(e, r, u), { _arch: 1 })); } } catch (err) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5022' }); }
    // 2026-12-19 (عيب تاب «مهام بشرية» ٣٣/صفر): الفلتر كان على الصفوف المحمّلة (٥٠٠ كلها آلي) والعدّاد على ٨٢٩.
    // الحل: التصنيف يتفلتر على السيرفر قبل الترقيم، فالعدّاد والصفوف من نفس المصدر.
    if (e === 'tasks') { const _sc0 = String(url.searchParams.get('scope') || '').trim();
      const _clsq = String(url.searchParams.get('cls') || '').trim() || (_sc0 === 'شغل' ? 'human' : _sc0 === 'مولّدة' ? 'auto' : _sc0 === 'مراجعة' ? 'review' : '');
      const _clos = String(url.searchParams.get('closure') || '').trim();
      if (_clos === 'done' || _clos === 'open') { const _pf = new Set(); try { for (const r of D.db.prepare('SELECT DISTINCT task_code FROM task_proofs').all()) _pf.add(r.task_code); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5028' });}
        const _keep2 = rows.filter((r) => { const done = String(r.status || '') === 'مكتملة' && _pf.has(r.code); return _clos === 'done' ? done : !done; }); rows.splice(0, rows.length, ..._keep2); }
      if (['auto', 'human', 'review'].includes(_clsq)) { const _hs2 = humanSet(); const _keep = rows.filter((r) => (isAutoCreated(r.created_by) ? 'auto' : (isHumanCreated(r.created_by, _hs2) ? 'human' : 'review')) === _clsq); rows.splice(0, rows.length, ..._keep); }   // 2026-12-19: rows const — splice بدل الإسناد (كان بيرمي Assignment to constant variable → صفر صف)
    }
    const _res = LS.applyList(rows, def, url.searchParams, { isAutoCreated, isHumanCreated });   // 2026-12-19: نفس تعريف «مولّد» اللي بيستخدمه عدّاد /api/taskstats
    if (e === 'tasks') { const _h = humanSet(); for (const r of _res.rows) r._cls = isAutoCreated(r.created_by) ? 'auto' : (isHumanCreated(r.created_by, _h) ? 'human' : 'review'); }   // تصنيف المنشئ من السيرفر
    if (e === 'tasks' && String(url.searchParams.get('brief') || '') === '1') {   // 2026-12-19 (طلب المالك): أعمدة مختصرة للبورد
      const BK = ['id', 'code', 'title', 'status', 'dept', 'assignee', 'assignee_type', 'kind', 'created_by', '_cls', 'plan_item', 'proof_kind', 'review_state', 'priority', 'due', 'updated_at', 'project', 'proof_url', 'proof_at', 'reject_reason', 'reviewer_name', 'reviewed_at', 'review_note', 'proof_location', 'plan_steps', 'expected_proof'];   // 2026-12-19: نفس القيم بنفس الأنواع — الـbrief بيقلّل الأعمدة بس، وزوّدنا اللي الكارت بيقراه
      _res.rows = _res.rows.map((r) => { const o = {}; for (const k of BK) o[k] = r[k]; return o; });
    }
    return send(res, 200, _res);
  }
  if (method === 'GET' && p[1] === 'template.xlsx') {
    if (!def.create.includes(u.role) || def.system) throw forbid();
    const IP = require('./intlprice');
    const inFields = def.fields.filter(f => !f.computed && !f.auto && !f.noform && !f.hidden && !(f.fin && !finSee(u, f)) && !(f.not && f.not.includes(u.role)));
    const SAMPLES = {
      drivers: { name: 'أحمد محمد علي حسن', national_id: '29501011234567', phone: '01012345678', license_no: '123456', license_class: 'أولى', license_exp: '2028-12-31', status: 'نشط' },
      trucks: { head_plate: 'ن ق ل 4521', type: 'تريلا ستارة', status: 'متاحة', supplier: 'SP-001', tons: 30, year: 2022, axles: 5, axle_config: 'A06', empty_kg: 16000, gross_kg: 47000, head_exp: '2028-06-30', insurance_exp: '2028-06-30' },
    };
    const smp = SAMPLES[e] || {};
    const buf = IP.xlsx([inFields.map(f => f.l), inFields.map(f => smp[f.k] ?? (f.def === 'today' ? K.todayISO() : f.def ?? ''))], def.title);
    res.writeHead(200, { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${e}-template.xlsx"`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(buf); return true;
  }
  // NATIONAL-ID-EXPOSURE (٣١ ديسمبر ٢٠٢٦): مسار واحد بيرجّع الرقم القومي الكامل — لأصحاب الصلاحية بس
  // (أدمن/تنفيذي/HR)، وكل قراءة وكل رفض بيتسجلوا في التدقيق. غيره بياخد ٤٠٣ صريحة، مش رقم مقنّع بالغلط.
  if (method === 'GET' && p[1] && p[2] === 'full-id') {
    const NG = require('./nidguard');
    if (!NG.canSeeFull(u)) { try { D.audit(u.username, 'nid_full_denied', e, String(p[1]), { role: u.role }); } catch (er) { require('./procsafe').note('swallowed_write', er, { where: 'server.js:5073' }); } throw forbid('الرقم القومي الكامل لصاحب الصلاحية بس'); }
    const r = comp.R[e].find(x => x.code === p[1]);
    if (!r || hideRowP(r)) throw nf();
    const full = NG.isPh(r) ? '' : String(r.national_id || '');
    try { D.audit(u.username, 'nid_full_read', e, String(p[1]), { field: 'national_id' }); } catch (er) { require('./procsafe').note('swallowed_write', er, { where: 'server.js:5077' }); }
    return send(res, 200, { code: r.code, national_id: full }), true;
  }
  if (method === 'GET' && p[1]) {
    // CLOSE-ON-READ: الإقفال مش سر بين الراوتات — أول قراءة للنقلة بتحسّن الحالة لو محتاجة
    if (e === 'operations') {
      try { const _ec = require('./pflow').ensureClosed(String(p[1]), (u && u.username) || 'system');
        if (_ec && _ec.ok && !_ec.already) { try { D.bump(); } catch (_b) {}
          try { const _c2 = K.computeAll(); const _r2 = _c2.R[e].find(x => x.code === p[1]); if (_r2) return send(res, 200, withArch(_r2, visibleRow(e, _r2, u))), true; } catch (_r) {} } }
      catch (_er) { try { require('./procsafe').note('swallowed_write', _er, { where: 'server.js:operations-get-ensureClosed' }); } catch (_e2) {} }
    }
    const r = comp.R[e].find(x => x.code === p[1]); if (!r || hideRowP(r)) throw nf(); return send(res, 200, withArch(r, visibleRow(e, r, u))); }
  if (method === 'POST' && p[1] === 'import') {
    if (!def.create.includes(u.role) || def.system) throw forbid(); const b = await readBody(req, 10e6);
    const inFields = def.fields.filter(f => !f.computed && !f.auto && !f.noform);
    let rows = Array.isArray(b.rows) ? b.rows : null, unknown = [];
    if (!rows && (b.data || b.text)) {
      const IP = require('./intlprice'); let grid;
      if (b.data) { const buf = Buffer.from(String(b.data), 'base64'); if (buf.length > 5e6) throw bad('الملف أكبر من 5 ميجا'); grid = (buf[0] === 0x50 && buf[1] === 0x4b) ? IP.xlsxRows(buf) : IP.csvRows(buf.toString('utf8')); }
      else grid = IP.csvRows(String(b.text || ''));
      grid = grid.filter(r => r.some(c => String(c ?? '').trim() !== ''));
      if (grid.length < 2) throw bad('الملف فارغ أو لا يحتوي على صفوف بيانات بعد العناوين');
      const nh = (s) => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
      const head = grid[0].map(x => String(x || '').trim());
      const idx = head.map(hd => { const n = nh(hd); return inFields.find(f => nh(f.l) === n || nh(f.k) === n); });
      unknown = head.filter((x, i) => x && !idx[i]);
      rows = grid.slice(1).map(r => {
        const o = {};
        r.forEach((v, i) => {
          const f = idx[i]; if (!f) return;
          const sv = String(v ?? '').trim(); if (!sv) return;
          o[f.k] = f.t === 'pct' && /%/.test(sv) ? parseFloat(sv) / 100 : f.t === 'date' ? sv.replace(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/, (_, d, m, y) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`) : sv;
        });
        return o;
      });
    }
    if (!rows || !rows.length || rows.length > 3000) throw bad('الملف فارغ أو أكبر من 3000 صف');
    // مطابقة أسماء الموردين والملاك والموظفين بالأكواد تلقائياً لو المستخدم كتب الاسم في الشيت
    const resolveNames = (row) => {
      const outR = Object.assign({}, row);
      for (const f of inFields) {
        if (f.t !== 'ref' || !outR[f.k] || f.ref === 'trailers') continue;
        const val = String(outR[f.k]).trim(); const list = comp.R[f.ref] || [];
        if (!list.some(x => x.code === val)) {
          const hit = list.filter(x => x.name === val && (!f.refTypes || f.refTypes.includes(x.type)) && (!f.refRoles || f.refRoles.includes(x.role)));
          if (hit.length === 1) outR[f.k] = hit[0].code;
        }
      }
      return outR;
    };
    const report = { created: 0, errors: [], unknown, preview: rows.slice(0, 10) }; const dry = !!b.dry;
    D.tx(() => { rows.forEach((row, i) => { try { const { out, after } = prepare(e, resolveNames(row), u, null); reqPlaces(e, out); if (!dry) { const c = D.insert(e, out, u.username); if (after) after(c); if (e === 'operations') require('./stages').importDates(c, out, u.username); } report.created++; } catch (err) { if (!(err instanceof HttpErr)) throw err; report.errors.push({ row: i + 2, msg: err.message }); } }); if (dry || report.errors.length) { /* rollback by throwing */ throw Object.assign(new Error('rollback'), { report }); } });
    return send(res, 200, report);
  }
  if (method === 'POST') {
    // 2026-12-22 (أمر main): مسار فرعي مش معروف كان بيتعامل كإنشاء. POST /api/offers/ORD-123/cancel
    // كان بيوصل هنا كأنه «اعمل طلب جديد» ويطلب حقول reqNew — احتمال إنشاء صف غلط في برود. أي كود في المسار = مش إنشاء.
    if (p[1]) throw nf('الراوت غير موجود: POST /' + p.join('/'));
    if (!def.create.includes(u.role) || def.system) throw forbid(); const b = await readBody(req);
    // ==========================================================================
    // PAY-TERMS-REQUIRED-ON-CREATE (قرار محمد ١ يناير ٢٠٢٧ عبر main: «ارفض»):
    //   طريقة السداد إجبارية على إنشاء الطلب — السيرفر يرد ٤٠٠، والواجهة بتجبر الاختيار أصلاً.
    //   اللي بيوصل فاضي هو API/موبايل؛ وطلب بلا طريقة سداد = نقلة مش عارفين نحصّلها.
    //   بوابة الآجل (credit-gate) زي ما هي: غير المحدد = كاش هناك (قرار ٣٠ ديسمبر 312477061)،
    //   والقرار ده بيمنع وصول الطلب بلا شرط من الأساس.
    // ==========================================================================
    if (e === 'offers' && !String((b && (b.pay_terms || b.payTerms)) || '').trim()) {
      throw bad('طريقة السداد مطلوبة — مفيش طلب من غير طريقة سداد (كاش / عند التسليم / آجل). الحد الائتماني بيتحسب على الآجل بس.');
    }
    // PH-07-F16: عهدة تُسجل مع فتح النقلة في المعاملة نفسها. وإن فشلت العهدة فلا تُفتح النقلة (لا نقلة ولا عهدة معلقة)
    const cust = e === 'operations' && b.custody_new && typeof b.custody_new === 'object' ? b.custody_new : null; if (e === 'operations') delete b.custody_new;
    if (cust && !M.entities.custody.create.includes(u.role)) throw forbid('لا تملك صلاحية تسجيل العهدة');
    // OFFER-ONE-TRIP-ONLY + TRIP-MULTIPLE-ACTIVE-PER-TRUCK (٣١ ديسمبر ٢٠٢٦، أمر main):
    //   عرض «تم الاتفاق» كان بيقبل نقلتين (عدّاد النقلات على العرض = ٢)، وعربية واحدة كانت بتاخد ٣ نقلات
    //   نشطة في نفس الوقت. القاعدتين هنا — مكان واحد لكل مسارات إنشاء النقلة.
    if (e === 'operations') {
      const FREE = ['مقفلة مالياً', 'ملغاة', 'تم التسليم', 'مرفوضة من المورد'];
      const offerCode = String((b && b.offer) || '').trim();
      if (offerCode) {
        const dup = D.db.prepare("SELECT code, status FROM operations WHERE offer=? AND COALESCE(status,'') NOT IN ('مقفلة مالياً','ملغاة','مرفوضة من المورد') LIMIT 1").get(offerCode);
        if (dup) throw Object.assign(new Error('العرض ' + offerCode + ' عليه نقلة بالفعل (' + dup.code + ') — عرض واحد = نقلة واحدة. استخدم النقلة الموجودة أو ألغها الأول.'), { status: 409, code: 'OFFER_ONE_TRIP' });
      }
      const truckCode = String((b && b.truck) || '').trim();
      // ASSIGN-TRUCK-BUSY-BYPASS (٢ يناير ٢٠٢٧): نفس الفحص بقى دالة واحدة في truckgate — بيستخدمها المسار ده
      //   ومسار إسناد المالك/الوكيل (portal.js). الرسالة والكود زي ما هما.
      if (truckCode) require('./truckgate').assertFree(truckCode, '', { user: u && u.username, path: 'server:create' });
    }
    // 2026-12-31 (قرار محمد 319276076 «ضيف»): وقف العربية بيتفحص قبل بوابة التوثيق — الرسالة لازم تبقى
    // «العربية موقوفة — راجع الوثائق» مش «نسبة التوثيق أقل من الحد». التفاصيل في truckgate.js.
    if (e === 'operations' && b && String(b.truck || '').trim()) {
      try { require('./truckgate').assert(b.truck, { user: u && u.username, op: null, path: 'server:create' }); }
      catch (_tg) { if (_tg && _tg.status === 400) throw bad(_tg.message); throw _tg; }
    }
    if (e === 'operations') docGateOp(b, null);   // DOCSCORE-ENFORCE: نقلة على عربية/سواق تحت الحد = مرفوضة
    if (e === 'operations' && b && b.offer) {   // 2026-12-10: لا نقلة على عرض لم يُتفق عليه بعد
      const _of = K.computeAll().maps.off.get(String(b.offer)); if (!_of) throw bad('العرض غير موجود.');
      if (String(_of.status) !== 'تم الاتفاق' && String(_of.source || '') !== 'api') throw bad('لا يمكن فتح نقلة على عرض حالته «' + _of.status + '» — العرض يجب أن يكون «تم الاتفاق» الأول.');
    }
    let { out, full, after, creditWarn } = prepare(e, b, u, null);
    if (e === 'expenses') require('./roadexp').validateNew(out, u);   // 2026-12-20: سقف النثريات اليومي — فوقه مرفوض قبل الحفظ (مفيش صرف تلقائي)
    // BR-05 (قرار محمد ٣٠/١٢/٢٠٢٦): سقف اعتماد المصروف ٥٠٠٠ ج — فوقه بيدخل «بانتظار الاعتماد» بدل ما يتحفظ معتمد
    if (e === 'expenses') {
      const _s5 = D.getSettings() || {};
      const _cap5 = (() => { const v = Number(_s5.expense_approve_limit); return Number.isFinite(v) && v >= 0 ? v : 5000; })();
      const _amt5 = Number(out.amount);
      const _st5 = String(out.status || '');
      if (Number.isFinite(_amt5) && _amt5 > _cap5 && (_st5 === '' || _st5 === 'معتمد')) {
        out.status = 'بانتظار الاعتماد';
        out.decision_note = 'فوق سقف اعتماد المصروف (' + _cap5 + ' ج) — محتاج اعتماد مدير';
      }
    }
    if (e === 'expenses' && !String(out.bearer || '').trim()) out.bearer = require('./expbearer').defaultFor(out.category);   // UJ-EXP-07: المسؤول الافتراضي لكل نوع مصروف — بيتثبت وقت التسجيل، فتغيير الافتراضي بعد كده مايغيّرش مصاريف قديمة
    // 2026-12-15 (قرار محمد): السند القانوني قبل أي التزام تعاقدي أو مالي — نقلة أو تحصيل
    if (e === 'operations' || e === 'ledger') {
      let _tr = String(out.truck || b.truck || '');
      if (!_tr && e === 'ledger' && (out.operation || b.operation)) { try { const _op = D.db.prepare('SELECT truck FROM operations WHERE code=?').get(String(out.operation || b.operation)); _tr = _op ? String(_op.truck || '') : ''; } catch (er) { require('./procsafe').note('swallowed_read', er, { where: 'server.js:5175' });} }
      if (_tr) { const _g = require('./truckauthority').gateFor(u, _tr); if (!_g.ok) throw forbid(_g.reason); }
    }
    // 2026-12-18 (أمر main): قيد «سداد لمورد» فوق سقف التأكيد ما ينفذش لوحده — يتحول قيد بانتظار الاعتماد
    if (e === 'ledger' && String(out.type || '') === 'سداد لمورد') {
      const _S = D.getSettings() || {};
      const _SG = require('./spendgate');
      const _amt = Number(out.net != null ? out.net : out.amount);
      if (_SG.supplierPayNeedsReview(_S, _amt)) {
        out.review = 'بانتظار الاعتماد';
        out.review_note = 'سداد مورد فوق سقف التأكيد (' + _amt + ') — محتاج اعتماد شخص تاني';
      }
    }
    reqPlaces(e, out);
    if (e === 'offers' || e === 'operations') creditGate(u, out, b, bad);   // credit-gate: عرض ونقلة
    if (e === 'offers') { const _ct2 = require('./creditterms').guardBody(u, out); if (_ct2) throw forbid(_ct2.message); }   // بند ٤١٣: مفيش آجل/قسط من غير صلاحية — حتى وقت الإنشاء
    const ntl = e === 'trucks' ? newTrailerFor(b, u, full) : null; let custOut = null, custCode = null;
    // 2026-12-19 (عيب: إنشاء بند بيرجع ٥٠٠): trigger tasks_verify_required بيرفض أي بند من غير verified_at
    if (e === 'tasks' && !out.verified_at) { out.verified_at = D.now(); out.verified_by = (u && (u.name || u.username)) || 'مستخدم'; }
    // 2026-12-22 (UJ-VR-06): الرقم القومي إجباري على إنشاء الكيانات الشخصية من الواجهة/الـAPI
    if (['drivers', 'parties', 'agents'].includes(e)) { const _enf = require('./persons').enforceEntity(e, out, { strict: true }); for (const _k of Object.keys(out)) delete out[_k]; Object.assign(out, _enf); }   // PARTY-CREATE-500: كان `out =` على const ⇒ 500 «Assignment to constant variable» على كل إنشاء طرف/سائق/وكيل
    // 2677 PARTY-CLIENT-CLASS-EMPTY (قرار محمد ٢٨ ديسمبر، عبر main): تصنيف الطرف إجباري على أي حساب
    // حقيقي من أي مسار إنشاء. العميل المحتمل (lead) مستثنى — التصنيف بيتطلب لما يتحول لحساب.
    if (e === 'parties') require('./partyclass').checkCreate(out);
    // TRIP-ROW-ON-FAILED-GATE (٢٠٢٦-١٢-٣٠): بوابة بيانات مالك العربية بتتفحص **قبل** الكتابة.
    //   كانت بعد الـtx (سطر ~٤٩٥٧)، فالصف بيتكتب والرد ٤٠٠ ⇒ صفوف وهمية (OP-2026-130066/067).
    // TRUCK-TWO-PLATES-REQUIRED (قرار محمد ٢٩ ديسمبر ٢٠٢٦، ١:١٨ص): الوحدة التشغيلية = قاطرة + مقطورة + سائق.
    // تريلا/جرار من غير مقطورة مربوطة = مفيش تشغيل. جامبو مش محتاج مقطورة.
    // TRAILER-TYPE-MANDATORY (قرار محمد ٢٩ ديسمبر ٢٠٢٦): مقطورة بلا نوع = رفض عند التسجيل.
    if (e === 'trailers' && !String(out.type || '').trim()) throw bad('نوع المقطورة إجباري — اختار النوع قبل الحفظ.');
    // TRUCK-TYPE-BODY-CONFUSED (٣١ ديسمبر ٢٠٢٦): نوع العربية لازم يكون نوع، مش جسم.
    // الجسم مكانه body_type. المنع على الإنشاء، وعلى التعديل لما النوع نفسه يتغيّر بس.
    if (e === 'trucks' && out.type != null && String(out.type).trim()) {
      const _tg = require('./truckunit').typeGuard(out.type);
      if (!_tg.ok) throw bad(_tg.message);
    }
    if (e === 'operations' && out.truck) {
      const _tu = require('./truckunit').decide(String(out.truck), { user: u });
      if (_tu.action === 'block') { try { D.audit(u && u.username, 'truck_unit_blocked', 'operations', (out.code || '')   /* TRUCK-UNIT-BLOCKED-SCOPE: existing مش في سكوب apiInner */, { code: _tu.code, truck: String(out.truck), trailer: String(out.trailer_code || ''), mode: require('./truckunit').cfgMode() }); } catch (e1) { require('./procsafe').note('swallowed_write', e1, { where: 'server.js:5213' }); } throw bad(_tu.why); }
    }
    if (e === 'operations' && out.truck) {
      const _ogPre = require('./ownergate').checkTruck(String(out.truck));
      if (_ogPre && _ogPre.ok === false && _ogPre.enforce) throw bad('بيانات مالك العربية ناقصة: ' + (_ogPre.violations || []).map((v) => v.ar).join(' · '));
    }
    const code = D.tx(() => { if (ntl) out.trailer = D.insert('trailers', ntl, u.username); const c = D.insert(e, out, u.username); if (after) after(c);
      // 2026-12-15 18:20 (main): تثبيت سماحية الميزان داخل معاملة الإنشاء نفسها — وفشله يوقف الإنشاء (rollback)، وليس يُسجل ونكمل
      if (e === 'operations') require('./weighmatch').freezeTol(c, u.username, { inTx: true });
      // 2026-12-15 (main): لو مفتاح المسار الجديد مفتوح، النقلة الجديدة تتولد عليه من أول لحظة — جوّه نفس المعاملة.
      if (e === 'operations' && require('./driver-stage-events').defaultOn(D.db)) D.db.prepare('UPDATE operations SET stage_events_on=1 WHERE code=?').run(c);
      if (cust) { const pc = prepare('custody', Object.assign({ date: K.todayISO() }, cust, { operation: c }), u, null); custOut = pc.out; custCode = D.insert('custody', pc.out, u.username); if (pc.after) pc.after(custCode); } if (ntl) D.audit(u.username, 'trailer_new', 'trailers', out.trailer, { truck: c, plate: ntl.plate }); return c; });
    if (e === 'trucks') NT.newTruck(code, out.plate || full.plate || '', u);
    if (e === 'tasks') NT.taskAssigned(code, out, u);   // المرحلة ١: إشعار المكلّف بالمهمة
      // 2026-12-23 (قرار محمد): «نعم» على العهدة = سجل عهدة يتخلق تلقائي (من غير مبلغ) — الإقرار بيفضل بإيد السواق
      if (e === 'operations' && String(out.has_custody || '') === 'نعم' && !cust) { try { require('./custodyflow').ensureRecord(c, u); } catch (e2) { D.audit('system', 'custody_record_auto_failed', 'operations', c, { error: String((e2 && e2.message) || e2) }); } }
    if (e === 'tasks' && String(out.status || '') === 'بانتظار الاعتماد') NT.taskFlow(code, Object.assign({}, out), 'review', u);   // مهمة اتسجلت وهي مستنية اعتماد
    if (e === 'offers' && String(out.status || '') === 'جديد') NT.offerTask('new', code, out, u);   // مهمة من الشغل الحقيقي: طلب جديد لمسؤول العمليات
    if (e === 'offers' && String(out.status || '') === 'مرسل للعميل') NT.offerTask('sent', code, out, u);   // عرض سعر مبعوت: مهمة متابعة
    if (e === 'ledger') NT.payment(code, out, u);   // المرحلة ١: دفعة مسجلة — الطرف المعني + المالية (المعلقة لا تُرسل للطرف)
    if (e === 'shortages') NT.shortAsk(code, out, u);   // التوسعة: بلاغ عجز جديد لأصحاب القرار
    if (e === 'incidents') NT.incident(code, out, u);   // التوسعة: بلاغ/حادث جديد للإدارة + مسؤول المتابعة
    if (e === 'drivers') NT.newDriver(code, out, u);   // التوسعة: سائق جديد
    if (e === 'expenses') NT.expenseAsk(code, out, u);   // التوسعة: مصروف جديد بانتظار اعتماد
    // OPERATING-UNIT-CODE (قرار محمد ٢٩ ديسمبر): كود الوحدة بيتولد عند أول إسناد ويتحفظ على النقلة.
    if (e === 'operations') { try { require('./truckunit').assign(code, { user: u }); } catch (e6) { require('./procsafe').note('swallowed_read', e6, { where: 'server.js:5238' }); } }
    if (ntl) return send(res, 200, { code, trailer: out.trailer });
    if (e === 'operations' && String(out.approval_note || '').startsWith('DUAL|')) NT.opDual(Object.assign({ code, created_by: u.username }, out), 'created', u);
    if (e === 'operations' && (!out.approval || SK.isApproved(out.approval))) { try { TR.ensureLink(code, u.username); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5241' });} }
    // 2026-12-19 (قرار محمد، بند ٣): نوع شحن المستندات ورسومها بيتنسخوا من الطلب على النقلة أول ما تتفتح
    if (e === 'operations' && out.offer) { try { require('./origdocs').fromOffer(code, K.computeAll().maps.off.get(String(out.offer))); } catch (er) { console.error('odocs fromOffer', er && er.message); } }
    // DEAD-GUARDS-NEVER-WIRED (2026-12-25): نفس الفحص وقت إنشاء النقلة (warngate افتراضي off ⇒ محايد).
    if (e === 'operations' && out.truck) {
      const _og2 = require('./ownergate').checkTruck(String(out.truck));
      if (_og2 && _og2.ok === false && _og2.enforce) throw bad('بيانات مالك العربية ناقصة: ' + (_og2.violations || []).map((v) => v.ar).join(' · '));
    }
    // DEAD-EXPORT-OFFER-ALERT (٢٥ ديسمبر ٢٠٢٦): notifyNewOffer كانت مكتوبة ومصدّرة في ops/offeralert.js وصفر نداءات —
    //   طلب جديد كان بيوصل جرس التطبيق بس، فممكن يقعد ساعات من غير ما حد في التشغيل يشوفه. التنبيه fire-and-forget
    //   (فشل التليجرام مايفشّلش إنشاء الطلب).
    // 2026-12-25 (أمر محمد · رسالة 253497027): التنبيه المكرر اتشال من هنا. التنبيه الوحيد على الطلب
    // الجديد بقى في createOffer (فوق)، والسطر ده كان بيرمي ReferenceError: existing is not defined
    // فكل POST /api/offers كان بيرجع 500 بعد ما الطلب يتسجل فعلًا. منطق منع التكرار نفسه ما اتلمسش.
    if (e === 'operations' && out.driver) NT.driverAssigned(code, out, u);   // إشعار السواق: نقلة جديدة اتسندت له
    if (e === 'operations') NT.tripParty(code, out, u);
    if (e === 'operations') { try { bolAutoTry(code, u, 'create'); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:5257' });} }   // bol-auto
    if (e === 'operations' && out.qty_review === M.QTY_WAIT) qtyAsk(u, code, out.tons, K.calcUnit(full));
    if (e === 'rent_bills') { if (out.review === M.RB_WAIT) NT.safe(() => NT.notify(NT.staffExact(['acc_mgr', 'admin']), { title: 'فاتورة إيجار بانتظار الاعتماد', body: `${u.name || u.username} سجّل فاتورة إيجار على النقلة ${out.operation} عن الفترة ${out.from_date} ← ${out.to_date}. اعتمدها أو ارفضها.`, url: '/staff/#/rent_bills/' + code, tag: code , type: 'billing'})); else { const o = K.computeAll().maps.ops.get(out.operation); if (o) require('./rent').announce(o, Object.assign({ code }, out)); } }
    if (e === 'ledger' && out.review === 'بانتظار الاعتماد') NT.safe(() => NT.notify(NT.staffExact(['acc_mgr', 'admin']).filter(id => id !== u.id), { title: 'قيد بانتظار الاعتماد', body: `${u.name || u.username} سجّل ${out.type || 'قيد'} (${out.net ?? out.amount ?? ''}) لـ ${out.party || ''}. يحتاج اعتماد شخص آخر.`, url: '/staff/#/ledger', tag: 'ledrev-' + code , type: 'billing'}));
    if (e === 'custody' && out.review === K.CU_WAIT) NT.safe(() => NT.notify(NT.staffExact(['acc_mgr', 'admin']), { title: 'عهدة بانتظار الاعتماد', body: `${u.name || u.username} سجّل عهدة ${out.amount} ${(() => { const o9 = K.computeAll().maps.ops.get(out.operation); return o9 ? (out.side === 'المورد فقط' ? o9.s_cur : o9.c_cur) : M.BASE_CUR; })()} على النقلة ${out.operation}. اعتمدها أو ارفضها.`, url: '/staff/#/custody/' + code, tag: code , type: 'billing'}));
    if (e === 'operations' && custOut && custOut.review === K.CU_WAIT) NT.safe(() => NT.notify(NT.staffExact(['acc_mgr', 'admin']), { title: 'عهدة بانتظار الاعتماد', body: `${u.name || u.username} سجّل عهدة ${custOut.amount} ${(() => { const o9 = K.computeAll().maps.ops.get(code); return o9 ? (custOut.side === 'المورد فقط' ? o9.s_cur : o9.c_cur) : M.BASE_CUR; })()} على النقلة ${code}. اعتمدها أو ارفضها.`, url: '/staff/#/custody/' + custCode, tag: custCode , type: 'billing'}));
    return send(res, 200, Object.assign({ code }, creditWarn ? { credit_warn: creditWarn } : {}));   // 2026-12-23: سبب بوابة الائتمان في الرد حتى وهو off/warn
  }
  // OFFER-WRITE-PATCH-404 (٣١ ديسمبر ٢٠٢٦): PATCH على صف **موجود** كان بيقع على ٤٠٤ «غير موجود» —
  //   يعني اللي بيكتب بـPATCH بياخد «الحاجة مش موجودة» وهي موجودة، ويدوّر في المكان الغلط.
  //   الصح: ٤٠٥ Method Not Allowed + ترويسة Allow تسمّي الطريقة الشغالة (PUT).
  if (method === 'PATCH' && p[1]) {
    let _exists = false;
    try { _exists = !!D.getRow(e, p[1]); } catch (err) { require('./procsafe').note('swallowed_read', err, { where: 'server.js:5270' }); _exists = false; }
    if (_exists) {
      try { res.setHeader('Allow', 'PUT, GET'); } catch (err) { require('./procsafe').note('swallowed_read', err, { where: 'server.js:5272' }); }
      throw new HttpErr(405, 'تعديل ' + e + ' بيتم بـPUT على /api/' + e + '/' + p[1] + ' — الطريقة PATCH مش مدعومة.');
    }
  }
  if (method === 'PUT' && p[1]) {
    const ex = D.getRow(e, p[1]);
    let b;
    if (!def.update.includes(u.role)) {
      // 2026-12-12 (EX-092): تحويل طلب معتمد لأمر شغل من مدير التشغيل — مسار ضيق بدل توسيع offers.update
      if (!(e === 'offers' && u.role === 'operations')) throw forbid();
      if (!ex || hideRow(ex)) throw nf();
      if (!SK.isApproved(ex.approval)) throw bad('الطلب غير معتمد بعد — تلزم موافقة الإدارة قبل تحويله إلى أمر شغل.');
      b = await readBody(req, 20000);
      const _ks = Object.keys(b || {});
      if (_ks.length !== 1 || b.status !== 'تم الاتفاق') throw forbid('مدير التشغيل يقدر يعمل خطوة واحدة فقط على الطلب: تحويله لأمر شغل بعد الاعتماد.');
    } else { if (!ex || hideRow(ex)) throw nf(); b = await readBody(req); }
    // CRM-WIN-AUTOCONVERTS-CLIENT (٣١ ديسمبر ٢٠٢٦): «تم الفوز» كانت بتعمل عميل تلقائي من غير عرض سعر
    //   ومن غير خطوة تحويل — يعني طرف جديد بيتخلق في الحسابات بمجرد ما حد يغيّر مرحلة. القرار بقى:
    //   الفوز بيسجّل المرحلة بس، والتحويل لعميل بيبقى بزر «تحويل إلى عميل» (POST /api/leads/<code>/convert)
    //   اللي بيتحقق من نوع العميل والهوية. تحويل صريح من نفس الراوت مسموح بـconvert:true من اللي عنده صلاحية.
    let conv = null; if (e === 'leads' && b.stage === 'تم الفوز' && !ex.client) {
      if (b.convert !== true) {
        throw bad('«تم الفوز» بتسجّل المرحلة بس ومش بتنشئ عميل. لو عايز تحوّله لعميل استخدم زر «تحويل إلى عميل» (أو ابعت convert:true مع client_type).');
      }
      if (!M.entities.parties.create.includes(u.role)) throw forbid('تحويل العميل المحتمل لعميل تحتاج صلاحية تسجيل العملاء');
      if (ex.stage === 'مفقودة' && !('stage' in b)) throw bad('غيّر المرحلة أولاً');
      conv = ['عميل مباشر', 'عميل باطن'].includes(b.client_type) ? b.client_type : 'عميل مباشر';
      delete b.convert; delete b.stage;
    }
    { const _ig = require('./fieldgate').ignoredWrites((M.entities[e] || {}).fields, b, ex); if (_ig.length) throw bad(`الحقل «${_ig[0].l}» بيتحسب جوه النظام ومش بيتعدل من الواجهة${_ig.length > 1 ? ' (+' + (_ig.length - 1) + ' حقل تاني)' : ''} — مفيش حفظ.`); }   // 2026-12-21 (قرار محمد): راوت مايحفظش مايقولش «تم»
    // 2026-12-23 (UJ-CLOSE-06-1): الصلاحية قبل الشروط — كان docGateOp بيرمي 400 (توثيق العربية)
    // قبل فحص الدور، فدور operations كان بياخد سبب غلط بدل 403 «القفل المالي للحسابات أو الإدارة فقط».
    if (e === 'operations' && String(b.status || '') === 'مقفلة مالياً' && !FIN_CLOSE_ROLES.includes(String(u.role || ''))) throw forbid('القفل المالي للحسابات أو الإدارة فقط');
    // 2026-12-31 (قرار محمد 319276076): وقف العربية قبل بوابة التوثيق — نفس ترتيب مسار الإنشاء.
    if (e === 'operations' && b && String(b.truck || '').trim()) {
      try { require('./truckgate').assertAssign(b.truck, ex ? ex.truck : null, { user: u && u.username, op: (ex && ex.code) || p[1] || null, path: 'server:update' }); }
      catch (_tg) { if (_tg && _tg.status === 400) throw bad(_tg.message); throw _tg; }
    }
    if (e === 'operations') docGateOp(b, ex);   // DOCSCORE-ENFORCE: إسناد عربية/سواق تحت الحد = مرفوض
    delete b.client_type; const { out, after } = prepare(e, b, u, ex);
    // EXPENSE-EDIT-500 (٢ يناير ٢٠٢٧): كان `const patch` وبعدين بلوك المصروفات بيعمل `patch = _el2.patch`
    //   ⇒ TypeError: Assignment to constant variable ⇒ كل تعديل مصروف بيرجع ٥٠٠ ومفيش كتابة.
    let patch = {}; for (const k of Object.keys(out)) if (String(ex[k] ?? '') !== String(out[k] ?? '')) patch[k] = out[k];
    // GPS-NUMBER-BY-OPS (٣٠ ديسمبر ٢٠٢٦): رقم جهاز التتبع بيتغيّر من المكتب بسبب مكتوب + سطر تدقيق.
    // القيمة بتغذّي نسبة التوثيق وبوابة الإسناد (docscore: gps_no)، فالتغيير لازم يكون مكتوب ومُسجَّل.
    if (e === 'trucks' && 'gps_no' in patch) {
      const _gpsReason = String(b.reason || b.gps_reason || '').trim();
      if (_gpsReason.length < 3) throw bad('تغيير رقم جهاز التتبع محتاج سبب مكتوب (٣ حروف على الأقل) في reason.');
      D.audit(u.username, 'truck_gps_no', 'trucks', p[1], { from: ex.gps_no || null, to: patch.gps_no || null, reason: _gpsReason.slice(0, 300) });
    }
    // DEAD-GUARDS-NEVER-WIRED (2026-12-25): قفل حق صاحب العربية بيتسأل عند أي تعديل على النقلة.
    // warngate('ownerlock') افتراضي off ⇒ السلوك النهاردة بالحرف لحد ما المفتاح يتفتح.
    // TRAILER-TYPE-MANDATORY (قرار محمد ٢٩ ديسمبر ٢٠٢٦): تعديل مقطورة لنوع فاضي = رفض كمان.
    if (e === 'trailers' && ('type' in patch) && !String(patch.type || '').trim()) throw bad('نوع المقطورة إجباري — مش ينفع يتشال.');
    if (e === 'operations' && Object.keys(patch).length) require('./ownerlock').guardChange(p[1], Object.keys(patch), u);
    // DEAD-GUARDS-NEVER-WIRED (2026-12-25): فحص بيانات مالك العربية وقت إسناد عربية جديدة أو مختلفة.
    // warngate('ownergate') افتراضي off ⇒ checkTruck بيرجع ok:true فمفيش منع.
    // TRUCK-TWO-PLATES-REQUIRED على التعديل كمان: تغيير العربية لعربية محتاجة مقطورة ومفيهاش = مرفوض
    if (e === 'operations' && ((patch.truck && String(patch.truck) !== String(ex.truck || '')) || ('trailer_code' in patch))) {
      const _tu = require('./truckunit');
      const _chk = _tu.decide(String(patch.truck || ex.truck || ''), { user: u });
      if (_chk.action === 'block') { try { D.audit(u.username, 'truck_unit_blocked', 'operations', p[1], { code: _chk.code, truck: String(patch.truck || ex.truck || ''), on: 'patch', mode: _tu.cfgMode() }); } catch (e1) { require('./procsafe').note('swallowed_write', e1, { where: 'server.js:5331' }); } throw bad(_chk.why); }
    }
    if (e === 'operations' && patch.truck && String(patch.truck) !== String(ex.truck || '')) {
      const _og = require('./ownergate').checkTruck(String(patch.truck));
      if (_og && _og.ok === false && _og.enforce) throw bad('بيانات مالك العربية ناقصة: ' + (_og.violations || []).map((v) => v.ar).join(' · '));
    }
    if (e === 'offers') { const _ct = require('./creditterms').guardPatch(u, patch); if (_ct) throw new HttpErr(_ct.status || 403, _ct.message); }   // بند ٤١٣: الآجل والقسط بصلاحية credit_terms للستاف بس
    // ORDER-FLOW-2026-12-29 (قرار محمد ٢٩ ديسمبر): مفيش تسعير لطلب وثائق عميله ما عدّتش —
    // البوابة على نقطة الكتابة نفسها (السعر)، مش على الشاشة. تجاوز الأدمن بسبب مكتوب بيتسجل.
    if (e === 'offers') require('./orderflow').assertPricing(p[1], patch, u, b);
    if (e === 'tasks') { const _g = TRV.guard(ex, patch, u); if (_g) throw new HttpErr(_g.status, _g.message); }
    if (e === 'tasks') { const _pg = require('./taskproof').block(ex, patch); if (_pg) throw new HttpErr(_pg.status, _pg.message); }   // بوابة الإثبات: بانتظار الاعتماد من غير دليل = مرفوض   // 409: المراجع ليس صاحب المهمة
    if (e === 'ledger' && SK.isApproved(ex.review) && Object.keys(patch).length) throw bad('القيد معتمد ولا يمكن تعديله. التصحيح بقيد عكسي أو إلغاء بسبب.');   // p57: منع تعديل القيد المعتمد
    if (e === 'custody' && String(ex.void || '') !== 'نعم' && !['بانتظار الاعتماد', 'مرفوضة'].includes(String(ex.review || '')) && Object.keys(patch).length) throw bad('العهدة معتمدة ولا يمكن تعديلها. التصحيح بإلغاء بسبب أو قيد عكسي.');   // 2026-12-09: منع تعديل العهدة المعتمدة
    if (e === 'expenses') { const _mg = require('./moneyguard').expenseEditBlocked(ex, patch); if (_mg) throw bad(_mg); }   // بند ٦: مصروف معتمد ما يتعدل
    // EXPENSE-LIMIT-BYPASS-ON-APPROVE (٢ يناير ٢٠٢٧): رفع المبلغ فوق السقف بيمر بنفس الفحص —
    // مش يتعدّل ويعدّي. غير المخوّل ⇒ بيرجع «بانتظار الاعتماد» زي مسار الإنشاء بالحرف.
    if (e === 'expenses') { const _el2 = require('./expenselimit').applyEditLimit(ex, patch, u); patch = _el2.patch; if (_el2.escalated) { try { D.audit(u.username, 'expense_edit_above_cap', 'expenses', p[1], { cap: _el2.cap, role: require('./expenselimit').roleOf(u) }); } catch (e2) {} } }   // بند ٦: مصروف معتمد ما يتعدل
    if (e === 'shortages') { const _sg = require('./moneyguard').shortageEditBlocked(ex, patch); if (_sg) throw bad(_sg); }   // بند ٦: عجز اتقرر فيه ما يتعدلش مبلغه/طرفه/تاريخه
    let ntl = null; if (e === 'trucks' && b.new_trailer) { if (ex.trailer && !('trailer' in patch)) throw bad('القاطرة مربوطة بمقطورة بالفعل. افصلها الأول وبعدين ضيف المقطورة الجديدة.'); ntl = newTrailerFor(b, u, Object.assign({}, ex, out)); }
    D.tx(() => { if (ntl) { patch.trailer = D.insert('trailers', ntl, u.username); D.audit(u.username, 'trailer_new', 'trailers', patch.trailer, { truck: p[1], plate: ntl.plate }); } if (Object.keys(patch).length) { D.update(e, p[1], patch, u.username); } if (e === 'operations' && Object.keys(patch).length) { try { if (EXT_MEV) EXT_MEV.fromPatch(p[1], patch, ex, u); } catch (e1) { require('./procsafe').note('swallowed_read', e1, { where: 'server.js:5348' });} } if (after) after(p[1]); });
    if (e === 'operations' && Object.keys(patch).length) { try { require('./truckunit').assign(p[1], { user: u, truck: patch.truck, trailer: ('trailer_code' in patch) ? patch.trailer_code : undefined, driver: patch.driver }); } catch (e7) { require('./procsafe').note('swallowed_read', e7, { where: 'server.js:5349' }); } }   // OPERATING-UNIT-CODE: الكود بيتجدد لو القاطرة/المقطورة اتغيرت، ويثبت لو السواق اتغير
    if (e === 'tasks') { try { TRV.after(ex, patch, u); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:5350' });} }   // سجل المراجعة append-only + reviewed_at
    if (e === 'operations') { try { bolAutoTry(p[1], u, 'update'); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:5351' });} }   // bol-auto
    if (e === 'operations') { try { require('./stages').syncFromStatus(p[1], { user: (u && u.username) || 'system', role: (u && u.role) || 'system', source: 'operations.update' }); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:5352' }); require('./notifyfail').record({ module: 'stages.syncFromStatus', error: String((e2 && e2.message) || e2) }); } }
    if (e === 'operations') { try { require('./stages').syncMoneyStage(p[1], { user: (u && u.username) || 'system', role: (u && u.role) || 'system' }); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:5353' }); require('./notifyfail').record({ module: 'stages.syncMoneyStage', ref: String(p[1] || '') }, e2); } }   // أي حالة فلوس بتتغير لازم تسجل حدث مرحلة
    if (e === 'operations' && 'status' in patch) NT.tripStage(p[1], patch.status, u);
    // 2026-12-23 (قرار محمد): تفعيل «نعم» على نقلة موجودة بيعمل سجل العهدة فورًا — نفس مسار الإنشاء
    if (e === 'operations' && String(patch.has_custody || '') === 'نعم') { try { require('./custodyflow').ensureRecord(p[1], u); } catch (e2) { D.audit('system', 'custody_record_auto_failed', 'operations', p[1], { error: String((e2 && e2.message) || e2) }); } }
    if (e === 'operations' && patch.driver && String(patch.driver) !== String(ex.driver || '')) NT.driverAssigned(p[1], Object.assign({}, ex, out), u);   // إشعار السواق: النقلة اتسندت له أو اتغيّرت
    if (e === 'operations' && patch.driver && String(patch.driver) !== String(ex.driver || '')) NT.tripParty(p[1], Object.assign({}, ex, out), u);
    if (e === 'tasks' && patch.assignee && patch.assignee !== ex.assignee) NT.taskAssigned(p[1], Object.assign({}, ex, out), u);   // المرحلة ١: إعادة تعيين المهمة لمستخدم تاني
    if (e === 'tasks' && String(patch.status || '') === 'بانتظار الاعتماد' && String(ex.status || '') !== 'بانتظار الاعتماد') NT.taskFlow(p[1], Object.assign({}, ex, out), 'review', u);   // مهمة دخلت بانتظار الاعتماد: إشعار للمدير
    if (e === 'offers' && String(patch.status || '') === 'مرسل للعميل' && String(ex.status || '') !== 'مرسل للعميل') NT.offerTask('sent', p[1], Object.assign({}, ex, out), u);   // عرض سعر اتبعت: مهمة متابعة
    if (e === 'incidents' && patch.status && ['تم الحل', 'مغلق بدون حل'].includes(String(patch.status)) && String(ex.status || '') !== String(patch.status)) NT.incidentClosed(p[1], Object.assign({}, ex, out), u);   // التوسعة: البلاغ اتقفل
    if (e === 'operations' && patch.qty_review === M.QTY_WAIT) qtyAsk(u, p[1], out.tons, K.calcUnit(Object.assign({}, ex, out)));
    if (e === 'operations' && ('load_weight' in patch || 'unload_weight' in patch)) {
      const mOp = Object.assign({}, ex, out);
      if (mOp.load_weight != null && mOp.load_weight !== '' && mOp.unload_weight != null && mOp.unload_weight !== '') {
        const diff = K.round2(K.N(mOp.load_weight) - K.N(mOp.unload_weight));
        if (diff > 0) {
          D.audit(u.username, 'weight_shortage', 'operations', p[1], { load_weight: mOp.load_weight, unload_weight: mOp.unload_weight, diff });
          NT.safe(() => {
            const c2 = K.computeAll(); const o2 = c2.maps.ops.get(p[1]);
            const msg = { title: 'تنبيه عجز وزن في الرحلة', body: `النقلة ${p[1]}: وزن التحميل ${mOp.load_weight} طن، التفريغ ${mOp.unload_weight} طن (عجز ${diff} طن).`, url: '/staff/#/operations/' + p[1], tag: 'wdiff-' + p[1] };
            const ids = new Set(NT.staff(['operations', 'acc_mgr', 'admin']));
            if (o2) {
              for (const partyCode of [o2.client, o2.supplier, o2._o1, o2._o2].filter(Boolean)) {
                for (const usr of D.db.prepare("SELECT id FROM users WHERE role='portal' AND active=1 AND party=?").all(partyCode)) ids.add(usr.id);
              }
              const dr = c2.maps.drv.get(o2.driver);
              for (const agCode of [dr && dr.agent, o2.supplier && c2.maps.par.get(o2.supplier)?.agent].filter(Boolean)) {
                const ag = D.db.prepare('SELECT user_id FROM agents WHERE code=? AND user_id IS NOT NULL').get(agCode);
                if (ag) ids.add(ag.user_id);
              }
            }
            NT.notify([...ids], msg);
          });
        }
      }
    }
    if (conv) { const c = leadToClient(D.getRow('leads', p[1]), conv, u); const sy = syncLeadOffers(p[1], 'تم الفوز', u); return send(res, 200, { ok: true, changed: Object.keys(patch).concat('stage'), client: c, offers: sy.moved, offer_warn: sy.warn }); }
    if (e === 'leads' && 'stage' in patch) { const sy = syncLeadOffers(p[1], patch.stage, u, patch.reason || ex.reason); return send(res, 200, { ok: true, changed: Object.keys(patch), offers: sy.moved, offer_warn: sy.warn }); }
    // OFFER-ACCEPT-E2E-FIXTURE (٢ يناير ٢٠٢٧): الكود كان بيتصدر ويتسجّل في التدقيق، لكن المسار بيرد
    //   `{ok, changed}` بس — فالشاشة (offerMove) كانت بتقرا `_res.agreement_code` من غير ما توصله أبدًا.
    //   القيمة كانت بتتحسب في مكان والقراءة من مكان تاني. الرد بقى بيحمل حالة الكود لما يتصدر.
    const _resp = { ok: true, changed: Object.keys(patch) };
    if (e === 'offers' && out && out.agreement_code) {
      _resp.agreement_code = out.agreement_code;
      _resp.agreement_code_expires_min = out.agreement_code_expires_min;
      _resp.agreement_code_sent = out.agreement_code_sent;
      _resp.agreement_code_reason = out.agreement_code_reason;
    }
    return send(res, 200, _resp);
  }
  if (method === 'DELETE' && p[1]) {
    // السجلات المالية والتشغيلية لا تُحذف: تُلغى بسبب وتفضل في السجل
    if (e === 'ledger') throw bad('القيود المالية لا تُحذف. استخدم (إلغاء القيد) مع كتابة السبب، والقيد يفضل ظاهر في السجل.');
    if (e === 'operations') throw bad('العمليات لا تُحذف. غيّر الحالة إلى (ملغاة) مع كتابة سبب الإلغاء.');
    if (!def.del.length) throw forbid('الحذف مقفول بقرار المالك (110220055) — استخدم الإلغاء أو التعطيل بدل الحذف'); if (!def.del.includes(u.role)) throw forbid('الحذف لمدير النظام فقط'); const ex = D.getRow(e, p[1]); if (!ex) throw nf();
    if (e === 'expenses' && ex.status === 'معتمد') throw bad('المصروف المعتمد لا يُحذف. استخدم (إلغاء المصروف) مع كتابة السبب.');
    if (e === 'offers' && D.db.prepare('SELECT COUNT(*) c FROM supplier_quotes WHERE offer=?').get(p[1]).c) throw bad('لا يمكن حذف طلب عليه عروض أسعار موردين. غيّر حالته إلى (ملغي) بدلاً من الحذف.');
    if (e === 'parties' && D.db.prepare('SELECT COUNT(*) c FROM supplier_quotes WHERE supplier=?').get(p[1]).c) throw bad('لا يمكن الحذف: المورد عليه عروض أسعار مسجّلة. غيّر الحالة إلى غير نشط بدلاً من الحذف.');
    if (e === 'parties') { const n = D.db.prepare('SELECT COUNT(*) c FROM operations WHERE supplier_snap=? OR owner1_snap=? OR owner2_snap=?').get(p[1], p[1], p[1]).c; if (n) throw bad(`لا يمكن الحذف: الطرف مورد أو مالك في ${n} عملية. غيّر الحالة إلى غير نشط بدلاً من الحذف.`); }
    if (e === 'parties') { const ua = D.db.prepare("SELECT username FROM users WHERE party=? AND COALESCE(active,1)=1").all(p[1]).map((r) => r.username); if (ua.length) throw bad(`لا يمكن الحذف: الطرف عليه حساب دخول (${ua.join('، ')}). عطّل الحساب أو اربطه بطرف آخر الأول، أو غيّر حالة الطرف إلى غير نشط بدل الحذف.`); }   // 2026-12-10: حساب بوابة مربوط بطرف لا يوقف الحذف قبل ذلك
    for (const [oe, od] of Object.entries(M.entities)) for (const f of od.fields) if (f.ref === e && !f.computed) { const n = D.db.prepare(`SELECT COUNT(*) c FROM "${oe}" WHERE "${f.k}"=?`).get(p[1]).c; if (n) throw bad(`لا يمكن الحذف: مرتبط بـ ${n} سجل في (${od.title}). غيّر الحالة إلى غير نشط بدلاً من الحذف.`); }
    D.tx(() => { D.remove(e, p[1], u.username); if (e === 'offers') D.db.prepare('DELETE FROM offer_prices WHERE offer=?').run(p[1]); }); EX.removeAttachmentsFor(e, p[1]); return send(res, 200, { ok: true });
  }
  throw nf();
}

// ---------- static ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8', '.wasm': 'application/wasm', '.otf': 'font/otf', '.ttf': 'font/ttf', '.map': 'application/json' };
// أربعة تطبيقات تُثبَّت كلٌّ بأيقونته من مسارها: /client/ و /supplier/ و /driver/ و /staff/ (نفس الواجهة، تتكيف حسب الحساب)
const APPS = { client: 'العملاء', supplier: 'الموردين', driver: 'السائقين', staff: 'الموظفين', agent: 'الوكلاء' };
// أسماء مخصوصة لبعض التطبيقات (التاب وشاشة الموبايل)
const APP_TITLE = { staff: 'نظام الإدارة' }, APP_SHORT = { staff: 'للأعمال' };
const brand = () => { const S0 = D.getSettings(); return String(S0.brand_name || '').trim() || String(S0.company_name || '').trim().split(/\s+/)[0] || 'النظام'; };
const ICON_V = '2026-11-04d';   // رقم نسخة الأيقونات: يتغير مع أي أيقونة جديدة حتى يجلبها المتصفح والتطبيق المثبت من جديد (الرابط القديم مخزن أسبوعًا في المتصفح وسنة في الـ CDN)
function manifest(app) {
  // 2026-12-15 (main): المانيفست يغطي 'site' أيضًا حتى تبقى الصفحة الرئيسية قابلة للتثبيت،
  // وأيقونة maskable بقت من ملف الـmaskable المخصوص (كانت نفس الأيقونة العادية بتعلّم maskable).
  const key = app === 'site' ? 'site' : app;
  const isSite = app === 'site';
  const nm = isSite ? brand() : `${brand()} — ${APP_TITLE[app] || APPS[app]}`;
  const sh = isSite ? brand() : `${brand()} ${APP_SHORT[app] || APPS[app]}`;
  return { id: isSite ? '/' : `/${app}/`, name: nm, short_name: sh, start_url: isSite ? '/' : `/${app}/`, scope: isSite ? '/' : `/${app}/`, display: 'standalone', orientation: 'portrait', dir: 'rtl', lang: 'ar', background_color: '#F3F8FA', theme_color: '#0B2240',
    icons: [{ src: `/icons/${key}-192.png?v=${ICON_V}`, sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: `/icons/${key}-512.png?v=${ICON_V}`, sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: `/icons/${key}-maskable-192.png?v=${ICON_V}`, sizes: '192x192', type: 'image/png', purpose: 'maskable' }, { src: `/icons/${key}-maskable-512.png?v=${ICON_V}`, sizes: '512x512', type: 'image/png', purpose: 'maskable' }] };
}
// 2026-12-15: الصفحة الرئيسية كانت من غير مانيفست (الكومنت <!--manifest--> يبقى كما هو)
const SITE_MANIFEST_TAG = '<link rel="manifest" href="/app-manifest/site.json">';
const SEC = (driver) => ({ 'Strict-Transport-Security': 'max-age=31536000', 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': driver ? 'no-referrer' : 'strict-origin-when-cross-origin', 'Permissions-Policy': 'geolocation=(self)',
  // الخريطة تحمّل صورها من OpenStreetMap، وزر الدخول بجوجل يحمَّل من accounts.google.com
  'Content-Security-Policy': "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style; frame-src https://accounts.google.com/gsi/; connect-src 'self' https://accounts.google.com/gsi/; img-src 'self' data: blob: " + tileCsp() + "; media-src 'self' blob: data:" });
// نسخ الويب من التطبيقات (/app/client/ و /app/partner/): Flutter يحتاج wasm، وخطوط جوجل للعربي، وبلاطات الخريطة بـ fetch
let TILE_CSP_AT = 0, TILE_CSP_V = 'https://tile.openstreetmap.org https://*.tile.openstreetmap.org';
function tileCsp() {   // p54h46: مزود الخرائط من إعدادات السيرفر (كاش 60 ثانية، فتغيير المزود لا يحتاج إصدارًا)
  if (Date.now() - TILE_CSP_AT < 60000) return TILE_CSP_V;
  try { const u = new URL(String(D.getSettings().tile_url || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png').replace('{z}', '0').replace('{x}', '0').replace('{y}', '0')); const host = u.host; const parts = host.split('.'); const wild = parts.length > 2 ? 'https://*.' + parts.slice(-2).join('.') : null; TILE_CSP_V = 'https://' + host + (wild ? ' ' + wild : ''); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5436' });}
  TILE_CSP_AT = Date.now(); return TILE_CSP_V;
}
const webappCsp = () => "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' blob: https://fonts.gstatic.com " + tileCsp() + "; img-src 'self' data: blob: " + tileCsp() + "; worker-src 'self' blob:";
// رقم نسخة الأصول (app.js / style.css / sw.js) يتولّد تلقائيًا من محتوى الملفات: أي نشر جديد يغيّر الرقم فالمتصفح لا يقدر أن يبقى على النسخة القديمة. يُستخدم في روابط الأصول وفي /api/version.
// 2026-12-21: دليل النسخة — sha الجيت من شجرة النشر.
const BUILD_SHA = (() => {
  // 2026-12-22: برود بيتنشر بملفات من غير .git، فـgit rev-parse بيرجع null ونفقد مصدر الحقيقة الوحيد.
  //   الترتيب مقصود: git أولًا (الأدق)، وبعده .deployed_commit (اللي المفروض سكربت النشر يكتبه)،
  //   و.deployed_sha آخر خيار لأنه أثبت إنه بيكدب (فضل 6b9c387b بعد نشرة 6b4d42c0).
  const fs2 = require('node:fs'); const path2 = require('node:path');
  const rd = (p) => { try { const v = String(fs2.readFileSync(p, 'utf8')).trim(); return v ? v.slice(0, 10) : null; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5447' }); return null; } };
  try { const g = String(require('node:child_process').execSync('git rev-parse HEAD', { cwd: __dirname, timeout: 2000 })).trim(); if (g) return g.slice(0, 10); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5448' });}
  return rd(path2.join(__dirname, 'hbuilds', '.deployed_commit')) || rd(path2.join(__dirname, 'hbuilds', '.deployed_sha')) || null;
})();
const assetV = (() => { let v = null, stamp = null; return () => {
  // ASSETV-MTIME (٢٩ ديسمبر ٢٠٢٦): الرقم كان بيتحسب مرة واحدة لكل عملية، فأي ملف بيتغيّر بدون إعادة تشغيل
  //   كان بيفضل بنفس الـ?v= — والمتصفح يخدم النسخة القديمة. بقى بيتحسب من جديد لما mtime يتغيّر.
  let _mt = ''; try { _mt = String(fs.statSync(path.join(__dirname, 'public', 'app.js')).mtimeMs); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5454' }); }
  if (v && stamp === _mt) return v; stamp = _mt;
  // 2026-12-14 (قرار محمد عبر main): البصمة تُحسب من محتوى الملفات الفعلي على القرص، وليس من release-files.json —
  // المانيفست يتحدث وقت الريلِيز فقط، فأي تعديل بين الريلِيزات كان يخرج بنفس اسم الملف + كاش immutable = المستخدم لا يرى التعديل أبدًا.
  const _c = require('node:crypto');
  const _h = (rel) => { try { return _c.createHash('sha1').update(fs.readFileSync(path.join(__dirname, rel))).digest('hex'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5459' }); return null; } };
  try {   // p54h44: رقم النسخة = بصمة كل الملفات المشحونة، ونفسها من المحتوى الحقيقي
    // SCHEMA-FINGERPRINT (٢٩ ديسمبر ٢٠٢٦): الحساب انتقل لـassetv.js عشان التيست يقدر يغطيه، ونفس السلوك بالحرف.
    const _av = require('./assetv').compute(__dirname);
    if (_av) { v = _av; return v; }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5464' });}
  try { v = _c.createHash('sha1').update(['app.js', 'style.css'].map((n) => _h(path.join('public', n)) || '').concat([_h(path.join('templates', 'sw.js')) || '']).join('|')).digest('hex').slice(0, 10); return v; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5465' }); return null; }
}; })();
// بند ٤٧ (محور ١): ملفات النقطة (.htaccess وأخواتها) ونسخ -backup لا تُقدَّم. .well-known مستثنى.
function hiddenPath(req, res, url) {
  let d = url.pathname; try { d = decodeURIComponent(d); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5469' });}
  if (!/(^|\/)\.(?!well-known(\/|$))/.test(d) && !/-backup-\d{6,}[^\/]*$/i.test(d)) return false;
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found'); return true;
}
// بند ٤٧ (قرار ج): ملفات داخلية لا تُقدّم إلا بجلسة موظفين. share.html وreport.html شاشات عامة، وليست هنا.
const INTERNAL_PATH = /^\/(agents-roster\.json|aihq-agents\.json|plan4\.html|proto\/client\.html|partner-preview\/flutter\.js\.map|site-preview(-v1)?\/hq(\/.*)?)$/i;
function isStaffReq(req) { try { const u = getUser(req); return !!u && !EXT_ROLES_CK.includes(String(u.role)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5475' }); return false; } }
// TRIP-STAGES-WITH-VALUES (٢٨ ديسمبر ٢٠٢٦): instance واحدة عند الإقلاع — create() بتعمل DDL جوّاها.
const SV_STAGES = (() => {
  try {
    if (!require('fs').existsSync(require('path').join(__dirname, 'stagevalues.js'))) return null;
    return require('./stagevalues').create({ db: require('./db').db, now: require('./db').now, audit: require('./db').audit });
  } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'server.js:stagevalues' }); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:5481' });} return null; }
})();
if (SV_STAGES) { try { SV_STAGES.ensure(); } catch (e) { try { require('./procsafe').note('swallowed_write', e, { where: 'server.js:stagevalues.ensure' }); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:5483' });} } }
function internalPath(req, res, url) {
  let d = url.pathname; try { d = decodeURIComponent(d); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5485' });}
  d = path.posix.normalize(d.replace(/\\/g, '/'));
  if (!INTERNAL_PATH.test(d) || isStaffReq(req)) return false;
  return sendErr(res, 401, 'سجّل الدخول الأول.', 'Sign in first.'), true;
}
function serveStatic(req, res, url) {
  if (hiddenPath(req, res, url) || internalPath(req, res, url)) return;
  let pth = url.pathname; const seg = pth.split('/')[1];
  // PROD-TRAILING-SLASH (2026-12-22): /privacy/ و/how-we-work/ و/partners/ كانوا ٤٠٤ بينما /terms/ ٢٠٠.
  // بنطبّع المسار هنا مرة واحدة — أي مسار نضيف بينتهي بسلاش وله ملف .html بيتعامل زي نسخته من غير سلاش.
  try { pth = require('./trailingslash').normalize(pth, (rel) => fs.existsSync(path.join(PUB, rel)) || fs.existsSync(path.join(__dirname, 'templates', 'legal', rel))); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5495' });}
  // 2026-12-16: أسماء ملفات التطبيقات القديمة فيها '+' قبل رقم البيلد، وأي طرف في السكة
  //   يحوّله %2B فيرجع 404 على الموبايل. الأسماء الجديدة بـ'-'، والقديم يرجع يعمل من
  // الملف نفسه (alias) — لا نسخ ولا rename.
  // ٢٠٢٦-١٢-٣١ (قرار محمد عبر Main: «مش عاوز ملفات الـapk، كل التوجيه على جوجل بلاي»):
  //   مفيش ملفات تطبيقات على السيرفر. الأسماء القديمة الثابتة بتحوّل 301 على صفحة التطبيق في المتجر.
  if (req.method === 'GET' && /^\/download\/diziel-(client|partner|staff)\.(apk|aab)$/i.test(pth)) {
    const _pk = /diziel-(client|partner|staff)/i.exec(pth)[1].toLowerCase();
    const _pp = (require('./apkpage').PLAY || {})[_pk];
    res.writeHead(301, Object.assign(SEC(false), { Location: (_pp && _pp.on && _pp.url) ? _pp.url : '/download', 'Cache-Control': 'no-store' }));
    return res.end();
  }
  // ٢٠٢٦-١٢-٣١: مجلد ملفات التطبيقات مقفول — أي طلب قديم بيتحوّل على صفحة المتجر (أو صفحة التطبيقات).
  if (/^\/download\/apk\//i.test(pth)) {
    const _mk = /^\/download\/apk\/(client|partner|staff)\//i.exec(pth);
    const _mp = _mk ? (require('./apkpage').PLAY || {})[_mk[1].toLowerCase()] : null;
    res.writeHead(301, Object.assign(SEC(false), { Location: (_mp && _mp.on && _mp.url) ? _mp.url : '/download', 'Cache-Control': 'no-store' }));
    return res.end();
  }
  // EX-135 (2026-12-12): قراءة ملف بترمي (ELOOP/EACCES/ENOENT) مايصحّش تكسر العملية — 404 نضيف
  const sendFile = (p, hdrs) => {
    let body = null; try { body = fs.readFileSync(p, 'utf8'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5516' }); body = null; }
    if (body == null) { if (!res.headersSent) res.writeHead(404, Object.assign(SEC(false), { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })); return res.end('Not found'); }
    res.writeHead(200, hdrs); return res.end(body);
  };
  if (SEO.redirect(req, res, url)) return;   // الموقع العام على الدومين الأساسي (diziel.app) بعد ما يتوصّل
  if (req.method === 'GET' && /^\/t\/DZ[A-Z0-9]{10}\/?$/i.test(pth)) {   // 2026-12-18: صفحة التتبع العامة برقم الشحنة — بلا حساب، noindex
    const PTp = require('./pubtrack'); const _tk = pth.split('/')[2];
    if (require('./track').tooMany('pubtrackp|' + String((req.socket && req.socket.remoteAddress) || ''), 30)) { res.writeHead(429, { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' }); return res.end('<h1>محاولات كثيرة</h1>'); }
    const _d = PTp.payload(_tk);
    res.writeHead(_d ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    return res.end(_d ? PTp.page(_tk) : '<h1>رابط غير صالح</h1>');
  }
  if (req.method === 'GET' && /^\/r\/[A-Za-z0-9_-]{20,64}\/?$/.test(pth)) {   // BOL-RECEIVER-LINK (٢٩ ديسمبر ٢٠٢٦، قرار محمد): نسخة المستلم بلينك عام — من غير تسجيل دخول، وبينتهي مع قفل الصرف
    if (TR.tooMany('bolr|' + clientIp(req), 60)) return sendErr(res, 429, 'محاولات كثيرة، انتظر دقيقة', 'Too many attempts. Wait a minute.', { headers: { 'Retry-After': '60' } });
    const _out = require('./bolrecv').page(pth.split('/')[2], req);
    res.writeHead(_out.status, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' });
    return res.end(_out.html);
  }
  if (req.method === 'POST' && /^\/r\/[A-Za-z0-9_-]{20,64}\/?$/.test(pth)) {   // BOL-RECEIVER-LINK: المستلم بيسجل الاستلام من اللينك العام
    if (TR.tooMany('bolrp|' + clientIp(req), 30)) return sendErr(res, 429, 'محاولات كثيرة، انتظر دقيقة', 'Too many attempts. Wait a minute.', { headers: { 'Retry-After': '60' } }), true;
    const _chunks = []; let _size = 0;   // serveStatic متزامنة — بنقرا الجسم بالأحداث وبنرد لما يخلص
    req.on('data', (c) => { _size += c.length; if (_size > 2000000) { try { req.destroy(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5537' });} } else _chunks.push(c); });
    req.on('end', () => {
      let _b = {}; try { _b = JSON.parse(Buffer.concat(_chunks).toString('utf8') || '{}') || {}; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5539' }); _b = {}; }
      let _rec;
      try { _rec = require('./bolrecv').record(pth.split('/')[2], _b, req); }
      catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5542' }); _rec = { ok: false, code: 'RECORD_FAILED', status: 500, message: 'تعذّر تسجيل الاستلام' }; }
      try { res.writeHead(_rec.status || 200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(_rec)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5543' });}
    });
    req.on('error', () => { try { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end('{"ok":false}'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5545' });} });
    return true;
  }
  if (req.method === 'GET' && /^\/b\/[A-Za-z0-9-]{4,20}\/?$/.test(pth) && EXT_BOL && EXT_BOL.trackPage) {   // صفحة تتبع البوليصة من الـQR: عامة، أقل بيانات (مسار + مراحل + صلاحية النسخة)، ومحدودة بعدد المحاولات
    if (TR.tooMany('bolt|' + clientIp(req), 60)) return sendErr(res, 429, 'محاولات كثيرة، انتظر دقيقة', 'Too many attempts. Wait a minute.', { headers: { 'Retry-After': '60' } }), true;
    const html = EXT_BOL.trackPage(pth.split('/')[2]);
    const missing = !html || html.indexOf('غير موجودة بهذا الكود') >= 0;
    let bolBody = html || EXT_BOL.trackPage(null);
    if (missing) { try { const nfp = path.join(PUB, 'bol_notfound.html'); if (fs.existsSync(nfp)) bolBody = fs.readFileSync(nfp, 'utf8'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5553' });} }   // صفحة «الكود غلط» بالخانة والرجوع (2026-12-07)
    res.writeHead(missing ? 404 : 200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    return res.end(bolBody);
  }
  if (req.method === 'GET' && (pth === '/join' || pth === '/join/')) {   // 2026-12-08: صفحة الدعوة العامة
    const fj = path.join(PUB, 'join.html');
    if (fs.existsSync(fj)) {
      if (TR.tooMany('joinp|' + clientIp(req), 240)) return sendErr(res, 429, 'محاولات كثيرة، انتظر دقيقة', 'Too many attempts. Wait a minute.', { headers: { 'Retry-After': '60' } }), true;
      return sendFile(fj, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    }
  }
  if (req.method === 'GET' && /^\/w\/[A-Za-z0-9_-]{24,64}\/?$/.test(pth)) {   // 2026-12-08: صفحة تتبع للقراءة فقط بتوكن مشاركة
    const fqw = path.join(__dirname, 'private', 'trackpub.html');
    if (fs.existsSync(fqw)) {
      if (TR.tooMany('trkw|' + clientIp(req), 240)) return sendErr(res, 429, 'محاولات كثيرة، انتظر دقيقة', 'Too many attempts. Wait a minute.', { headers: { 'Retry-After': '60' } }), true;
      // PUBLIC-LINK-TOKEN-MISSING-RETURNS-200 (٢ يناير ٢٠٢٧): الصفحة كانت بتتقدم لأي توكن شكله صح — حتى لو
      //   مش موجود أو متلغي — لأن الفحص كان في الـAPI بس. التوكن بيتحقق هنا قبل أي حاجة، والفحص في السيرفر
      //   مش في الواجهة: مفيش صفحة ولا بيانات بتوصل قبل التحقق.
      let _wtl = null;
      try { _wtl = TR.watchOf(String(pth).replace(/^\/w\//, '').replace(/\/+$/, '')); } catch (e) { _wtl = null; }
      if (!_wtl || _wtl.revoked) return sendErr(res, 404, 'رابط التتبع غير صالح أو تم إيقافه. اطلب رابط جديد من الشركة.', 'This tracking link is invalid or has been stopped.', { headers: { 'X-Robots-Tag': 'noindex' } }), true;
      return sendFile(fqw, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    }
  }
  if (req.method === 'GET' && (/^\/track\/[A-Za-z0-9_-]{3,24}\/?$/.test(pth) || (pth === '/track.html' && url.searchParams.has('c')))) {   // 2026-12-08: صفحة التتبع العامة بالكود/الـQR — بدون تسجيل دخول، حركة الشحنة بس
    const fq = path.join(__dirname, 'private', 'trackpub.html');
    if (fs.existsSync(fq)) {
      if (TR.tooMany('trkq|' + clientIp(req), 120)) return sendErr(res, 429, 'محاولات كثيرة، انتظر دقيقة', 'Too many attempts. Wait a minute.', { headers: { 'Retry-After': '60' } }), true;
      return sendFile(fq, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
    }
  }
  // بند 169: صفحة الشروط الحقيقية (public/terms.html) بدل الصفحة المولّدة للـSEO —
  // والـnoindex مقصود لحد مراجعة المحامي المصري للنص (إصدار ٢).
  // FND-04 (2026-12-22): صفحة الشروط كانت بتتبعت خام، فـ__ADDR__ كان بيظهر حرفيًا في الفوتر.
  const addrFill = (htm) => { try { const _s = D.getSettings() || {}; return require('./legaladdr').fill(htm, _s.company_address, _s.company_phone); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5581' }); return htm; } };
  // LEGAL-DIR-CRASH (2026-12-23): التعريف اتنقل لمستوى الموديول قبل servePreview — كان جوّه الهاندلر فكان بيكسرها.   // PROD-STATIC-LEGAL-BYPASS (2026-12-22): قوالب القانون بره الجذر الاستاتيكي   // UJ-LEGAL-ADDR-01: الاستبدال في legaladdr.js — كل مسار قانوني بيعدّي منه
  if (req.method === 'GET' && (pth === '/terms' || pth === '/terms/')) {
    const ft = path.join(LEGAL_DIR, 'terms.html');   // PROD-STATIC-LEGAL-BYPASS
    if (fs.existsSync(ft)) { res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'noindex' })); return res.end(addrFill(fs.readFileSync(ft, 'utf8'))); }
  }
  // UJ-SEO-10 (2026-12-22): /privacy/ar و/terms/ar كانوا 404 على الداشبورد (والمتاجر بتطلب روابط ثابتة).
  // النسخة العربية هي نفس ملف /privacy و/terms، والـcanonical على الدومين العام diziel.com.
  // PRIVACY-TRAILING-SLASH-DEAD-KEY (١ يناير ٢٠٢٧): المفتاح كان '/privacy/' والـlookup بيشيل السلاشات
  // (pth.replace(/\/+$/,'')) فالمفتاح ده مستحيل يتطابق — كود ميت. المفتاح بقى '/privacy' وده اللي
  // /privacy/ بيتطبّع له في trailingslash.normalize قبل الوصول هنا.
  { const _lg = { '/privacy/ar': ['privacy.html', 'https://diziel.com/privacy/', 1], '/terms/ar': ['terms.html', 'https://diziel.com/terms/', 0], '/privacy/en': ['en/privacy.html', 'https://diziel.com/privacy/en/', 1], '/privacy': ['privacy.html', 'https://diziel.com/privacy/', 1] }[(pth.replace(/\/+$/, '') || '/')];
    if (req.method === 'GET' && _lg) {
      // LEGAL-SINGLE-SOURCE (٣١ ديسمبر ٢٠٢٦): القوالب القانونية بتتخدم من مكان واحد بس (templates/legal).
    //   الرجوع لـpublic/ اتشال: كان بيخلي أي نسخة قديمة بنفس الاسم في public/ تبقى لايف بصمت
    //   في اللحظة اللي القالب فيها مش موجود — وده اللي خدم صفحة شروط ميتة. القالب الناقص = 404 ظاهر،
    //   مش نسخة قديمة. الحارس في test/legal-single-source.test.js بيمنع رجوع السطر ده.
    const _fp = path.join(LEGAL_DIR, _lg[0]);
      if (fs.existsSync(_fp)) {
        let _h = addrFill(fs.readFileSync(_fp, 'utf8'));
        const _c = '<link rel="canonical" href="' + _lg[1] + '">';
        _h = /<link rel="canonical"[^>]*>/.test(_h) ? _h.replace(/<link rel="canonical"[^>]*>/, _c) : _h.replace('</head>', _c + '\n</head>');
        const _hd = Object.assign(SEC(false), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
        if (!_lg[2]) _hd['X-Robots-Tag'] = 'noindex';
        res.writeHead(200, _hd); return res.end(_h);
      }
    } }
  if (SEO.handle(req, res, url, SEC)) return;   // صفحات الموقع العامة لمحركات البحث + robots.txt و sitemap.xml و llms.txt
  const stampV = (html) => { const v = assetV(); if (!v) return html; return String(html).replace(/\/app\.js\?v=[A-Za-z0-9._-]+/g, '/app.' + v + '.js?v=' + v).replace(/(\/[A-Za-z0-9._-]+\.(?:js|css))\?v=[A-Za-z0-9._-]+/g, '$1?v=' + v); };

  // 2026-12-23 (أمر main): صفحات private/ بتتخدم بـsendFile من غير stampV، فكل ?v= فيها متجمّد
  // والمتصفح بيفضل ياخد النسخة القديمة لحد أسبوع. بنبصمها وقت التقديم بنفس بصمة الأصول.
  const sendHtmlStamped = (fp, hdrs) => { try { const h = stampV(fs.readFileSync(fp, 'utf8')); const hh = Object.assign({}, hdrs); delete hh['Content-Length']; res.writeHead(200, hh); return res.end(h); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5610' }); return sendFile(fp, hdrs); } };  const SPA_META = {
    '/track': ['تتبع شحنتك مباشرة | Diziel - ديزل', 'تابع شحنتك برقم النقلة بدون تسجيل دخول: المراحل السبع، الخريطة المباشرة، وبيانات السائق وإثبات التسليم.'],
    '/calculator': ['حاسبة سعر النقل | Diziel - ديزل', 'احسب سعر النقل البري بين محافظات مصر بالأسعار المعلنة وشرائح المسافة والوزن قبل ما تتصل.'],
    '/apps': ['تطبيقات ديزل — أربع واجهات من نفس الحساب | Diziel - ديزل', 'افتح واجهة العميل، السائق/الشريك، الوكيل، أو المالك من المتصفح أو ثبّت الـ PWA على موبايلك.'],
    '/terms': ['الشروط والأحكام | Diziel - ديزل', 'الشروط والأحكام القانونية لاستخدام منصة ديزل للنقل البري والشحن الثقيل.'],
  };
  const cleanPth = pth.replace(/\/+$/, '') || '/';
  // UI-194: /en/account-deletion كان 404 — المتاجر والمراجع بتستخدمه. الـalias بيوصل لنفس ملف الإنجليزي.
  if (req.method === 'GET' && (cleanPth === '/account-deletion' || cleanPth === '/account-deletion-en' || cleanPth === '/en/account-deletion')) {   // 2026-12-14 (متطلب Google Play): رابط نضيف لصفحة حذف الحساب
    // LEGAL-SINGLE-SOURCE: صفحة حذف الحساب من القوالب بس — النسخة الإنجليزية اتنقلت لـtemplates/legal/account-deletion-en.html.
    const fdel = path.join(LEGAL_DIR, (cleanPth === '/account-deletion-en' || cleanPth === '/en/account-deletion') ? 'account-deletion-en.html' : 'account-deletion.html');
    if (fs.existsSync(fdel)) { res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Robots-Tag': 'index, follow' })); return res.end(addrFill(fs.readFileSync(fdel, 'utf8'))); }   // UJ-LEGAL-ADDR-01: كان بيبعت الملف خام فـ__ADDR__ ظهر حرفيًا على صفحة حية
  }
  if (req.method === 'GET' && cleanPth === '/download') { try { const PL = require('./pubs').pickLang(req); const _dlLang = PL.fresh ? 'ar' : PL.lang; let H = require('./apkpage').page(_dlLang, req); const _dlBase = SEO.baseOf(req); const _dlCanon = '<link rel="canonical" href="' + _dlBase + '/download">'; H = H.indexOf('rel="canonical"') >= 0 ? H.replace(/<link rel="canonical"[^>]*>/, _dlCanon) : H.replace('</head>', _dlCanon + '\n</head>'); const hd = Object.assign(SEC(false), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Vary': 'Cookie' }); if (PL.setCookie) hd['Set-Cookie'] = PL.setCookie; res.writeHead(200, hd); return res.end(H); } catch (e) { console.error('apkpage:', e && e.message); res.writeHead(503, Object.assign(SEC(false), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' })); return res.end(require('./htmlmsg').msgPage(req, { titleAr: 'صفحة التحميل مش متاحة دلوقتي', titleEn: 'Download page unavailable', bodyAr: 'جرّب تاني بعد شوية. لو استمرت المشكلة، التطبيقات متاحة على جوجل بلاي.', bodyEn: 'Try again in a moment. If it keeps happening, the apps are on Google Play.' })); } }   // 2026-12-14: صفحة تحميل التطبيقات — إنجليزي افتراضي وعربي بزرار
  if (req.method === 'GET' && (cleanPth === '/dashboard' || cleanPth === '/dashboard/external')) {   // 2026-12-11: شاشتين الداشبورد ورا بوابة الجلسة (حسابات الستاف بس)
    const du = getUser(req); const fp = path.join(__dirname, 'private', 'dash.html');
    if (!du || EXT_ROLES_CK.includes(du.role)) {
      res.writeHead(401, Object.assign(SEC(false), { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' }));
      return res.end(msgPage(req, { titleAr: 'يتطلب تسجيل الدخول', titleEn: 'Sign in required', bodyAr: 'هذه الشاشة لحسابات الموظفين فقط. <a href="/">ادخل من هنا</a>.', bodyEn: 'This screen is for staff accounts only. <a href="/">Sign in here</a>.' }));
    }
    if (!fs.existsSync(fp)) { res.writeHead(404); return res.end('Not found'); }
    return sendFile(fp, Object.assign(SEC(false), { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }));
  }
  // CLIENT-LOGIN-AT-INDEX (٢٩ ديسمبر ٢٠٢٦): /index.html هو اللي بيخدم التطبيق اللي فيه #login و#signup
  //   (شاشة دخول وتسجيل العميل الحقيقية). الـ301 على «/» اللي كان هنا بيكسر المسار ده —
  //   فاتشال. النسخة الواحدة بتتحقق من ناحية الـcanonical (واحد، مثبّت على diziel.com).
  if (cleanPth === '/' || cleanPth === '/index.html') { let homeBody = null; try { homeBody = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5636' }); homeBody = null; } if (homeBody == null) { res.writeHead(404, Object.assign(SEC(false), { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })); return res.end('Not found'); } res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store, must-revalidate' })); /* UI-190 (٢٩ ديسمبر ٢٠٢٦): الودجت العايم في الصفحة الرئيسية كان بيبني https://wa.me/ فاضي لأن data-wa مكانش بيتحط —
       بقى بياخد رقم الشركة من نفس إعداد contact_whatsapp_url بدل ما يفضل لينك بلا رقم. */
      { let _wa = ''; try { const S0 = D.getSettings(); const _u = String((S0.contact && S0.contact.whatsapp_url) || S0.contact_whatsapp_url || ''); const _m = _u.match(/(\d{10,15})/); _wa = _m ? _m[1] : ''; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5638' }); }
        homeBody = homeBody.replace(/(<script)([^>]*src="\/landing-widget\.js)/, '$1 data-wa="' + _wa + '"$2'); }
      return res.end(stampV(SEO.homeHtml('https://diziel.com', homeBody.replace('<!--manifest-->', SITE_MANIFEST_TAG)))); }
  if (SPA_META[cleanPth]) {
    const [tt, ds] = SPA_META[cleanPth];
    const base = 'https://diziel.com';   // CANONICAL-PINNED-MARKETING: الصفحات التسويقية/القانونية على الدومين العام مهما كان Host
    const esc = (x) => String(x).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8')
      .replace(/<title>[^<]*<\/title>/, `<title>${esc(tt)}</title>`)
      .replace(/<link rel="canonical"[^>]*>\s*/g, '')
      .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(ds)}">\n<link rel="canonical" href="${esc(base + cleanPth)}">`);
    res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': MIME['.html'] }));
    return res.end(stampV(html));
  }
  // MANIFEST-404 (2026-12-25): التطبيق المثبّت والمتصفح بيطلبو /manifest.json (و/manifest.webmanifest) وكانوا 404 —
  // المانيفست كان بيتخدم على /app-manifest/<app>.json بس. الاتنين بقوا يخدموا مانيفست الموقع نفسه، وrelated_applications
  // بيفضل مشير على المسار الرسمي /app-manifest/site.json عشان هوية التطبيق المثبّت متتفرّقش على مسارين.
  const _mfAlias = /^\/(manifest\.json|manifest\.webmanifest)$/.test(pth);
  const mf = _mfAlias ? [null, 'site'] : pth.match(/^\/app-manifest\/([a-z]+)\.json$/); if (mf && (APPS[mf[1]] || mf[1] === 'site')) { const mo = manifest(mf[1]); mo.related_applications = [{ platform: 'webapp', url: 'https://' + String(req.headers.host || '').replace(/[^\w.:-]/g, '') + (_mfAlias ? '/app-manifest/site.json' : '/app-manifest/' + mf[1] + '.json') }];   // p54h20: لكي يعرف getInstalledRelatedApps أن التطبيق مثبت (عيب المالك 51669399 عبر Main)
      res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': 'application/manifest+json; charset=utf-8' })); return res.end(JSON.stringify(mo)); }
  if (APPS[seg] && pth === '/' + seg) { res.writeHead(302, { Location: `/${seg}/` }); return res.end(); }
  const app = APPS[seg] && pth === `/${seg}/` ? seg : null;
  if (app) {   // واجهة التطبيق بعنوانه وأيقونته
    const esc = (x) => String(x).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
    const html = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8').replace('<!--manifest-->', `<link rel="manifest" href="/app-manifest/${app}.json">`).replace(/\/icons\/site-/g, `/icons/${app}-`).replace(/<title>[^<]*<\/title>/, `<title>${esc(brand())} — ${APP_TITLE[app] || APPS[app]}</title>`).replace('<meta name="theme-color"', '<meta name="robots" content="noindex">\n<meta name="theme-color"');
    res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': MIME['.html'] })); return res.end(stampV(html));
  }
  const driver = /^\/t\/[A-Za-z0-9_-]{24,64}$/.test(pth);   // صفحة السائق: نفس الملف لكل الروابط
  if (/^\/app\/agency(\/|$)/.test(pth)) { res.writeHead(301, { Location: '/app/partner/' }); return res.end(); }
  if (/^\/app\/owner(\/|$)/.test(pth)) { res.writeHead(301, { Location: '/download' }); return res.end(); }   // 2026-12-09: /app/owner/ كان 404 — بوابة المالك هي تطبيق الشريك
  { const _sp = /^\/(cargo|heavy-transport-egypt|international|trucks|prices|routes|faq)\/$/.exec(pth);   // بند ٥٦٥: صفحات الموقع التعريفية — بالشرطة الأخيرة تتحول لغيرها
    if (_sp) { res.writeHead(301, { Location: '/' + _sp[1] }); return res.end(); } }
  if (/^\/(partner|owner)(\/|$)/.test(pth)) { res.writeHead(301, { Location: '/' }); return res.end(); }   // OWNER-LINK-GOES-TO-DOWNLOAD (٢٥ ديسمبر): /app/partner/ مش موجود في app-private (٤٠٤)، والشاشة الشغالة على /   // 2026-12-09: /partner/ → تطبيق الشريك، /owner/ → بوابة المورد/المالك   // إعادة توجيه: /app/agency/ → /app/partner/
  // NO-QUOTE-WITHOUT-ACCOUNT (٢٩ ديسمبر ٢٠٢٦، قرار محمد): مفيش طلب رحلة من غير حساب — الصفحة تتحوّل على التسجيل.
  //   الصفحة نفسها ما اتسمحتش (ممكن حد عنده لينك قديم).
  if (/^\/quote(\.html)?\/?$/.test(pth)) { res.writeHead(302, { Location: '/index.html#signup' }); return res.end(); }
  // PORTAL-ALIAS (٣١ ديسمبر ٢٠٢٦): إشعارات ومستندات كتير بتشاور على /portal — portal.js:822 و991 بيبعتوا
  // `/portal/bols/<رقم>`، وparts.js:263 بيبعت `/portal/#/parts` — والمسار مش موجود خالص ⇒ ٤٠٤ للعميل.
  // التحويل لبوابة العميل، وأي مسار تحته يتحول لـhash route. الفрагмент (/portal/#/x) بيفضل معاه في المتصفح.
  if (/^\/portal(\/|$)/.test(pth)) {
    const _rest = String(pth).replace(/^\/portal\/?/, '').replace(/^\/+/, '');
    res.writeHead(302, { Location: _rest ? '/app/client/#/' + _rest : '/app/client/', 'Cache-Control': 'no-store' });
    return res.end();
  }
  const webapp = /^\/app\/(client-web|client|partner|staff|staff-next|driver)(\/|$)/.exec(pth); if (webapp && pth === '/app/' + webapp[1]) { res.writeHead(302, { Location: pth + '/' }); return res.end(); }
  const appVFile = /^\/app\.[a-f0-9]{6,40}\.js$/.test(pth);   // 2026-12-07: اسم ملف فيه رقم النسخة -> كاش طويل على الـCDN
  // 2026-12-17 (بند 496 — الموانع): /privacy و/en/privacy بيوصلوا فعليًا لـpublic/privacy.html وpublic/en/privacy.html
  // (سياسة كاملة ٢٦٢/١٧٣ سطر فيها قسم ٩ "مدة الاحتفاظ" منفَّذ في retention.js — بند 490). مفيش "جاري التجهيز للنشر" في الشجرة.
  let f = appVFile ? '/app.js' : driver ? '/track.html' : /^\/s\/[A-Za-z0-9_-]{20,}$/.test(pth) ? '/share.html' : pth === '/' ? '/index.html' : pth === '/agent-acq' || pth === '/agent-acq/' ? '/agent-acq/index.html' : pth === '/manager' || pth === '/manager/' ? '/manager/index.html' : pth === '/defects' || pth === '/defects/' ? '/defects/index.html' : pth === '/cand-rules' || pth === '/cand-rules/' ? '/cand-rules/index.html' : pth === '/owner-hub' || pth === '/owner-hub/' ? '/owner-hub/index.html' : pth === '/quote' ? '/quote.html' : pth === '/privacy' ? '/privacy.html' : pth === '/terms' ? '/terms.html' : pth === '/en/privacy' ? '/en/privacy.html' : pth === '/en/privacy/' ? '/en/privacy.html' : pth === '/report' ? '/report.html' : pth === '/weigh' || pth === '/weigh/' ? '/weigh/index.html' : pth === '/fuel' || pth === '/fuel/' ? '/fuel/index.html' : pth === '/staff/reports' ? '/staff-reports.html' : pth === '/persons' ? '/persons.html' : pth === '/cargo' ? '/cargo.html' : pth === '/heavy-transport-egypt' ? '/heavy-transport-egypt.html' : pth === '/international' ? '/international.html' : pth === '/trucks' ? '/trucks.html' : pth === '/prices' ? '/prices.html' : pth === '/routes' ? '/routes.html' : pth === '/verify' || pth === '/verify/' ? '/verify.html' : pth === '/recover' || pth === '/recover/' ? '/recover.html' : pth === '/faq' ? '/faq.html' : pth === '/how-we-work' ? '/how-we-work.html' : webapp && !/\.[a-z0-9]+$/i.test(pth) ? pth.replace(/\/$/, '') + '/index.html' : pth; const full = path.normalize(path.join(PUB, f));
  // 2026-12-11: منع تحميل أي نسخة احتياطية/لوج حتى لو موجودة على الديسك — الفحص قبل أي قراءة، وبعد فك الترميز
  { let dec = String(f); try { dec = decodeURIComponent(dec); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5688' });}
    if (/(\.(pre-[^.\/]*|bak|bak-.*|orig|old|save|swp|sql|log)$|-(bak|old|backup)([-.\/].*)?$|\.v3-.*$|(^|[-.\/])backup([-.\/]|$))/i.test(dec)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); } }
  // 2026-12-11 (خط الإغلاق، قرار المالك عبر Main): صفحات الستاف انتقلت إلى private/ ولم تعد موجودة في public/.
  // تُقدَّم من Node بعد التحقق من الجلسة فقط. القايمة المفتوحة (PUBLIC_HTML) طبقة تانية للمسارات النضيفة.
  { const PRIV_PAGES = { '/owner-hub/index.html': 1, '/agent-acq/index.html': 1, '/manager/index.html': 1, '/defects/index.html': 1, '/cand-rules/index.html': 1, '/docscore.html': 1, '/changelog.html': 1, '/docs.html': 1, '/today-mock.html': 1, '/today-mock-en.html': 1, '/dash.html': 1, '/control.html': 1, '/hq.html': 1, '/room.html': 1, '/staff-reports.html': 1, '/pricing-calc.html': 1, '/mock-req.html': 1, '/assistant.html': 1, '/trackpub.html': 1, '/chat.html': 1, '/notiftypes.html': 1, '/dash-decisions.html': 1 };   // DEF-191: الملف كان في private/ من غير راوت
const PUB_HTML = new Set(['/recover.html', '/index.html', '/privacy.html', '/how-we-work.html', '/offline.html', '/partners.html', '/quote.html', '/join.html', '/track.html', '/twofa.html', '/bol_notfound.html', '/google9742a9a999cd1d0b.html', '/account-deletion.html', '/account-deletion-en.html', '/report.html', '/share.html', '/plan4.html', '/verify.html', '/faq.html', '/cargo.html', '/heavy-transport-egypt.html', '/international.html', '/trucks.html', '/prices.html', '/routes.html', '/pod-verify.html']);   // UI-325: صفحات الموقع التعريفية كانت بتطلب تسجيل دخول
    const bn = String(f);
    if (PRIV_PAGES[bn]) {
      const pu = getUser(req);
      const EXT_ROLES_P = ['portal', 'driver', 'applicant', 'agent'];
      const anyUser = bn === '/chat.html';   // شات الرحلة يستخدمه السواق والعميل أيضًا — جلسة فقط وليست ستاف
      if (!pu || (!anyUser && EXT_ROLES_P.includes(String(pu.role)))) {
        const msg = pu ? 'هذه الصفحة لحسابات الستاف فقط.' : 'سجّل الدخول الأول.';
        res.writeHead(pu ? 403 : 401, Object.assign(SEC(false), { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' }));
        return res.end(msgPage(req, { titleAr: 'يتطلب تسجيل الدخول', titleEn: 'Sign in required', raw: true, bodyAr: msg, bodyEn: (pu ? 'This page is for staff accounts only.' : 'Please sign in first.') }));
      }
      const pf = path.join(__dirname, 'private', bn.slice(1));
      if (!fs.existsSync(pf)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
      return sendHtmlStamped(pf, Object.assign(SEC(false), { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }));
    }
    if (/^\/[A-Za-z0-9._-]+\.html$/.test(bn) && !PUB_HTML.has(bn)) {
      if (!getUser(req)) {
        res.writeHead(401, Object.assign(SEC(false), { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' }));
        return res.end(msgPage(req, { titleAr: 'يتطلب تسجيل الدخول', titleEn: 'Sign in required', bodyAr: 'سجّل الدخول الأول.', bodyEn: 'Please sign in first.' }));
      }
    } }
  // PROD-STATIC-LEGAL-BYPASS (2026-12-22): سيرفر الويب بيخدم أي ملف موجود تحت public/ من الديسك قبل ما
  // الطلب يوصل لـNode (دليل: /privacy.html بيرجع بـetag/last-modified ومن غير رؤوس Node، بينما /privacy
  // بيرجع بـx-frame-options). فطلبات /.html المباشرة كانت بتاخد الملف خام — والفرع اللي تحت (f === '/privacy.html')
  // كان كود ميت على الإنتاج. الملفات اتنقلت لـtemplates/legal (بره الجذر الاستاتيكي) والمسار العام زي ما هو.
  { const _LF = { '/terms.html': 'terms.html', '/privacy.html': 'privacy.html', '/account-deletion.html': 'account-deletion.html' }[f];
    if (_LF && req.method === 'GET') {
      const _lp = path.join(LEGAL_DIR, _LF);
      if (fs.existsSync(_lp)) { res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' })); return res.end(addrFill(fs.readFileSync(_lp, 'utf8'))); }
    } }
  // PRAYER-JS-CACHE-NOT-FIXED + TWOFA-JS-HTCACHE-RULE-DEAD (2026-12-25): مقيس على برود ٢٥ ديسمبر:
  // /prayer.js و /twofa.js بيرجّعوا cache-control: public, max-age=604800 رغم إن Node بيحط no-cache.
  // السبب: سيرفر الويب بيخدم أي ملف موجود تحت public/ من الديسك قبل ما الطلب يوصل لـNode، فأي هيدر
  // في Node مش بيتنفّذ. الحل هو نفس حل الصفحات القانونية و /sw.js: الملف بيتنقل بره الجذر الاستاتيكي
  // (templates/) وبيتخدم من Node بالمسار نفسه، فمفيش ملف على الديسك يسبق Node.
  { const _NC = { '/prayer.js': 'prayer.js', '/twofa.js': 'twofa.js' }[f];
    if (_NC && req.method === 'GET') {
      const _np = path.join(__dirname, 'templates', _NC);
      if (fs.existsSync(_np)) {
        res.writeHead(200, Object.assign(SEC(driver), { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache, must-revalidate, max-age=0' }));
        return res.end(fs.readFileSync(_np));
      }
    } }
  // SEC-HTACCESS-INERT (2026-12-25): نص public_html/.htaccess على برود بيحمي **ملفات أباتشي** بس؛
  // مسارات التطبيق بتيجي من Node عبر Passenger، فقواعد <FilesMatch> وRewriteRule مش بتحكمها.
  // القواعد الحسّاسة اللي لازم تتطبّق في Node نفسه (نفس النص، سطر بسطر):
  //   <FilesMatch "(^\.|\.(bak|old|orig|save|swp|sql|sqlite|db|log|env|zip|tar|gz|tgz|rar|7z)([-.].*)?$)"> Require all denied
  //   RewriteRule ^downloads(/|$) - [F,L]
  //   RewriteRule ^(site-preview|site-preview-v1|guide|preview)/(privacy|account-deletion)/?$ - [F,L]
  { const _bn = String(f || '').split('/').pop() || '';
    const _denied = /^\./.test(_bn)
      || /\.(bak|old|orig|save|swp|sql|sqlite|db|log|env|zip|tar|gz|tgz|rar|7z)([-.].*)?$/i.test(_bn)
      || /^\/downloads(\/|$)/i.test(String(f || ''))
      || /^\/(site-preview|site-preview-v1|guide|preview)\/(privacy|account-deletion)\/?$/i.test(String(f || ''));
    if (_denied && req.method === 'GET') { res.writeHead(403, Object.assign(SEC(false), { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })); return res.end('Forbidden'); } }
  // SW-404 (٢ يناير ٢٠٢٧): عامل الخدمة اتنقل من public/sw.js لـtemplates/sw.js، بس فحص الوجود تحت
  //   لسه بيبص على public/sw.js — فكان بيرجع 404 قبل ما يوصل لهاندلر /sw.js خالص.
  //   النتيجة المقاسة على برود: GET https://dashboard.diziel.app/sw.js = 404، وpush_subs = صفر في
  //   البيئتين — يعني مفيش Web Push خالص لأي جهاز (ولا للعميل ولا للتطبيقات).
  //   الحل: الهاندلر بيتنفذ قبل فحص الوجود لأنه بيقرا من templates/ مش من public/.
  if (f === '/sw.js') {
    // PROD-STATIC-BYPASS-SW-INDEX: الملف في templates/sw.js (كان في public فالسيرفر الاستاتيكي بيخدمه خام قبل
    // Node) والاسم بيتحسب من محتواه عبر swcache.js — مش من assetV (الريجيكس القديم ماكانش بيطابق السورس).
    try {
      const swSrc = require('./swcache').render(fs.readFileSync(path.join(__dirname, 'templates', 'sw.js'), 'utf8'));
      res.writeHead(200, Object.assign(SEC(driver), { 'Content-Type': MIME['.js'], 'Cache-Control': 'no-store, max-age=0', 'CDN-Cache-Control': 'no-store', 'Service-Worker-Allowed': '/' }));
      return res.end(swSrc);
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:sw.js' }); }
  }
  if (!full.startsWith(PUB) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    // 2026-12-18 (بند ٤٠٤، أمر main): مسار مش موجود = 404 حقيقية بصفحة عربية، مش صفحة تانية ومش نص إنجليزي.
    // أي مسار بامتداد ملف (.js/.css/.png...) بيرجع نص قصير زي ما كان — الصفحة للطلبات اللي بتستقبل HTML بس.
    const _wantsHtml = /text\/html/i.test(String(req.headers.accept || '')) || !/\.[a-z0-9]{1,6}$/i.test(pth);
    if (_wantsHtml && req.method === 'GET') { const _nf = path.join(PUB, '404.html'); if (fs.existsSync(_nf)) { res.writeHead(404, Object.assign(SEC(false), { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' })); return res.end(fs.readFileSync(_nf)); } }
    res.writeHead(404); return res.end('Not found'); }
  // PROD-STATIC-LEGAL-BYPASS: الـ٣ ملفات اللي اتنقلت بقت بتتخدم من الفرع اللي فوق؛ الشرط ده بيفضل لـaccount-deletion-en.html (لسه في public ومفيهوش placeholders).
  if (f === '/privacy.html' || f === '/terms.html' || f === '/account-deletion.html' || f === '/account-deletion-en.html') {
    // 2026-12-17 (أمر main): العنوان من الإعدادات company_address — وإن كان فارغًا فلا عنوان على الإطلاق بدل عنوان قديم مطبوع.
    try {
      const htm = addrFill(fs.readFileSync(full, 'utf8'));   // UJ-LEGAL-ADDR-01: نفس دالة الاستبدال



      res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache' }));
      return res.end(htm);
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5764' }); }
  }
  const longLived = appVFile ? 'public, max-age=31536000, immutable' : url.searchParams.has('v') && /\.(js|css)$/.test(f) ? 'public, max-age=31536000, immutable' : /^\/(vendor|fonts|icons)\//.test(f) ? 'public, max-age=604800' : null;   // ملف برقم نسخة: يتخزن في المتصفح سنة. خطوط وأيقونات ومكتبة الخريطة: أسبوع
  const ccApp = /^\/app\/[^?]*\.[a-z0-9]+$/i.test(pth) && !/\.html?$/i.test(pth) && !longLived ? (/\.wasm$/i.test(pth) ? 'public, max-age=300, s-maxage=3600' : 'public, max-age=0, s-maxage=3600') : longLived;   // 2026-12-08: أصول تطبيقات Flutter (js/wasm/json) تتكاش على إيدج hcdn ساعة، والمتصفح يعمل revalidate بالـETag
  const hdrs = Object.assign(SEC(driver), webapp ? { 'Content-Security-Policy': webappCsp() } : {}, { 'Content-Type': MIME[path.extname(full)] || 'application/octet-stream' }, ccApp ? { 'Cache-Control': ccApp } : {}, f === '/sw.js' ? { 'Service-Worker-Allowed': '/' } : {});
  if (f === '/twofa.html') {   // أمر (2026-12-23): بصمة البناء على twofa.js — الملف ستاتيك ومابيعديش على stampV، و?v=<hash> ثابت بيفضل قديم بعد أي نشر
    try { const htm = stampV(fs.readFileSync(full, 'utf8')); res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-cache, must-revalidate, max-age=0' })); return res.end(htm); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5777' }); /* الملف مش موجود أو مش مقروء — يكمل للسلوك القديم */ }
  }
  if (/^\/(twofa\.js|twofa\.html)$/i.test(pth)) hdrs['Cache-Control'] = 'no-cache, must-revalidate, max-age=0';   // 2026-12-09: twofa no-cache
  if (/^\/prayer\.js$/i.test(pth)) hdrs['Cache-Control'] = 'no-cache, must-revalidate, max-age=0';   // أمر-١٩٣/٣ (2026-12-23): كان بيتخدم بعمر طويل ومحتواه بيتغير — revalidate كل تحميل (نفس علاج twofa)
  // 2026-12-19 (بلاغ المستخدم: التنقل بطيء): app.js و style.css يتكاشوا ساعة + ETag من حجم الملف وتاريخه — التغيير بيغيّر الهاش فتجي النسخة الجديدة لوحدها
  if (/^\/(app|style)\.(js|css)$/i.test(pth)) {
    try {
      const _st = fs.statSync(full); const _et = 'W/"' + _st.size.toString(16) + '-' + Math.round(_st.mtimeMs).toString(16) + '"';
      hdrs['ETag'] = _et; hdrs['Cache-Control'] = require('./assetcache').forPath(pth, url.searchParams.has('v')) || 'public, max-age=3600, must-revalidate';   // APPJS-CACHE-RULE-MISS: ?v بصمة محتوى = immutable، والاسم المجرد no-cache
      if (String(req.headers['if-none-match'] || '') === _et) { res.writeHead(304, hdrs); return res.end(); }
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5787' }); /* الملف مش موجود — يكمل للـ404 العادي */ }
  }
  const ae = String(req.headers['accept-encoding'] || ''), ext = path.extname(full);
  if (/^\.(js|css|html|json|svg|txt)$/.test(ext) && /\b(br|gzip)\b/.test(ae)) {   // ضغط الملفات الكبيرة (app.js حوالي 900KB): بيتضغط مرة واحدة ويتخزن في الذاكرة
    const enc = /\bbr\b/.test(ae) ? 'br' : 'gzip'; const st = fs.statSync(full); const key = enc + '|' + full + '|' + st.mtimeMs + '|' + st.size;
    const hit = ZC.get(key);
    if (hit && hit.buf) { res.writeHead(200, Object.assign(hdrs, { 'Content-Encoding': enc, 'Vary': 'Accept-Encoding', 'Content-Length': hit.buf.length })); return res.end(hit.buf); }
    if (st.size > 4096) zcompress(full, key, enc);   // أول طلب بعد التشغيل: يتبعت عادي، والضغط بيجري في الخلفية من غير ما يحجز السيرفر
    // APP-LOGIN-16S/17S (٣١ ديسمبر ٢٠٢٦): الملفات الكبيرة (main.dart.js لتطبيقات فلاتر — ١٦٫٤ ميجا
    //   للشريك) كانت أول زيارة بعد كل تشغيل تاخد الملف خام: ١٦ ميجا على الموبايل = ١٦ ثانية صفحة بيضا.
    //   الضغط في الخلفية ما بيساعدش أول زائر. هنا بنضغط **بث** (stream) للطلب ده نفسه: أول بايت
    //   بيطلع فورًا، والمتصفح بيستقبل ~٤ ميجا بدل ١٦.
    if (!hit && st.size > 4e6) {
      try {
        const zlib = require('zlib');
        const stream = enc === 'br'
          ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: st.size } })
          : zlib.createGzip({ level: 1 });
        res.writeHead(_is404 ? 404 : 200, Object.assign(hdrs, { 'Content-Encoding': enc, 'Vary': 'Accept-Encoding', 'Cache-Control': hdrs['Cache-Control'] || 'public, max-age=86400' }));
        const src = fs.createReadStream(full);
        src.on('error', () => { try { res.destroy(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5807' });} });
        stream.on('error', () => { try { res.destroy(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5808' });} });
        return src.pipe(stream).pipe(res);
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5810' }); /* أي عطل في البث — نكمل بالمسار العادي تحت */ }
    }
  }
  res.writeHead(200, hdrs);
  const _stm = fs.createReadStream(full);
  _stm.on('error', () => { try { res.destroy(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5815' });} });   // EX-135: خطأ قراءة بعد ما الهيدر اتكتب مايتحولش لانهيار
  _stm.pipe(res);
}
const ZC = new Map();
function zcompress(full, key, enc) {
  if (ZC.has(key)) return; ZC.set(key, { buf: null });
  for (const k of ZC.keys()) if (k !== key && k.split('|')[1] === full && k.split('|')[0] === enc) ZC.delete(k);   // نسخة قديمة من نفس الملف
  fs.readFile(full, (e, raw) => { if (e) return ZC.delete(key); const cb = (er, out) => { if (er) ZC.delete(key); else ZC.set(key, { buf: out }); };
    if (enc === 'br') require('zlib').brotliCompress(raw, { params: { [require('zlib').constants.BROTLI_PARAM_QUALITY]: 5, [require('zlib').constants.BROTLI_PARAM_SIZE_HINT]: raw.length } }, cb); else require('zlib').gzip(raw, { level: 6 }, cb); });
}
function zprewarm() { for (const f of ['app.js', 'style.css', 'i18n-en.js', 'adv.js', 'index.html', 'app/partner/main.dart.js', 'app/client/main.dart.js', 'app/staff/main.dart.js']) { try { const full = path.join(PUB, f), st = fs.statSync(full); for (const enc of ['br', 'gzip']) zcompress(full, enc + '|' + full + '|' + st.mtimeMs + '|' + st.size, enc); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5825' });} } }
// العروض بتمشي مع مرحلة العميل المحتمل: تم إرسال العرض ← مرسل للعميل، قيد التفاوض ← تفاوض، تم الفوز ← تم الاتفاق (أمر شغل)، مفقودة ← مرفوض.
// لقدام بس (العرض ما بيرجعش لورا لو المرحلة رجعت)، والعروض المقفولة (تم الاتفاق / مرفوض / ملغي) ما بتتلمسش. كل نقل بيعدّي على نفس قواعد حفظ العرض (موافقة الإدارة وغيرها)،
// وإن كان عرض لا يمكن نقله يرجع تنبيه بالسبب دون أن يوقف نقل العميل المحتمل.
const LEAD_OFFER = { 'تم إرسال العرض': 'مرسل للعميل', 'قيد التفاوض': 'تفاوض', 'تم الفوز': 'تم الاتفاق', 'مفقودة': 'مرفوض' };
function syncLeadOffers(code, stage, u, reason) {
  const to = LEAD_OFFER[stage]; if (!to) return { moved: [], warn: [] };
  const OS = lists().offer_status || ['جديد', 'ناقص بيانات', 'قيد التسعير', 'مرسل للعميل', 'تفاوض', 'تم الاتفاق', 'مرفوض', 'ملغي']; const closed = ['تم الاتفاق', 'مرفوض', 'ملغي'];
  const res = { moved: [], warn: [] };
  for (const of_ of D.db.prepare('SELECT * FROM offers WHERE lead=?').all(code)) {
    if (closed.includes(of_.status) || (to !== 'مرفوض' && OS.indexOf(of_.status) >= OS.indexOf(to))) continue;
    try {
      const body = { status: to }; if (to === 'مرفوض') body.reason = String(reason || of_.reason || 'العميل المحتمل اتقفل (مفقودة)').slice(0, 200);
      const { out, after } = prepare('offers', body, u, of_); const patch = {}; for (const k of Object.keys(out)) if (String(of_[k] ?? '') !== String(out[k] ?? '')) patch[k] = out[k];
      D.tx(() => { if (Object.keys(patch).length) D.update('offers', of_.code, patch, u.username); if (after) after(of_.code); });
      D.audit(u.username, 'offer_follow_lead', 'offers', of_.code, { lead: code, stage, from: of_.status, to }); res.moved.push({ code: of_.code, to });
    } catch (err) { if (!(err instanceof HttpErr)) throw err; res.warn.push(`${of_.code}: ${err.message}`); }
  }
  return res;
}
// تحويل عميل محتمل لعميل (UJ-AQC-4): الكود نفسه اتنقل لـleadconvert.js عشان يبقى قابل للاختبار — السلوك زي ما هو
const leadToClient = require('./leadconvert').toClient;
const MCP = require('./mcp');   // ربط Claude (MCP + OAuth): قراءة فقط، بنفس صلاحيات المستخدم
// LEGAL-DIR-CRASH (2026-12-23): كان معرّفًا جوّه دالة الهاندلر، وservePreview معرّفة على مستوى الموديول
// وبتستخدمه في سطر root ⇒ ReferenceError: LEGAL_DIR is not defined ⇒ procsafe بيخرج بـprocess.exit(1)
// ⇒ lsnode بيعيد تشغيل العملية. أي زائر يعرف /site-preview/privacy/ كان بيوقّع السيرفر.
const LEGAL_DIR = path.join(__dirname, 'templates', 'legal');   // PROD-STATIC-LEGAL-BYPASS (2026-12-22)
function servePreview(req, res, url, dir) {
  // LEGAL-DIR-CRASH (2026-12-25، أمر main): مسارات القانون جوه المعاينة مقفولة — ٤٠٣ دايمًا، مش ٢٠٠ ومش كراش.
  // دي نفس المسارات اللي كانت بتضرب ReferenceError وتقتل العملية؛ الحجب هنا جوه الكود مش بس على الحافة.
  try {
    const _lp3 = String((url && url.pathname) || req.url || '').split('?')[0];
    if (/^\/(guide|site-preview|site-preview-v1|preview)\/(privacy|account-deletion)(\/|$)/.test(_lp3)) {
      res.writeHead(403, Object.assign(SEC(false), { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' }));
      return res.end('403');
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5861' }); }
  const fs = require('fs'), path = require('path');
  const base = path.join(__dirname, 'public', dir || 'site-preview');
  let rel = ''; try { rel = decodeURIComponent(url.pathname.replace(/^\/(?:site-preview(?:-v1)?|guide|preview)\/?/, '')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5864' });}
  // 2026-12-18: المسار اللي بينتهي بسلاش (مثل /site-preview/v2/) كان بيرجع 404 لأن path.join بيطلّع مجلد.
  if (rel && rel.endsWith('/')) rel += 'index.html';
  // PROD-STATIC-LEGAL-BYPASS: نسخ الخصوصية/حذف الحساب في المعاينات اتنقلت لـtemplates/legal/preview/<dir>/
  // لأن السيرفر الاستاتيكي كان بيخدمها خام من public/ قبل ما fill تشتغل.
  const _legalRel = /^(privacy|account-deletion)\/index\.html$/.test(String(rel || 'index.html'));
  const root = _legalRel ? path.join(LEGAL_DIR, 'preview', dir || 'site-preview') : base;
  const f = path.normalize(path.join(root, rel || 'index.html'));
  if (f !== root && !f.startsWith(root + path.sep)) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('403'); }
  const T = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.webm': 'video/webm', '.pmtiles': 'application/octet-stream' };
  fs.readFile(f, (e, buf) => {
    if (e) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('404'); }
    // بند (الموانع — متابعة لأمر main 2026-12-17 على privacy.html/account-deletion.html): نسخ /site-preview و/site-preview-v1
    // للخصوصية وحذف الحساب كانت ملفات ثابتة قديمة فيها العنوان القديم المطبوع مطبوع حرفيًا،
    // وبتتسلم للعامة من غير بوابة (pvExempt). نفس منطق الاستبدال الديناميكي بتاع الصفحات الحقيقية اتطبق هنا كمان.
    if (_legalRel) {
      try {
        const _s2 = D.getSettings() || {}; const htm = require('./legaladdr').fill(buf.toString('utf8'), _s2.company_address, _s2.company_phone);   // UJ-LEGAL-ADDR-01: servePreview بره نطاق addrFill — نفس الدالة من الموديول



        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(htm);
      } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:5887' });}
    }
    res.writeHead(200, { 'Content-Type': T[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
}
function dzGateOpen(){ try { const s=require('fs').readFileSync(require('path').join(__dirname,'.dzops-open-until'),'utf8').trim(); const t=Date.parse(s); return !!t && Date.now() < t; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5893' }); return false; } }

// EX-133 (2026-12-12): شاشات الستاف ليست عامة. بوابة العرض المفتوحة تجعل التوكن فارغًا فكانت تُسلّم للكل.
function staffGateOk(req){ try { const GT = dzGateOpen() ? '' : process.env.DZOPS_TOKEN; const ck = String(req.headers.cookie || ''); if (GT && ck.split(';').map(x => x.trim()).indexOf('dzops=' + GT) >= 0) return true; const u = sessUser(parseCookies(ck).sid); if (u && require('./otp').staffRole(u.role)) return true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5896' });} return false; }
// ===== بوابة التيست داخل التطبيق (قرار main 2026-12-18) =====
// الفلاج: ~/.dz-security/staging-open (JSON: until/ips/by/note، صلاحية 600).
// fail closed: ملف مش موجود · JSON بايظ · until عدّى · ips فاضية · IP مش في القايمة = مقفول.
// كاش ٢٥٠ مللي مربوط بـmtime+size، فأي كتابة جديدة تلغي الكاش فورًا.
// مسار مطلق ثابت — ممنوع الاعتماد على HOME: في worker بيشتغل بـHOME=مجلد الدومين وواحد بـHOME=/home/...
const STAGING_FLAG = String(process.env.DZ_STAGING_FLAG || '/home/u203575446/.dz-security/staging-open');
let _sgCache = { key: '', at: 0, val: null };
let _sgExpiredHour = -1;
function _sgIp(req) {
  // خلف LiteSpeed/Passenger الاتصال ممكن يكون على unix socket (remoteAddress فاضي)،
  // فبنعتمد على x-forwarded-for الأول، وبعدها عنوان الاتصال.
  try {
    const xf = String(req.headers['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (xf.length) return String(xf[xf.length - 1]).replace(/^::ffff:/, '');
    return String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5912' }); return ''; }
}
// 2026-12-18 (عطل برود): البوابة دي للتيست بس. أي بيئة مش تيست = مفتوح دايمًا،
// وإلا كل صفحة بترجع 401 على برود لأن مفيش فلاج هناك.
function _sgIsTestEnv() {
  const dd = String(process.env.DATA_DIR || '');
  if (/test\.diziel\.app/.test(dd)) return true;
  return String(process.env.DZ_GATE || '') === '1';
}
// 2026-12-18 (قرار Main): جلسة اختبار بدون لوجين — للاختبارات اللي بتختبر حاجة تانية غير اللوجين.
// شروط إجبارية مع بعض: NODE_ENV=test · DIZIEL_TEST_FAST_LOGIN=1 · اتصال من loopback · مستخدم اختبار معروف بس.
const TEST_SESSION_USER = 'dz_test_session';
function _testSessionUser(req) {
  if (String(process.env.NODE_ENV || '') !== 'test') return null;
  if (String(process.env.DIZIEL_TEST_FAST_LOGIN || '') !== '1') return null;
  const ip = _sgPeerIp(req);
  if (ip !== '127.0.0.1' && ip !== '::1') return null;
  try {
    let u = D.db.prepare('SELECT * FROM users WHERE username=?').get(TEST_SESSION_USER);
    if (!u) {
      const h = D.hashPw(require('crypto').randomBytes(24).toString('hex'));
      const id = D.db.prepare('INSERT INTO users(username,name,role,salt,hash,active,must_change,created_at) VALUES(?,?,?,?,?,1,0,?)')
        .run(TEST_SESSION_USER, 'مستخدم اختبار', 'data', h.salt, h.hash, new Date().toISOString()).lastInsertRowid;
      try { D.db.prepare('UPDATE users SET is_test=1 WHERE id=?').run(Number(id)); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:5935' });}
      u = D.db.prepare('SELECT * FROM users WHERE id=?').get(Number(id));
    }
    return (u && u.active) ? u : null;
  } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:5939' }); return null; }
}
// 2026-12-18 (قرار Main): نسخة تدريب محلية على نفس الصندوق مش محتاجة نافذة — بشرطين إجباريين مع بعض:
//   ١) العملية NODE_ENV=test  ٢) الاتصال من 127.0.0.1 أو ::1 (عنوان الاتصال نفسه، مش x-forwarded-for).
// أي شرط ناقص ⇒ البوابة تقفل زي ما هي. ده استثناء للاختبار الداخلي، مش باب خلفي.
function _sgPeerIp(req) {
  try { return String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, ''); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5945' }); return ''; }
}
function _sgDrillLocal(req) {
  if (String(process.env.NODE_ENV || '') !== 'test') return false;
  let drill = false; try { const EG = require('./envguard'); drill = !!(EG && EG.drillActive && EG.drillActive()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5949' }); drill = false; }
  if (!drill) return false;
  const ip = _sgPeerIp(req);
  return ip === '127.0.0.1' || ip === '::1';
}
// 2026-12-18 (أمر main): تطبيق العميل /app/client/ عام على التيست — المسار ده بس، من غير نافذة IP.
// باقي الموقع و/app/partner/ و/app/staff/ يفضلوا مقفولين. برود مالوش علاقة: _sgIsTestEnv هي الحاكم الأول.
function _sgPublicClientPath(req) { try { return /^\/app\/client(\/|$)/.test(String(req.url || '/').split('?')[0]); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5956' }); return false; } }
// 2026-12-18 (أمر main): مسارات API محددة للعميل على التيست بس — مش /api/ كله. الفتح ده على بيئة التيست فقط.
const _PUBLIC_API_RE = /^\/api\/(?:login(?:\/|$)|auth\/otp(?:\/|$)|logout(?:\/|$)|meta(?:\/|$)|portal(?:\/|$)|notify|chat|legal(?:\/|$)|links|account-deletion-self(?:\/|$)|devicepos(?:\/|$)|places(?:\/|$))/;   // 2026-12-18 (main): auth/otp = مساري دخول تطبيق العميل — لازم يعدّوا بوابة التيست زي /api/login، وإلا يرجعوا مقفولين
function _sgPublicPath(req) { try { const u = String(req.url || '/').split('?')[0]; return _sgPublicClientPath(req) || _PUBLIC_API_RE.test(u) || u === '/' || u === '/index.html'; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5959' }); return false; } }
// 2027-01-01 (أمر main): قائمة البوابة بقت تقبل مدى CIDR مع العنوان الحرفي — شبكة محمد المصرية بتغيّر IP كل طلب،
//   فمطاردة عنوان بعنوان كانت بتقفل الفحص كل شوية. الحرفي زي ما هو، والمدى بيتكتب base/bits.
//   الحد الأدنى ٨ بتات: أي مدى أوسع (0.0.0.0/0) بيترفض — البوابة تفشل مقفولة مش مفتوحة.
function _sgIpMatch(ip, entry) {
  try {
    const e = String(entry || '').trim();
    if (!e) return false;
    if (e.indexOf('/') < 0) return ip === e;
    const parts = e.split('/');
    const base = String(parts[0] || '').trim();
    const bits = Number(parts[1]);
    if (!isFinite(bits) || Math.floor(bits) !== bits || bits < 8 || bits > 32) return false;
    if (String(ip).indexOf(':') >= 0 || base.indexOf(':') >= 0) return false;   // IPv6: مطابقة حرفية بس
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(String(ip)) || !/^\d{1,3}(\.\d{1,3}){3}$/.test(base)) return false;
    const toInt = (x) => x.split('.').reduce((a, o) => ((a << 8) >>> 0) + (Number(o) || 0), 0) >>> 0;
    const mask = (0xFFFFFFFF << (32 - bits)) >>> 0;
    return ((toInt(String(ip)) & mask) >>> 0) === ((toInt(base) & mask) >>> 0);
  } catch (err) { return false; }
}
function stagingGate(req) {
  if (!_sgIsTestEnv()) return { ok: true, why: 'not-test-env' };
  if (_sgPublicPath(req)) return { ok: true, why: 'public-client' };
  if (_sgDrillLocal(req)) return { ok: true, why: 'drill-local' };
  try {
    let st = null;
    try { st = fs.statSync(STAGING_FLAG); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5966' }); return { ok: false, why: 'absent' }; }
    const key = String(st.mtimeMs) + ':' + String(st.size);
    const now = Date.now();
    if (_sgCache.key !== key || (now - _sgCache.at) > 250) {
      let val = { ok: false, why: 'bad' };
      try {
        if ((st.mode & 0o777) !== 0o600) { val = { ok: false, why: 'badmode' }; }
        else {
          const j = JSON.parse(fs.readFileSync(STAGING_FLAG, 'utf8'));
          const t = Date.parse(String((j && j.until) || ''));
          const ips = Array.isArray(j && j.ips) ? j.ips.map(String) : [];
          if (!t || !isFinite(t)) val = { ok: false, why: 'bad' };
          else if (Date.now() >= t) val = { ok: false, why: 'expired', until: j.until };
          else if (!ips.length) val = { ok: false, why: 'noips' };
          else val = { ok: true, until: j.until, ips: ips, by: String((j && j.by) || ''), note: String((j && j.note) || '') };
        }
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5982' }); val = { ok: false, why: 'bad' }; }
      _sgCache = { key: key, at: now, val: val };
      try {
        if (!val.ok && val.why === 'bad') { D.audit('staging', 'staging_flag_bad', 'staging_window', 'flag', {}); }
        else if (!val.ok && val.why === 'expired') {
          const hr = Math.floor(Date.now() / 3600000);
          if (_sgExpiredHour !== hr) { _sgExpiredHour = hr; D.audit('staging', 'staging_flag_expired', 'staging_window', 'flag', { until: val.until }); }
        }
      } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:5990' });}
    }
    const v = _sgCache.val;
    if (!v || !v.ok) return v || { ok: false, why: 'absent' };
    const ip = _sgIp(req);
    if (!ip || !v.ips.some((e) => _sgIpMatch(ip, e))) return { ok: false, why: 'ip' };
    return v;
  } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:5997' }); return { ok: false, why: 'err' }; }
}
async function handle(req, res) {
  // STATIC-DENYLIST (٢٥ ديسمبر ٢٠٢٦): أي مسار بينتهي بامتداد حساس = ٤٠٤، بغض النظر عن مكان الملف.
  // الحماية الحالية جاية من هوستنجر مش مننا (.htaccess بتاعنا مش في مسار الخدمة)،
  // فملف .db/.log/.sqlite/.tgz/.rar/.7z لو اتحط في public/ هيبقى على النت.
  // الميدلوير ده جوه Node، فبيمشي مع كل نشر ومش معتمد على إعداد سيرفر.
  { const _pd = String(req.url || '/').split('?')[0];
    if (/\.(db|log|sqlite|tgz|rar|7z|bak|sql|env|save|swp|old|orig)$/i.test(_pd)) {
      try { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }); res.end('Not found'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6006' }); }
      return;
    } }
  // البوابة أول حاجة: /api/health دايمًا مسموح (منعًا لقفل طريقنا على نفسنا)،
  // وبعدها الفلاج، وبعدها جلسة موظف صالحة. أي حالة مش متأكد منها = مقفول.
  { const _g = stagingGate(req);
    const _p0g = String(req.url || '/').split('?')[0];
    if (_g.ok) { try { res.setHeader('x-dz-gate', 'open'); res.setHeader('x-dz-gate-ip', _sgIp(req)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6013' });} }
    else if (_p0g !== '/api/health' && !/^\/api\/backup\/(tick|archive)(\?|$)/.test(_p0g)) {   // مسارات الكرون محمية بتوكنها
      let _su = null; try { const _ck2 = parseCookies(req.headers.cookie); _su = sessUser(_ck2.sid) || sessUser(_ck2.csid); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6015' });}   // 2026-12-21: جلسات العميل/السواق بتتحفظ في csid مش sid — البوابة كانت بتقفلها 401 «البيئة دي مقفولة»
      if (!_su) { const _tu = _testSessionUser(req); if (_tu) { try { const _ck = newSession(_tu.id, ckNameFor(_tu.id)); res.setHeader('Set-Cookie', _ck); _su = _tu; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6016' });} } }
      if (!_su) {
        try { D.audit('staging', 'staging_gate_deny', 'staging_window', 'flag', { why: String(_g.why || '?'), ip: _sgIp(req), path: STAGING_FLAG, uri: String(req.url || '').slice(0, 120) }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6018' });}
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', 'x-dz-gate': 'closed:' + String(_g.why || '?'), 'x-dz-gate-ip': _sgIp(req), 'x-dz-gate-path': STAGING_FLAG });
        return res.end(JSON.stringify({ error: 'البيئة دي مقفولة.', error_en: 'This environment is locked.' }));
      }
    } }
  try { if (TILEDARK && TILEDARK.tryServe(req, res)) return; } catch (e) { console.error('tiledark:', e && e.message); }   // 2026-12-12 (test): /tiles/dark/z/x/y.png
  { const _pu0 = String(req.url || '/').split('?')[0];   // 2026-12-11: /supplier/ و/driver/ كانا 404 — والكود نفسه يرسل الناس إليهما (quotes.js:64، guide.js:27-40). والتحويل قبل بوابة النسخة التجريبية ليظهر من الخارج؛ والوجهة نفسها ما زالت محمية بالبوابة
    // UJ-DRIVER-08 (2026-12-22): /driver/ كان بيحوّل على /download — يعني اللينك اللي مع السواقين بيوديهم
    // على صفحة تحميل، والشاشة الشغالة (فيها قبول الرحلة وكل أزرار المراحل) موجودة على «/» ومحدش بيوصلها.
    // بقى يوجّه للويب الشغال. البوابة زي ما هي: السواق اللي مش قابض الرحلة لسه بياخد ٤٠٠ على أول مرحلة.
    // ٢٩ ديسمبر ٢٠٢٦ (قرار main): /driver كان بيحوّل على «/» (الصفحة التسويقية) — بقى ٣٠١ على /download
    //   زي /owner. تطبيق السواق Flutter، ومدخل النقلة الحقيقي /t/<token> ما بيتغيّرش.
    // DRIVER-PORTAL-0101 (١ يناير ٢٠٢٧ — قرار محمد: «اعمله بوابة»): /driver/ بقت بوابة ويب حقيقية للسواق،
    //   بنفس صفحة /client/ و/staff/ ونفس نظام الدخول (APPS.driver تحت في نفس الملف). قبل كده كان ٣٠١ على
    //   /download فالسواق ماكانش بيوصل على الويب لأي شاشة — لا نقلاته ولا العهدة ولا إشعاراته.
    //   اللي ما اتغيّرش بالحرف: /t/<token> (صفحة النقلة برابطها) و/app/* (نسخ Flutter).
    // 2026-12-15 (main): /supplier/ كان يذهب إلى /app/partner/ الذي 404 — صار يذهب إلى صفحة التحميل مثل /driver/
    // OWNER-LINK-GOES-TO-DOWNLOAD (٢٥ ديسمبر ٢٠٢٦): /supplier/ كان بيحوّل على صفحة تحميل APK —
    // وكل إشعارات المالك في السيرفر بتشاور على /supplier/#/… فكان كل لينك بيوصله مكسور.
    // بقى زي /driver/: يوجّه للويب الشغال. صفحة التحميل نفسها زي ما هي على /download.
    if ((req.method === 'GET' || req.method === 'HEAD') && /^\/supplier(\/|$)/.test(_pu0)) { res.writeHead(302, { Location: '/', 'X-Robots-Tag': 'noindex, nofollow' }); return res.end(); } }
  // APP-PRIVATE-SERVE 2026-12-10: ملفات الشاشات بتتسلم من Node بعد التحقق من كوكي dzops
  { const _p0 = String(req.url || '/').split('?')[0];
    const m = _p0.match(/^\/app\/(driver|agent|staff|client|partner)(\/.*)?$/);
    if (m && (req.method === 'GET' || req.method === 'HEAD')) {
      // 2026-12-19 (بند ٤٧ محور ١): ملفات النقطة والنسخ الاحتياطية مش بتتسلم من /app/* كمان — نفس قاعدة hiddenPath.
      if (/(^|\/)\.(?!well-known(\/|$))/.test(_p0) || /-backup-\d{6,}[^\/]*$/i.test(_p0)) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' }); return res.end('Not found'); }
      // ٢٩ ديسمبر ٢٠٢٦ (STAFF-ROUTE-RETURNS-RAW-JSON): غير المسجّل كان بياخد JSON ٤٠٣ خام في المتصفح.
      //   دلوقتي بيتحوّل لصفحة الدخول، وبعد الدخول بيرجع لنفس المسار اللي كان رايحه.
      if (m[1] === 'staff' && !staffGateOk(req)) {
        res.writeHead(302, { Location: '/?next=' + encodeURIComponent(_p0 || '/app/staff/'), 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
        return res.end();
      }
      const GT = dzGateOpen() ? '' : process.env.DZOPS_TOKEN;
      const ck = String(req.headers.cookie || '');
      const ok = !GT || ck.split(';').map(x => x.trim()).indexOf('dzops=' + GT) >= 0 || (m[1] === 'client' && _sgIsTestEnv());   // 2026-12-18 (أمر main): العميل عام على التيست
      if (!ok) { let kk = ''; try { kk = new URL(String(req.url || ''), 'https://x').searchParams.get('k') || ''; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:5985' });}
        if (kk && kk === GT) { res.writeHead(302, { 'Set-Cookie': 'dzops=' + GT + '; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Lax', 'Location': _p0 || '/', 'X-Robots-Tag': 'noindex, nofollow' }); return res.end(); }
        res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' }); return sendErr(res, 403, 'النسخة التجريبية تحتاج رابط دخول. افتح رابط الدخول (?k=…) مرة واحدة على هذا المتصفح، وبعدها سيفتح كل شيء.', 'This demo needs an access link. Open the link (?k=…) once in this browser and everything will open.', { extra: { gate: true, need_gate: true } }); }
      let rel = m[1] + String(m[2] || '/');
      if (rel.endsWith('/')) rel += 'index.html';
      // ٢٩ ديسمبر ٢٠٢٦: تطبيق الستاف مش في app-private/app (اللي فيه client بس) — مكانه public/app.
      //   كل مسار بياخد مكانه الصح بدل ٤٠٤ «Not found» على /app/staff/.
      const base = (m[1] === 'staff' || m[1] === 'partner') ? path.join(__dirname, 'public', 'app') : path.join(__dirname, 'app-private', 'app');
      const full = path.normalize(path.join(base, rel));
      if (!full.startsWith(base + path.sep)) { res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('forbidden'); }
      try {
        const st = fs.statSync(full); if (!st.isFile()) throw new Error('notfile');
        const ext = path.extname(full).toLowerCase();
        const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.ico': 'image/x-icon', '.map': 'application/json' , '.wasm': 'application/wasm', '.otf': 'font/otf', '.apk': 'application/vnd.android.package-archive', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
        // APP-LOGIN-16S/17S (٣١ ديسمبر ٢٠٢٦): بندل فلاتر (main.dart.js = ١٦٫٤ ميجا للشريك) كان بيتخدم
        //   خام وبـno-store: كل فتح للتطبيق بينزّل ١٦ ميجا من الأول، والموبايل ياخد ١٦ ثانية صفحة بيضا.
        //   الحل هنا: ضغط بث (br/gzip) للنصوص + كاش طويل للأصول المبصومة (main.dart.js وassets)
        //   وno-store لملفات الإقلاع اللي بتتغير (index.html · flutter_bootstrap.js · service worker).
        const ae = String(req.headers['accept-encoding'] || '');
        const isText = /\.(js|mjs|json|css|html|txt|wasm|symbols)$/.test(ext);
        const bootFile = /(^|\/)(index\.html|flutter_bootstrap\.js|flutter_service_worker\.js|flutter\.js|version\.json)$/i.test(rel);
        const cc = bootFile ? 'no-store' : 'public, max-age=604800, must-revalidate';
        const hdrs = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cc, 'X-Robots-Tag': 'noindex, nofollow' };
        if (!bootFile) { try { hdrs['ETag'] = 'W/"' + st.size.toString(16) + '-' + Math.round(st.mtimeMs).toString(16) + '"'; if (String(req.headers['if-none-match'] || '') === hdrs['ETag']) { res.writeHead(304, hdrs); return res.end(); } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6074' });} }
        if (isText && st.size > 4096 && /\b(br|gzip)\b/.test(ae)) {
          const zlib = require('zlib');
          const enc = /\bbr\b/.test(ae) ? 'br' : 'gzip';
          hdrs['Content-Encoding'] = enc; hdrs['Vary'] = 'Accept-Encoding';
          res.writeHead(200, hdrs);
          if (req.method === 'HEAD') return res.end();
          const stream = enc === 'br' ? zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: st.size } }) : zlib.createGzip({ level: 1 });
          const src = fs.createReadStream(full);
          src.on('error', () => { try { res.destroy(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6083' });} });
          stream.on('error', () => { try { res.destroy(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6084' });} });
          return src.pipe(stream).pipe(res);
        }
        hdrs['Content-Length'] = st.size;
        res.writeHead(200, hdrs);
        if (req.method === 'HEAD') return res.end();
        return fs.createReadStream(full).pipe(res);
      } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6091' }); res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
    }
  }
  // بوابة توكن النسخة التجريبية: كوكي dzops أو ?k=<token> (يحوّل ويضع الكوكي)، وغير ذلك 403
  { if (/^\/app\/staff/.test(String(req.url || '').split('?')[0]) && !staffGateOk(req)) { return sendErr(res, 403, 'شاشات الستاف محتاجة تسجيل دخول', 'Staff screens require signing in.', { headers: { 'X-Robots-Tag': 'noindex, nofollow' } }); }
  const GT = dzGateOpen() ? '' : process.env.DZOPS_TOKEN;
    if (GT) {
      let ck = ''; try { ck = String(req.headers.cookie || ''); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6098' });}
      let kk = ''; try { kk = new URL(String(req.url || ''), 'https://x').searchParams.get('k') || ''; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6033' });}
      const okCookie = ck.split(';').map(x => x.trim()).indexOf('dzops=' + GT) >= 0;
      if (kk && kk === GT) {
        const dest = String(req.url || '/').split('?')[0] || '/';
        res.writeHead(302, { 'Set-Cookie': 'dzops=' + GT + '; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Lax', 'Location': dest, 'X-Robots-Tag': 'noindex, nofollow' });
        return res.end();
      }
      // استثناء مسارات المقر التفاعلي: heartbeat وagents محميين بتوكن x-aihq-token جوه الـAPI
      const hbExempt = /^\/api\/aihq\/(heartbeat|agents|executive)\/?$/.test(String(req.url || '').split('?')[0]);
      const _pu = String(req.url || '').split('?')[0];
      const _legalLocked = /^\/(guide|site-preview|site-preview-v1|preview)\/(privacy|account-deletion)(\/|$)/.test(_pu);   // LEGAL-DIR-CRASH 2026-12-25: مش معفية من بوابة الكوكي
      const payExempt = /^\/pay\/result$/.test(_pu) || /^\/api\/pay\//.test(_pu); const pvExempt = _pu === '/offline.html' || /^\/app-manifest\//.test(_pu) || /^\/(guide|site-preview-v1|site-preview)(\/|$)/.test(_pu) || _pu === '/' || /^\/(prices|pricing)(\/|$)/.test(_pu) || _pu === '/api/public' || /^\/app\/client(\/|$)/.test(_pu) || _PUBLIC_API_RE.test(_pu) || /\.(js|css|png|jpe?g|webp|svg|ico|woff2?|ttf|mp4|webm|wasm)$/.test(_pu);   // 2026-12-07: /app/client (Flutter) مفتوح من غير توكن + wasm مسموح — البوابة بتفضل على /api   // الصفحات العامة للعرض بره (test بس)   // الدليل والمعاينة: مفتوحين للعرض بره (test بس)
      if (!okCookie && !hbExempt && (!pvExempt || _legalLocked) && !payExempt) {
        // 2026-12-07: صفحة ودّية بدل 403 العارية — 403 بسيطة كانت بتخلي المستخدم يفكر إن الموقع واقع
        if (_legalLocked || /^\/api\//.test(_pu) || !(req.method === 'GET' && /text\/html/.test(String(req.headers.accept || '')))) {
          res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
          return sendErr(res, 403, 'النسخة التجريبية تحتاج رابط دخول. افتح رابط الدخول (?k=…) مرة واحدة على هذا المتصفح، وبعدها سيفتح كل شيء.', 'This demo needs an access link. Open the link (?k=…) once in this browser and everything will open.', { extra: { gate: true, need_gate: true } });
        }
        const wantsHtml = req.method === 'GET' && /text\/html/.test(String(req.headers.accept || '')) && !/^\/api\//.test(_pu);
        if (wantsHtml) {
          const b = (() => { try { return String(D.getSettings().brand_name || D.getSettings().company_name || 'ديزل').split(/\s+/)[0]; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6119' }); return 'ديزل'; } })();
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' });
          return res.end(msgPage(req, { titleAr: b + ' — نسخة تجريبية', titleEn: b + ' — demo', raw: true,
            bodyStyle: 'font-family:system-ui,sans-serif;background:#f3f8fa;color:#0b2240;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px',
            bodyAr: `<div style="max-width:460px;background:#fff;border-radius:16px;padding:28px 22px;box-shadow:0 8px 30px rgba(11,34,64,.08);text-align:center"><div style="font-size:26px;font-weight:800;letter-spacing:-.5px">${b}</div>`,
            bodyEn: `<div style="max-width:460px;background:#fff;border-radius:16px;padding:28px 22px;box-shadow:0 8px 30px rgba(11,34,64,.08);text-align:center"><div style="font-size:26px;font-weight:800;letter-spacing:-.5px">${b}</div><h1 style="font-size:19px;margin:14px 0 8px">The demo needs an access link</h1><p style="margin:0;color:#5b6b7b;line-height:1.7;font-size:14px">Open the access link you received (it contains <code dir="ltr">?k=…</code>) once, and every demo page will open in this browser for a week.</p></div>` }));
        }
        res.writeHead(403, { 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex, nofollow' }); return res.end(msgPage(req, { titleAr: '403', titleEn: '403', bodyAr: 'النسخة التجريبية محتاجة رابط دخول.', bodyEn: 'The demo needs an access link.' }));
      }
    } }

  const url = new URL(req.url, 'http://x');
  // DEF-297 (٣١ ديسمبر ٢٠٢٦): تطبيق السواق/البوابة بيبني على أصل الـAPI، ولو اتقدّم من أصل تاني
  //   المتصفح بيبعت preflight — وكان بيرجع ٤٠١ من غير أي هيدر CORS، فالتطبيق يقول
  //   «We can't reach the server» والعدادات فاضية مع إن الجلسة سليمة.
  //   القاعدة: **أصل محدّد من الإعداد** (مفيش *) · Credentials للأصول المسجّلة بس ·
  //   OPTIONS من أصل مسجّل ⇒ ٢٠٤، ومن أصل غريب ⇒ ٤٠١ (مش يفتح).
  {
    const _org = String(req.headers.origin || '').trim();
    // CORS-PRICING (٢ يناير ٢٠٢٧ — أمر main): صفحة «احسب السعر» بتتنقل لموقع diziel.com وبتنادي
    //   /api/pricing هنا — والمسارات المسموحة كانت driver|portal|agent|me بس، فالنداء كان هيتمنع
    //   في المتصفح (صفحة شغالة على التيست وواقعة على الموقع). pricing اتضاف — قراءة/تسعير عام
    //   محمي أصلًا بـpublic_on + rate-limit، ومفيش أي صلاحية كتابة بتتوسّع.
    const _appPath = /^\/api\/(driver|portal|agent|me|pricing)(\/|$)/.test(url.pathname);
    if (_appPath && _org) {
      let _list = [];
      try { const _v = (D.getSettings() || {}).app_cors_origins; _list = Array.isArray(_v) ? _v.map(String) : String(_v == null ? '' : _v).split(',').map((x) => x.trim()).filter(Boolean); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6141' }); _list = []; }
      const _okOrigin = _list.indexOf(_org) >= 0;
      if (_okOrigin) {
        const _h = { 'Access-Control-Allow-Origin': _org, 'Vary': 'Origin', 'Access-Control-Allow-Credentials': 'true',
          'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
          'Access-Control-Allow-Headers': 'authorization, content-type, x-requested-with, idempotency-key, x-idempotency-key, x-app-area',
          'Access-Control-Max-Age': '600' };
        for (const _k of Object.keys(_h)) res.setHeader(_k, _h[_k]);
        if (req.method === 'OPTIONS') { res.writeHead(204, _h); return res.end(); }
      } else if (req.method === 'OPTIONS') {
        // أصل غير مسجّل: بنرد ٤٠١ صريح بدل ما نسيب المتصفح يبلع الطلب بصمت
        try { require('./auditfail').write({ action: 'cors_origin_denied', entity: 'http', entity_id: url.pathname, origin: _org }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6152' }); }
        res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(JSON.stringify({ error: 'أصل غير مسموح بهذا التطبيق', code: 'CORS_ORIGIN_DENIED' }));
      }
    }
  }
  // CORS للنقاط العامة بس (تسعير/عروض): diziel.com وwww بس — ممنوع * على أي نقطة مربوطة بجلسة
  { const _o = String(req.headers.origin || '');
    const _pub = /^\/api\/pricing(\/|$)/.test(url.pathname) || /^\/api\/public(\/|$)/.test(url.pathname);
    if (_pub && (_o === 'https://diziel.com' || _o === 'https://www.diziel.com')) {
      const _ch = { 'Access-Control-Allow-Origin': _o, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, X-Requested-With', 'Access-Control-Max-Age': '86400' };
      for (const _k of Object.keys(_ch)) res.setHeader(_k, _ch[_k]);
      if (req.method === 'OPTIONS') { res.writeHead(204, _ch); return res.end(); }
    } }
  if (url.pathname === '/sso') {   // 2026-12-11: دخول موحد من ops لنسخة التيست — توكن 60 ثانية مرة واحدة
    const ssoFail = (code, msg) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(msgPage(req, { titleAr: 'الدخول الموحد', titleEn: 'Single sign-on', raw: true, bodyStyle: 'font-family:system-ui,-apple-system,sans-serif;padding:40px;text-align:center;color:#333', bodyAr: '<h3>' + msg + '</h3>', bodyEn: '<h3>' + (code === 410 ? 'This sign-on link has expired. Sign in again from the dashboard.' : 'Sign-on failed. Go back to the dashboard and try again.') + '</h3>' })); };
    try {
      const t = String(url.searchParams.get('t') || '');
      const dot = t.indexOf('.');
      if (dot < 1) return ssoFail(400, 'رابط الدخول غير صالح.');
      const pl64 = t.slice(0, dot), sig = t.slice(dot + 1);
      const b64u = (b) => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      const secret = fs.readFileSync(ssoKeyPath(), 'utf8').trim();
      const want = b64u(crypto.createHmac('sha256', secret).update(pl64).digest());
      if (want.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return ssoFail(403, 'التوقيع غير صحيح.');
      const pl = JSON.parse(Buffer.from(pl64.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
      if (!pl || pl.aud !== 'test') return ssoFail(403, 'التوكن ليس لنسخة التيست.');
      if (!(Number(pl.exp) > Date.now())) return ssoFail(403, 'الرابط انتهت صلاحيته. ارجع لـ ops وافتح الرابط مرة أخرى.');
      D.db.prepare('CREATE TABLE IF NOT EXISTS sso_used(jti TEXT PRIMARY KEY, at INTEGER)').run();
      try { D.db.prepare('DELETE FROM sso_used WHERE at < ?').run(Date.now() - 86400000); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6181' });}
      try { D.db.prepare('INSERT INTO sso_used(jti,at) VALUES(?,?)').run(String(pl.jti), Date.now()); }
      catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6183' }); return ssoFail(403, 'الرابط استُخدم من قبل.'); }
      const u = D.db.prepare('SELECT id,username,role,active FROM users WHERE username=?').get(String(pl.u));
      if (!u || !u.active) return ssoFail(403, 'لا يوجد حساب مطابق على التيست.');
      const sck = newSession(u.id, ckNameFor(u.id));
      try { D.audit(u.username, 'login_sso', 'users', u.username, { from: 'ops', ip: clientIp(req) }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6187' });}
      res.writeHead(302, { Location: '/', 'Set-Cookie': sck, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
      return res.end();
    } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6190' }); return ssoFail(500, 'تعذر إكمال الدخول الموحد.'); }
  }
  // 2026-12-21 (قرار محمد): صفحة إعادة تعيين كلمة السر — المالك وحده، كلمة السر بتتولّد وبتتبعت للحساب صاحبه ومابتظهرش على الشاشة.
  if ((req.method === 'GET' || req.method === 'POST') && /^\/admin\/password\/?$/.test(url.pathname)) { if (await require('./adminpw').route({ req, res, url })) return; }
  if ((req.method === 'GET' || req.method === 'POST') && /^\/reset\/?$/.test(url.pathname)) { if (await require('./resetpw').route({ req, res, url })) return; }   // 2808: توكن تعيين كلمة سر لمرة واحدة (مفيش باسورد في أي رسالة)
  if (require('./paylink').publicRoute({ req, res, url })) return;   // صفحة نتيجة الدفع (عامة بالتوكن، من غير جلسة)
  // STAFF-DASHBOARD-LINK-TO-DOWNLOAD (٢٥ ديسمبر ٢٠٢٦): لينك /staff/ على برود كان بيروح /download
  // (لوحة الموظفين اختفت من المسار اللي الناس بتستخدمه). المسار بيفضل هو، والتحويل بيروح للتطبيق نفسه.
  if (req.method === 'GET' || req.method === 'HEAD') { if (/^\/staff\/?$/.test(String(url.pathname || ''))) { res.writeHead(302, { Location: '/app/staff/', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' }); return res.end(); } }
  if (url.pathname === '/site-preview' || url.pathname.startsWith('/site-preview/')) { if (!hiddenPath(req, res, url) && !internalPath(req, res, url)) servePreview(req, res, url, 'site-preview'); return; }   // معاينة صفحة الهبوط (test بس)
  if (url.pathname === '/site-preview-v1' || url.pathname.startsWith('/site-preview-v1/')) { if (!hiddenPath(req, res, url) && !internalPath(req, res, url)) servePreview(req, res, url, 'site-preview-v1'); return; }   // نفس المعاينة على مسار جديد غير متكاش
  if (url.pathname === '/guide' || url.pathname.startsWith('/guide/')) { servePreview(req, res, url, 'guide'); return; }
  if (url.pathname === '/preview' || url.pathname.startsWith('/preview/')) { servePreview(req, res, url, 'preview'); return; }   // معاينة صفحة الهبوط: مجلد ثابت public/preview (طلب Main 2026-12-08)   // الدليل التفاعلي (test)
  // INFRA-STAGING-NOT-MEASURABLE (٢٥ ديسمبر ٢٠٢٦): توكن بروب للستيدج.
  // الحماية الأصلية Basic Auth ما اتشالتش: الهيدر `X-DZ-Probe` بيعمل استثناء عند الويب سيرفر
  // (SetEnvIf في ops/htaccess-protected.conf)، والقرار الحقيقي هنا: قراءة بس · مسارات محددة ·
  // السر من الڤولت (env DZ_PROBE_TOKEN) مش من الكود · وكل استخدام بيتكتب في التدقيق.
  {
    const _pt = String(req.headers['x-dz-probe'] || '').trim();
    if (_pt) {
      const _want = String(process.env.DZ_PROBE_TOKEN || '').trim();
      const _path = String(url.pathname || '');
      const _allowPath = _path === '/api/health' || _path === '/api/version' || _path === '/api/meta' || _path === '/probe.html';
      const _same = !!_want && _pt.length === _want.length && crypto.timingSafeEqual(Buffer.from(_pt), Buffer.from(_want));
      const _why = !_want ? 'no_token_configured' : (!_same ? 'bad_token' : (String(req.method || 'GET').toUpperCase() !== 'GET' ? 'not_get' : (!_allowPath ? 'path_not_allowed' : '')));
      const _ok = _why === '';
      try { D.audit('probe', 'probe_use', 'settings', _path.slice(0, 120), { ok: _ok, why: _why || null, ip: clientIp(req), method: String(req.method || '') }); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6216' });}
      if (!_ok) return send(res, 401, { error: 'probe_not_allowed', reason: _why });
    }
  }
  // WP-06 (2026-12-20): صفحة تقدم المشاريع للمكتب — كانت موديول مش موصول بأي راوت
  if ((req.method === 'GET' || req.method === 'HEAD') && /^\/tasks\/?$/.test(url.pathname)) { if (await require('./projtasks').route({ req, res, url })) return; }
  try { if (url.pathname.startsWith('/api/')) { let _st = url.searchParams.get('show_test'); if (_st == null) { try { const _u0 = getUser(req); if (_u0 && _u0.role === 'admin') _st = demoPrefFor(_u0).on ? '1' : '0'; } catch (e0) { require('./procsafe').note('swallowed_read', e0, { where: 'server.js:6222' }); } } let _isTestU = false, _sessParty = '', _sessUser = ''; try { const _u1 = getUser(req); _isTestU = !!(_u1 && D.isTestVal(_u1.is_test)); _sessParty = String((_u1 && _u1.party) || ''); _sessUser = String((_u1 && (_u1.username || _u1.name)) || ''); } catch (e1) { _isTestU = false; _sessParty = ''; }
      // EDIT-REASON-HEADER (٢ يناير ٢٠٢٧): الهيدر X-Edit-Reason مكانش بيتحط في سياق الطلب خالص،
      //   فـrequireEditReason كان دايمًا شايف سبب فاضي. العميل بيبعته بترميز latin1 (unescape+encodeURIComponent).
      const _reasonHdr = (() => { try { const hs = (req && req.headers) || {}; let raw = ''; for (const k of Object.keys(hs)) { if (String(k).toLowerCase() === 'x-edit-reason') { raw = String(hs[k] == null ? '' : hs[k]); break; } } if (!raw) return null; return Buffer.from(raw, 'latin1').toString('utf8').trim().slice(0, 300) || null; } catch (e) { return null; } })();
      await D.reqCtx.run({ reason: _reasonHdr, ip: clientIp(req), show_test: _st === '1', is_test: _isTestU, party: _sessParty, username: _sessUser, lang: /^en/i.test(String(req.headers['accept-language'] || '')) ? 'en' : 'ar', surface: (url.pathname.split('/').filter(Boolean)[0] || 'root'), rid: String(req.headers['x-request-id'] || '') || null }, () => {
        // TEST-VIEW-WIRING (٢ يناير ٢٠٢٧): ?show_test=1 كان بيوصل لـscope.testAllowed بس، وفلتر SQL
        //   (db.showTest) مابيقراهوش — فصفوف التيست كانت بتتشال قبل ما الـscope يشوفها، والعلم يبقى
        //   ميت حتى للأدمن. هنا العلم بيتحول لـD.withTest للطلب كله، للأدمن بس (نفس شرط scope.testAllowed).
        let _adm = false;
        try { const _u2 = getUser(req); _adm = !!(_u2 && String(_u2.role || '') === 'admin'); } catch (e) { _adm = false; }
        return (_st === '1' && _adm) ? D.withTest(() => api(req, res, url)) : api(req, res, url);
      }); } else if (!(await MCP.route({ req, res, url, dispatch: handle, ip: clientIp(req) }))) {
      // ٢٨ ديسمبر ٢٠٢٦ (بند todo-01M9ZFAV9V3MHCXS418EF0FA7F): `/landing-knowledge.json` كان ٤٠٤ على برود —
      // الملف في جذر الريبو مش في public/، فمساعد صفحة الطلب كان بيشتغل بلا معرفة. الراوت بيرجّعه زي ما هو.
      if (url.pathname === '/landing-knowledge.json' && req.method === 'GET') {
        try {
          const _raw = fs.readFileSync(path.join(__dirname, 'landing-knowledge.json'), 'utf8');
          JSON.parse(_raw);
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
          return res.end(_raw);
        } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6231' });
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          return res.end(JSON.stringify({ error: 'ملف معرفة صفحة الطلب غير متاح', error_en: 'Landing knowledge file unavailable' }));
        }
      }
      // SEO-DIR-INDEX (2026-12-30): صفحات ثابتة جوه مجلدات (public/<path>/index.html) — /ar/ · /ar/about/ · /trucks/ …
      // بيدوّر على index.html للمسار اللي بينتهي بـ/ بس، وبيمنع أي خروج برّه public (.. أو رموز غريبة).
      // LEGAL-NOT-FROM-PUBLIC-DIRINDEX (١ يناير ٢٠٢٧): المسارات القانونية مستثناة — الفرع ده كان بيخدم
      // public/privacy/index.html القديمة خام على /privacy/ و/privacy/en/ (Cache-Control 300) ويتخطى
      // templates/legal خالص. القوالب القانونية مصدرها الوحيد templates/legal (LEGAL-SINGLE-SOURCE).
      const _seoP = url.pathname;
      const _legalP = /^\/(privacy|terms|account-deletion|en\/privacy|en\/account-deletion)(\/|$)/.test(_seoP);
      if ((req.method === 'GET' || req.method === 'HEAD') && !_legalP && _seoP.length > 1 && /\/$/.test(_seoP) && !/\.\.|\/\/|[^A-Za-z0-9_\-\/]/.test(_seoP)) {
        const _di = path.join(PUB, _seoP, 'index.html');
        if (_di.indexOf(PUB + path.sep) === 0 && fs.existsSync(_di)) {
          let _body = null; try { _body = fs.readFileSync(_di, 'utf8'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6242' }); _body = null; }
          if (_body != null) { res.writeHead(200, Object.assign(SEC(false), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300' })); return res.end(_body); }
        }
      }
      serveStatic(req, res, url);
    } }
  catch (err) {
    if (err && err.report) return send(res, 200, err.report);
    if (err instanceof HttpErr) return send(res, err.status, Object.assign({ error: err.message, error_en: err.en || undefined, code: err.code || undefined }, err.extra || {}), Object.assign(err.ck ? { 'Set-Cookie': err.ck } : {}, err.status === 429 ? { 'Retry-After': '60' } : {}));   // PH-14-F08: Retry-After مع كل 429   // err.ck: كوكي جهاز الدخول المبكر (p54h19)
    // 2026-12-19 (عيب: إقفال البند بيرجع ٥٠٠): رسائل بوابات الدليل بترفع من trigger في SQLite.
    if (err && /مفيش إغلاق من غير دليل|لازم لقطة شاشة|مقفول من غير دليل|المرجع المطلوب|مفيش مهمة تتسجل من غير تحقق|verified_at|نوع الطرف مطلوب/.test(String(err.message || ''))) return send(res, 400, { error: String(err.message).slice(0, 300) });
    if (err && err.status && err.status >= 400 && err.status < 500) return send(res, err.status, Object.assign({ error: err.message, error_en: err.en || undefined, code: err.code || undefined }, err.extra || {}));   // 2026-12-15: e.en بتتاخد زي ما هي   // 2026-12-13: أخطاء القفل (سبب مطلوب / أربع عيون)
    if (err && /UNIQUE/.test(String(err.message))) return send(res, 400, { error: 'القيمة مكررة' });
    //     2026-12-15: كان يُسجَّل ٧٢٧٧١ رسالة فارغة — أي خطأ يجب أن يخرج برسالته أو بنص واضح
    console.error('[api500]', (err && (err.stack || err.message)) || String(err) || '(خطأ بدون رسالة)');
    // 2026-12-15: كانت أخطاء الـ500 تضيع (الكونسول غير محفوظ) — وصارت تُكتب في ملف بالمسار والمستخدم
    let _ref = 'E' + Date.now().toString(36).toUpperCase().slice(-6);
    try {
      const fs2 = require('node:fs'), path2 = require('node:path');
      const f = path2.join(D.DATA_DIR, 'api-errors.log');
      try { const st = fs2.statSync(f); if (st.size > 2 * 1024 * 1024) fs2.renameSync(f, f + '.1'); } catch (e0) { require('./procsafe').note('swallowed_read', e0, { where: 'server.js:6262' }); }
      _ref = _ref + Math.floor(Math.random() * 1296).toString(36).toUpperCase().padStart(2, '0');
      try { console.error('[api500] ref=' + _ref); } catch (e4) { require('./procsafe').note('swallowed_read', e4, { where: 'server.js:6264' }); }
      const _u = (() => { try { return getUser(req); } catch (e1) { require('./procsafe').note('swallowed_read', e1, { where: 'server.js:6265' }); return null; } })();
      fs2.appendFileSync(f, JSON.stringify({ ref: _ref, at: new Date().toISOString(), method: req.method, url: req.url, user: (_u && _u.username) || null, role: (_u && _u.role) || null, msg: err && err.message, stack: String((err && err.stack) || '').split('\n').slice(0, 8) }) + '\n');
    } catch (e3) { require('./procsafe').note('swallowed_write', e3, { where: 'server.js:6267' }); }
    // TG-03: عدّاد 5xx — تنبيه على غرفة التحكم لو الأخطاء اتكررت في نافذة قصيرة (monitor/errors.js)
    try { require('./monitor/errors').record({ status: 500, url: req.url, ref: _ref, msg: (err && err.message) || '' }).catch(() => {}); } catch (e5) { require('./procsafe').note('swallowed_read', e5, { where: 'server.js:6269' }); }
    send(res, 500, { error: 'خطأ داخلي. المرجع: ' + _ref, error_en: 'Internal error. Reference: ' + _ref, ref: _ref });
  }
}
const server = http.createServer(handle);
let _bgStarted = false;   // D38-fix: التعريف قبل أي نداء (كان بيوقع التشغيل المباشر)
// 2026-12-22 (أداء أول طلب): التسخين كان جوه `if (require.main === module)` — وعلى Hostinger المدخل هو
// hostinger-test.js، يعني require.main مش الملف ده، فالتسخين **عمره ما اشتغل على برود**:
// أول طلب بيدفع تحميل ٣٠ موديول + computeAll (كل جداول النظام في الذاكرة). نفس عيب collect.start الميت.
// دلوقتي التسخين دالة على مستوى الموديول، بتتنفذ مع تحميل السيرفر زي startBackground بالظبط.
let _warmStarted = false;
function warmStart() {
  if (_warmStarted || process.env.DZ_NO_MODULE_WARM === '1') return; _warmStarted = true;
  global.__dzWarm = { scheduled: true, at: Date.now() };
  setTimeout(() => {
    const t0 = Date.now(); const mods = ['compute', 'kpi', 'statements', 'axleload', 'invoices', 'offers', 'operations', 'tasks',
      'documents', 'health', 'guide', 'capacity', 'csdesk', 'sop', 'collect', 'deficit', 'appapi', 'agent', 'notify',
      'activity', 'followups', 'moneydocs', 'parties', 'trucks', 'drivers', 'leads', 'ledger', 'expenses', 'employees', 'demo'];
    let ok = 0; for (const m of mods) { try { require('./' + m); ok++; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6287' }); } }
    const tC = Date.now(); try { K.computeAll(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6288' }); }
    global.__dzWarm = { scheduled: true, modules: ok, total: mods.length, computeAllMs: Date.now() - tC, totalMs: Date.now() - t0, at: Date.now() };
    try { console.log('[warmup] modules ' + ok + '/' + mods.length + ' · computeAll · ' + (Date.now() - t0) + 'ms'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6290' }); }
  }, 1200).unref();
  { let warmV = 0; const warm = () => { try { const v = D.getVersion(); if (v !== warmV) { K.computeAll(); warmV = v; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6292' }); /* التسخين اختياري */ } }; setTimeout(zprewarm, 200); setTimeout(warm, 1500).unref(); let lastV = -1, still = 0; setInterval(() => { try { const v = D.getVersion(); if (v !== lastV) { lastV = v; still = 0; return; } if (++still === 1 && v !== warmV) warm(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6292' });} }, 3000).unref(); }   // التسخين بعد ما التشغيل يهدى، ومش كل 5 ثواني أثناء الكتابة
}

// CLOSE-GUARD-BOOT (٢٥ ديسمبر ٢٠٢٦): قاعدة «مفيش إغلاق بند بلا لقطة شاشة» كانت triggers على مستوى
// القاعدة بتتفعّل بس من سكربت يدوي (scripts/close-guard-apply.js) — يعني على برود ممكن تكون مش مفعّلة.
// البوت بيعملها دلوقتي في كل بيئة (module scope، فبتشتغل في التيستات كمان).
try { const _cgN = require('./closeguard').install(D.db); console.log('[closeguard] triggers installed: ' + _cgN); } catch (e) { console.error('[closeguard] install failed: ' + ((e && e.message) || e)); }

// COLD-START-23S (٢٨ ديسمبر ٢٠٢٦): التسخين بقى **قبل فتح البورت** مش بعده.
// القياس: أول طلب بعد إقلاع بارد كان بيدفع ٢٣٫٦ ثانية (تحميل الموديولات + computeAll على قاعدة فاضية)
// — التكلفة دي بتتنقل للإقلاع بدل ما أول عميل يدفعها.
// القاعدة: التسخين **مايمنعش الإقلاع**. أي فشل بيتسجل وبيتكمّل عادي، ومفيش أي منطق أو مبلغ بيتغيّر.
let _warmDone = null;
function warmNow() {
  if (_warmDone && _warmDone.ok) return _warmDone;
  const res = { ok: true, modules: 0, total: 0, computeAllMs: 0, queryMs: 0, totalMs: 0, error: null };
  const t0 = Date.now();
  try {
    if (process.env.DZ_WARM_FORCE_FAIL === '1') throw new Error('forced warm failure (DZ_WARM_FORCE_FAIL)');
    const mods = ['compute', 'kpi', 'statements', 'axleload', 'invoices', 'offers', 'operations', 'tasks',
      'documents', 'health', 'guide', 'capacity', 'csdesk', 'sop', 'collect', 'deficit', 'appapi', 'agent', 'notify',
      'activity', 'followups', 'moneydocs', 'parties', 'trucks', 'drivers', 'leads', 'ledger', 'expenses', 'employees', 'demo'];
    res.total = mods.length;
    for (const m of mods) { try { require('./' + m); res.modules++; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6315' }); } }
    const tC = Date.now(); try { K.computeAll(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6316' }); } res.computeAllMs = Date.now() - tC;
    const tQ = Date.now(); try { D.db.prepare('SELECT 1 AS x').get(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6251' }); } res.queryMs = Date.now() - tQ;
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6318' }); res.ok = false; res.error = (e && e.message) || String(e); }
  res.totalMs = Date.now() - t0;
  _warmDone = res;
  global.__dzWarm = Object.assign({ beforeListen: true, at: Date.now() }, res);
  try { console.log('[warmup-before-listen] modules ' + res.modules + '/' + res.total + ' · computeAll ' + res.computeAllMs + 'ms · total ' + res.totalMs + 'ms' + (res.ok ? '' : ' · FAILED: ' + res.error)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6322' }); }
  return res;
}

// على Hostinger المدخل هو hostinger-test.js — يعني require.main مش server.js، وبلوك الإقلاع تحت عمره ما بيشتغل.
// فالتسخين بيتنفّذ هنا مع تحميل الموديول (زي startBackground)، وده قبل أي listen في أي مسار إقلاع.
// لو فشل: سطر في اللوج وبس — الإقلاع بيكمّل و__dzWarm.ok=false.
try { warmNow(); } catch (e) { try { console.error('[warmup-before-listen] failed: ' + ((e && e.message) || e)); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:6329' }); } }
// DEF-138 (٣١ ديسمبر ٢٠٢٦): P9 (`schemafix.ensure`) كان **جوه** `require.main` — وعلى برود المدخل
//   `hostinger-test.js` فـ`require.main !== module`، يعني الـ٢٢ إصلاح عمرهم ما اشتغلوا على برود.
//   الماسح `ops/sql-cols-scan.js` طلّع ٢٢ فرق بين الكود والمخطط رغم إن الإصلاحات مكتوبة في schemafix.
//   التنفيذ بقى هنا مع تحميل الموديول، قبل أي listen وفي أي مسار إقلاع.
try { require('./schemafix').ensure(D.db); } catch (e) { try { console.error('[schemafix-load] ' + ((e && e.message) || e)); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:6334' }); } }
// DEF-138-جردة (٣١ ديسمبر ٢٠٢٦): جردة كل `require.main === module` طلّعت إن دول كمان كانوا جوه البلوك ده —
//   وعلى برود المدخل `hostinger-test.js` يعني `require.main !== module`، فمحدش فيهم اشتغل على برود:
//   • procsafe.install — تسجيل أي انقطاع في api-errors.log (hostinger.js بيعمله، hostinger-test.js لأ)
//   • mcp.ensureKey — مفتاح MCP
//   • schemaguard.checkAtBoot — حارس المخطط وقت الإقلاع
try { require('./procsafe').install({ dir: D.DATA_DIR }); } catch (e) { try { console.error('[procsafe-load] ' + ((e && e.message) || e)); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:6340' }); } }
try { const _kf = require('./mcp').ensureKey(); if (_kf) console.log('mcp key ready fp=' + _kf); } catch (e) { try { console.error('[mcp-load] ' + ((e && e.message) || e)); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:6341' }); } }
try { require('./schemaguard').checkAtBoot(D.db); } catch (e) { try { console.error('[schemaguard-load] ' + ((e && e.message) || e)); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:6342' }); } }

if (require.main === module) {
  const pw = D.ensureAdmin(); require('./hr').backfill();   // لكل مستخدم موظف
  if (pw) { const pf = path.join(D.DATA_DIR, 'admin-initial-password.txt'); try { fs.writeFileSync(pf, 'admin\n' + pw + '\n', { mode: 0o600 }); console.log(`\n=== تم إنشاء مستخدم admin ===\nكلمة المرور لن تُطبع في اللوج. حُفظت في: ${pf} — اقرأها وامسح الملف.\n`); } catch (e) { console.log('\n=== تم إنشاء مستخدم admin ===\nمقدرناش نكتب ملف كلمة المرور. عيّن كلمة مرور من لينك تعيين.\n'); } }
  try { const _R = require('./ops/roster'); _R.registerQaTester(PORT); require('./ops/roster_roles').registerAll(_R); _R.start(); } catch (e) { console.error('roster:', e && e.message); }   // بند ٢٦٥: مُوزّع واحد لكل الأدوار المجدولة
  // P9 + حارس السكيما (20 ديسمبر 2026): التنفيذ هنا **بره** callback بتاع listen — لأن Passenger بيعترض
  // listen والـcallback مش بيتنفّذ على برود، فالحارس كان بيبقى كود ميت. دلوقتي بيشتغل مع تحميل السيرفر نفسه.
  try { require('./schemafix').ensure(D.db); } catch (e) { console.error('[schemafix] ' + (e && e.message)); if (process.env.SCHEMA_GUARD_STRICT === '1') throw e; }
  // COLD-START-23S: التسخين قبل فتح البورت — لو فشل بنكمل عادي (بنطبع الخطأ بس).
  try { warmNow(); } catch (e) { try { console.error('[warmup-before-listen] failed: ' + ((e && e.message) || e)); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:6352' }); } }
  server.listen(PORT, () => { console.log(`Server on :${PORT}  data=${D.DATA_DIR}`); try { setImmediate(() => { try { zprewarm(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6353' });} }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6353' });} });
  // UJ-PERF-01 (2026-12-22): تسخين موديولات اللوحة عند الإقلاع.
  // ليه: أول /api/home بارد كان بيدفع ~9-12 ثانية، وأغلبها تحميل كسول لـ341 موديول جوه الطلب.
  // LiteSpeed بيعيد تشغيل التطبيق بعد 5 دقايق خمول، فالتكلفة دي كان أول مستخدم بيدفعها.
  // التسخين بعد listen؛ أي فشل في موديول مش بيوقف التشغيل ومش بيغيّر أي رقم.
  startBackground();   // تذكيرات النشاطات والأتمتة وبوتات تليجرام (الموردين، المستشار الشخصي، الشات الشخصي) كل دقيقة
  const stop = () => { server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 3000); }; process.on('SIGTERM', stop); process.on('SIGINT', stop);
}
// 2026-12-09: مهام الخلفية تعمل مهما كانت طريقة تحميل التطبيق — lsnode يحمّل الملف ولا يشغّله كـmain،
// فكل المؤقتات التي كانت داخل بلوك require.main لم تكن تعمل على الإطلاق (تنبيه المهلة، النسخ اليومي، الأتمتة، التذكيرات).
function startBackground() {
  if (_bgStarted) return; _bgStarted = true;
  // 2026-12-22: تذكير مهل مطالبات التأمين — sweepDeadlines كانت موجودة ومحدش بينده بيها
  try { require('./insurance').startJobs(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6366' });}
  // UJ-NOTIF-11 (٢٨ ديسمبر ٢٠٢٦): تنبيه طقس على النقلات — إشعار بس، مرة كل ساعة على الأكثر.
  try { require('./weather').start(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6368' });}
  // KEEPALIVE 2026-12-11: طلب داخلي دوري لمنع نوم الـhandler. متقفل افتراضيًا.
  try {
    const _logKA = (m) => { try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'boot-jobs.log'), new Date().toISOString() + ' ' + m + '\n'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6371' });} };
    let _kaMs = +(process.env.KEEPALIVE_MS || 0);
    if (!_kaMs) { try { _kaMs = +(String(require('fs').readFileSync(require('path').join(__dirname, '.keepalive-ms'), 'utf8')).trim() || 0); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6373' });} }
    if (_kaMs > 0 && !global.__dzKeepAlive) {
      global.__dzKeepAlive = true;
      const _http = require('http');
      const _t = setInterval(() => {
        try {
          const _u = process.env.KEEPALIVE_URL || 'https://test.diziel.app/api/health';
          const _mod = _u.indexOf('https:') === 0 ? require('https') : require('http');
          const rq = _mod.get(_u, { timeout: 8000 }, (rs) => { rs.resume(); });
          rq.on('error', () => {}); rq.on('timeout', () => rq.destroy());
        } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6383' });}
      }, _kaMs);
      _t.unref();
      console.log('[keepalive] on every ' + _kaMs + 'ms');
      _logKA('keepalive: on ' + _kaMs + 'ms');
    } else { _logKA('keepalive: off'); }
  } catch (e) { try { console.error('keepalive ERR', e.message); } catch (e2) { require('./procsafe').note('swallowed_read', e2, { where: 'server.js:6389' });} }
  const log = (m) => { try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'boot-jobs.log'), new Date().toISOString() + ' ' + m + '\n'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6390' });} };
  try { require('./quotes').start(); log('quotes: started'); } catch (e) { log('quotes ERR ' + e.message); console.error('quotes timer', e.message); }
  try { require('./tenders').start(); log('tenders: started'); } catch (e) { log('tenders ERR ' + e.message); console.error('tenders timer', e.message); }   // WP-55: تنبيهات مواعيد التقديم
  try { require('./sla').start(); log('sla: started'); } catch (e) { log('sla ERR ' + e.message); console.error('sla timer', e.message); }   // مهلة الاستجابة والتصعيد: فحص كل ٣٠ دقيقة
  try { D.backup(); setInterval(() => D.backup(), 24 * 3600 * 1000).unref(); log('backup: ran + daily timer'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6394' }); log('backup ERR ' + e.message); }
try { require('./licalert').start(); log('licalert: started'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6395' }); log('licalert ERR ' + e.message); }   // بند ٢: إشعارات انتهاء التراخيص ٣٠/١٥/٧/يوم
  try { const _mon = require('./monitor').start(); log('monitor: ' + JSON.stringify(_mon)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6396' }); log('monitor ERR ' + e.message); }
  try { require('./nightly').start(); log('nightly: started'); } catch (e) { log('nightly ERR ' + e.message); console.error('nightly timer', e.message); }   // 2026-12-21: النسخة الليلية كان ليها start() ومحدش بينادي عليه — عشان كده الجوب وقف. دلوقتي بيشتغل من التطبيق نفسه (مفيش cron/systemd).   // بند ٣٨٨: فحص كل دقيقة
  try { require('./devices'); log('devices: loaded'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6398' }); log('devices ERR ' + e.message); }
  for (const [n, m] of [['activity', './activity'], ['adhan', './adhan'], ['actlog', './actlog'], ['automation', './automation'], ['hr', './hr'], ['nightly', './nightly'], ['podpurge', './podpurge'], ['licgate', './licgate'], ['telegrambot', './telegrambot'], ['advisorbot', './advisorbot'], ['chatbot', './chatbot'], ['drvsess', './drvsess']]) {
    try { require(m).start(); log(n + ': started'); } catch (e) { log(n + ' ERR ' + e.message); console.error('bg ' + n, e.message); }
  }
  try { setInterval(() => { require('./payreview').tick().catch(() => {}); }, 15 * 60 * 1000).unref(); log('payreview: timer'); } catch (e) { log('payreview ERR ' + e.message); }
  // DEPRECIATION-MONTHLY-TICK (٢ يناير ٢٠٢٧، قرار main): ترحيل الإهلاك الشهري تلقائيًا — أول كل شهر
  //   بيرحّل الشهر اللي قبله، ويعوّض الشهور الناقصة (قيد لكل شهر)، ويتخطى المقفول ماليًا.
  try { const _dp = require('./depreciationtick').start(); log('depreciationtick: ' + JSON.stringify(_dp)); } catch (e) { log('depreciationtick ERR ' + e.message); }
  // CLIENT-TRANSPORT-PLAN-AUTO-ORDERS (١ يناير ٢٠٢٧): الخطط المتعاقد عليها بتولّد طلبات في مواعيدها.
  // فحص كل ساعة، والتيك نفسه بيمنع نفسه من التكرار في نفس اليوم (marker في settings)، فمفيش طلبين لنفس الموعد.
  try { setInterval(() => { try { const _pa = require('./contractplans').tick(); if (_pa && _pa.created) log('plan auto-orders: ' + _pa.created + ' · plans ' + _pa.plans); } catch (e) { log('plan auto-orders ERR ' + (e && e.message)); } }, 60 * 60 * 1000).unref(); log('contractplans: auto-orders timer'); } catch (e) { log('contractplans auto-orders ERR ' + e.message); }
  /* UJ-SCORE-02 (٢٢ ديسمبر ٢٠٢٦): sweep كان مبني ومش موصول — نوع الإشعار sweep في notiftypes كان بيظهر وعمره ما اتبعت. التكرار محكوم بـdocscore_sweep (إشعار واحد لكل مستند في اليوم). */
  try { const _dsRun = () => { try { const r = require('./docscore').sweep(); if (r && r.notified) log('docscore sweep: ' + r.notified); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6404' }); log('docscore sweep ERR ' + (e && e.message)); } }; setTimeout(_dsRun, 90 * 1000).unref(); setInterval(_dsRun, 6 * 3600 * 1000).unref(); log('docscore sweep: timer'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6404' }); log('docscore sweep ERR ' + e.message); }
  // TG-07 (٢٥ ديسمبر ٢٠٢٦): تنبيه أسبوعي إن النسخة الاحتياطية شغالة — ops/backupweekly كان مبني ومحدش بيناديه.
  // الموديول نفسه بيمنع التكرار (مرة كل أسبوع) وبيطنّش لو النسخة فشلت، فالتايمر هنا كل ٦ ساعات آمن.
  try { const _bw = () => { try { Promise.resolve(require('./ops/backupweekly').maybeSend()).catch(() => { }); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6407' }); log('backupweekly ERR ' + (e && e.message)); } };
    setInterval(_bw, 6 * 60 * 60 * 1000).unref(); setTimeout(_bw, 5 * 60 * 1000).unref(); log('backupweekly: timer'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6408' }); log('backupweekly ERR ' + e.message); }
  // TG-06: ملخص الموافقات المعلقة كل ساعة على غرفة التحكم
  try { setInterval(() => { require('./ops/approvalsdigest').tick().catch(() => {}); }, 60 * 60 * 1000).unref(); log('approvalsdigest: timer'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6410' }); log('approvalsdigest ERR ' + e.message); }
  // التقرير اليومي بدل الوكيل اليومي (قرار main ٢٢ ديسمبر) — ٨ الصبح بتوقيت القاهرة، ومقفول على التيست
  try { const _dr = require('./monitor/daily-report').start(); log('daily-report: timer at ' + _dr.hour_cairo + ' Cairo'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6412' }); log('daily-report ERR ' + e.message); }
  // UJ-NEW-02 (2026-12-22): تذكير السداد الآلي المتدرّج (dunning) — جوب بيولّد التذكيرات المستحقة من نفسه
  // (٣/٧/١٤/٣٠ يوم متأخر + قبل الميعاد ٧/٣/١) مرة كل ٢٠ ساعة، والوقت متسجل فإعادة التشغيل مش بتكرر الشغل.
  try { require('./payremindtick').start({ log }); log('payremind: timer'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6415' }); log('payremind timer ERR ' + e.message); }
  // UJ-DEP-31 (2026-12-22): جوب إشعار الديبوزيت. الملف كان بيتحمّل **كسول** جوه راوت /api/deposit-notice،
  // فـstart() كانت بتتنفّذ أول ما حد يفتح الشاشة — يعني لو محدش فتحها مفيش دورة ولا إشعارات أبدًا.
  // دلوقتي بيبدأ مع السيرفر زي باقي الـsweepers. الدورة بتولّد مسودات بس (users=0)، مفيش إرسال آلي.
  try { require('./depositnotice').start(); log('depositnotice: timer'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6419' }); log('depositnotice timer ERR ' + e.message); }
  // UJ-BG-01 (2026-12-22): الإغلاق اليومي للمقر — كان صفر ذكر في الملف ده، فالجوب عمره ما اشتغل.
  // بيدور كل دقيقة وبيتنفّذ مرة واحدة يوميًا على aihq_close_time. بيولّد التقرير بس (dry)،
  // والإقفال التلقائي للمهام وراء aihq_close_auto_tick (off افتراضيًا) — قرار معلّق لمحمد.
  try { require('./aiclose').start(); log('aiclose: timer'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6423' }); log('aiclose timer ERR ' + e.message); }
try { setInterval(() => { try { const _q = require('./quotaguard').tick(); if (_q && _q.cleaned) log('quotaguard: cleaned removed=' + _q.removed + ' pct=' + _q.pct); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6424' });} }, 30 * 60 * 1000).unref(); log('quotaguard: timer 30m'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6424' });}   // 2026-12-21: الحصة عند ٨٥٪ تنضّف مخلفات التيستات قبل ما الموقع يقف
  try {
    const _bkA = require('./backuparchive');
    const _bkRun = () => { _bkA.dailyTick().then((r) => { if (r && r.built) log('ARCHIVE_DAILY built ' + r.name); }).catch(() => {}); };
    setTimeout(_bkRun, 3 * 60 * 1000).unref();
    setInterval(_bkRun, 60 * 60 * 1000).unref();
    log('backuparchive: timer');
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6431' }); log('backuparchive ERR ' + e.message); }
  try { const _clm = () => { try { const r = require('./claimstore').alertOverdue(); if (r && r.alerted) log('claims deadline alerted ' + r.codes.join(',')); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6432' }); log('claims sweep ERR ' + e.message); } }; setTimeout(_clm, 45000).unref(); setInterval(_clm, 1800000).unref(); log('claimstore: timer'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6432' }); log('claimstore ERR ' + e.message); }
  try { const _sos = () => { try { const r = require('./drvsos').sweep(); if (r.stage1.length || r.stage2.length || r.stale.length) log('sos sweep ' + JSON.stringify(r)); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6433' }); log('sos sweep ERR ' + e.message); } }; setTimeout(_sos, 20000).unref(); setInterval(_sos, 60000).unref(); log('drvsos: timer'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6433' }); log('drvsos ERR ' + e.message); }
}
warmStart();   // تسخين الموديولات وcomputeAll — لكل مدخل، مش require.main بس
if (process.env.DZ_STAGING_NO_JOBS !== '1') startBackground();
module.exports = { server, wrongApp, visibleRow, creditGate, prepare, warmNow, acctArea, KNOWN_AREAS, mailReady, issueAgreementCode, sendAgreementCodeMail };   // acctArea/KNOWN_AREAS للاختبار: نفس الحارس اللي المسار بينده   // prepare مصدَّرة للاختبار: نفس مسار التحقق اللي كل حفظ بيمشي عليه   // creditGate مصدَّرة للاختبار: بوابة الائتمان (PAYGATE)   // visibleRow مصدَّرة للاختبار: هي النقطة الوحيدة اللي صفوف الـGET بتعدي عليها   // بند ٤٧٦: wrongApp لازم يوصل لدخول البصمة (webauthn.js) برضه، مش مسار الباسورد بس

// 2026-12-06 (تليجرام 67459358): تنضيف مسودات طلبات النقل الأقدم من 7 أيام — مرة بعد التشغيل وكل 24 ساعة
// bol-auto: مرة بأثر رجعي + مسحة كل ١٠ دقايق
try { setTimeout(() => { try { const _b = bolAutoFirstRun(); if (_b.length) require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'boot-jobs.log'), new Date().toISOString() + ' TICK bol-auto-backfill ' + JSON.stringify(_b) + '\n'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6441' });} }, 90000).unref(); const BOL_TICK = () => { try { const KEY = 'bol_expire_last_run'; let last = null; try { const r = D.db.prepare('SELECT v FROM settings WHERE k=?').get(KEY); if (r && r.v != null) { let v = r.v; try { v = JSON.parse(v); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6441' });} last = String(v); } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6441' });} const nowMs = Date.now(); const lastMs = last ? Date.parse(last) : 0; const due = !lastMs || !isFinite(lastMs) || (nowMs - lastMs) >= 540000; if (due) { try { D.setSetting(KEY, new Date(nowMs).toISOString()); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6441' });} bolAutoSweepAsync('auto', () => { try { if (EXT_BOL && EXT_BOL.expireBols) EXT_BOL.expireBols(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6441' });} }); } } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6441' });} }; setTimeout(BOL_TICK, 120000).unref(); setInterval(BOL_TICK, 60000).unref(); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6441' });}
try { if (!require('./autodelete').allowed()) { try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'boot-jobs.log'), new Date().toISOString() + ' purge-drafts: off - auto delete disabled\n'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6442' });} } else { const _pd = require('./purge-drafts'); setTimeout(() => { try { const _n = _pd(7); try { require('fs').appendFileSync(require('path').join(D.DATA_DIR, 'boot-jobs.log'), new Date().toISOString() + ' TICK purge-drafts ' + JSON.stringify(_n) + '\n'); } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6442' });} } catch (e) { require('./procsafe').note('swallowed_write', e, { where: 'server.js:6442' });} }, 60000).unref(); setInterval(() => { try { _pd(7); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'server.js:6442' });} }, 86400000).unref(); } } catch (e) { console.error('purge hook', e.message); }


