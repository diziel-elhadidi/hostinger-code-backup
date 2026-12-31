'use strict';
// صفحة «مهام المشروع» جوه الداشبورد: قايمة شغل المشروع على النظام نفسه.
// ملاحظة: جدول اسمه tasks موجود أصلاً في النظام (مهام داخلية بحالة «جديدة/منفذ»)، فالصفحة دي بتستخدم جدول منفصل proj_tasks.
// صفحات HTML عادية (لا JavaScript) لتفتح سريعًا على الموبايل وتعمل من أي متصفح.
const D = require('./db');
const PA = require('./projagg');
const K = require('./compute');
const SC = require('./scope');
const MM = require('./meta');

const AREAS = ['متجر', 'كود', 'سيرفر', 'هوية', 'تشغيل', 'مال'];
const STATUSES = ['خلص', 'شغال', 'فاضل', 'متوقف'];
const OWNERS = ['أنا', 'محمد', 'حد بره'];

D.db.exec(`CREATE TABLE IF NOT EXISTS proj_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL, area TEXT NOT NULL, status TEXT NOT NULL, owner TEXT NOT NULL,
  note TEXT, created_at TEXT, updated_at TEXT)`);
D.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS proj_tasks_title_uq ON proj_tasks(title)');

const SEED = [
  ['إصلاح isOwner: تفشل مقفولة لو جدول المالكين فضى', 'كود', 'فاضل', 'أنا', ''],
  ['إصلاح قفل طباعة البوليصة (print gate) + قاعدة المحاسب للشروط', 'كود', 'فاضل', 'أنا', ''],
  ['إعادة صياغة كل نقطة وكل صورة في إعلانات وبروفايل وموقع ديزل', 'هوية', 'فاضل', 'أنا', ''],
  ['إمكانية تتبع أي مستخدم من خريطة الأجهزة', 'كود', 'فاضل', 'أنا', ''],
  ['استرداد 30.62 دولار من جوجل كلاود (case 77191435)', 'مال', 'شغال', 'أنا', 'مطالبة مفتوحة عند جوجل'],
  ['الشكل القانوني المناسب لديزل + أثره على الترخيص والضرائب', 'مال', 'فاضل', 'محمد', 'قرار مالك'],
  ['المقر التفاعلي لوكلاء الـAI جوه الداشبورد', 'كود', 'فاضل', 'أنا', ''],
  ['تأمين حسابات الأدمن (2FA + الحسابات التجريبية)', 'كود', 'خلص', 'أنا', 'التحقق بخطوتين شغال + استثناء حسابات المراجعة'],
  ['تتبع دفعات الإصلاح داخل نظام ديزل (بدل Notion)', 'كود', 'خلص', 'أنا', 'في تطبيق الشريك: تسجيل الدفعات والمتبقي'],
  ['تثبيت صوت الوكيل (Zubenelgenubi) في التطبيق', 'متجر', 'فاضل', 'أنا', ''],
  ['تجهيز الوصول الآمن لأدوات ديزل', 'سيرفر', 'فاضل', 'أنا', ''],
  ['تجهيز تسجيل الدخول بجوجل: ٥ خطوات تقنية', 'متجر', 'فاضل', 'أنا', ''],
  ['تدفق عرض السعر المرقم: تسويق ← مبيعات ← عرض ← عمليات ← فاتورة مرقمة', 'كود', 'فاضل', 'أنا', ''],
  ['ترخيص UTRA 1421/2025 متجدد ومحدّث في جدول الأرقام', 'مال', 'شغال', 'محمد', ''],
  ['تشديد الرقابة على الحسابات المالية', 'مال', 'فاضل', 'أنا', ''],
  ['تشغيل ديزل محليًا بنموذج قليل التكلفة ودخل حقيقي', 'مال', 'فاضل', 'محمد', ''],
  ['تصحيح ادعاءات صفحة الهبوط (مخاطر قانونية)', 'هوية', 'فاضل', 'أنا', ''],
  ['تصميم بوليصة جديد: QR + مراحل الرحلة + المدفوعات + تأكيد كل مستخدم', 'كود', 'فاضل', 'أنا', ''],
  ['تقرير الفريق مجمّع لمحمد + خطة التسويق', 'هوية', 'فاضل', 'أنا', ''],
  ['تقسيم كل القوايم لمورد عام ومورد فرد في النظام', 'كود', 'فاضل', 'أنا', ''],
  ['تنضيف السيرفر: جرد كامل وقايمة حذف بموافقة محمد', 'سيرفر', 'فاضل', 'أنا', 'محتاج موافقة قبل أي حذف'],
  ['تنظيم ميلات diziel.eg@gmail.com: المهم يتعرف والغير مهم يتشال', 'سيرفر', 'فاضل', 'أنا', ''],
  ['تنفيذ برومبت المشروع الرقمي (٤ أجزاء، ٥٠ مهمة)', 'كود', 'شغال', 'أنا', ''],
  ['توحيد ٨ قوائم أسعار و١٥ كشف حساب في ملف منظم + مواصفات الأعمدة', 'مال', 'فاضل', 'أنا', ''],
  ['توقيت مستقل لكل مرحلة في النقلة + تأكيد العزل في النظام كله', 'كود', 'فاضل', 'أنا', ''],
  ['حساب جوجل مخصص لديزل على دومين diziel.eg', 'سيرفر', 'خلص', 'أنا', ''],
  ['خريطة إحداثيات لكل معمل وكل وجهة + كيلومترات الطريق', 'كود', 'فاضل', 'أنا', ''],
  ['خطة اختبار ديزل مكتوبة ومنفذة (الاستاف زر بزر ثم التطبيقات)', 'تشغيل', 'فاضل', 'أنا', ''],
  ['خطة تجهيز السواقين وأصحاب العربيات (المؤدي) قبل العميل', 'تشغيل', 'فاضل', 'محمد', ''],
  ['خطة تسويق اسم الحديدي لخدمة نقل عاجلة للمنشآت الصغيرة (بدون ديزل حاليًا)', 'هوية', 'فاضل', 'محمد', ''],
  ['خطة قناة يوتيوب عن النقل والشحن بالمصري (بعد انتهاء الموقع)', 'هوية', 'فاضل', 'محمد', ''],
  ['خطة كلمات SEO لموقع ديزل + خريطة الصفحات', 'هوية', 'فاضل', 'أنا', ''],
  ['دليل الأعطال والبدائل + قائمة المشاكل المتوقعة + تقليل الأسئلة على محمد', 'تشغيل', 'فاضل', 'أنا', ''],
  ['ربط السائق بالشاحنة: تطبيق القواعد العشرة', 'تشغيل', 'فاضل', 'أنا', ''],
  ['رفع تطبيقات ديزل على Google Play', 'متجر', 'شغال', 'محمد', 'تطبيق الشريك هو المنشور'],
  ['سلسلة «النقل دايرة التنمية» — ٧ حلقات', 'هوية', 'فاضل', 'محمد', ''],
  ['شاشة أنواع الشحنات: زرار إضافة نوع + تسمية المركبات المطابقة', 'كود', 'فاضل', 'أنا', ''],
  ['شاشة إدارة التحقق بخطوتين (حالة، تفعيل، أكواد طوارئ، إيقاف) في النظام', 'كود', 'خلص', 'أنا', ''],
  ['شاشة مقر الشركة داخل النظام مربوطة بالمهام والرحلات', 'كود', 'فاضل', 'أنا', ''],
  ['صفحة المهام داخل داشبورد ديزل', 'كود', 'خلص', 'أنا', 'على /tasks'],
  ['صفحة شركاء ديزل (منهجية الدراسة + صفر مصروف)', 'هوية', 'فاضل', 'أنا', ''],
  ['صياغة بنود المسؤولية في عقود الناقل والسائق وشروط العميل', 'مال', 'فاضل', 'محمد', ''],
  ['عروض تأمين على البضاعة (سنوي ولكل شحنة)', 'مال', 'فاضل', 'حد بره', ''],
  ['غرفة العمليات: ٤ بوابات + الواقف النهاردة', 'تشغيل', 'فاضل', 'أنا', ''],
  ['فكرة إبداعية خارج الصندوق لبناء هوية ديزل', 'هوية', 'فاضل', 'أنا', ''],
  ['فيديوهات تعليم قصيرة بصوت مصري للسواق والعمليات', 'تشغيل', 'فاضل', 'أنا', ''],
  ['قائمة القرارات المجمعة — المهم فوق والفرعي تحت', 'تشغيل', 'فاضل', 'أنا', ''],
  ['قسم عربيات ديزل: أصول وصيانة وقطع غيار', 'كود', 'فاضل', 'أنا', ''],
  ['كل دور يشوف بنود قسمه بس في صفحة الخطط', 'كود', 'فاضل', 'أنا', ''],
  ['لون تحذير لأي تاريخ انتهاء: أصفر قبل، أحمر بعد', 'كود', 'فاضل', 'أنا', ''],
  ['مخطط حالات الشحنة التفاعلي (ألوان + سحب + قفل عند الإتمام)', 'كود', 'فاضل', 'أنا', ''],
  ['مراجع لكل وظيفة قبل ما الشغل يوصل لمحمد', 'تشغيل', 'شغال', 'أنا', ''],
  ['مراجع مستقل يراجع ورا الأدمن كل يوم', 'تشغيل', 'فاضل', 'حد بره', ''],
  ['مراجعة المسميات والوصف والتدقيق والمساعدة في النظام', 'كود', 'فاضل', 'أنا', ''],
  ['مراجعة حسابات لملف الأسعار (مسؤول الحسابات)', 'مال', 'فاضل', 'أنا', ''],
  ['مراجعة صارمة وتنظيف الكود + إثبات الـ34 بند', 'كود', 'فاضل', 'أنا', ''],
  ['مراجعة كل كلمة في موقع ديزل من زاوية تسويق ومبيعات', 'هوية', 'فاضل', 'أنا', ''],
  ['مراقبة IT والتسويق شغالة وبتوصل لمحمد', 'سيرفر', 'شغال', 'أنا', ''],
  ['مساعد ذكي داخل نظام ديزل يعرف كل شاشة وكل زرار وكل حالة', 'كود', 'فاضل', 'أنا', ''],
  ['مصمم مخصص لهوية ديزل وشاشات التطبيقات', 'هوية', 'فاضل', 'حد بره', ''],
  ['مفهوم صفحة هبوط ديزل بأسلوب Callistox + اقتراحات النظام والموقع', 'هوية', 'فاضل', 'أنا', ''],
  ['مكان للمالك والوكيل لإدارة عربيته ومصاريفها داخل أسطوله', 'كود', 'خلص', 'أنا', 'حساب العربية في تطبيق الشريك'],
  ['مواصفات البوليصة الإلكترونية داخل نظام ديزل', 'كود', 'فاضل', 'أنا', ''],
  ['مواصفات تطبيق ديزل كاملة (أدوار، صلاحيات، طلبات، تتبع)', 'متجر', 'فاضل', 'أنا', ''],
  ['نشر صفحة الشركاء الجديدة + endpoint تسجيل الموردين', 'كود', 'خلص', 'أنا', 'التسجيل مع رفع المستندات شغال'],
  ['نظام تصميم واحد للتطبيقات الأربعة + تحديث الخطط والأدلة على نفس الشكل', 'هوية', 'فاضل', 'أنا', ''],
  ['هيكل موظفين agents ومدير تنفيذي لديزل + التكلفة الشهرية + خدمة تطوير للغير', 'مال', 'فاضل', 'محمد', ''],
  ['وحدة تسعير داخل النظام بمعادلة من أرقام ٣ شهور تشغيل حقيقية', 'مال', 'فاضل', 'أنا', ''],
  ['وكيل صوت وأفاتار مكان دليل الاستخدام', 'كود', 'فاضل', 'أنا', ''],
  ['وكيل يبحث بره ويقترح تحسينات برمجية لديزل (أسبوعيًا)', 'كود', 'شغال', 'أنا', ''],
];
if (!D.db.prepare('SELECT COUNT(*) n FROM proj_tasks').get().n) {
  const now = D.now(); const ins = D.db.prepare('INSERT OR IGNORE INTO proj_tasks(title,area,status,owner,note,created_at,updated_at) VALUES(?,?,?,?,?,?,?)');
  for (const r of SEED) ins.run(r[0], r[1], r[2], r[3], r[4], now, now);
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const CSS = `*{box-sizing:border-box}body{margin:0;background:#0f172a;color:#e6edf6;font:16px/1.65 "Segoe UI",Tahoma,Arial,sans-serif;direction:rtl}
.wrap{max-width:720px;margin:0 auto;padding:16px 14px 40px}
h1{font-size:20px;margin:6px 0 2px}.sub{color:#9db0cc;font-size:13px;margin-bottom:14px}
.bar{background:#16213a;border:1px solid #26365a;border-radius:12px;padding:12px 14px;margin-bottom:14px}
.big{font-size:22px;font-weight:700}.big small{font-size:13px;color:#9db0cc;font-weight:400}
.track{height:8px;background:#0d1730;border-radius:6px;overflow:hidden;margin-top:9px}
.track i{display:block;height:100%;background:linear-gradient(90deg,#22c55e,#16a34a)}
.filters{display:flex;flex-wrap:wrap;gap:7px;margin:0 0 6px}
.chip{display:inline-block;padding:6px 11px;border-radius:999px;background:#16213a;border:1px solid #26365a;color:#c6d4e8;font-size:13px;text-decoration:none}
.chip.on{background:#2563eb;border-color:#2563eb;color:#fff}
.lbl{font-size:12px;color:#7d90ad;margin:10px 0 4px}.frow{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:9px 0 0}.frow .lbl{margin:0}.frow .filters{margin:0}
h2{font-size:15px;margin:20px 0 8px;color:#93c5fd;display:flex;align-items:center;gap:8px}
h2 span{background:#1e293b;color:#9db0cc;font-size:12px;padding:2px 8px;border-radius:999px;font-weight:400}
.card{background:#16213a;border:1px solid #26365a;border-radius:12px;padding:11px 13px;margin-bottom:9px}
.card .t{font-size:15px;font-weight:600;margin-bottom:5px}
.meta{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-size:12px}
.pill{padding:2px 9px;border-radius:999px;font-weight:600}
.p-done{background:#0f2f22;color:#86efac;border:1px solid #14532d}
.p-work{background:#10243f;color:#93c5fd;border:1px solid #1e40af}
.p-todo{background:#2a2410;color:#fde68a;border:1px solid #78350f}
.p-stop{background:#3b1620;color:#fecaca;border:1px solid #7f1d1d}
.who{color:#c6d4e8}.date{color:#7d90ad}
.note{color:#9db0cc;font-size:13px;margin-top:6px}
.empty{color:#9db0cc;padding:20px 0;text-align:center}`;
const pillCls = (s) => s === 'خلص' ? 'p-done' : s === 'شغال' ? 'p-work' : s === 'متوقف' ? 'p-stop' : 'p-todo';

function parseCookies(h) { const o = {}; (h || '').split(';').forEach((p) => { const i = p.indexOf('='); if (i > 0) o[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); }); return o; }
function who_(req) {
  const ck = parseCookies(req.headers.cookie);
  for (const name of ['sid', 'csid']) {
    const t = ck[name]; if (!t) continue;
    let r; try { r = D.db.prepare('SELECT u.id,u.username,u.name,u.role,u.active,s.expires FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token IN (?,?)').get(D.th(t), t); } catch { r = null; }
    if (r && r.active && r.expires > Date.now()) return r;
  }
  return null;
}

function render(u, q, embed) {
  const all = D.db.prepare('SELECT * FROM proj_tasks ORDER BY id').all();
  const st = STATUSES.includes(q.status) ? q.status : '';
  const ow = OWNERS.includes(q.who) ? q.who : '';
  const list = all.filter((t) => (!st || t.status === st) && (!ow || t.owner === ow));
  const done = all.filter((t) => t.status === 'خلص').length;
  const pct = all.length ? Math.round((done / all.length) * 100) : 0;
  const qs = (k, v) => { const p = new URLSearchParams(); if (k === 'status' ? v : st) p.set('status', k === 'status' ? v : st); if (k === 'who' ? v : ow) p.set('who', k === 'who' ? v : ow); const s = p.toString(); return '/tasks' + (s ? '?' + s : ''); };
  const chip = (href, label, on) => `<a class="chip${on ? ' on' : ''}" href="${esc(href)}">${esc(label)}</a>`;
  const groups = AREAS.map((a) => [a, list.filter((t) => t.area === a)]).filter(([, rows]) => rows.length);
  const other = list.filter((t) => !AREAS.includes(t.area));
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>مهام المشروع — ديزل</title><style>${CSS}</style></head><body><div class="wrap">
${embed ? '<style>html,body{background:#F4F7FB}.wrap{padding:10px 8px 24px;max-width:100%}.bar{background:#fff;border-color:#E2E8F0}.big{color:#0A2230}.big small{color:#5b6b82}.track{background:#E7EDF6}.lbl{color:#7b8aa1}h2{color:#1D4ED8}h2 span{background:#EEF2F8;color:#5b6b82}.card{background:#fff;border-color:#E2E8F0;box-shadow:0 1px 2px rgba(16,24,40,.05)}.card .t{color:#0A2230}.note{color:#5b6b82}.date{color:#8794a8}.who{color:#33415c}.chip{background:#fff;border-color:#DCE3EE;color:#33415c}.chip.on{background:#2563eb;border-color:#2563eb;color:#fff}.empty{color:#5b6b82}</style>' : '<h1>مهام المشروع</h1><div class="sub">كل ما بُني وما تبقى، على النظام نفسه</div>'}
<div class="bar"><div class="big">خلص ${done} <small>من ${all.length}</small></div><div class="track"><i style="width:${pct}%"></i></div></div>
${projectSection(u)}
<div class="frow"><span class="lbl">الحالة</span><div class="filters">${chip(qs('status', ''), 'الكل', !st)}${STATUSES.map((s) => chip(qs('status', s), s, st === s)).join('')}</div></div>
<div class="frow"><span class="lbl">مين واقف عليه</span><div class="filters">${chip(qs('who', ''), 'الكل', !ow)}${OWNERS.map((s) => chip(qs('who', s), s, ow === s)).join('')}</div></div>
${groups.map(([a, rows]) => `<h2>${esc(a)} <span>${rows.length}</span></h2>${rows.map(card).join('')}`).join('')}
${other.length ? `<h2>غير مصنّف <span>${other.length}</span></h2>${other.map(card).join('')}` : ''}
${list.length ? '' : '<div class="empty">مفيش مهام مطابقة للفلتر ده.</div>'}
</div></body></html>`;
}
function card(t) {
  return `<div class="card"><div class="t">${esc(t.title)}</div><div class="meta"><span class="pill ${pillCls(t.status)}">${esc(t.status)}</span><span class="who">${esc(t.owner)}</span><span class="date">${esc(String(t.updated_at || '').slice(0, 10))}</span></div>${t.note ? `<div class="note">${esc(t.note)}</div>` : ''}</div>`;
}

// WP-06 (2026-12-20): مؤشرات تقدم مشاريع العملاء للمكتب — نقلات + فلوس + تقدم،
// بنفس أرقام بوابة العميل (projagg = مصدر واحد) ومتقفلة على مشاريع الموظف لو له نطاق.
function projectSection(u) {
  let rows = [];
  try {
    const c = K.computeAll();
    const only = SC.projectScope({ username: u.username }, c);
    rows = PA.all(c, { only });
  } catch (e) { return ''; }
  if (!rows.length) return '';
  const moneyOK = MM.FINANCE.includes(u.role) || MM.PRICING.includes(u.role) || MM.MANAGERS.includes(u.role);
  const n = (v) => (v == null ? '-' : Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }));
  const pc = rows.filter((r) => r.status !== 'منتهي');
  return `<h2 style="margin-top:26px">مشاريع العملاء <span>${rows.length}</span></h2>` +
    (pc.length ? pc : rows).map((r) => {
      const pct = r.progress_pct || 0;
      return `<div class="card"><div class="t">${esc(r.name)} <span class="who" style="font-weight:400;font-size:12px">${esc(r.client_name || '')}</span></div>` +
        `<div class="meta"><span class="pill ${r.status === 'نشط' ? 'p-work' : 'p-stop'}">${esc(r.status)}</span>` +
        (r.place ? `<span class="who">${esc(r.place)}</span>` : '') +
        (r.due ? `<span class="date">موعد ${esc(String(r.due).slice(0, 10))}</span>` : '') +
        (r.roles_required && r.roles_required.length ? `<span class="date">أدوار: ${esc(r.roles_required.join('، '))}</span>` : '') + `</div>` +
        `<div class="meta" style="margin-top:8px"><span class="who">نقلات ${r.trips.total}</span><span class="who">اتسلمت ${r.trips.delivered}</span><span class="who">شغالة ${r.trips.active}</span>` +
        (moneyOK && r.money ? `<span class="who">محسوب ${n(r.money.invoiced)}</span><span class="who">محصّل ${n(r.money.paid)}</span><span class="who">باقي ${n(r.money.balance)}</span>` : '') +
        (r.tasks && r.tasks.total ? `<span class="date">مهام ${r.tasks.done}/${r.tasks.total}</span>` : '') + `</div>` +
        `<div class="track" style="margin-top:8px"><i style="width:${pct}%"></i></div><div class="note">تقدم النقلات ${pct}%</div></div>`;
    }).join('');
}

async function route({ req, res, url }) {
  const p = url.pathname;
  if (p !== '/tasks' && p !== '/tasks/') return false;
  const H = (code, html) => { res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store, no-cache, must-revalidate', 'Content-Security-Policy': "frame-ancestors 'self'", 'X-Content-Type-Options': 'nosniff' }); res.end(html); };
  const u = who_(req);
  if (!u) { H(403, `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>تسجيل الدخول</title><style>${CSS}</style></head><body><div class="wrap"><h1>محتاج تسجيل دخول</h1><div class="sub">افتح <a style="color:#93c5fd" href="/">الداشبورد</a> وسجّل دخولك الأول.</div></div></body></html>`); return true; }
  const embed = url.searchParams.get('embed') === '1';
  if (!embed) { res.writeHead(302, { Location: '/staff/#/tasks', 'Cache-Control': 'no-store' }); res.end(); return true; }
  const q = { status: url.searchParams.get('status') || '', who: url.searchParams.get('who') || '' };
  H(200, render(u, q, true)); return true;
}

module.exports = { route, who_ };
