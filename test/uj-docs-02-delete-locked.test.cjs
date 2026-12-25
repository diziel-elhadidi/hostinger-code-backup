'use strict';
// test/uj-docs-02-delete-locked.test.cjs — UJ-DOCS-02 (٢٥ ديسمبر ٢٠٢٦).
// الحذف العام مقفول بقرار المالك 110220055، لكن المستندات كان ليها راوت حذف خاص بيسمح للأدمن
// يمسح أي مستند من أي قسم (documents.js:1126 canDeleteDoc + deleted_at). المطلوب: الحذف يترفض
// برسالة واضحة، والبديل أرشفة بحالة (archived_at) من غير deleted_at ومن غير مسح ملفات.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(require('node:os').homedir(), '.dz-uj-docs02');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
const stub = (rel, exports) => { try { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports }; } catch (e) {} };
stub('../envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('../procsafe', { alert: () => {}, note: () => {}, warn: () => {} });

const D = require('../db');
const DOCS = require('../documents');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('  ✓ ' + l); } else { fail++; console.log('  ✗ ' + l + (x ? ' — ' + x : '')); } };

function mk(p, { method = 'GET', qs = '', body = null, user = null } = {}) {
  const req = { headers: {}, socket: {}, connection: {} };
  const url = new URL('http://x/api/' + p.join('/') + (qs ? '?' + qs : ''));
  let out = null;
  const send = (res, code, payload) => { out = { code, body: payload }; return true; };
  const ctx = { req, res: {}, url, p, method, u: user, send, readBody: async () => body || {},
    bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m), { status: 403 }),
    nf: () => Object.assign(new Error('غير موجود'), { status: 404 }), ip: '10.2.2.2' };
  return { ctx, get: () => out };
}

const admin = { id: 1, username: 'adm-docs02', role: 'admin', name: 'أدمن' };
const nowIso = new Date().toISOString();
function seedDoc(name) {
  const r = D.db.prepare('INSERT INTO documents(code,name,mime,ext,kind,size,stored,section,visible_roles,uploaded_by,uploaded_at,tags) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('D2-' + Math.random().toString(36).slice(2, 8), name, 'application/pdf', '.pdf', 'pdf', 100, 'stored-' + name, 'other', '', 'adm-docs02', nowIso, '');
  return Number(r.lastInsertRowid);
}

(async () => {
  const id = seedDoc('مستند-حذف');
  const del = mk(['documents', String(id)], { method: 'DELETE', user: admin });
  let err = null;
  try { await DOCS.route(del.ctx); } catch (e) { err = e; }
  ok(!!err && err.status === 403, 'حذف مستند كأدمن بيترفض بـ403', err ? 'status=' + err.status : 'عدّى من غير رفض');
  ok(!!err && /110220055/.test(String(err.message || '')) && /أرشفة|ارشفة/.test(String(err.message || '')), 'رسالة الرفض بتقول القرار وبتوجّه للأرشفة', err && String(err.message).slice(0, 80));
  const after = D.db.prepare('SELECT deleted_at FROM documents WHERE id=?').get(id);
  ok(after && after.deleted_at == null, 'الصف مامتكتبش عليه deleted_at', after && after.deleted_at);
  let hasCol = false;
  try { hasCol = !!D.db.prepare("PRAGMA table_info(documents)").all().find((c) => c.name === 'archived_at'); } catch (e) {}
  ok(hasCol, 'عمود الأرشفة موجود (archived_at) — الحذف بقى حالة مش مسح', 'العمود مش موجود');

  const ar = mk(['documents', String(id), 'archive'], { method: 'POST', user: admin });
  try { await DOCS.route(ar.ctx); } catch (e) { /* على الأب الراوت مش موجود — الشيكات تحت هي اللي بتحكم */ }
  let a2 = null; try { a2 = D.db.prepare('SELECT deleted_at, archived_at FROM documents WHERE id=?').get(id); } catch (e) {}
  ok(a2 && !!a2.archived_at && a2.deleted_at == null, 'الأرشفة بتشتغل: archived_at اتكتب و deleted_at فاضل فاضي', JSON.stringify(a2));
  const list = mk(['documents'], { method: 'GET', user: admin });
  try { await DOCS.route(list.ctx); } catch (e) {}
  const rows = (list.get() && list.get().body && (list.get().body.rows || list.get().body.docs)) || [];
  ok(rows.every((r) => r.id !== id), 'المؤرشف مش ظاهر في القائمة الافتراضية', 'ظاهر');
  const list2 = mk(['documents'], { method: 'GET', qs: 'archived=1', user: admin });
  try { await DOCS.route(list2.ctx); } catch (e) {}
  const rows2 = (list2.get() && list2.get().body && (list2.get().body.rows || list2.get().body.docs)) || [];
  ok(rows2.some((r) => r.id === id), 'المؤرشف بيظهر بـ?archived=1', 'مش ظاهر');

  const un = mk(['documents', String(id), 'archive'], { method: 'DELETE', user: admin });
  try { await DOCS.route(un.ctx); } catch (e) {}
  let a3 = null; try { a3 = D.db.prepare('SELECT archived_at FROM documents WHERE id=?').get(id); } catch (e) {}
  ok(a3 && a3.archived_at == null, 'الرجوع من الأرشيف بيشيل archived_at', JSON.stringify(a3));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
