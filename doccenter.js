'use strict';
// ============================================================================
// docs.js — قسم التوثيق جوه النظام (2026-12-12).
// كل نقطة = صف في جدول doc_point: عربي/إنجليزي، جمهور (داخلي/خارجي)، حالة، إثبات،
// وروابط تفتح الشيء نفسه (شاشة · endpoint · ملف وسطر · إثبات). النقطة تُحسب «مقفولة»
// فقط عندما يكون لها زر عامل يرد فعلًا الآن — نفحص الروابط لحظة الفتح.
// ============================================================================
const fs = require('fs');
const path = require('path');
const D = require('./db');

const BASE = 'https://test.diziel.app';

D.db.exec(`CREATE TABLE IF NOT EXISTS doc_point (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  key TEXT NOT NULL UNIQUE,
  area TEXT NOT NULL,                -- شاشات | تشغيل | مالية | بوابة | تقنية
  ar_title TEXT NOT NULL, en_title TEXT NOT NULL,
  ar_desc TEXT, en_desc TEXT,
  audience TEXT NOT NULL DEFAULT 'internal',   -- internal | external
  proof TEXT,                        -- وصف الإثبات
  owner TEXT,
  std_ref TEXT,                      -- المعيار ومصدره
  links TEXT NOT NULL DEFAULT '[]',  -- [{kind,label,href,file,line}]
  updated_at TEXT NOT NULL
)`);

