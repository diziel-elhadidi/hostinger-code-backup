'use strict';
// ============================================================================
// sitecontent.js — بند UJ-SEO-7 «محتوى الصفحات»
//   المشكلة: محتوى الموقع (رئيسية · عرض سعر · تتبع · بلاغ · خصوصية) مكتوب في الكود،
//   مفيش إدارة محتوى، ومفيش نسخة نصية مقروءة للزائر اللي بيدوّر.
//   الحل: طبقة محتوى فوق الكود — نص افتراضي لكل صفحة + تعديلات محفوظة بنسخة (version)
//   ومين عدّل وامتى، ونسخة نصية عامة (/text) الزائر أو محرك البحث يقراها.
//   التعديل على الأدمن/التسويق بس، والقراءة عامة (زي الصفحة نفسها).
//
//   GET  /api/site-content                      كل الصفحات (عناوين + نسخة)
//   GET  /api/site-content/:page                صفحة واحدة (نص فعّال بعد التعديلات)
//   GET  /api/site-content/:page/text           نص عادي مقروء (text/plain)
//   PUT  /api/site-content/:page {fields}       تعديل (أدمن/تسويق) — بيرفع النسخة
// ============================================================================
let _x = null;
function setDb(x) { _x = x; return module.exports; }
function DB() {
  if (_x) return _x;
  const d = require('./db');
  _x = { db: d.db, now: d.now, audit: d.audit };
  try { ensure(); } catch (e) { console.error('sitecontent.ensure', e && e.message); }
  return _x;
}
function ensure() {
  const x = DB();
  x.db.exec(`CREATE TABLE IF NOT EXISTS site_content (
    id INTEGER PRIMARY KEY AUTOINCREMENT, page TEXT NOT NULL, field TEXT NOT NULL, value TEXT,
    version INTEGER NOT NULL DEFAULT 1, updated_by TEXT, updated_at TEXT, UNIQUE(page, field))`);
}
const PAGES = {
  home: { title: 'ديزل — نقل بري وبضائع في مصر', fields: ['title', 'lead', 'services', 'cta'] },
  quote: { title: 'اطلب عرض سعر نقل', fields: ['title', 'lead', 'steps', 'cta'] },
  track: { title: 'تتبع شحنتك', fields: ['title', 'lead', 'howto'] },
  report: { title: 'بلّغ عن مشكلة', fields: ['title', 'lead', 'howto'] },
  privacy: { title: 'سياسة الخصوصية', fields: ['title', 'data', 'rights', 'contact'] }
};
const DEFAULTS = {
  home: {
    title: 'ديزل — نقل بري وبضائع في مصر',
    lead: 'نقل بضائع بين المحافظات بشاحنات وملاك موثّقين، مع تتبع للرحلة ومستندات سليمة.',
    services: 'نقل عام · نقل ثقيل · تخليص بالتنسيق · تتبع مباشر · مستندات وبوالص.',
    cta: 'اطلب عرض سعر أو تابع شحنتك من الموقع.'
  },
  quote: {
    title: 'اطلب عرض سعر نقل',
    lead: 'اكتب مسار الرحلة والحمولة، وهنرجّعلك عرض سعر واضح بالتفاصيل.',
    steps: '١) بيانات الرحلة ٢) الحمولة ٣) بياناتك ٤) العرض',
    cta: 'ابدأ الطلب'
  },
  track: {
    title: 'تتبع شحنتك',
    lead: 'اكتب رقم التتبع اللي وصلك في رسالة التأكيد.',
    howto: 'رقم التتبع شكله YYMM-0001 وبيلاقي في رسالة تأكيد الطلب.'
  },
  report: {
    title: 'بلّغ عن مشكلة',
    lead: 'أي مشكلة في الشحنة أو المستندات بلّغنا بيها وهنتابعها.',
    howto: 'اختار نوع المشكلة، اكتب التفاصيل، وحط صور لو متاحة.'
  },
  privacy: {
    title: 'سياسة الخصوصية',
    lead: 'بنحفظ بياناتك لتنفيذ الطلبات والتواصل معاك بس.',
    data: 'البيانات: الاسم · الموبايل · بيانات الرحلة · المستندات المطلوبة قانونًا.',
    rights: 'لك حق الاطلاع على بياناتك وطلب تصحيحها أو حذفها.',
    contact: 'للتواصل بخصوص الخصوصية: من صفحة التواصل.'
  }
};
const nowIso = (x) => (x.now && x.now()) || new Date().toISOString();

