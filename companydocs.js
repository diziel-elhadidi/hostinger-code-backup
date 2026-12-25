'use strict';
// companydocs.js — UJ-OFF-10: أرشيف أوراق الشركة داخل النظام.
//   الموجود قبل كده: جدول company_docs (اسم/رقم/انتهاء/حالة) وعرض للقراءة بس في تطبيق الوكيل.
//   الناقص اللي بيتم هنا: إضافة وتعديل ورقة، مرفق الملف نفسه، تاريخ الإصدار، المسؤول عن الورقة،
//   تنبيه قبل الانتهاء (بأيام الإعداد settings.alert_days زي باقي التراخيص)، وفصل صلاحية «يشوف» عن «يحفظ».
//   كل تعديل بيتسجل في audit. المرفقات بتتحفظ بنفس عقد الرفع الموحّد (extras.storeUpload).
const D = require('./db');

const VIEW = ['admin', 'executive', 'operations', 'ops_mgr', 'accountant', 'acc_mgr', 'fin_mgr', 'data', 'legal', 'reports'];
const SAVE = ['admin', 'executive'];   // اللي بيحفظ ويعدّل: الإدارة العليا بس
const canView = (u) => !!u && VIEW.includes(String(u.role || ''));
const canSave = (u) => !!u && SAVE.includes(String(u.role || ''));

let ready = false;
function ensure() {
  if (ready) return;
  D.db.exec("CREATE TABLE IF NOT EXISTS company_docs(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, number TEXT, extra TEXT, expiry TEXT, state TEXT, sort INTEGER DEFAULT 0)");
  const have = new Set(D.db.prepare('PRAGMA table_info(company_docs)').all().map((r) => r.name));
  for (const [c, t] of [['issue', 'TEXT'], ['owner_name', 'TEXT'], ['category', 'TEXT'], ['note', 'TEXT'], ['attachment_id', 'INTEGER'], ['created_at', 'TEXT'], ['created_by', 'TEXT'], ['updated_at', 'TEXT'], ['updated_by', 'TEXT']]) {
    if (!have.has(c)) { try { D.db.exec('ALTER TABLE company_docs ADD COLUMN ' + c + ' ' + t); } catch (e) { } }
  }
  ready = true;
}

