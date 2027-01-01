'use strict';
// docs/build.js — مولّد ملفات التوثيق الآلية لنظام ديزل.
//   node docs/build.js            يولّد: CHANGELOG.md + API.md + TABLES.md (والمكتوب بيد: README/ARCHITECTURE/SCREENS لا يُلمس)
//   node docs/build.js --check    يحسب فقط ويقول ما سيتغير دون أن يكتب
// بيقرأ من: ملفات الموديولات في جذر التطبيق، data/ops-changelog.md (أو $DATA_DIR/ops-changelog.md)، release-files.json، وقاعدة البيانات.
// لا أي مكتبة خارجية. آمن للتشغيل على برود: قاعدة البيانات تُنسخ إلى /tmp أولًا ثم تُقرأ.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const DOCS = __dirname;
const DATA_DIR = (function () {
  const cands = [process.env.DATA_DIR, path.resolve(ROOT, '..', 'ops-data'), path.join(ROOT, 'ops-data'), path.join(ROOT, 'data')].filter(Boolean);
  const has = (c, f) => { try { return fs.existsSync(path.join(c, f)); } catch (e) { return false; } };
  for (const c of cands) { if (has(c, 'ops-changelog.md')) return c; }
  for (const c of cands) { if (has(c, 'app.db')) return c; }
  return process.env.DATA_DIR || path.join(ROOT, 'data');
})();
const CHECK = process.argv.includes('--check');
const TODAY = require('../dzday').today();

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const writeOut = (name, body) => {
  const p = path.join(DOCS, name);
  const old = read(p);
  if (old === body) { console.log('=' + name + ': مفيش تغيير'); return; }
  if (CHECK) { console.log('~' + name + ': هيتغير (' + old.length + ' → ' + body.length + ' حرف)'); return; }
  fs.writeFileSync(p, body, 'utf8');
  console.log('+' + name + ': اتكتب (' + body.length + ' حرف)');
};
const cell = (s) => String(s == null ? '' : s).replace(/\r?\n/g, ' ').replace(/\|/g, '\\|').trim();

