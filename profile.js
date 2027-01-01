'use strict';
// ملف المستخدم في أعلى الشاشة: الاسم الحقيقي، الصورة، الرقم الوظيفي داخل القسم وداخل النظام (طلب المالك 50675095)
const fs = require('node:fs'), path = require('node:path'), D = require('./db');
const DIR = path.join(D.DATA_DIR, 'avatars'); const MAX = 300 * 1024;
const kind = (b) => b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? ['jpg', 'image/jpeg'] : b.length > 12 && b.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) ? ['png', 'image/png'] : b.length > 12 && b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP' ? ['webp', 'image/webp'] : null;
const file = (id, ext) => path.join(DIR, 'u' + (+id) + '.' + ext);
function find(id) { for (const e of ['jpg', 'png', 'webp']) { const f = file(id, e); if (fs.existsSync(f)) return f; } return null; }
function read(id) { const f = find(id); if (!f) return null; const ext = f.split('.').pop(); return { buf: fs.readFileSync(f), mime: { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[ext] }; }
function remove(id) { for (const e of ['jpg', 'png', 'webp']) try { require('./actionlog').purgeFileSafe(file(id, e), 'حذف صورة بروفايل', { by: 'system', role: 'system' }); } catch {} }
function save(id, body) {   // الجسم (JSON متحلل): { data: base64 } أو { data: 'data:image/..;base64,...' }
  const b = body; if (!b || typeof b !== 'object') return { ok: false, error: 'طلب غير صالح' }; const m = String(b && b.data || '').replace(/^data:[^,]*,/, ''); if (!m || !/^[A-Za-z0-9+/=\s]+$/.test(m)) return { ok: false, error: 'الصورة غير صالحة' };
  const buf = Buffer.from(m, 'base64'); if (buf.length > MAX) return { ok: false, error: 'الصورة أكبر من 300 كيلوبايت. اختار صورة أصغر (النظام بيصغّرها تلقائيًا من المتصفح).' }; const k = kind(buf); if (!k) return { ok: false, error: 'نوع الملف غير مسموح: JPEG أو PNG أو WebP فقط' };
  fs.mkdirSync(DIR, { recursive: true }); remove(id); fs.writeFileSync(file(id, k[0]), buf, { mode: 0o600 }); return { ok: true, bytes: buf.length, v: Date.now() };
}
function of(u) {
  const f = find(u.id); let v = null; if (f) try { v = Math.round(fs.statSync(f).mtimeMs); } catch {}
  const out = { username: u.username, photo_v: v, employee: u.employee || null, emp_name: null, emp_role: null, dept_no: null, dept_total: null, sys_no: null, sys_total: null };
  if (u.employee) try {
    const all = D.db.prepare('SELECT code,name,role FROM employees ORDER BY code').all(), me = all.find(x => x.code === u.employee);
    if (me) { out.emp_name = me.name; out.emp_role = me.role; const same = all.filter(x => x.role === me.role); out.dept_no = same.findIndex(x => x.code === me.code) + 1; out.dept_total = same.length; out.sys_no = all.findIndex(x => x.code === me.code) + 1; out.sys_total = all.length; }
  } catch {}
  return out;
}
module.exports = { of, read, save, remove, DIR };