function _page(page) {
  const k = String(page || '').trim();
  if (!PAGES[k]) { const e = new Error('صفحة غير معروفة: ' + (page || '')); e.status = 404; throw e; }
  return k;
}

// النص الفعّال = الافتراضي + التعديلات المحفوظة، ونسخة الصفحة = أعلى نسخة تعديل
function get(page) {
  const x = DB(); ensure();
  const k = _page(page);
  const rows = x.db.prepare('SELECT field,value,version,updated_by,updated_at FROM site_content WHERE page=?').all(k);
  const out = Object.assign({}, DEFAULTS[k]);
  let version = 0, updated_by = null, updated_at = null;
  for (const r of rows) {
    if (r.value != null && String(r.value).trim() !== '') out[r.field] = r.value;
    if (Number(r.version) > version) { version = Number(r.version); updated_by = r.updated_by; updated_at = r.updated_at; }
  }
  return { page: k, title: out.title, fields: out, version, updated_by, updated_at, editable: PAGES[k].fields };
}

function set(page, fields, user) {
  const x = DB(); ensure();
  const k = _page(page);
  if (!fields || typeof fields !== 'object') { const e = new Error('الحقول مطلوبة'); e.status = 400; throw e; }
  const allowed = PAGES[k].fields;
  const bad = Object.keys(fields).filter(f => !allowed.includes(f));
  if (bad.length) { const e = new Error('حقول مش معروفة للصفحة ' + k + ': ' + bad.join(', ') + ' — المتاح: ' + allowed.join(', ')); e.status = 400; throw e; }
  const cur = x.db.prepare('SELECT MAX(version) v FROM site_content WHERE page=?').get(k).v || 0;
  const nextV = Number(cur) + 1;
  const at = nowIso(x);
  const who = String((user && (user.username || user.name)) || 'system');
  x.db.exec('BEGIN');
  try {
    for (const [f, v] of Object.entries(fields)) {
      x.db.prepare('INSERT INTO site_content(page,field,value,version,updated_by,updated_at) VALUES(?,?,?,?,?,?) ON CONFLICT(page,field) DO UPDATE SET value=excluded.value, version=excluded.version, updated_by=excluded.updated_by, updated_at=excluded.updated_at')
        .run(k, f, String(v == null ? '' : v), nextV, who, at);
    }
    x.db.exec('COMMIT');
  } catch (e) { try { x.db.exec('ROLLBACK'); } catch (x2) { } throw e; }
  try { x.audit(who, 'site_content_update', 'site_content', k, { version: nextV, fields: Object.keys(fields) }); } catch (e) { }
  return get(k);
}

// نسخة نصية مقروءة للزائر/محرك البحث (مفيش HTML ولا سكربتات)
function text(page) {
  const p = get(page);
  const order = PAGES[p.page].fields;
  const lines = [p.fields.title || p.title, ''];
  for (const f of order) { if (f === 'title') continue; const v = p.fields[f]; if (v) lines.push(String(v), ''); }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

async function route(ctx) {
  const { req, res, p, method, u, send, readBody, forbid, nf } = ctx;
  if (!p || p[0] !== 'site-content') return false;
  if (method === 'GET' && !p[1]) return send(res, 200, { pages: Object.keys(PAGES).map(k => ({ page: k, title: get(k).title, version: get(k).version })) }), true;
  if (method === 'GET' && p[1] && p[2] === 'text') {
    const body = text(p[1]);
    try { res.setHeader('content-type', 'text/plain; charset=utf-8'); } catch (e) { }
    res.writeHead(200); res.end(body); return true;
  }
  if (method === 'GET' && p[1]) return send(res, 200, get(p[1])), true;
  if (method === 'PUT' && p[1]) {
    const role = String((u && u.role) || '');
    if (!['admin', 'executive', 'marketing', 'seo'].includes(role)) throw forbid('تعديل محتوى الموقع للإدارة والتسويق بس');
    const b = await readBody(req);
    return send(res, 200, set(p[1], b && b.fields, u)), true;
  }
  throw nf('المسار غير موجود');
}

module.exports = { route, setDb, ensure, get, set, text, PAGES, DEFAULTS };