// ---------- 1) سجل التغييرات: من ops-changelog.md + الإصدارات ----------
function changelog() {
  const md = read(path.join(DATA_DIR, 'ops-changelog.md'));
  const lines = md.split('\n');
  const rows = [];
  for (const l of lines) {
    const t = l.trim();
    if (!t.startsWith('|')) continue;
    const cells = t.split('|').slice(1, -1).map((c) => c.trim());
    if (!cells.length) continue;
    if (/^[-: ]+$/.test(cells[0].replace(/\|/g, ''))) continue;   // سطر الفاصل
    if (/^#/.test(cells[0])) continue;                             // سطر العناوين
    rows.push(cells);
  }
  // التاريخ: أول خانة فيها تاريخ، وإلا أول خانة
  const dateOf = (c) => {
    for (const x of c) { const m = String(x).match(/(20\d\d)-(\d\d)-(\d\d)/); if (m) return m[1] + '-' + m[2] + '-' + m[3]; }
    return '';
  };
  const byDay = new Map();
  for (const c of rows) {
    const d = dateOf(c) || 'بدون تاريخ';
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(c);
  }
  const days = [...byDay.keys()].filter((d) => d !== 'بدون تاريخ').sort().reverse();
  if (byDay.has('بدون تاريخ')) days.push('بدون تاريخ');

  const out = [];
  out.push('# سجل التغييرات — نظام ديزل');
  out.push('');
  out.push('> الملف ده **آلي**: بيتولّد من `ops-changelog.md` (السجل التشغيلي على السيرفر) + `release-files.json` (الإصدارات والملفات).');
  out.push('> متعدّلوش بالإيد — أي صف جديد يتكتب في `ops-changelog.md` وبعدها `node docs/build.js`.');
  out.push('');
  out.push('| البند | القيمة |');
  out.push('|---|---|');
  out.push('| آخر تحديث للملف | ' + TODAY + ' |');
  out.push('| عدد البنود | ' + rows.length + ' |');
  out.push('| عدد الأيام اللي فيها حركة | ' + days.filter((d) => d !== 'بدون تاريخ').length + ' |');
  out.push('| مصدر السجل | `' + path.join(DATA_DIR, 'ops-changelog.md').replace(/^\/home\/[^/]+/, '~') + '` |');
  out.push('');

  // الإصدارات
  const rel = (() => { try { return JSON.parse(read(path.join(ROOT, 'release-files.json')) || '{}'); } catch { return {}; } })();
  const files = rel.files || {};
  const byRelease = new Map();
  for (const [f, tag] of Object.entries(files)) {
    if (!byRelease.has(tag)) byRelease.set(tag, []);
    byRelease.get(tag).push(f);
  }
  if (rel.released || byRelease.size) {
    out.push('## الإصدارات والملفات');
    out.push('');
    out.push('كل ملف متتبَّع بإصدار (`release-files.json`). الإصدار الحالي: **' + (rel.released || '—') + '**، وعدد الملفات المتتبَّعة: ' + Object.keys(files).length + '.');
    out.push('');
    out.push('| الإصدار | عدد الملفات | أمثلة |');
    out.push('|---|---|---|');
    for (const [tag, list] of [...byRelease.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
      out.push('| `' + cell(tag) + '` | ' + list.length + ' | ' + cell(list.slice(0, 6).join(', ')) + (list.length > 6 ? ' …' : '') + ' |');
    }
    out.push('');
  }

  out.push('## البنود بالتاريخ');
  out.push('');
  out.push('كل صف: الوقت · إيه اللي اتغير · ليه · مين طلبه · الإثبات/النتيجة. الأحدث فوق.');
  out.push('');
  for (const d of days) {
    const list = byDay.get(d).slice().reverse();
    out.push('### ' + d + ' — ' + list.length + ' بند');
    out.push('');
    out.push('| # | الوقت | إيه اللي اتغير | ليه | مين طلبه | إثبات/نتيجة |');
    out.push('|---|---|---|---|---|---|');
    for (const c of list) {
      //       شكلان للسجل: [رقم, وقت, تغيير, لماذا, مَن, إثبات] أو [وقت, مصدر, نص, تنفيذ]
      if (c.length >= 6) out.push('| ' + c.slice(0, 6).map(cell).join(' | ') + ' |');
      else if (c.length === 5) out.push('| ' + cell(c[0]) + ' | ' + cell(c[1]) + ' | ' + cell(c[2]) + ' | ' + cell(c[3]) + ' | ' + cell(c[4]) + ' | — |');
      else out.push('| — | ' + c.map(cell).join(' | ') + ' |' + (c.length < 6 ? ' |' : ''));
    }
    out.push('');
  }
  if (!rows.length) out.push('_مفيش صفوف في السجل على السيرفر اللي المولّد شغال عليه._\n');
  return out.join('\n');
}

// ---------- 2) مسارات الـAPI: استخراج من الكود ----------
const MODULE_TITLES = {
  health: 'فحص الحالة', login: 'الدخول', logout: 'الخروج', password: 'كلمة المرور', pwreset: 'نسيت كلمة المرور',
  meta: 'بيانات الواجهة (الكيانات والصلاحيات)', home: 'الرئيسية', dashboard: 'لوحة التحكم', pills: 'العدّادات',
  users: 'المستخدمين', sessions: 'الأجهزة والجلسات', devicesmap: 'خريطة الأجهزة', devicepos: 'مواقع الأجهزة',
  prefs: 'التفضيلات', 'my-name': 'تغيير الاسم', 'my-photo': 'تغيير الصورة', 'my-username': 'تغيير اسم الدخول',
  'phone-verify': 'تأكيد الموبايل', '2fa': 'التحقق بخطوتين', 'owner-2fa': 'تحقق المالك', 'sec-status': 'حالة الأمان',
  'sec-alerts': 'تنبيهات الأمان', lockdown: 'الإغلاق الطارئ', settings: 'الإعدادات', audit: 'سجل التدقيق',
  actlog: 'سجل النشاط', 'audit-export': 'تصدير التدقيق', 'it-perms': 'صلاحيات IT', 'partner-grants': 'صلاحيات الشريك',
  parties: 'الأطراف (عملاء/موردين/ملاك)', party360: 'صفحة الطرف الكاملة', 'place-profiles': 'ملفات الأماكن',
  places: 'الأماكن ومستنداتها', offers: 'الطلبات والعروض', operations: 'الرحلات (النقلات)', 'op-stages': 'مراحل الرحلة',
  custody: 'العهد', shortages: 'العجز', incidents: 'النزاعات والحوادث', match: 'مطابقة السيارة للطلب',
  ledger: 'الحسابات والحركات', statement: 'كشف حساب', statements: 'القوائم المالية', journal: 'دفتر اليومية',
  aging: 'أعمار الديون', 'money-trace': 'تتبّع الفلوس', payments: 'دفعات البوليصة', paychannels: 'قنوات الدفع',
  pay: 'الدفع (EasyKash)', payproof: 'إثبات الدفع', 'fin-permits': 'الصلاحيات المالية', installments: 'التقسيط',
  tax: 'الضرايب', tax_payments: 'سداد الضرايب', rent: 'فواتير الإيجار', rent_bills: 'فواتير الإيجار',
  pricing: 'التسعير', 'price-log': 'سجل أسعار السوق', 'price-analysis': 'تحليل الأسعار والأرباح', quotes: 'عروض أسعار الموردين',
  'sales-quotes': 'عروض أسعار العملاء', 'client-contracts': 'عقود العملاء', workorders: 'أوامر الشغل',
  cargo: 'أنواع البضاعة والمقطورات', catalog: 'الكتالوج', recommend: 'ترشيح الشاحنات', rating: 'تقييم الأطراف',
  reviews: 'المراجعات', report: 'البلاغات', 'public-reports': 'البلاغات العامة', notifications: 'الإشعارات', notify: 'الإشعارات',
  alerts: 'التنبيهات', tasks: 'المهام', activities: 'الأنشطة والتذكيرات', devplan: 'خطة التطوير', devdocs: 'مستندات التطوير',
  'devdocs-staff': 'مسؤولو مستندات التطوير', decisions: 'القرارات', 'sys-decisions': 'سجل قرارات النظام',
  'dept-decisions': 'قرارات الأقسام', approvals: 'الموافقات', signups: 'طلبات التسجيل', signup: 'التسجيل',
  'supplier_change_requests': 'طلبات تغيير المالك', requests: 'سجل الطلبات', 'doc-requests': 'طلبات فتح مستند',
  'doc-view': 'عارض المستندات المحمي', 'document-access-log': 'سجل فتح المستندات', attachments: 'المرفقات',
  archive: 'الأرشيف', comments: 'التعليقات', 'contact-log': 'سجل التواصل', contacts: 'جهات الاتصال',
  'backup': 'النسخ الاحتياطي', 'backup-x': 'نسخة مشفرة', 'backup-key': 'مفتاح النسخ', 'backup-status': 'حالة النسخ',
  'backup-script': 'سكربت النسخ', 'backup-export': 'تصدير النسخة', 'sheet-export': 'تصدير جوجل شيت',
  'sheet-key': 'مفتاح الشيت', 'source-report': 'تقرير مصادر الطلبات', 'leads-import': 'استيراد العملاء المحتملين',
  'accounts-import': 'مسح القاعدة القديمة', leads: 'العملاء المحتملون', 'site-stats': 'إحصاءات الموقع',
  'site-event': 'أحداث الموقع', 'public': 'الموقع العام', stats: 'الإحصاءات', track: 'التتبع', tracking: 'التتبع',
  social: 'صفحات التواصل', share: 'رابط المتابعة', growth: 'النمو والمحتوى', tour: 'الجولات', guide: 'الدليل التفاعلي',
  'intl-prices': 'أسعار النقل الدولي', 'intl-request': 'حجز دولي', 'quote-request': 'طلب عرض سعر', agent: 'الوكلاء',
  agents: 'الوكلاء', 'external-trips': 'رحلات خارجية', hr: 'شؤون الموظفين', it: 'لوحة IT والبلاغات',
  legal: 'الشروط والخصوصية', 'public-api': 'مفاتيح API', apikeys: 'مفاتيح API', v1: 'الـAPI الخارجي v1',
  bol: 'البوالص الإلكترونية', 'bol-verify': 'التحقق من بوليصة', pay_bol: 'دفع بوليصة', portal: 'بوابة الأطراف',
  'portal-accounts': 'حسابات البوابة', driver: 'تطبيق السائق', 'driver-accounts': 'حسابات السائقين',
  'email': 'الإيميل', 'automation-mail': 'بريد الأتمتة', automation: 'الأتمتة', aihq: 'المقر التفاعلي',
  assist: 'المساعد الداخلي', insurance: 'التأمين', 'insurance-approval': 'اعتماد التأمين', demo: 'بيانات العرض',
  'demo-data': 'بيانات العرض', 'demo-pref': 'تفضيلات العرض', geo: 'البحث الجغرافي', version: 'الإصدار',
  links: 'الروابط', logout_all: 'خروج كل الأجهزة', unsub: 'إلغاء الاشتراك', opslog: 'سجل التغييرات',
  taskcheck: 'فحص المهام', 'warehouse': 'المخزن', 'reviews-in': 'المراجعات',
};

function routes() {
  const skip = /^(patch_|fix-|seed-|test-|backfill|demo-build|decrypt|sc-m1|salesquotes-seed|docacl-migrate|backup-daily)/;
  const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js') && !/\.bak/.test(f) && !skip.test(f));
  const out = [];
  for (const fn of files) {
    const src = read(path.join(ROOT, fn));
    if (!src) continue;
    const lines = src.split('\n');
    const mods = [];
    for (const l of lines) {
      const re = /p\[0\]\s*!?==?\s*'([a-z0-9\-_]+)'/g;
      let m;
      while ((m = re.exec(l))) if (!mods.includes(m[1])) mods.push(m[1]);
    }
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      const pairs = [];
      const re2 = /p\[(\d)\]\s*===\s*'([^']*)'/g;
      let m;
      while ((m = re2.exec(l))) pairs.push([+m[1], m[2]]);
      if (!pairs.length) continue;
      const idx = new Map(pairs);
      let segs;
      if (idx.has(0)) { segs = [idx.get(0)]; }
      else if (mods.length === 1) { segs = [mods[0]]; }
      else continue;                                   //       else continue;                                   // ملف فيه أكثر من موديول ولا p[0] في الشرط: ليس مسارًا واضحًا
      let k = 1;
      while (idx.has(k)) { segs.push(idx.get(k)); k++; }
      const methods = (l.match(/method\s*===\s*'(GET|POST|PUT|PATCH|DELETE)'/g) || []).map((x) => x.split("'")[1]);
      const neg = (l.match(/method\s*!==\s*'(GET|POST|PUT|PATCH|DELETE)'/g) || []).map((x) => x.split("'")[1]);
      const perm = [];
      if (/\['admin',\s*'executive'\]/.test(l) || /'admin',\s*'executive'/.test(l)) perm.push('مدير/تنفيذي');
      if (/u\.role\s*===\s*'admin'/.test(l)) perm.push('مدير النظام');
      if (/isOwner\(/.test(l)) perm.push('المالك');
      if (/forbid\(/.test(l)) perm.push('ممنوع لغير المصرح');
      if (/u\.role\s*===\s*'(ops_mgr|acc_mgr|fleet_mgr|sales_mgr)'/.test(l)) perm.push('مدير قسم');
      const cm = l.match(/\/\/\s*(.{4,150})/);
      out.push({
        module: segs[0],
        path: '/api/' + segs.join('/'),
        methods: methods.length ? methods : (neg.length ? 'أي طريقة ما عدا ' + neg.join(',') : 'أي طريقة'),
        perm: perm.join(' + '),
        note: cm ? cm[1].trim() : '',
        where: fn + ':' + (i + 1),
      });
    }
  }
  // شيل التكرار (نفس المسار ونفس السطر)
  const seen = new Set();
  return out.filter((r) => { const k = r.path + '@' + r.where; if (seen.has(k)) return false; seen.add(k); return true; });
}

function apiDoc() {
  const rs = routes();
  const byMod = new Map();
  for (const r of rs) {
    if (!byMod.has(r.module)) byMod.set(r.module, []);
    byMod.get(r.module).push(r);
  }
  const mods = [...byMod.keys()].sort((a, b) => (MODULE_TITLES[a] || a).localeCompare(MODULE_TITLES[b] || b, 'ar'));
  const o = [];
  o.push('# مرجع الـAPI — نظام ديزل');
  o.push('');
  o.push('> الملف ده **آلي** جزئياً: قسم «فهرس المسارات» بيتولّد من كود الموديولات بـ`node docs/build.js`.');
  o.push('> الأقسام المكتوبة بالإيد فوقه (المصادقة، البوابة، السواق، الدفع، الـAPI الخارجي) هي المرجع الشرحي.');
  o.push('');
  o.push('## الأساسيات');
  o.push('');
  o.push('| البند | التفصيل |');
  o.push('|---|---|');
  o.push('| الأصل (base) | `https://dashboard.diziel.app/api/` على برود، و`https://test.diziel.app/api/` على تيست. |');
  o.push('| التوزيع | كل المسارات بتدخل `api()` في `server.js`، بتتقسم على `p[0]` (اسم الموديول) وبعدها `p[1]`, `p[2]`… وكل موديول عنده `route(ctx)` بيرجع `true` لو handled. |');
  o.push('| المصادقة (داخلي) | كوكي جلسة `sid` (HttpOnly + SameSite) + كوكي جهاز `did`، والجلسة في جدول `sessions`. مفيش توكن في الهيدر. |');
  o.push('| المصادقة (خارجي) | `/api/v1/*` بمفتاح `Authorization: Bearer dz_…` فقط (مهشّم SHA-256 في `api_keys`، صلاحيات scopes، حد استخدام، IP، انتهاء). |');
  o.push('| الصلاحيات | كل مسار بيتحقق من الدور (`admin` / `executive` / مدير قسم / موظف) أو من مصفوفة الصلاحيات (`perms.js`) أو من ملكية السجل نفسه (الطرف/السواق من الجلسة مش من الطلب). |');
  o.push('| شكل الرد | JSON. النجاح `200 {ok:true,…}`، الخطأ `{error:"نص عربي"}` بكود 400/401/403/404/409/429. |');
  o.push('| الحماية | حد محاولات الدخول، CSP صارم، `X-Frame-Options: DENY`، تدقيق كل عملية كتابة في `audit`. |');
  o.push('');
  o.push('## المسارات المكتوبة بالإيد');
  o.push('');
  o.push('### البوابة (تطبيق العميل/المورد) — `/api/portal/*`');
  o.push('');
  o.push('الطرف بيتاخد من الجلسة دايماً (`role = portal`)، ومفيش أي مسار بياخد `party_id` من الطلب. الردود بتتفلتر على ملكية الطرف.');
  o.push('');
  o.push('| المسار | الطريقة | الوظيفة |');
  o.push('|---|---|---|');
  for (const [p, m, d] of [
    ['/api/portal/home', 'GET', 'ملخص الصفحة الرئيسية: الرحلات، الحساب، الصلاحيات، العدّادات'],
    ['/api/portal/shipment/:code', 'GET', 'تفاصيل رحلة للعميل (مراحل، مستندات، موقع)'],
    ['/api/portal/requests', 'GET/POST', 'طلبات النقل: عرض + إنشاء طلب'],
    ['/api/portal/quotes', 'GET/POST', 'عروض الأسعار الواردة على الطلبات والرد عليها'],
    ['/api/portal/contracts', 'GET/POST', 'عقود العملاء (طلب تسعير عقد / متابعة)'],
    ['/api/portal/account', 'GET', 'كشف الحساب والفواتير والمستحقات'],
    ['/api/portal/pay', 'GET/POST', 'المستحقات للدفع + بدء دفع EasyKash (خلف flag)'],
    ['/api/portal/trucks | /drivers', 'GET/POST', 'شاحنات وسواقين المورد/المالك'],
    ['/api/portal/bols | /bol/:no', 'GET', 'البوالص الإلكترونية للطرف'],
    ['/api/portal/notif-prefs', 'GET/POST', 'تفضيلات الإشعارات'],
    ['/api/portal/sessions', 'GET/DELETE', 'أجهزة الطرف الجالسة وحذف جلسة'],
  ]) o.push('| `' + p + '` | ' + m + ' | ' + d + ' |');
  o.push('');
  o.push('### تطبيق السائق — `/api/driver/*`');
  o.push('');
  o.push('`role = driver`. السواق بيتاخد من الجلسة، والمسارات بتقفل أي رحلة مش بتاعته.');
  o.push('');
  o.push('| المسار | الطريقة | الوظيفة |');
  o.push('|---|---|---|');
  for (const [p, m, d] of [
    ['/api/driver/home', 'GET', 'الرحلة الحالية، المراحل، مستنداته، إشعارات'],
    ['/api/driver/points', 'POST', 'رفع نقاط الموقع (دفعة) للمشاركة الحية'],
    ['/api/driver/status', 'POST', 'تحديث مرحلة الرحلة (وصلت للتحميل / حمّلت / تحركت / وصلت / فرّغت)'],
    ['/api/driver/docs', 'GET/POST', 'رفع مستنداته (رخصة، بطاقة)'],
  ]) o.push('| `' + p + '` | ' + m + ' | ' + d + ' |');
  o.push('');
  o.push('### الدفع');
  o.push('');
  o.push('| المسار | الطريقة | الوظيفة |');
  o.push('|---|---|---|');
  for (const [p, m, d] of [
    ['/api/pay/easykash/callback', 'POST', 'كولباك EasyKash: توقيع HMAC-SHA512 على الحقول السبعة، ربط الدفعة بالبوليصة من `customerReference`، ومفيش كتابة لو التوقيع غلط'],
    ['/api/pay/… (paylink)', 'GET/POST', 'إنشاء لينك دفع لبوليصة، القايمة، الاستعلام عن الحالة'],
    ['/api/bol/issue | /api/bol/list', 'POST/GET', 'إصدار بوليصة لرحلة وقايمة البوالص'],
    ['/api/payments/*', 'GET/POST', 'دفعات البوليصة وقنوات الدفع (موديول مستقل)'],
  ]) o.push('| `' + p + '` | ' + m + ' | ' + d + ' |');
  o.push('');
  o.push('### الـAPI الخارجي v1 — `/api/v1/*`');
  o.push('');
  o.push('مصادقة مفتاح بس (مفيش جلسات)، وكل استعلام متصفّي على شركة/جانب المفتاح. مفتاح المورد بيتعمل «بانتظار الموافقة» لحد اعتماد المالك.');
  o.push('');
  o.push('## فهرس المسارات المستخرج من الكود');
  o.push('');
  o.push('الجدول ده بيتولّد آلياً من شروط `p[0]/p[1]/p[2]` في ملفات الموديولات. العمود الأخير بيقول الملف والسطر عشان أي حد يرجع للكود مباشرة.');
  o.push('');
  o.push('**' + rs.length + ' مسار** في **' + mods.length + ' موديول**.');
  o.push('');
  for (const mod of mods) {
    const list = byMod.get(mod);
    o.push('### ' + (MODULE_TITLES[mod] || mod) + ' — `/api/' + mod + '` (' + list.length + ')');
    o.push('');
    o.push('| المسار | الطريقة | الصلاحية | ملاحظة من الكود | الملف:السطر |');
    o.push('|---|---|---|---|---|');
    for (const r of list) o.push('| `' + cell(r.path) + '` | ' + cell(r.methods) + ' | ' + cell(r.perm || '—') + ' | ' + cell(r.note || '—') + ' | `' + r.where + '` |');
    o.push('');
  }
  return o.join('\n');
}

// ---------- 3) الجداول: من قاعدة البيانات ----------
function tables() {
  let db;
  const tmp = path.join(os.tmpdir(), 'dzdocs-' + process.pid + '.db');
  try {
    const src = path.join(DATA_DIR, 'app.db');
    if (!fs.existsSync(src)) throw new Error('مفيش قاعدة بيانات على المسار: ' + src);
    fs.copyFileSync(src, tmp);
    const { DatabaseSync } = require('node:sqlite');
    db = new DatabaseSync(tmp, { readOnly: true });
  } catch (e) {
    console.log('!' + e.message);
  }
  const o = [];
  o.push('# الجداول — نظام ديزل');
  o.push('');
  o.push('> الملف ده **آلي**: بيتولّد من قاعدة البيانات الحية (`' + path.join(DATA_DIR, 'app.db').replace(/^\/home\/[^/]+/, '~') + '`) بـ`node docs/build.js`.');
  o.push('');
  if (!db) { o.push('_تعذّر قراءة قاعدة البيانات._'); return o.join('\n'); }
  const names = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all().map((r) => r.name);
  o.push('> ملاحظة: العلاقات في النظام **منطقية** (في الكود و`meta.js`) مش مفاتيح خارجية معلنة في SQLite، عشان كده عمود المفاتيح فاضي في أغلب الجداول. خريطة العلاقات الأساسية في [المعمارية](ARCHITECTURE.md).');
  o.push('');
  o.push('| # | الجدول | الصفوف | الأعمدة | مفاتيح خارجية معلنة |');
  o.push('|---|---|---|---|---|');
  let i = 0;
  for (const n of names) {
    let cnt = 0, cols = [], fks = [];
    try { cnt = db.prepare('SELECT count(*) AS c FROM "' + n + '"').get().c; } catch {}
    try { cols = db.prepare('PRAGMA table_info("' + n + '")').all().map((r) => r.name); } catch {}
    try { fks = db.prepare('PRAGMA foreign_key_list("' + n + '")').all().map((r) => r.from + '→' + r.table + '.' + r.to); } catch {}
    o.push('| ' + (++i) + ' | `' + n + '` | ' + cnt + ' | ' + cols.length + (cols.length ? ': ' + cell(cols.slice(0, 8).join(', ')) + (cols.length > 8 ? ' …' : '') : '') + ' | ' + cell(fks.join(' · ') || '—') + ' |');
  }
  o.push('');
  o.push('**' + names.length + ' جدول.** الجداول المشتقة (دفتر اليومية، ميزان المراجعة، المركز المالي) مش مخزّنة — بتتحسب من الحركة نفسها.');
  try { db.close(); fs.unlinkSync(tmp); } catch {}
  return o.join('\n');
}

writeOut('CHANGELOG.md', changelog());
writeOut('API.md', apiDoc());
writeOut('TABLES.md', tables());