for (const [c, d] of [['doc_status', "'لسه'"], ['dept', 'NULL'], ['documented', '0'], ['reviewed', '0']]) {
  try { D.db.exec(`ALTER TABLE doc_point ADD COLUMN ${c} TEXT DEFAULT ${d}`); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:29' });}
}

D.db.exec(`CREATE TABLE IF NOT EXISTS doc_decision (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ref TEXT NOT NULL UNIQUE,          -- رقم القرار (EX أو قرار محمد)
  at TEXT NOT NULL,
  by_who TEXT NOT NULL,
  ar_text TEXT NOT NULL, en_text TEXT NOT NULL,
  changed TEXT,                      -- إيه اللي اتغيّر بسببه
  proof TEXT,                        -- الإثبات (نداء/لقطة/ملف)
  points TEXT NOT NULL DEFAULT '[]'  -- مفاتيح النقاط اللي لمستها
)`);

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function owner(u) {
  try { if (require('./backupx').isOwner(u)) return true; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:46' });}
  try { return !!D.isTestEnv() && String(u && u.username || '') === 'demo'; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:47' }); return false; }
}

// ---- فحص حيّ: هل الرابط بيرد فعلًا؟ ----
function checkLink(l) {
  try {
    if (l.kind === 'file') {
      const p = l.file && l.file.startsWith('/') ? l.file : path.join(__dirname, l.file || '');
      if (!fs.existsSync(p)) return { ok: false, why: 'الملف غير موجود' };
      if (l.line) {
        const n = fs.readFileSync(p, 'utf8').split('\n').length;
        if (+l.line > n) return { ok: false, why: 'السطر غير موجود (الملف ' + n + ' سطر)' };
      }
      return { ok: true, why: 'الملف موجود' + (l.line ? ' والسطر ' + l.line + ' موجود' : '') };
    }
    const h = HTTP_STATUS.get(l.href);
    return h || { ok: false, why: 'لم يُفحص بعد' };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:64' }); return { ok: false, why: 'خطأ: ' + e.message }; }
}

const HTTP_STATUS = new Map();
// DOC-HTTP-EVIDENCE-DEAD (بند جديد): checkHttp كانت معرّفة ومش بتتنادى من أي مكان،
// فكل دليل بستوره رابط HTTP كان بيفضل «لم يُفحص بعد» للأبد. التجهيز بيشتغل في الخلفية
// عند فتح شاشة التوثيق (بحد أقصى ٢٥ رابط) ويملأ الكاش، والرندر اللي بعده بيقراه.
const HTTP_PRIME_MAX = 25;
function primeHttpLinks(links) {
  const urls = [...new Set((Array.isArray(links) ? links : []).map((l) => l && l.href).filter((h) => typeof h === 'string' && /^https?:/i.test(h)))].slice(0, HTTP_PRIME_MAX);
  for (const u of urls) { if (!HTTP_STATUS.has(u)) checkHttp(u).catch(() => {}); }
  return urls.length;
}

async function checkHttp(url) {
  if (HTTP_STATUS.has(url)) return HTTP_STATUS.get(url);
  let r = { ok: false, why: 'تعذّر الفحص' };
  try {
    const c = new AbortController(); const t = setTimeout(() => c.abort(), 4000);
    const res = await fetch(url, { method: 'GET', redirect: 'manual', signal: c.signal, headers: { 'accept': 'application/json' } });
    clearTimeout(t);
    const st = res.status;
    if (st === 200) r = { ok: true, why: '200 — بيرد' };
    else if (st === 401 || st === 403) r = { ok: true, why: st + ' — موجود ومحمي' };
    else if (st === 302 || st === 301) r = { ok: true, why: st + ' — بيعيد التوجيه' };
    else if (st === 404) r = { ok: false, why: '404 — المسار غير موجود' };
    else r = { ok: false, why: st + ' — رد غير متوقع' };
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:91' }); r = { ok: false, why: 'لا يوجد رد: ' + e.message.slice(0, 60) }; }
  HTTP_STATUS.set(url, r); return r;
}

function linkButtons(l) {
  const href = l.kind === 'file' ? '#' : (l.href || '#');
  return `<a class="btn ${l.kind}" href="${esc(href)}" ${l.kind === 'file' ? 'data-file="' + esc(l.file || '') + '" data-line="' + (l.line || '') + '"' : 'target="_blank" rel="noopener"'}>${esc(l.label || l.kind)}</a>`;
}

// 2026-12-12: خطة المساعد الذكي ووكلاء الذكاء الاصطناعي — بنود موثقة بحالة «مخطط». لا كود.
const PLAN = [["plan.assist.index", "assistant", "فهرس الشاشات", "Screens index", "المساعد يعرف كل شاشة في النظام: اسمها، مسارها، ومين بيدخلها.", "Knows every screen: name, route, who can open it.", "غير محدَّد"], ["plan.assist.buttons", "assistant", "فهرس الزراير والحالات", "Buttons & states index", "يعرف كل زرار في كل شاشة بيعمل إيه، وكل حالة (مفتوح/مقفول/مرفوض).", "Knows what each button does and every state.", "غير محدد"], ["plan.assist.live", "assistant", "حالة النظام لحظيًا", "Live system state", "يقرأ حالة القاعدة والنسخ والعمليات من الفحص الحقيقي، لا من نص محفوظ.", "Reads DB, backups and processes from live checks.", "مش متحدد"], ["plan.assist.answer", "assistant", "يرد على سؤال المستخدم", "Answers the user", "رد عربي بسيط على سؤال عن شاشة أو رقم أو إجراء، بالأرقام من القاعدة.", "Plain answer about a screen, number or action, numbers from the DB.", "مش متحدد"], ["plan.assist.open", "assistant", "يفتح للمستخدم الحاجة", "Opens the thing for the user", "يوصّل المستخدم للشاشة أو السجل المطلوب بلينك مباشر.", "Takes the user straight to the screen or record.", "مش متحدد"], ["plan.assist.perms", "assistant", "يفسّر الصلاحيات", "Explains permissions", "لماذا يرى هذا الحساب شيئًا أو لا يراه — من جدول الصلاحيات نفسه.", "Why an account can or cannot see something, from the caps table.", "مش متحدد"], ["plan.assist.unknown", "assistant", "لما ميعرفش", "When it does not know", "يقول «غير متأكد» ويسجّل السؤال في قائمة نواقص. وممنوع أن يخترع إجابة.", "Says it is not sure and logs the question. Never invents an answer.", "مش متحدد"], ["plan.assist.scope", "assistant", "يحترم صلاحية السائل", "Respects the asker permission", "ألا يُظهر لأحد شيئًا ليس من حقه رؤيته، وألا يقرأ حقولًا ممنوعة عليه.", "Never shows what the asker may not see.", "مش متحدد"], ["plan.assist.log", "assistant", "سجل المحادثات", "Conversation log", "كل سؤال ورد محفوظ ومقروء، منفصل عن شاشة المحادثة والقرارات.", "Every question and answer stored, separate from the conversation screen.", "مش متحدد"], ["plan.assist.numbers", "assistant", "مصدر الأرقام", "Numbers source", "كل رقم يقوله لازم يكون جاي من استعلام على القاعدة في نفس اللحظة.", "Every number comes from a live query.", "مش متحدد"], ["plan.agents.registry", "ai_agents", "سجل الوكلاء", "Agents registry", "جدول الوكلاء: الاسم، الدور، الصلاحيات، الحدود، مين بيراقبه.", "Table of agents: name, role, permissions, limits, supervisor.", "مش متحدد"], ["plan.agents.voice", "ai_agents", "وكيل صوت", "Voice agent", "يرد على الاتصالات والرسائل ويحوّل الطلب لمهمة مسجلة.", "Answers calls and messages and turns the request into a logged task.", "مش متحدد"], ["plan.agents.sales", "ai_agents", "وكيل مبيعات", "Sales agent", "يتابع العملاء المحتملين ويجهّز العروض — الإرسال بموافقة بشرية.", "Follows leads and prepares offers — sending needs human approval.", "مش متحدد"], ["plan.agents.review", "ai_agents", "وكيل مراجعة", "Review agent", "يراجع البنود المفتوحة والقرارات ويكتب ملاحظات — من غير ما يعدّل.", "Reviews open items and decisions, writes notes, changes nothing.", "مش متحدد"], ["plan.agents.collect", "ai_agents", "وكيل تحصيل", "Collections agent", "يتابع المستحقات ويجهّز تذكيرات — ممنوع يبعت أو يصرف من نفسه.", "Follows dues and prepares reminders — never sends or spends on its own.", "مش متحدد"], ["plan.agents.limits", "ai_agents", "حدود كل وكيل", "Per-agent limits", "ممنوع: إرسال رسالة، تعديل داتا، أو صرف فلوس من غير موافقة بشرية موثقة.", "Forbidden: sending, editing data, or spending without recorded human approval.", "مش متحدد"], ["plan.agents.audit", "ai_agents", "سجل تصرفات الوكلاء", "Agent action log", "كل تصرف لكل وكيل يتكتب في سجل التنفيذ قبل ما ينفّذ.", "Every agent action logged before it runs.", "مش متحدد"], ["plan.agents.supervisor", "ai_agents", "مين بيراقب", "Supervision", "قسم التدقيق والملاك. ولا يعمل وكيل دون مراقب.", "Audit department and the owner. No agent runs unsupervised.", "مش متحدد"], ["plan.agents.kill", "ai_agents", "إيقاف فوري", "Kill switch", "زرار واحد يوقف وكيل أو كل الوكلاء في لحظتها.", "One switch stops one agent or all of them instantly.", "مش متحدد"], ["plan.agents.report", "ai_agents", "تقرير أداء", "Performance report", "تقرير أسبوعي: كل وكيل عمل إيه، غلط في إيه، ومين راجعه.", "Weekly report: what each agent did, what it got wrong, who reviewed it.", "مش متحدد"]];

function seed() {
  try { D.db.exec("ALTER TABLE doc_point ADD COLUMN kind TEXT DEFAULT 'executed'"); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:104' });}
  const n0 = D.db.prepare('SELECT count(*) c FROM doc_point').get().c;   // بنكمل الناقص دايمًا، مبنوقفش لو فيه صفوف
  const now = new Date().toISOString();
  const ins = D.db.prepare(`INSERT OR IGNORE INTO doc_point(key,area,ar_title,en_title,ar_desc,en_desc,audience,proof,owner,std_ref,links,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`);
  const pts = [];
  const add = (o) => pts.push(o);

  add({ key: 'mytodo.screen', area: 'شاشات', ar: 'المطلوب مني', en: 'My open items', ar_d: 'قائمة ما هو معلّق على المالك، مصدرها ملف JSON واحد، فيها تعليم منتهٍ وملاحظة وسجل تغييرات.', en_d: 'Owner-only list of open items from a single JSON source, with mark-done, notes and a change log.', aud: 'internal', proof: 'نداءات حقيقية: 200 للمالك، 403 لغيره، 401 بدون جلسة', owner: 'محمد', std: '', links: [{ kind: 'screen', label: 'افتح الشاشة', href: BASE + '/api/mytodo' }, { kind: 'endpoint', label: 'GET /api/mytodo', href: BASE + '/api/mytodo' }, { kind: 'file', label: 'mytodo.js', file: 'mytodo.js', line: 1 }] });
  add({ key: 'mytodo.tab', area: 'شاشات', ar: 'تاب مهامي في التطبيق', en: 'My tasks tab (app)', ar_d: 'نفس البنود تظهر داخل تطبيق الموظفين من نفس المصدر.', en_d: 'Same items inside the staff app from the same source.', aud: 'internal', proof: 'GET /api/activities/mine رجّع 12 صف mytodo:true', owner: 'محمد', std: '', links: [{ kind: 'endpoint', label: 'GET /api/activities/mine', href: BASE + '/api/activities/mine' }, { kind: 'file', label: 'activity.js', file: 'activity.js', line: 48 }] });
  add({ key: 'portal.accounts', area: 'بوابة', ar: 'صلاحية الحسابات والأسعار', en: 'Accounts & prices permission', ar_d: 'مفتوحة افتراضيًا لصاحب حساب العميل، والمفوَّض يمنحها لموظفيه.', en_d: 'On by default for the client account owner; the delegate grants it to team members.', aud: 'internal', proof: 'حساب بالصلاحية 200 وحساب بدونها 403 على 5 مسارات', owner: 'محمد', std: '', links: [{ kind: 'endpoint', label: 'GET /api/portal/team', href: BASE + '/api/portal/team' }, { kind: 'file', label: 'portal.js', file: 'portal.js', line: 1492 }] });
  add({ key: 'portal.fin_gates', area: 'مالية', ar: 'بوابات المسارات المالية', en: 'Financial route gates', ar_d: 'كشف الحساب والمستحقات والتحصيلات والجدارة الائتمانية والرصيد الدائن بقت تحت فحص صلاحية.', en_d: 'Statement, dues, collections, credit limit and credit balance are now permission-gated.', aud: 'internal', proof: '200/403 بحسابين على الخمسة مسارات', owner: 'محمد', std: '', links: [{ kind: 'endpoint', label: 'GET /api/portal/statement', href: BASE + '/api/portal/statement' }, { kind: 'file', label: 'portal.js', file: 'portal.js', line: 1669 }] });
  add({ key: 'caps.table', area: 'تقنية', ar: 'جدول الصلاحيات الموحّد', en: 'Unified capabilities table', ar_d: 'جدول caps ودالة can() — مصدر الحكم الوحيد للصلاحيات.', en_d: 'The caps table and can() — the single source of permission decisions.', aud: 'internal', proof: '96 قدرة مسجّلة و260 تفويض مرحّل', owner: 'محمد', std: '', links: [{ kind: 'endpoint', label: 'GET /api/caps', href: BASE + '/api/caps' }, { kind: 'file', label: 'caps.js', file: 'caps.js', line: 1 }] });
  add({ key: 'convo.screen', area: 'شاشات', ar: 'شاشة المحادثة والقرارات', en: 'Conversation & decisions screen', ar_d: 'شاشة المحادثة على التيست، EX-000060.', en_d: 'Conversation screen on test, EX-000060.', aud: 'internal', proof: '/api/convo محمي: 401 بدون جلسة', owner: 'محمد', std: '', links: [{ kind: 'screen', label: 'افتح الشاشة', href: BASE + '/staff/#/conversation' }, { kind: 'file', label: 'convo.js', file: 'convo.js', line: 1 }, { kind: 'file', label: 'server.js', file: 'server.js', line: 1053 }] });
  add({ key: 'health', area: 'تقنية', ar: 'فحص صحة النظام', en: 'System health', ar_d: 'حالة القاعدة والقرص والذاكرة والنسخ والعمليات.', en_d: 'DB, disk, memory, backup and process checks.', aud: 'internal', proof: '200 status:ok', owner: 'محمد', std: '', links: [{ kind: 'endpoint', label: 'GET /api/health', href: BASE + '/api/health' }] });
  add({ key: 'login', area: 'تقنية', ar: 'تسجيل الدخول', en: 'Sign-in', ar_d: 'يوزر وباسورد + كود إيميل حسب نوع الحساب.', en_d: 'Username and password plus an email code depending on account type.', aud: 'internal', proof: 'دخول حقيقي 200 لثمانية حسابات', owner: 'محمد', std: '', links: [{ kind: 'endpoint', label: 'POST /api/login', href: BASE + '/staff/#/login' }, { kind: 'file', label: 'server.js', file: 'server.js', line: 1133 }] });
  add({ key: 'nightly', area: 'تشغيل', ar: 'النسخة الليلية', en: 'Nightly backup', ar_d: 'نسخة مشفّرة كل ليلة مع فحص سلامة.', en_d: 'Encrypted nightly backup with an integrity check.', aud: 'internal', proof: '16.5MB · 310 جدول · فحص السلامة تمام', owner: 'محمد', std: 'ISO/IEC 27001 A.8.13 (backup)', links: [{ kind: 'endpoint', label: 'GET /api/health', href: BASE + '/api/health' }, { kind: 'file', label: 'nightly.js', file: 'nightly.js', line: 70 }] });
  add({ key: 'uploads', area: 'تشغيل', ar: 'سجل المرفوع والمنفذ', en: 'Uploads & executions log', ar_d: 'سجل بالملفات المرفوعة والأوامر المنفذة.', en_d: 'Log of uploaded files and executed orders.', aud: 'external', proof: 'صفحة ثابتة على الداشبورد', owner: 'محمد', std: '', links: [{ kind: 'screen', label: 'افتح السجل', href: '/api/static-docs/uploads-log' }] });
  add({ key: 'apps.base', area: 'شاشات', ar: 'التطبيقات تتصل بأي خادم', en: 'Apps API base', ar_d: 'التطبيقات الثلاثة على جوجل بلاي (العميل · الموظفين · الشريك) البيز المدمج فيها https://test.diziel.app، أي أن أي تثبيت من جوجل بلاي يعمل على التيست الآن. نسخة برود تُبنى من الـworkflow المسمى client-aab. البيز يُحدد وقت البناء من --dart-define=DIZIEL_API، ولا توجد قيمة افتراضية ولا رجوع إلى برود: لو وصل فارغًا يرفض التطبيق الفتح. التوزيع على Google Play بس — مفيش ملفات تطبيقات على الداشبورد (قرار محمد ٣١ ديسمبر ٢٠٢٦)، وروابط المتجر لكل تطبيق في اللينكات أدناه. نسخة الويب تضرب /api نسبيًا على نفس السيرفر الذي يفتحها.', en_d: 'All three Play Store apps (client, staff, partner) are built against https://test.diziel.app, so a Play Store install currently runs on test. A production build comes from the client-aab workflow. The base is set at build time from --dart-define=DIZIEL_API, with no default and no fallback to production: an empty value makes the app refuse to start. Distribution is through Google Play only — no app files are hosted on the dashboard (decision: Mohamed, 31 December 2026); the store page of each app is linked below. The web build calls /api relative to whatever host serves it.', aud: 'internal', proof: 'lib/arm64-v8a/libapp.so في التطبيقات الثلاثة: العنوان الوحيد test.diziel.app وصفر dashboard.diziel.app؛ وسجل بناء العميل: OK test.diziel.app موجود / dashboard.diziel.app غير موجود', owner: 'محمد', std: '', links: [{ kind: 'screen', label: 'app.diziel.client — Google Play', href: 'https://play.google.com/store/apps/details?id=app.diziel.client' }, { kind: 'screen', label: 'app.diziel.staff — Google Play', href: 'https://play.google.com/store/apps/details?id=app.diziel.staff' }, { kind: 'screen', label: 'app.diziel.partner — Google Play', href: 'https://play.google.com/store/apps/details?id=app.diziel.partner' }] });
  add({ key: 'apps.specs', area: 'شاشات', ar: 'متطلبات التطبيقات ومميزاتها', en: 'App requirements & features', ar_d: 'أرقام من بناء التطبيق الفعلي والكود.', en_d: 'Numbers from the actual app build and code.', aud: 'external', proof: 'aapt2 على حزمة التطبيق', owner: 'محمد', std: '', links: [{ kind: 'screen', label: 'افتح الصفحة', href: '/api/static-docs/apps' }] });

  // شاشات النظام من سجل القدرات: كل شاشة نقطة
  try {
    const M = require('./meta');
    for (const k of Object.keys(M.entities || {})) {
      const t = (M.entities[k] || {}).title || k;
      add({ key: 'entity.' + k, area: 'شاشات', ar: t, en: k, ar_d: 'شاشة بيانات: ' + t, en_d: 'Data screen: ' + t, aud: 'internal', proof: '', owner: 'محمد', std: '', links: [{ kind: 'screen', label: 'افتح', href: BASE + '/staff/#/' + k }] });
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:131' });}
  // قرارات حقيقية اتُّخذت اليوم، كل واحد مربوط بالنقاط التي لمسها
  const nowISO = now;
  const dec = D.db.prepare('INSERT OR IGNORE INTO doc_decision(ref,at,by_who,ar_text,en_text,changed,proof,points) VALUES(?,?,?,?,?,?,?,?)');
  const D1 = [
    ['DEC-01', nowISO, 'محمد', 'الإيميل هو الهوية لكل المستخدمين، والبصمة اختيارية للكل', 'Email is the identity for all users; biometrics optional for everyone', 'طريقة دخول العميل في التطبيق', 'item 1 closed in mytodo.json + live log', ['mytodo.screen', 'login']],
    ['DEC-02', nowISO, 'محمد', 'صلاحية «الحسابات والأسعار» مفتوحة افتراضيًا، والعميل يحدد مين من موظفيه يشوفها', 'Accounts & prices on by default; the client decides who sees it', 'portal.js: 7 edits + 5 route gates', '200/403 على ٥ مسارات بحسابين', ['portal.accounts', 'portal.fin_gates']],
    ['DEC-03', nowISO, 'محمد', 'جدول صلاحيات واحد ودالة واحدة بدل ثلاث جداول', 'One permissions table and one function instead of three', 'caps.js + wiring perms/itperms', '260 تفويضًا مرحَّلًا · 96 قدرة · /api/caps محمي', ['caps.table']],
    ['DEC-04', nowISO, 'محمد', 'الوضع الفاتح افتراضي للوحة والتوثيق، والتطبيقات تتبع الجهاز', 'Light theme default for console and docs; apps follow the device', 'docs.js theme tokens', 'صفحة التوثيق نفسها', ['mytodo.screen']],
    ['DEC-05', nowISO, 'محمد', 'البيلد من HEAD + الشغل غير المتكومِت، وسطر CAMERA يتشال', 'Build from HEAD + uncommitted work; drop the CAMERA line', 'الفرع والكوميت قيد التجهيز بعد', '', ['apps.specs']],
    ['DEC-06', nowISO, 'محمد', 'التوثيق تفاعلي جوه النظام، وفيه قسم قرارات مربوط بالنقاط', 'Docs live in-system, interactive, with decisions linked to points', 'docs.js + doc_decision', 'هذه الصفحة', ['caps.table', 'portal.accounts']]
  ];
  for (const d of D1) dec.run(d[0], d[1], d[2], d[3], d[4], d[5], d[6], JSON.stringify(d[7]));

  // كل مسار top-level في السيرفر = نقطة
  try {
    let srv = '';   // 2026-12-12: المسارات أصبحت تُربط من wire-extra.js أيضًا، فنقرأ الاثنين
    for (const _f of ['server.js', 'wire-extra.js']) { try { srv += fs.readFileSync(path.join(__dirname, _f), 'utf8'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:148' });} }
    const seen = new Set();
    for (const m of srv.matchAll(/p\[0\] === '([a-z0-9-]+)'/g)) {
      const k = m[1]; if (seen.has(k)) continue; seen.add(k);
      add({ key: 'route.' + k, area: 'مسارات', ar: 'مسار /api/' + k, en: '/api/' + k, ar_d: 'مسار على السيرفر', en_d: 'Server route', aud: 'internal', proof: '', owner: 'محمد', std: '', links: [{ kind: 'endpoint', label: 'GET /api/' + k, href: BASE + '/api/' + k }, { kind: 'file', label: 'server.js', file: 'server.js' }] });
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:154' });}

  const pin = D.db.prepare("INSERT OR IGNORE INTO doc_point(key,area,ar_title,en_title,ar_desc,en_desc,audience,proof,owner,std_ref,links,updated_at,kind,dept,documented) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,'planned',?,1)");
  for (const r of PLAN) pin.run(r[0], 'مخطط', r[2], r[3], r[4], r[5], 'internal', '', r[6], '', '[]', now, r[1]);
  try { for (const r of PLAN) D.db.prepare("UPDATE doc_point SET dept=?, documented=1, kind='planned', doc_status='مخطط' WHERE key=?").run(r[1], r[0]); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:158' });}
  for (const p of pts) {
    ins.run(p.key, p.area, p.ar, p.en, p.ar_d || '', p.en_d || '', p.aud, p.proof || '', p.owner || '', p.std || '', JSON.stringify(p.links || []), now);
    try { D.db.prepare("UPDATE doc_point SET doc_status=COALESCE(NULLIF(doc_status,''),?), documented=CASE WHEN ?<>'' THEN 1 ELSE documented END WHERE key=?").run(p.status || '', String(p.proof || ''), p.key); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:161' });}
  }
  try { ensureDept(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:163' });}
  try { applyDepts(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:164' });}
  try { ensureParties(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:165' });}
  return { seeded: pts.length };
}


// 2026-12-12: توزيع بنود التوثيق على الأقسام المعتمدة (قرار محمد). البند الذي ليس له قسم واضح يبقى فارغًا ويظهر في «من غير قسم».
const DEPT_OF = {
  'convo.screen': 'system',
  'route.decisions': 'system',
  'route.dec-log': 'system',
  'route.dec-proof': 'system',
  'route.sys-decisions': 'system',
  'route.info-map': 'system',
  'route.plan4': 'system',
  'route.devplan': 'system',
  'route.mapplan': 'system',
  'route.dashboard': 'system',
  'route.home': 'system',
  'route.pills': 'system',
  'route.open-items': 'system',
  'route.depts-overview': 'admin',
  'route.devdocs': 'admin',
  'route.devdocs-staff': 'admin',
  'entity.employees': 'hr',
  'route.tasks': 'admin',
  'route.taskcheck': 'admin',
  'route.taskstats': 'admin',
  'entity.tasks': 'admin',
  'route.mytodo': 'admin',
  'mytodo.screen': 'admin',
  'mytodo.tab': 'admin',
  'route.features': 'features',
  'apps.specs': 'features',
  'route.audit': 'audit',
  'route.audit-export': 'audit',
  'route.actlog': 'audit',
  'route.source-report': 'audit',
  'route.metrics': 'audit',
  'route.nlog': 'audit',
  'route.sec-alerts': 'it_sec',
  'route.sec-status': 'it_sec',
  'route.lockdown': 'it_sec',
  'route.secrets': 'it_secrets',
  'caps.table': 'it',
  'health': 'it',
  'route.health': 'it',
  'login': 'it',
  'route.login': 'it',
  'route.logout': 'it',
  'route.password': 'it',
  'route.pwreset': 'it',
  'route.sessions': 'it',
  'route.webauthn': 'it',
  'route.phone-verify': 'it',
  'route.it-perms': 'it',
  'route.it-grant-request': 'it',
  'route.caps': 'it',
  'route.prefs': 'it',
  'route.my-name': 'it',
  'route.my-photo': 'it',
  'route.my-username': 'it',
  'route.settings': 'it',
  'route.version': 'it',
  'route.meta': 'it',
  'route.public': 'it',
  'route.docs': 'it',
  'route.doccenter': 'it',
  'route.attachments': 'it',
  'route.archive': 'it',
  'route.backup': 'it',
  'route.backup-x': 'it',
  'route.devicesmap': 'it',
  'route.devicepos': 'it',
  'route.demo': 'it',
  'route.demo-data': 'it',
  'route.demo-pref': 'it',
  'route.sheet-key': 'it',
  'route.sheet-export': 'it',
  'nightly': 'it',
  'uploads': 'it',
  'route.invite-campaigns': 'marketing',
  'route.invite-links': 'marketing',
  'route.invite-settings': 'marketing',
  'entity.leads': 'sales',
  'route.leads': 'sales',
  'route.leads-import': 'sales',
  'entity.offers': 'sales',
  'route.offers': 'sales',
  'entity.interactions': 'sales',
  'entity.parties': 'sales',
  'route.parties': 'sales',
  'entity.projects': 'sales',
  'route.pricing': 'sales',
  'route.below-cost': 'sales',
  'route.price-gap': 'sales',
  'route.catalog': 'sales',
  'route.liccalc': 'sales',
  'route.partner-grants': 'sales',
  'entity.operations': 'operations',
  'route.operations': 'operations',
  'route.opslog': 'operations',
  'route.bol': 'operations',
  'route.bol-verify': 'operations',
  'entity.shortages': 'operations',
  'route.deficit': 'operations',
  'route.track-share': 'operations',
  'entity.ledger': 'accounting',
  'route.ledger': 'accounting',
  'route.aging': 'accounting',
  'route.statement': 'accounting',
  'route.payments': 'accounting',
  'route.pay': 'accounting',
  'route.paychannels': 'accounting',
  'route.invoices': 'accounting',
  'entity.rent_bills': 'accounting',
  'entity.tax_payments': 'accounting',
  'entity.expenses': 'accounting',
  'entity.custody': 'accounting',
  'portal.fin_gates': 'accounting',
  'route.accounts-import': 'accounting',
  'entity.trucks': 'fleet',
  'entity.trailers': 'fleet',
  'entity.drivers': 'fleet',
  'entity.driver_moves': 'fleet',
  'route.driver': 'fleet',
  'route.drvgate': 'fleet',
  'route.links': 'fleet',
  'route.fueladmin': 'fleet',
  'route.place-profiles': 'fleet',
  'entity.incidents': 'safety',
  'route.insurance-approval': 'safety',
  'entity.supplier_change_requests': 'procurement',
  'portal.accounts': 'support',
  'route.users': 'users',
  'route.owner-accounts': 'users_owners',
  'entity.advisor_deadlines': 'legal',
  'apps.base': 'marketing',
};
function applyDepts() {
  // 2026-12-12: هذه الخريطة هي مصدر التوزيع — تُطبَّق دائمًا (تعديل قسم بند = تعديل في الخريطة، لا في القاعدة)
  const up = D.db.prepare('UPDATE doc_point SET dept=? WHERE key=? AND COALESCE(dept,?)<>?');
  let n = 0;
  for (const k of Object.keys(DEPT_OF)) { try { n += up.run(DEPT_OF[k], k, '', DEPT_OF[k]).changes; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:307' });} }
  return n;
}


// 2026-12-12: الأطراف الخارجية ليست أقسامًا — سجل أطراف، كل طرف مربوط بالقسم الذي يتعامل معه
const PARTY_SEED = [
  ['المحاسب القانوني', 'accounting', 'طرف خارجي — بيتعامل مع قسم الحسابات'],
  ['المحامي', 'legal', 'طرف خارجي — بيتعامل مع القانوني والعقود'],
  ['تراست', 'accounting', 'طرف خارجي — بيتعامل مع الحسابات'],
  ['أوراكل', 'it', 'طرف خارجي — بيتعامل مع IT'],
  ['جوجل بلاي', 'marketing', 'طرف خارجي — بيتعامل مع التسويق'],
];
function ensureParties() {
  D.db.exec('CREATE TABLE IF NOT EXISTS dept_party (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, dept TEXT, note TEXT)');
  const ins = D.db.prepare('INSERT OR IGNORE INTO dept_party(name,dept,note) VALUES(?,?,?)');
  for (const r of PARTY_SEED) ins.run(r[0], r[1], r[2]);
  return D.db.prepare('SELECT name,dept,note FROM dept_party ORDER BY id').all();
}

// 2026-12-12: سجل تعديلات الشاشات — الشاشة بند، وأي تعديل يُسجَّل بـEX
const SCREEN_SEED = [["mytodo.screen", "EX-070", "إضافة شاشة «المطلوب مني» (فتح/خلص/ملاحظة/بحث/فلتر/سجل)", "محمد"], ["portal.accounts", "EX-072", "صلاحية «الحسابات والأسعار» مفتوحة افتراضيًا + ٥ بوابات مالية", "محمد"], ["entity.employees", "EX-072", "قسم الحسابات ظاهر في شاشة الموظفين", "محمد"], ["login", "EX-071", "قبول كود التطبيقات من غير nonce (تيست، أول محاولة)", "محمد"], ["route.doccenter", "EX-076", "شاشة التوثيق: بنود · مخطط · شريط الأقسام · جدول المهام", "محمد"], ["route.taskplan", "EX-076", "جدول المهام بالسلسلة DEC ← TASK ← ASN ← EX", "محمد"], ["convo.screen", "EX-076", "ربط الموديولات الإضافية في مكان واحد (wire-extra)", "محمد"], ["route.mytodo", "EX-070", "مسار /api/mytodo (مالك بس)", "محمد"], ["caps.table", "EX-074", "جدول الصلاحيات الموحّد وربطه بـperms/itperms", "محمد"]];
function ensureScreenLog() {
  try {
    D.db.exec('CREATE TABLE IF NOT EXISTS screen_log (id INTEGER PRIMARY KEY AUTOINCREMENT, screen TEXT, at TEXT, ex TEXT, change TEXT, by_who TEXT)');
    const ins = D.db.prepare('INSERT OR IGNORE INTO screen_log(screen,at,ex,change,by_who) VALUES(?,?,?,?,?)');
    for (const r of SCREEN_SEED) ins.run(r[0], '2026-12-12T08:00:00.000Z', r[1], r[2], r[3]);
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:334' });}
}

function screensPage() {
  ensureScreenLog();
  const screens = [];
  try { for (const r of D.db.prepare("SELECT key,ar_title,dept FROM doc_point WHERE area='شاشات' ORDER BY id").all()) screens.push(r); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:340' });}
  const logs = {};
  try { for (const r of D.db.prepare('SELECT * FROM screen_log ORDER BY id DESC').all()) (logs[r.screen] = logs[r.screen] || []).push(r); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:342' });}
  const missing = screens.filter((s) => !(logs[s.key] || []).length);
  const rows = screens.map((s) => {
    const L = logs[s.key] || []; const last = L[0];
    return '<tr><td><b>' + esc(s.ar_title) + '</b><br><span class="mut">' + esc(s.key) + '</span></td>' +
      '<td>' + esc(s.dept || '—') + '</td>' +
      '<td>' + (L.length ? '<span class="pill p1">موثقة</span>' : '<span class="pill p4">ناقصة توثيق</span>') + '</td>' +
      '<td>' + (last ? '<b>' + esc(last.ex) + '</b><br><span class="mut">' + esc(String(last.at).slice(0, 10)) + ' · ' + esc(last.by_who) + '</span>' : '<span class="no">لا يوجد سطر</span>') + '</td>' +
      '<td>' + (L.length ? L.map((x) => '<div><b>' + esc(x.ex) + '</b> — ' + esc(x.change) + '</div>').join('') : '<span class="no">لا يوجد تعديل مسجَّل</span>') + '</td></tr>';
  }).join('');
  return '<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>الشاشات</title><style>:root{--bg:#f6f8fb;--card:#fff;--ink:#14212e;--mut:#5d6f82;--line:#dde5ee;--acc:#1f6feb;--bad:#d93025}' +
    '*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.6 system-ui,"Segoe UI",Tahoma,sans-serif}.wrap{max-width:1100px;margin:0 auto;padding:18px}' +
    'h1{font-size:22px;margin:0 0 4px}.sub{color:var(--mut);font-size:13px;margin-bottom:14px}' +
    'table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:12px;overflow:hidden}' +
    'th,td{padding:8px 10px;text-align:right;border-bottom:1px solid var(--line);font-size:13px;vertical-align:top}th{background:#eef3f9;font-size:12px;color:var(--mut)}' +
    '.pill{display:inline-block;padding:1px 8px;border-radius:999px;font-size:12px;font-weight:700}.p1{background:#e4f6ea;color:#146b3a}.p4{background:#fdecea;color:#8a2b20}' +
    '.no{color:var(--bad)}.mut{color:var(--mut)}.sum{display:flex;gap:8px;margin-bottom:12px}.sum div{background:var(--card);border:1px solid var(--line);border-radius:11px;padding:8px 12px;text-align:center;min-width:90px}' +
    '.sum b{display:block;font-size:18px}</style>' +
    '<div class="wrap"><h1>الشاشات</h1><div class="sub">كل شاشة بند · كل تعديل بسطر · شاشة اتعدلت من غير سطر = ناقصة توثيق</div>' +
    '<div class="sum"><div><b>' + screens.length + '</b>شاشة</div><div><b>' + (screens.length - missing.length) + '</b>موثقة</div><div><b>' + missing.length + '</b>ناقصة توثيق</div></div>' +
    '<table><thead><tr><th>الشاشة</th><th>القسم</th><th>التوثيق</th><th>آخر تعديل</th><th>التعديلات (EX)</th></tr></thead><tbody>' + rows + '</tbody></table>' +
    '<div class="sub" style="margin-top:10px"><a href="/api/doccenter" style="color:var(--acc)">التوثيق</a> · <a href="/api/taskplan" style="color:var(--acc)">جدول المهام</a></div></div></html>';
}

function rows() {
  return D.db.prepare('SELECT * FROM doc_point ORDER BY area, id').all().map((r) => {
    let links = []; try { links = JSON.parse(r.links || '[]'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:369' });}
    const checked = links.map((l) => Object.assign({}, l, { status: checkLink(l) }));
    const working = checked.filter((l) => l.status.ok).length;
    const closed = links.length > 0 && working === links.length && !!String(r.proof || '').trim();
    let decs = [];
    try {
      decs = D.db.prepare('SELECT * FROM doc_decision ORDER BY id').all().filter((d) => { try { return JSON.parse(d.points || '[]').includes(r.key); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:375' }); return false; } })
        .map((d) => ({ ref: d.ref, at: d.at, by: d.by_who, ar: d.ar_text, en: d.en_text, changed: d.changed, proof: d.proof, hasProof: !!String(d.proof || '').trim() }));
    } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:377' });}
    const kind = r.kind === 'planned' ? 'planned' : 'executed';
    const documented = String(r.documented) === '1', reviewed = String(r.reviewed) === '1';
    // 2026-12-12: الحالة من الفحص الحقيقي — «خلص» = كل الأزرار تعمل وفيه إثبات · «تحت التنفيذ» = جزء يعمل · «لسه» = لا شيء
    const docStatus = kind === 'planned' ? 'مخطط' : ((r.doc_status && r.doc_status !== 'لسه') ? r.doc_status : (closed ? 'خلص' : (working > 0 ? 'تحت التنفيذ' : 'لسه')));
    const executed = kind === 'planned' ? false : closed;
    return Object.assign({}, r, { links: checked, buttons: links.length, working, closed, decisions: decs, docStatus, documented, reviewed, kind, executed, dept: r.dept || '' });
  });
}

// 2026-12-12: قائمة الأقسام من القاعدة مباشرة (لو perms ليس فيه depts)، حتى يعمل نفس الكود على الداشبورد
const DEPT_SEED = [
  ['system','النظام',null],
  ['admin','الإدارة',null],
  ['features','المميزات',null],
  ['audit','التدقيق',null],
  ['it','IT',null],
  ['it_sec','أمن المعلومات وحماية البيانات','it'],
  ['it_secrets','سجل الأسرار','it_sec'],
  ['marketing','التسويق',null],
  ['marketing_social','السوشيال ميديا','marketing'],
  ['content','المحتوى',null],
  ['content_assets','مكتبة الأصول',null],
  ['sales','المبيعات',null],
  ['operations','التشغيل',null],
  ['accounting','الحسابات',null],
  ['users','إدارة المستخدمين',null],
  ['users_agents','الوكلاء','users'],
  ['users_owners','الملاك','users'],
  ['users_drivers','السائقين','users'],
  ['hr','الموارد البشرية',null],
  ['fleet','الأسطول والصيانة',null],
  ['safety','السلامة والحوادث',null],
  ['legal','القانوني والعقود',null],
  ['support','خدمة العملاء والشكاوى',null],
  ['procurement','المشتريات والموردين',null],
  ['quality','الجودة والامتثال',null],
  ['assistant','المساعد الذكي',null],
  ['ai_agents','وكلاء الذكاء الاصطناعي',null],
  ['landing','صفحة الهبوط',null],
  ['provider_app','تطبيق مزودي الخدمات',null],
  ['licenses','التراخيص',null],
  ['insurance','التأمينات',null],
  ['fuel_wallet','المحفظة السولارية',null],
  ['app_admin','إدارة التطبيقات',null],
];
// 2026-12-12: جدول الأقسام بيتزرع من هنا على أي نسخة (ops · test · dash) — مصدر واحد للشجرة
function ensureDept() {
  try { D.db.exec('CREATE TABLE IF NOT EXISTS dept (key TEXT PRIMARY KEY, label TEXT NOT NULL, parent TEXT, active INTEGER DEFAULT 1, created_at TEXT, note TEXT)'); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:425' }); return; }
  try {
    const ins = D.db.prepare("INSERT INTO dept(key,label,parent,active,created_at,note) VALUES(?,?,?,1,?,?) ON CONFLICT(key) DO UPDATE SET label=excluded.label, parent=excluded.parent");
    for (const r of DEPT_SEED) ins.run(r[0], r[1], r[2], new Date().toISOString(), 'قرار محمد ١٢ ديسمبر — ٢٤ قسم + ٦ فروع');
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:429' });}
  try {
    const ph = DEPT_SEED.map(() => '?').join(',');
    const extra = D.db.prepare('SELECT key FROM dept WHERE key NOT IN (' + ph + ')').all(...DEPT_SEED.map((r) => r[0]));
    for (const r of extra) {
      let used = 0;
      for (const t of ['dept_staff', 'dept_decisions']) { try { used += (D.db.prepare('SELECT count(*) c FROM ' + t + ' WHERE dept=?').get(r.key) || {}).c || 0; } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:435' });} }
      if (!used) D.db.prepare('DELETE FROM dept WHERE key=?').run(r.key);
    }
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:438' });}
}

function deptList() {
  try { const P = require('./perms'); if (typeof P.depts === 'function') { const x = P.depts(); if (x && x.length) return x; } } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:442' });}
  try { return D.db.prepare('SELECT key,label,parent,active FROM dept ORDER BY rowid').all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:443' }); return []; }
}

function page(u, lang, theme, focus) {
  const all = rows();
  const depts = deptList().filter((x) => x.active);
  const deptLabels = Object.fromEntries(depts.map((x) => [x.key, x.label]));
  let parties = []; try { parties = D.db.prepare('SELECT name,dept FROM dept_party ORDER BY id').all(); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:450' });}
  const data = JSON.stringify(all).replace(/</g, '\\u003c');
  const en = lang === 'en';
  const T = en
    ? { title: 'Documentation', sub: 'Every point, its live status, and the button that opens it', search: 'Search…', all: 'All', internal: 'Internal', external: 'External', closed: 'Closed', open: 'Not closed', proof: 'Has proof', noproof: 'No proof', area: 'Type', buttons: 'Buttons working', proofL: 'Proof', stdL: 'Standard', ownerL: 'Owner', none: 'No points match', nodept: 'No department', partiesL: 'External parties (not departments)', planned: 'Planned', doneF: 'Executed', execL: 'Executed?', open: 'Open', planSub: 'Planned — not built' }
    : { title: 'التوثيق', sub: 'كل نقطة وحالتها الآن والزر الذي يفتحها', search: 'بحث…', all: 'الكل', internal: 'داخلي', external: 'خارجي', closed: 'مقفلة', open: 'غير مقفولة', proof: 'فيه إثبات', noproof: 'لا إثبات', area: 'النوع', buttons: 'زراير شغالة', proofL: 'الإثبات', stdL: 'المعيار', ownerL: 'المسؤول', none: 'لا نقطة مطابقة', decL: 'القرارات', noProofDec: 'قرار من غير إثبات', done: 'خلص', wip: 'تحت التنفيذ', todo: 'لسه', documented: 'متوثق', undocumented: 'غير موثق', reviewed: 'اتراجع', unreviewed: 'متراجعش', statusL: 'الحالة', deptL: 'القسم', docL: 'متوثق', revL: 'اتراجع', nodept: 'من غير قسم', partiesL: 'أطراف خارجية (ليست أقسامًا)', planned: 'مخطط', doneF: 'منفذ', execL: 'اتنفذ', open: 'افتح', planSub: 'مخطط — غير مبني' };
  T.decL = T.decL || 'Decisions'; T.noProofDec = T.noProofDec || 'decision without proof';
  return `<!doctype html><html data-theme="${theme||'auto'}" lang="${en ? 'en' : 'ar'}" dir="${en ? 'ltr' : 'rtl'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(T.title)}</title><style>
:root{--bg:#f6f8fb;--card:#fff;--ink:#1f2a44;--mut:#5b6b7c;--line:#dde3ec;--acc:#0b6ea8;--bad:#c0392b;--ok:#1a7f4b}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font-family:system-ui,"Segoe UI",Tahoma,sans-serif;padding:16px 12px 60px}
.wrap{max-width:980px;margin:0 auto}h1{font-size:21px;margin:0 0 3px}.sub{color:var(--mut);font-size:12.5px;margin-bottom:12px}
.bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
.bar input{flex:1 1 200px;padding:10px 12px;border:1px solid var(--line);border-radius:10px;font:inherit}
.bar select{padding:10px 12px;border:1px solid var(--line);border-radius:10px;font:inherit;background:var(--card)}
.card{background:var(--card);border:1px solid var(--line);border-radius:13px;padding:12px 14px;margin-bottom:10px}
.card.bad{border-color:#e6b3ad;background:#fff8f7}
.hd{display:flex;gap:10px;align-items:flex-start}.t{font-weight:800;font-size:14px;flex:1}
.pill{font-size:22px;font-weight:900;padding:2px 13px;border-radius:999px;white-space:nowrap;min-width:40px;height:40px;display:flex;align-items:center;justify-content:center;text-align:center;line-height:1;border:2px solid transparent}
.pill.ok{background:#1f9d55;color:#fff;border-color:#177a41}.pill.no{background:#d93025;color:#fff;border-color:#a82018}
html[data-theme=dark] .pill.ok{background:#2fbf72;color:#06121c;border-color:#2fbf72}html[data-theme=dark] .pill.no{background:#ff6b5e;color:#1a0805;border-color:#ff6b5e}
.meta{display:flex;gap:6px 12px;flex-wrap:wrap;font-size:11.8px;color:var(--mut);margin-top:6px}
.desc{font-size:13px;color:#41506a;margin-top:6px}
.acts{display:flex;gap:8px;flex-wrap:wrap;margin-top:9px}
.btn{display:inline-block;text-decoration:none;border-radius:9px;padding:8px 12px;font-size:12.5px;font-weight:700;border:1px solid #cdd9e8;color:var(--acc);background:#fff}
.btn.screen{background:var(--acc);color:#fff;border-color:var(--acc)}
.btn.file{color:#6b4f10;border-color:#f0dfb6;background:#fff9ec}
.btn.dead{opacity:.5;text-decoration:line-through}
.dec{background:#f2f6fb;border-radius:9px;padding:7px 10px;font-size:12.5px;margin-top:6px;color:#243b57}
.dec.bad{background:#fdecea;color:#8a2b20;border:1px solid #e6b3ad}
.sum{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}.sumbtn{border:1px solid var(--line);background:var(--card);border-radius:11px;padding:8px 12px;font:inherit;color:var(--ink);cursor:pointer;display:flex;flex-direction:column;align-items:center;min-width:74px}.sumbtn b{font-size:17px}.sumbtn span{font-size:11px;color:var(--mut)}
.empty{text-align:center;color:var(--mut);padding:30px 0}
.card.hl{outline:3px solid var(--acc);outline-offset:2px}
.card.plan{background:#f7f9fc;border-color:#c9d3de}
.pill.plan{background:#e9eef5;color:#4a5a6b;border-color:#c2cedb}
html[data-theme=dark] .card.plan{background:#182430;border-color:#2f4356}html[data-theme=dark] .pill.plan{background:#25333f;color:#a9bccd;border-color:#3a4d60}
html[data-theme=dark]{--bg:#0f1720;--card:#16202b;--ink:#e6edf5;--mut:#9fb0c2;--line:#26333f;--acc:#4aa8dd;--bad:#ff8a80;--ok:#6fd39a}html[data-theme=dark] .card.bad{background:#2a1a1a;border-color:#5a2a26}html[data-theme=dark] .desc{color:#c9d6e3}html[data-theme=dark] .btn{background:#1b2733;color:var(--acc);border-color:#2c3b49}html[data-theme=dark] .btn.screen{background:var(--acc);color:#06121c}html[data-theme=dark] .btn.file{background:#2a2416;color:#e8cf94;border-color:#4a3f22}html[data-theme=dark] .dec{background:#1b2733;color:#dbe6f2}html[data-theme=dark] .dec.bad{background:#2a1a1a;color:#ffb4ab;border-color:#5a2a26}html[data-theme=dark] input,html[data-theme=dark] select{background:#1b2733;color:#e6edf5;border-color:#2c3b49}@media (prefers-color-scheme:dark){html[data-theme=auto]{--x:0}html[data-theme=auto] .dec{background:#1b2733;color:#dbe6f2}html[data-theme=auto] .dec.bad{background:#2a1a1a;color:#ffb4ab;border-color:#5a2a26}html[data-theme=auto] input,html[data-theme=auto] select{background:#1b2733;color:#e6edf5;border-color:#2c3b49}html[data-theme=auto]{:root{--bg:#0f1720;--card:#16202b;--ink:#e6edf5;--mut:#9fb0c2;--line:#26333f;--acc:#4aa8dd;--bad:#ff8a80;--ok:#6fd39a}
.card.bad{background:#2a1a1a;border-color:#5a2a26}.desc{color:#c9d6e3}.btn{background:#1b2733;color:var(--acc);border-color:#2c3b49}.btn.screen{background:var(--acc);color:#06121c}.btn.file{background:#2a2416;color:#e8cf94;border-color:#4a3f22}}
</style>
<div class="wrap"><h1>${esc(T.title)}</h1><div class="sub">${esc(T.sub)} · <span id="cnt"></span></div>
<div id="sum" class="sum"></div><div id="dsum" class="sum"></div><div class="sub" style="margin:2px 0 10px">${esc(T.partiesL)}: ${parties.map((x) => '<b>' + esc(x.name) + '</b> → ' + esc(deptLabels[x.dept] || x.dept)).join(' · ')}</div><div class="bar"><input id="q" placeholder="${esc(T.search)}">
<select id="aud"><option value="all">${esc(T.all)}</option><option value="internal">${esc(T.internal)}</option><option value="external">${esc(T.external)}</option></select>
<select id="st"><option value="all">${esc(T.all)}</option><option value="closed">${esc(T.closed)}</option><option value="open">${esc(T.open)}</option></select>
<select id="pf"><option value="all">${esc(T.all)}</option><option value="yes">${esc(T.proof)}</option><option value="no">${esc(T.noproof)}</option></select>
<select id="ds"><option value="all">${esc(T.all)}</option><option value="خلص">${esc(T.done)}</option><option value="تحت التنفيذ">${esc(T.wip)}</option><option value="لسه">${esc(T.todo)}</option></select>
<select id="dc"><option value="all">${esc(T.all)}</option><option value="yes">${esc(T.documented)}</option><option value="no">${esc(T.undocumented)}</option></select>
<select id="rv"><option value="all">${esc(T.all)}</option><option value="yes">${esc(T.reviewed)}</option><option value="no">${esc(T.unreviewed)}</option></select>
<select id="dp"><option value="all">${esc(T.all)}</option><option value="__none">${esc(T.nodept)}</option>${depts.map(d=>'<option value="'+esc(d.key)+'">'+esc((d.parent?'— ':'')+d.label)+'</option>').join('')}</select>
<a class="btn" href="?lang=${en ? 'ar' : 'en'}">${en ? 'عربي' : 'English'}</a></div>
<div id="list"></div></div>
<script>var PTS=${data};var FOCUS=${JSON.stringify(focus || '')};var DL=${JSON.stringify(deptLabels)};var DPTS=${JSON.stringify(depts.map((x) => ({ k: x.key, l: x.label, p: x.parent || '' })))};var T=${JSON.stringify(T)};
var q=document.getElementById('q'),au=document.getElementById('aud'),st=document.getElementById('st'),pf=document.getElementById('pf'),L=document.getElementById('list'),C=document.getElementById('cnt'),ds=document.getElementById('ds'),dc=document.getElementById('dc'),rv=document.getElementById('rv'),dp=document.getElementById('dp'),SUM=document.getElementById('sum'),DSUM=document.getElementById('dsum');var KIND='exec';
function escH(s){return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function render(){var t=(q.value||'').trim().toLowerCase();var a=au.value,s=st.value,p=pf.value,DS=ds.value,DC=dc.value,RV=rv.value,DP=dp.value;
var rows=PTS.filter(function(x){if(KIND==='exec'&&x.kind==='planned')return false;if(KIND==='plan'&&x.kind!=='planned')return false;if(a!=='all'&&x.audience!==a)return false;if(DS!=='all'&&x.docStatus!==DS)return false;if(DC==='yes'&&!x.documented)return false;if(DC==='no'&&x.documented)return false;if(RV==='yes'&&!x.reviewed)return false;if(RV==='no'&&x.reviewed)return false;if(DP==='__none'){if(x.dept)return false}else if(DP!=='all'&&x.dept!==DP)return false;if(s==='closed'&&!x.closed)return false;if(s==='open'&&x.closed)return false;if(p==='yes'&&!String(x.proof||'').trim())return false;if(p==='no'&&String(x.proof||'').trim())return false;
if(t){var hay=(x.ar_title+' '+x.en_title+' '+x.area+' '+(x.ar_desc||'')+' '+(x.en_desc||'')).toLowerCase();if(hay.indexOf(t)<0)return false}return true});
C.textContent=rows.length+' / '+PTS.length;
var EX=PTS.filter(function(x){return x.kind!=='planned'}),PL=PTS.filter(function(x){return x.kind==='planned'});
function LBL(v){try{return require('./dzlabels').ar(v)}catch(e){ require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:508' });return v}}
var T0=EX.length,pn=PL.length,dn=EX.filter(function(x){return x.docStatus==='خلص'}).length,wp=EX.filter(function(x){return x.docStatus==='تحت التنفيذ'}).length,td=EX.filter(function(x){return x.docStatus==='لسه'}).length,dcn=EX.filter(function(x){return x.documented}).length,rvn=EX.filter(function(x){return x.reviewed}).length;
function box(n,l,k){return '<button class="sumbtn" data-k="'+k+'"><b>'+n+'</b><span>'+l+'</span></button>'}
SUM.innerHTML=box(T0,T.doneF,'all')+box(pn,T.planned,'plan')+box(dn,T.done,'done')+box(wp,T.wip,'wip')+box(td,T.todo,'todo')+box(dcn,T.documented,'doc')+box(rvn,T.reviewed,'rev');
C.textContent=rows.length+' / '+(KIND==='plan'?pn:T0);
var noneN=PTS.filter(function(x){return !x.dept}).length;
DSUM.innerHTML=DPTS.map(function(d){var n=PTS.filter(function(x){return x.dept===d.k}).length;return '<button class="sumbtn" data-d="'+escH(d.k)+'"><b>'+n+'</b><span>'+escH((d.p?'— ':'')+d.l)+'</span></button>'}).join('')+'<button class="sumbtn" data-d="__none"><b>'+noneN+'</b><span>'+escH(T.nodept)+'</span></button>';
if(!rows.length){L.innerHTML='<div class="empty">'+T.none+'</div>';return}
L.innerHTML=rows.map(function(x){var btns=(x.links||[]).map(function(l){var dead=!(l.status&&l.status.ok);return '<a class="btn '+(l.kind||'')+(dead?' dead':'')+'" href="'+(l.kind==='file'?'#':escH(l.href||'#'))+'" '+(l.kind!=='file'?'target="_blank" rel="noopener"':'')+' title="'+escH(l.status?l.status.why:'')+'">'+escH(l.label||l.kind)+'</a>'}).join('');
return '<div id="p-'+escH(x.key)+'" class="card'+(x.kind==='planned'?' plan':(x.closed?'':' bad'))+'"><div class="hd"><div class="t">'+escH(x.ar_title)+' <span style="color:var(--mut);font-weight:400">· '+escH(x.en_title)+'</span></div>'
+'<span class="pill '+(x.kind==='planned'?'plan':(x.closed?'ok':'no'))+'">'+(x.kind==='planned'?'•':(x.closed?'✓':'✕'))+'</span></div>'
+'<div class="meta"><span>'+escH(T.statusL)+': <b>'+escH(LBL(x.docStatus))+'</b></span><span>'+escH(T.execL)+': '+(x.executed?'✓':'✗')+'</span><span>'+escH(T.deptL)+': '+escH(DL[x.dept]||T.nodept)+'</span><span>'+escH(T.docL)+': '+(x.documented?'✓':'✗')+'</span><span>'+escH(T.revL)+': '+(x.reviewed?'✓':'✗')+'</span><span>'+escH(T.area)+': '+escH(x.area)+'</span><span>'+escH(T.buttons)+': '+x.working+'/'+x.buttons+'</span><span>'+escH(T.ownerL)+': '+escH(x.owner||'—')+'</span><span>'+escH(x.audience==='external'?T.external:T.internal)+'</span></div>'
+'<div class="desc">'+escH(x.ar_desc||'')+'</div>'
+(x.kind==='planned'?'<div class="meta"><span>'+escH(T.planSub)+'</span></div>':(x.proof?'<div class="meta"><span>'+escH(T.proofL)+': '+escH(x.proof)+'</span></div>':'<div class="meta" style="color:var(--bad)">'+escH(T.noproof)+'</div>'))
+(x.std_ref?'<div class="meta"><span>'+escH(T.stdL)+': '+escH(x.std_ref)+'</span></div>':'')
+(x.decisions&&x.decisions.length?'<div class="meta" style="margin-top:8px"><b>'+escH(T.decL)+'</b></div>'+x.decisions.map(function(d){return '<div class="dec'+(d.hasProof?'':' bad')+'"><b>'+escH(d.ref)+'</b> · '+escH(d.by)+' · '+escH(String(d.at).slice(0,10))+' — '+escH(d.ar)+'<div class="meta">'+escH(d.changed||'')+(d.hasProof?'':' · <span style="color:var(--bad)">'+escH(T.noProofDec)+'</span>')+'</div></div>'}).join(''):'')
+'<div class="acts">'+(x.kind==='planned'?'<a class="btn screen" href="?focus='+escH(x.key)+'">'+escH(T.open)+'</a>':'')+btns+'</div></div>'}).join('')}
SUM.addEventListener('click',function(e){var b=e.target.closest('[data-k]');if(!b)return;var k=b.getAttribute('data-k');DS='all';DC='all';RV='all';DP='all';dp.value='all';KIND=(k==='plan')?'plan':'exec';if(k==='done')DS='خلص';else if(k==='wip')DS='تحت التنفيذ';else if(k==='todo')DS='لسه';else if(k==='doc')DC='yes';else if(k==='rev')RV='yes';ds.value=DS;dc.value=DC;rv.value=RV;render()});
DSUM.addEventListener('click',function(e){var b=e.target.closest('[data-d]');if(!b)return;dp.value=b.getAttribute('data-d');dp.dispatchEvent(new Event('change'))});
if(FOCUS){var fi=PTS.filter(function(x){return x.key===FOCUS})[0];if(fi){KIND=(fi.kind==='planned')?'plan':'exec';}}
q.addEventListener('input',render);au.addEventListener('change',render);st.addEventListener('change',render);pf.addEventListener('change',render);ds.addEventListener('change',render);dc.addEventListener('change',render);rv.addEventListener('change',render);dp.addEventListener('change',render);render();
if(FOCUS){setTimeout(function(){var el=document.getElementById('p-'+FOCUS);if(el){el.classList.add('hl');el.scrollIntoView({block:'center'})}},60)}
</script></html>`;
}

async function route(ctx) {
  const { req, res, method, u, send } = ctx;
  if (!owner(u)) { send(res, 403, { error: 'التوثيق للمالك وحده' }); return true; }
  if (method !== 'GET') { send(res, 405, { error: 'للقراءة بس' }); return true; }
  seed();
  const url = String(req.url || '');
  try { const eps = new Set(); for (const r of D.db.prepare('SELECT links FROM doc_point').all()) { try { for (const l of JSON.parse(r.links || '[]')) if (l.kind !== 'file' && l.href) eps.add(l.href); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:539' });} } await Promise.all([...eps].slice(0, 140).map((h) => checkHttp(h))); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:539' });}
  try {   // DOC-HTTP-EVIDENCE-DEAD: نجهّز فحص روابط الأدلة في الخلفية قبل الرندر
    const _links = []; for (const r of D.db.prepare('SELECT links FROM doc_point').all()) { try { for (const l of JSON.parse(r.links || '[]')) if (l && l.href) _links.push(l); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:541' });} }
    primeHttpLinks(_links);
  } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:543' });}
  const lang = /[?&]lang=en/.test(url) ? 'en' : 'ar';
  if (/[?&]format=json/.test(url) || String(req.headers.accept || '').includes('application/json')) {
    const all = rows();
    return send(res, 200, { count: all.length, closed: all.filter((x) => x.closed).length, open: all.filter((x) => !x.closed).length, points: all }), true;
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  if (/[?&]tab=screens/.test(url)) { try { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(screensPage()); } catch (e) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:550' }); try { send(res, 500, { error: 'تعذر عرض الشاشات', error_en: 'Could not render the screens', detail: String(e && e.message || e) }); } catch (e2) { require('./procsafe').note('swallowed_read', e, { where: 'doccenter.js:550' });} } return true; }
  const fm = url.match(/[?&]focus=([^&]+)/);
  res.end(page(u, lang, /[?&]theme=dark/.test(url) ? "dark" : (/[?&]theme=light/.test(url) ? "light" : "auto"), fm ? decodeURIComponent(fm[1]) : '')); return true;
}

module.exports = { route, seed, rows, checkHttp, primeHttpLinks, HTTP_STATUS };
