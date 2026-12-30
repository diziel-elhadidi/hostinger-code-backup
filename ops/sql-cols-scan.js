'use strict';
// ops/sql-cols-scan.js — 2026-12-23 (أمر main بعد عيب driver/incident: «عمود client من operations مش موجود»).
//
// المشكلة: عيب زي ده بيوقّع مسار كامل على برود ومحدش واخد باله، لأن الأعمدة بتتقرا بالاسم من نص SQL
// ومفيش أي تحقق إنها موجودة. الطريقة الصح مش تدوير في اللوجات — دي مقارنة الأعمدة اللي الكود بيستخدمها
// بالـschema الفعلي.
//
// الطريقة: كل نص SQL ثابت في الكود بيتحضّر على قاعدة حقيقية (prepare). اللي بيرمي "no such column"
// أو "no such table" هو الفرق بين الكود والمخطط. النصوص المبنية بالجمع (${...} أو ' + x + ') بتتخطى —
// مش قابلة للحكم. والجداول/الأعمدة اللي الكود نفسه بينشئها (CREATE TABLE / ALTER TABLE ADD COLUMN)
// بتتعدّ «موجودة» لأنها بتتعمل عند أول استخدام أو وقت الإقلاع.
//
// التشغيل: node ops/sql-cols-scan.js <repo-root> [<db-file>]
const fs = require('node:fs'), path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const ROOT = process.argv[2] || '.';
const DBF = process.argv[3] || '/home/u203575446/domains/dashboard.diziel.app/ops-data/app.db';
const db = new DatabaseSync(DBF, { readOnly: true });
const SKIP = /(^|\/)(node_modules|\.git|test|public|docs|hbuilds|backups|data|ops-data|private-backups-diziel|p54h|old-leads-snapshot)(\/|$)/;
function walk(d, out) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (SKIP.test(p)) continue; if (e.isDirectory()) walk(p, out); else if (/\.(js|cjs|mjs)$/.test(e.name)) out.push(p); } return out; }
const files = walk(ROOT, []);
// جداول/أعمدة الكود بينشئها بنفسه عند أول استخدام (ensure) أو وقت الإقلاع (ALTER) — مش عيب.
const created = new Set(), addedCols = new Set(), dynCols = new Set();
for (const f of files) { let t=''; try { t = fs.readFileSync(f,'utf8'); } catch(e){ continue; }
  for (const m of t.matchAll(/CREATE\s+(?:TEMP(?:ORARY)?\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?(\w+)/gi)) created.add(m[1].toLowerCase());
  for (const m of t.matchAll(/CREATE\s+VIEW\s+(?:IF\s+NOT\s+EXISTS\s+)?["'`]?(\w+)/gi)) created.add(m[1].toLowerCase());
  for (const m of t.matchAll(/ALTER\s+TABLE\s+["'`]?(\w+)["'`]?\s+ADD\s+COLUMN\s+["'`]?(\w+)/gi)) addedCols.add(m[2].toLowerCase());
  // جدول بيتضاف له أعمدة باسم متغيّر (ADD COLUMN ' + c) — مش ممكن نعرف الأسماء ثابتًا، فنتخطى أعمدة الجدول ده.
  for (const m of t.matchAll(/ALTER\s+TABLE\s+["'`]?(\w+)["'`]?\s+ADD\s+COLUMN\s+["'`]\s*\+/gi)) dynCols.add(m[1].toLowerCase());
}
const problems = new Map();   // key -> {err, where[]}
let tried = 0, ok = 0, syntax = 0;
for (const f of files) {
  let text = ''; try { text = fs.readFileSync(f, 'utf8'); } catch (e) { continue; }
  const lines = text.split('\n');
  const lit = /(['"`])((?:\\.|(?!\1)[^\\])*?)\1/g; let m;
  while ((m = lit.exec(text))) {
    const s = m[2];
    if (s.length < 15 || s.length > 4000) continue;
    if (!/\b(SELECT|INSERT|UPDATE|DELETE)\b/i.test(s) || !/\b(FROM|INTO|SET|VALUES)\b/i.test(s)) continue;
    if (/\$\{/.test(s) || /['"]\s*\+\s*\w/.test(s)) continue;   // نص متبنّي ديناميكيًا (${x} أو ' + x) — مش قابل للحكم
    tried++;
    let err = null;
    try { db.prepare(s); ok++; } catch (e) { err = String(e && e.message || e); }
    if (!err) continue;
    if (!/no such column|no such table|has no column named/i.test(err)) { syntax++; continue; }
    const mt = err.match(/no such table: (\w+)/i); if (mt && created.has(mt[1].toLowerCase())) continue;
    const mc = err.match(/no such column: (\w+)/i); if (mc && addedCols.has(mc[1].toLowerCase())) continue;
    if (mc) { const tbl = (s.match(/\bFROM\s+"?(\w+)"?/i) || [])[1]; if (tbl && dynCols.has(tbl.toLowerCase())) continue; }
    const mh = err.match(/has no column named (\w+)/i); if (mh && addedCols.has(mh[1].toLowerCase())) continue;
    const line = text.slice(0, m.index).split('\n').length;
    const key = err.replace(/\s+/g, ' ').slice(0, 120);
    if (!problems.has(key)) problems.set(key, { err: key, where: [] });
    const rec = problems.get(key); if (rec.where.length < 6) rec.where.push(path.relative(ROOT, f) + ':' + line);
  }
}
// ٢٣ ديسمبر 2026 (أمر main): بوابة تكامل — سطور دفتر يدوي بلا أب بتختفي من كل تقرير
// (gl.entries بيلف على gl_entries الأول) — الماسح بيمنع النشر لو فيه واحد.
try {
  const _o = db.prepare("SELECT COUNT(*) n FROM gl_lines l LEFT JOIN gl_entries e ON e.id=l.entry_id WHERE e.id IS NULL").get();
  const _hdr = db.prepare("SELECT COUNT(*) n FROM gl_entries").get();
  const _orph = (_o && _o.n) || 0, _ent = (_hdr && _hdr.n) || 0;
  // الشرط (أمر main ٢٣ ديسمبر): المنع بس لو الدفتر شغال (فيه gl_entries) — ساعتها اليتيم = فقد محاسبي حقيقي.
  // لو gl_entries=0 (الدفتر عمره ما اتستخدم) ⇒ تحذير مش منع: مفيش حساب متأثر، وبوابة توقف كل نشر بتوقف نفسها.
  if (_orph > 0 && _ent > 0) problems.set('gl_orphan_lines=' + _orph, { err: 'gl_orphan_lines=' + _orph + ' بناءً على ' + _ent + ' رأس قيد — سطور بلا gl_entries (بتختفي من gl.entries)', where: ['db:' + path.basename(DBF)] });
  else if (_orph > 0) console.log('WARN gl_orphan_lines=' + _orph + ' وgl_entries=0 — الدفتر فاضي فمفيش حساب متأثر (تحذير مش منع)');
} catch (e) { /* الجدول مش موجود = مفيش يتامى */ }
console.log('SELF_CREATED_TABLES=' + created.size + ' ALTER_ADDED_COLS=' + addedCols.size);
console.log('FILES=' + files.length + ' TRIED=' + tried + ' OK=' + ok + ' SYNTAX_SKIPPED=' + syntax + ' PROBLEMS=' + problems.size);
for (const [k, v] of problems) console.log('- ' + v.err + '  @ ' + v.where.join(' , '));
if (problems.size) process.exit(1);   // بوابة: مفيش نشر واحد مشكلة مفتوحة
