'use strict';
// البلاغ العام: /report بدون تسجيل دخول → صندوق مراجعة → نزاع في «النزاعات والحوادث»
const D = require('./db'); const EX = require('./extras');
const HITS = new Map();
function limited(ip, perHour) { const now = Math.floor(Date.now() / 3600000); const h = HITS.get(ip); if (!h || h[0] !== now) { HITS.set(ip, [now, 1]); if (HITS.size > 5000) HITS.clear(); return false; } h[1]++; return h[1] > perHour; }
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const STAFF = ['admin', 'executive', 'operations', 'sales'];
function ensure() { D.db.exec("CREATE TABLE IF NOT EXISTS public_reports (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, date TEXT, name TEXT, phone TEXT, type TEXT, operation TEXT, place TEXT, details TEXT, status TEXT, note TEXT, incident_code TEXT, ip TEXT, ua TEXT, created_at TEXT, reviewed_by TEXT, reviewed_at TEXT)"); }
function nextCode() { ensure(); const r = D.db.prepare("SELECT code FROM public_reports WHERE code LIKE 'RP-%' ORDER BY id DESC LIMIT 1").get(); const n = r ? (parseInt(String(r.code).slice(3), 10) || 0) : 0; return 'RP-' + String(n + 1).padStart(4, '0'); }
function create(o) {   // بلاغ جوهري من داخل النظام (لا من الفورم العام) — يرجع الكود
  ensure();
  const code = nextCode(); const now = D.now();
  D.db.prepare('INSERT INTO public_reports(code,date,name,phone,type,operation,place,details,status,ip,ua,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(code, String(now).slice(0, 10), clean(o.name).slice(0, 80) || 'غير معروف', clean(o.phone).slice(0, 20) || '-', clean(o.type).slice(0, 60) || 'بلاغ', clean(o.operation).slice(0, 40) || null, clean(o.place).slice(0, 200) || null, String(o.details || '').trim().slice(0, 3000), 'جديد', o.ip ? String(o.ip).slice(0, 60) : null, String(o.ua || '').slice(0, 300), now);
  D.bump();
  return code;
}

function types() { const ls = D.getSettings().lists || {}; const t = ls.incident_types || []; return Array.isArray(t) ? t : []; }

async function route({ req, res, p, method, send, readBody, bad, forbid, ip, u }) {
  if (p[0] === 'public' && p[1] === 'report-meta' && method === 'GET') return send(res, 200, { ok: true, types: types() }), true;

  if (p[0] === 'public' && p[1] === 'report' && method === 'POST') {
    if (req.headers['x-requested-with'] !== 'app') throw bad('طلب غير صالح');
    const b = await readBody(req, 60e6);
    if (b.website) return send(res, 200, { ok: true, code: 'RP-0000' }), true;   // خانة مخفية: لو اتملت يبقى روبوت
    if (limited(ip, 8)) throw bad('محاولات كتير من نفس الجهاز. استنى ساعة أو ابعتلنا على الإيميل');
    const name = clean(b.name).slice(0, 80);
    const phone = clean(b.phone).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^\d+]/g, '').slice(0, 20);
    const type = clean(b.type).slice(0, 60);
    const details = String(b.details || '').trim().slice(0, 3000);
    if (name.length < 2) throw bad('اكتب اسمك');
    if (phone.replace(/\D/g, '').length < 8) throw bad('اكتب رقم موبايل صحيح');
    if (!type) throw bad('اختار نوع البلاغ');
    if (details.length < 10) throw bad('اكتب تفاصيل البلاغ');
    const files = Array.isArray(b.files) ? b.files.slice(0, 5) : [];
    const st = []; for (const f of files) st.push(EX.storeUpload(f && f.name, f && f.data, bad, ['.jpg', '.jpeg', '.png', '.webp']));
    const code = nextCode(); const now = D.now();
    D.tx(() => {
      D.db.prepare('INSERT INTO public_reports(code,date,name,phone,type,operation,place,details,status,ip,ua,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
        .run(code, String(now).slice(0, 10), name, phone, type, clean(b.operation).slice(0, 40) || null, clean(b.place).slice(0, 200) || null, details, 'جديد', ip || null, String(req.headers['user-agent'] || '').slice(0, 200), now);
      for (const f of st) D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)').run('public_reports', code, 'صورة', f.name, f.mime, f.size, f.stored, 'بلاغ عام', now, 'بلاغ عام');
      D.bump();
    });
    try { const N = require('./notify'); const to = N.staff(['admin', 'operations']); if (to.length) N.safe(() => N.notify(to, { title: '🚩 بلاغ عام جديد', body: `${type} · ${name} · ${phone}`, url: '/staff/reports', tag: 'pubrep-' + code , type: 'incident'})); } catch (e) {}
    return send(res, 200, { ok: true, code }), true;
  }

  if (p[0] === 'public-reports' && !p[1] && method === 'GET') {
    if (!u || !STAFF.includes(u.role)) throw forbid('للموظفين فقط');
    ensure();
    const reports = D.db.prepare('SELECT * FROM public_reports ORDER BY id DESC LIMIT 200').all();
    const files = D.db.prepare("SELECT id,ref_code,name,mime,size FROM attachments WHERE entity='public_reports' ORDER BY id").all();
    return send(res, 200, { ok: true, reports, files, types: types() }), true;
  }

  if (p[0] === 'public-reports' && p[1] === 'file' && method === 'GET') {
    if (!u || !STAFF.includes(u.role)) throw forbid('للموظفين فقط');
    const a = D.db.prepare("SELECT * FROM attachments WHERE id=? AND entity='public_reports'").get(+p[2]);
    if (!a) throw bad('المرفق غير موجود');
    return EX.sendStored(res, { searchParams: new URLSearchParams('') }, a.stored, a.name || 'file', bad), true;
  }

  if (p[0] === 'public-reports' && p[1] === 'decide' && method === 'POST') {
    if (!u || !STAFF.includes(u.role)) throw forbid('للموظفين فقط');
    const b = await readBody(req);
    const r = D.db.prepare('SELECT * FROM public_reports WHERE code=?').get(String(b.code || ''));
    if (!r) throw bad('البلاغ غير موجود');
    if (r.status !== 'جديد') throw bad('تمت مراجعة البلاغ بالفعل');
    const note = String(b.note || '').trim().slice(0, 600) || null;
    if (b.action === 'reject') {
      D.db.prepare('UPDATE public_reports SET status=?,note=?,reviewed_by=?,reviewed_at=? WHERE code=?').run('مرفوض', note, u.username, D.now(), r.code);
      D.bump(); return send(res, 200, { ok: true, status: 'مرفوض' }), true;
    }
    if (b.action !== 'approve') throw bad('إجراء غير معروف');
    let ic = null;
    D.tx(() => {
      ic = D.insert('incidents', { date: String(D.now()).slice(0, 10), type: r.type, title: 'بلاغ عام ' + r.code, details: (r.details || '') + '\n\nمقدّم البلاغ: ' + (r.name || '') + ' — ' + (r.phone || '') + (r.place ? '\nالمكان: ' + r.place : '') + (r.operation ? '\nالنقلة: ' + r.operation : '') }, u.username);
      D.db.prepare('UPDATE public_reports SET status=?,note=?,incident_code=?,reviewed_by=?,reviewed_at=? WHERE code=?').run('معتمد', note, ic, u.username, D.now(), r.code);
    });
    return send(res, 200, { ok: true, status: 'معتمد', incident: ic }), true;
  }
  if (p[0] === 'sos' && p[1] === 'open' && method === 'GET') {   // الاستغاثات المفتوحة — بانر لوحة العمليات (لا يلزم أن يفتح أحد شاشة)
    if (!u || !STAFF.includes(u.role)) throw forbid('للموظفين فقط');
    ensure();
    const reports = D.db.prepare("SELECT code,date,name,phone,type,operation,place,details,created_at FROM public_reports WHERE status='جديد' AND type LIKE 'SOS%' ORDER BY id DESC LIMIT 20").all();
    return send(res, 200, { ok: true, reports }), true;
  }
  return false;
}
module.exports = { route, create };