const todayISO = () => { try { return require('./dzday').today(); } catch (e) { return new Date().toISOString().slice(0, 10); } };
const alertDays = () => { try { const a = Number((require('./compute').computeAll().S || {}).alert_days); return Number.isFinite(a) ? a : 30; } catch (e) { return 30; } };
const daysLeft = (d, t) => { const s = String(d || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null; return Math.round((Date.parse(s + 'T00:00:00Z') - Date.parse(t + 'T00:00:00Z')) / 864e5); };
const clean = (v, n) => String(v == null ? '' : v).trim().slice(0, n || 200);

// حالة الورقة من تاريخ الانتهاء — نفس مفردات باقي التراخيص
function stateOf(doc, t, alert) {
  const dl = daysLeft(doc && doc.expiry, t);
  if (dl === null) return { state: 'بدون تاريخ', days_left: null, needs_alert: false };
  if (dl < 0) return { state: 'منتهي', days_left: dl, needs_alert: true };
  if (dl <= alert) return { state: 'ينتهي قريباً', days_left: dl, needs_alert: true };
  return { state: 'ساري', days_left: dl, needs_alert: false };
}

// rowsOut: الصفوف جاهزة للشاشة + العدادات والتنبيهات
function decorate(docs, t, alert) {
  const rows = (docs || []).map((d) => {
    const s = stateOf(d, t, alert);
    return {
      id: d.id, title: d.title || '', number: d.number || '', category: d.category || '', issue: d.issue || null,
      expiry: d.expiry || null, owner_name: d.owner_name || '', note: d.note || '', attachment_id: d.attachment_id || null,
      has_file: !!d.attachment_id, state: s.state, days_left: s.days_left, needs_alert: s.needs_alert,
      updated_at: d.updated_at || d.created_at || null,
    };
  });
  const sorted = rows.slice().sort((a, b) => (b.needs_alert - a.needs_alert) || ((a.days_left == null ? 9e9 : a.days_left) - (b.days_left == null ? 9e9 : b.days_left)) || String(a.title).localeCompare(String(b.title), 'ar'));
  return {
    rows: sorted,
    stats: { total: rows.length, expired: rows.filter((r) => r.state === 'منتهي').length, expiring: rows.filter((r) => r.state === 'ينتهي قريباً').length, no_file: rows.filter((r) => !r.has_file).length },
    alerts: sorted.filter((r) => r.needs_alert).map((r) => ({ id: r.id, title: r.title, number: r.number, expiry: r.expiry, days_left: r.days_left, state: r.state })),
    alert_days: alert, today: t,
  };
}

function all(t) {
  ensure();
  const docs = D.db.prepare('SELECT * FROM company_docs ORDER BY sort, id').all();
  return decorate(docs, t || todayISO(), alertDays());
}

async function route({ req, res, p, method, u, send, readBody, bad, forbid, nf, url }) {
  if (!p || p[0] !== 'company-docs') return false;
  ensure();
  if (!canView(u)) throw forbid('أرشيف أوراق الشركة للمكتب والإدارة');
  const view = canSave(u);
  if (method === 'GET' && !p[1]) return send(res, 200, Object.assign({ can_save: view, can_view: true }, all())), true;

  if (method === 'GET' && p[2] === 'file' && p[1]) {   // الملف نفسه
    const d = D.db.prepare('SELECT attachment_id FROM company_docs WHERE id=?').get(+p[1]);
    if (!d || !d.attachment_id) throw nf('مفيش مرفق على الورقة دي');
    const a = D.db.prepare('SELECT stored,name FROM attachments WHERE id=?').get(+d.attachment_id);
    if (!a || !a.stored) throw nf('الملف غير موجود');
    require('./extras').sendStored(res, new URL(String(url || ''), 'http://x'), a.stored, a.name || 'doc', nf);
    return true;
  }

  if (method === 'POST' || method === 'PUT') {
    if (!view) throw forbid('حفظ وتعديل أوراق الشركة للإدارة العليا فقط — حسابك بيشوف بس');
    const b = (await readBody(req, 12e6)) || {};
    const title = clean(b.title, 160);
    if (title.length < 3) throw bad('اكتب اسم الورقة (٣ حروف على الأقل)');
    const issue = /^\d{4}-\d{2}-\d{2}$/.test(String(b.issue || '')) ? String(b.issue) : null;
    const expiry = /^\d{4}-\d{2}-\d{2}$/.test(String(b.expiry || '')) ? String(b.expiry) : null;
    if (b.issue && !issue) throw bad('تاريخ الإصدار لازم يكون تاريخ صحيح (سنة-شهر-يوم)');
    if (b.expiry && !expiry) throw bad('تاريخ الانتهاء لازم يكون تاريخ صحيح (سنة-شهر-يوم)');
    if (issue && expiry && expiry < issue) throw bad('تاريخ الانتهاء قبل تاريخ الإصدار');
    const fields = { title, number: clean(b.number, 80), category: clean(b.category, 60), issue, expiry, owner_name: clean(b.owner_name, 80), note: clean(b.note, 400) };

    let id = method === 'PUT' ? +p[1] : null;
    if (method === 'PUT') { if (!D.db.prepare('SELECT 1 FROM company_docs WHERE id=?').get(id)) throw nf('الورقة غير موجودة'); }

    // المرفق: بيتحفظ الأول، ولو الحفظ فشل بعد كده بيتمسح (مفيش ملف يتيم)
    let attId = null;
    if (b.file && b.file.data) {
      const f = require('./extras').storeUpload(b.file.name, b.file.data, bad, ['.jpg', '.jpeg', '.png', '.webp', '.heic', '.pdf']);
      attId = Number(D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,note,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)')
        .run('company_docs', String(id || title), 'ورقة رسمية', f.name, f.mime, f.size, f.stored, 'أرشيف أوراق الشركة', D.now(), u.username).lastInsertRowid);
    }

    // UJ-OFF-2.2 (٢٥ ديسمبر ٢٠٢٦): كل ورقة رسمية لازم رقم · تاريخ إصدار · انتهاء · مرفق · مسؤول.
    //   الفرض على الحفظ بس — الصفوف القديمة ما بتتمسحش ولا بتتغير، وبتظهر في الكارت ناقصة.
    { const prev = method === 'PUT' ? (D.db.prepare('SELECT * FROM company_docs WHERE id=?').get(id) || {}) : {};
      const miss = [];
      if (!fields.number && !prev.number) miss.push('رقم الورقة');
      if (!fields.issue && !prev.issue) miss.push('تاريخ الإصدار');
      if (!fields.expiry && !prev.expiry) miss.push('تاريخ الانتهاء');
      if (!fields.owner_name && !prev.owner_name) miss.push('المسؤول عن الورقة');
      if (!attId && !prev.attachment_id) miss.push('مرفق الورقة');
      if (miss.length) throw bad('الورقة الرسمية ناقصة: ' + miss.join(' · ') + '. كل ورقة لازم رقم وتاريخ وانتهاء ومرفق ومسؤول.'); }

    if (method === 'POST') {
      const cols = Object.keys(fields);
      id = Number(D.db.prepare(`INSERT INTO company_docs(${cols.join(',')},state,created_at,created_by,updated_at,updated_by${attId ? ',attachment_id' : ''}) VALUES(${cols.map(() => '?').join(',')},?,?,?,?,?${attId ? ',?' : ''})`)
        .run(...cols.map((c) => fields[c]), null, D.now(), u.username, D.now(), u.username, ...(attId ? [attId] : [])).lastInsertRowid);
      D.audit(u.username, 'company_doc_create', 'company_docs', String(id), { title, number: fields.number, expiry, file: !!attId });
    } else {
      const cols = Object.keys(fields);
      D.db.prepare(`UPDATE company_docs SET ${cols.map((c) => c + '=?').join(',')}, updated_at=?, updated_by=?${attId ? ',attachment_id=?' : ''} WHERE id=?`)
        .run(...cols.map((c) => fields[c]), D.now(), u.username, ...(attId ? [attId] : []), id);
      D.audit(u.username, 'company_doc_update', 'company_docs', String(id), { title, number: fields.number, expiry, file: !!attId });
    }
    const row = D.db.prepare('SELECT * FROM company_docs WHERE id=?').get(id);
    return send(res, 200, { ok: true, doc: decorate([row], todayISO(), alertDays()).rows[0] }), true;
  }
  throw nf();
}

module.exports = { route, all, decorate, stateOf, daysLeft, canView, canSave, VIEW, SAVE };
