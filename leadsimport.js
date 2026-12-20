'use strict';
// استيراد العملاء المحتملين من قاعدة النظام القديم (للأدمن من شاشة #/leads-import). القديمة بتتفتح قراءة فقط، والجديدة إضافة بس.
const fs = require('node:fs'), path = require('node:path'); const { DatabaseSync } = require('node:sqlite'); const D = require('./db'), M = require('./meta');
function oldPath() {   // المسار ثابت من السيرفر: متغير بيئة، أو ملف old-leads-source.txt في مجلد البيانات، أو ../ops-data/app.db
  const f = path.join(D.DATA_DIR, 'old-leads-source.txt'); let p = process.env.DIZIEL_OLD_DB || ''; if (!p) { try { p = fs.readFileSync(f, 'utf8').trim(); } catch {} } if (!p) p = path.resolve(D.DATA_DIR, '..', 'ops-data', 'app.db');
  return path.resolve(p);
}
const STAGES = M.FIXED.lead_stages, SOURCES = ['ترشيح من عميل','اتصال وارد','معرض / فعالية','وسائل التواصل','زيارة ميدانية','بروكر','الموقع','حملة إيميل','أخرى'], TAGS = ['نقل دولي','عاجل','عميل كبير','لينكدإن'];
const digits = (s) => String(s || '').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\D/g, '').replace(/^(0020|20)/, '0').slice(-10);
const nname = (s) => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
const pick = (r, ...ks) => { for (const k of ks) if (r[k] != null && String(r[k]).trim() !== '') return r[k]; return null; };
function plan() {
  const OLD = oldPath(); const out = { old_path: OLD, found: fs.existsSync(OLD) }; if (!out.found) return { ...out, error: 'ملف القاعدة القديمة غير موجود على هذا المسار. وعلى وكيل الاستضافة وضع المسار الصحيح في old-leads-source.txt أو نسخ القاعدة القديمة (نسخة) إلى المسار.' };
  if (OLD === path.resolve(D.DATA_DIR, 'app.db')) return { ...out, error: 'المسار هو قاعدة النظام الحالي: متوقف.' };
  // نشتغل على نسخة مؤقتة من الملف (ومعاه -wal لو موجود): الأصلي ما بيتلمسش، وقواعد WAL بتتفتح صح حتى لو المجلد قراءة فقط (كانت بتفشل بـ "attempt to write a readonly database")
  const os = require('node:os'); const tmp = path.join(os.tmpdir(), 'dz-oldleads-' + process.pid + '-' + Date.now() + '.db'); const cleanup = () => { for (const x of ['', '-wal', '-shm', '-journal']) { try { fs.unlinkSync(tmp + x); } catch {} } };
  let old; try { fs.copyFileSync(OLD, tmp); for (const x of ['-wal']) { if (fs.existsSync(OLD + x)) fs.copyFileSync(OLD + x, tmp + x); } old = new DatabaseSync(tmp); } catch (e) { cleanup(); return { ...out, error: 'تعذر فتح القديمة للقراءة: ' + String(e.message).slice(0, 100) }; }
  try {
    if (!old.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='leads'").get()) return { ...out, error: 'لا جدول leads في القاعدة القديمة' };
    const cols = old.prepare('PRAGMA table_info(leads)').all().map(c => c.name), newCols = D.db.prepare('PRAGMA table_info(leads)').all().map(c => c.name), unmapped = cols.filter(c => !newCols.includes(c) && c !== 'id');
    const have = D.db.prepare('SELECT name,phone FROM leads').all(), ph = new Set(have.map(r => digits(r.phone)).filter(Boolean)), nm = new Set(have.map(r => nname(r.name)).filter(Boolean));
    const rows = old.prepare('SELECT * FROM leads').all(), add = [], dup = [], empty = [];
    for (const r of rows) {
      const name = pick(r, 'name', 'company', 'title', 'contact'), phone = pick(r, 'phone', 'mobile', 'tel'), p10 = digits(phone);
      if (!name && !phone) { empty.push(r.code || r.id); continue; }
      if ((p10 && ph.has(p10)) || (!p10 && nm.has(nname(name)))) { dup.push(r.code || r.id); continue; }
      const stage = STAGES.includes(r.stage) ? r.stage : 'جديدة', src = SOURCES.includes(r.source) ? r.source : 'أخرى', extra = [];
      if (r.stage && !STAGES.includes(r.stage)) extra.push('المرحلة الأصلية: ' + r.stage); if (r.source && !SOURCES.includes(r.source)) extra.push('المصدر الأصلي: ' + r.source);
      for (const c of unmapped) if (r[c] != null && String(r[c]).trim() !== '') extra.push(c + ': ' + String(r[c]).slice(0, 200));
      const o = { name: String(name || phone).slice(0, 200), contact: pick(r, 'contact'), phone: phone ? String(phone) : null, email: pick(r, 'email'), stage, source: src, tag: TAGS.includes(r.tag) ? r.tag : null, expected_trucks: pick(r, 'expected_trucks'), expected_value: pick(r, 'expected_value'), address: pick(r, 'address'), reason: pick(r, 'reason'),
        notes: ['مستورد من النظام القديم' + (r.code ? ' (كود ' + r.code + ')' : ''), pick(r, 'notes'), ...extra].filter(Boolean).join('\n') };
      add.push({ old_code: r.code || r.id, name: o.name, phone: o.phone, stage, o }); if (p10) ph.add(p10); else nm.add(nname(name));
    }
    return { ...out, old_leads: rows.length, will_add: add.length, duplicates: dup.length, empty: empty.length, unmapped_columns: unmapped, sample: add.slice(0, 15).map(x => ({ old_code: x.old_code, name: x.name, phone: x.phone, stage: x.stage })), _add: add };
  } catch (e) { return { ...out, error: 'فشل قراءة القاعدة القديمة: ' + String(e.message).slice(0, 140) }; } finally { try { old.close(); } catch {} cleanup(); }
}
function apply(user) {   // نسخة قبل التنفيذ ثم إضافة في معاملة واحدة
  const p = plan(); if (p.error) return p; D.backup(true);
  const added = []; D.tx(() => { for (const x of p._add) added.push(D.insert('leads', x.o, 'استيراد من النظام القديم')); }); D.bump(); D.audit(user, 'leads_import', 'leads', '', { added: added.length, from: path.basename(p.old_path) });
  delete p._add; return { ...p, applied: true, added: added.length };
}
const preview = () => { const p = plan(); delete p._add; return p; };
module.exports = { preview, apply, oldPath };
