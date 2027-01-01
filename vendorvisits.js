'use strict';
// UJ-VENDOR-01 — الزيارة الميدانية لمزود الخدمة (١ يناير ٢٠٢٧)
// الفكرة: مزود الخدمة (supplier_class='خدمة') كيان تجاري بيتعامل معاه من بعيد، فالزيارة الميدانية
//   هي إثبات إن المكان/النشاط حقيقي. بنسجّل الزيارة (مين · إمتى · النتيجة · ملاحظة · إحداثيات اختيارية)
//   على الطرف نفسه، وبوابة الاعتماد بتقدر تطلب زيارة ميدانية واحدة على الأقل (settings.vendor_visit_required).
//   البوابة مقفولة افتراضيًا زي باقي بوابات المستندات — تشغيلها قرار إداري من الإعدادات.
const D = require('./db');

let _ready = false;
function ready() {
  if (_ready) return;
  D.db.exec(`CREATE TABLE IF NOT EXISTS vendor_visits(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    party TEXT NOT NULL,
    at TEXT NOT NULL,
    by TEXT,
    result TEXT,
    note TEXT,
    lat TEXT, lng TEXT, photo TEXT,
    is_test TEXT
  )`);
  try { D.db.exec('CREATE INDEX IF NOT EXISTS ix_vendor_visits_party ON vendor_visits(party, at)'); } catch (e) { }
  _ready = true;
}
const RESULTS = ['تمت — مطابق', 'تمت — ملاحظات', 'مرفوضة', 'لم تتم'];
const norm = (v) => String(v == null ? '' : v).trim();
const partyCode = (c) => norm(c).toUpperCase();

function record(code, body, user) {
  ready();
  const p = partyCode(code); if (!p) { const e = new Error('كود الطرف مطلوب'); e.status = 400; throw e; }
  const row = D.getRow('parties', p); if (!row) { const e = new Error('الطرف غير موجود'); e.status = 404; throw e; }
  const b = body || {};
  const result = norm(b.result) || RESULTS[0];
  if (!RESULTS.includes(result)) { const e = new Error('نتيجة الزيارة لازم تكون: ' + RESULTS.join(' · ')); e.status = 400; throw e; }
  const note = norm(b.note).slice(0, 500) || null;
  const at = norm(b.at) || D.now();
  const who = norm((user && (user.name || user.username)) || b.by) || null;
  const lat = norm(b.lat).slice(0, 20) || null, lng = norm(b.lng).slice(0, 20) || null;
  // صورة الموقع (قرار main ١ يناير): بتتخزن في مخزن الملفات نفسه (extras.storeUpload) والتوكن هو اللي بنحفظه
  let photo = norm(b.photo).slice(0, 200) || null;
  if (b.photo_data) { try { const EX = require('./extras'); const bad = (m) => { const e = new Error(m); e.status = 400; return e; }; const f = EX.storeUpload(String(b.photo_name || 'visit.jpg'), b.photo_data, bad, ['.jpg', '.jpeg', '.png', '.webp']); photo = f.stored; } catch (e) { if (e && e.status === 400) throw e; } }
  const id = Number(D.db.prepare('INSERT INTO vendor_visits(party,at,by,result,note,lat,lng,photo) VALUES(?,?,?,?,?,?,?,?)').run(p, at, who, result, note, lat, lng, photo).lastInsertRowid);
  try { D.audit((user && user.username) || 'system', 'vendor_visit', 'parties', p, { result, visit_id: id }); } catch (e) { }
  return { ok: true, id, party: p, at, by: who, result, note };
}
function list(code) {
  ready();
  const p = partyCode(code); if (!p) return [];
  return D.db.prepare('SELECT id,party,at,by,result,note,lat,lng,photo FROM vendor_visits WHERE UPPER(party)=? ORDER BY at DESC, id DESC').all(p);
}
function hasVisit(code) {
  ready();
  const p = partyCode(code); if (!p) return false;
  try { return !!D.db.prepare('SELECT 1 AS x FROM vendor_visits WHERE UPPER(party)=? LIMIT 1').get(p); } catch (e) { return false; }
}
function required() { try { return require('./flags').flagOn((D.getSettings() || {}).vendor_visit_required); } catch (e) { return false; } }

module.exports = { record, list, hasVisit, required, RESULTS, ready };
