'use strict';
// =====================================================================================
// roadmap.js — 2026-12-17 (قرار محمد/main): بورد خارطة الطريق 425 بند
//   * أعمدة جديدة على dev_plan: source · order_no · evidence · evidence_state · prev_ref · group_name
//   * استيراد من ملف CSV بالمطابقة على **العنوان** (رقم البند مش مفتاح — قرار main 2026-12-17)
//   * قاعدة: مفيش إقفال من غير دليل مكتوب
//   * انتقالات مسجّلة في dev_plan_hist + audit، وممنوعة للبنود اللي بره المرحلة الأولى
// =====================================================================================
const D = require('../db');
const fs = require('node:fs');

const COLS = { source: 'TEXT', order_no: 'INTEGER', evidence: 'TEXT', evidence_state: 'TEXT', prev_ref: 'TEXT', group_name: 'TEXT' };
function ensure() {
  const have = new Set(D.db.prepare('PRAGMA table_info(dev_plan)').all().map((c) => c.name));
  for (const [c, t] of Object.entries(COLS)) if (!have.has(c)) D.db.exec('ALTER TABLE dev_plan ADD COLUMN ' + c + ' ' + t);
  D.db.exec("CREATE TABLE IF NOT EXISTS roadmap_imports (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, by TEXT, file TEXT, rows INTEGER, matched INTEGER, updated INTEGER, phase_changed INTEGER, added INTEGER, note TEXT)");
}

const norm = (s) => String(s == null ? '' : s).replace(/[٠-٩]/g, (x) => '٠١٢٣٤٥٦٧٨٩'.indexOf(x)).replace(/[\s\u200f\u200e.,،:;«»"'\-–—]/g, '').trim();

function parseCsv(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
  const parse = (line) => { const out = []; let cur = '', q = false;
    for (let i = 0; i < line.length; i++) { const c = line[i];
      if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
      else if (c === '"') q = true; else if (c === ',') { out.push(cur); cur = ''; } else cur += c; }
    out.push(cur); return out; };
  const head = parse(lines[0]);
  const idx = (n) => head.findIndex((h) => h.trim().startsWith(n));
  const I = { num: idx('رقم البند'), code: idx('الكود'), title: idx('عنوان البند'), phase: idx('المرحلة'), order: idx('الترتيب'), prev: idx('البند اللي قبله'), ev: idx('الدليل'), evState: idx('حالة الدليل'), owner: idx('المسؤول'), group: idx('المجموعة'), rec: idx('حالة السجل') };
  return lines.slice(1).map((l) => { const c = parse(l); return {
    num: String(c[I.num] || '').trim(), code: String(c[I.code] || '').trim(), title: String(c[I.title] || '').trim(),
    phase: Number(c[I.phase]) || 0, order: Number(c[I.order]) || null, prev: String(c[I.prev] || '').trim(),
    evidence: String(c[I.ev] || '').trim(), evidence_state: String(c[I.evState] || '').trim(),
    owner: String(c[I.owner] || '').trim(), group: String(c[I.group] || '').trim(), rec: String(c[I.rec] || '').trim() }; });
}

// المطابقة على العنوان؛ اللي مش موجود بيتضاف كمصدر «سجل الخطة» برضه (بيتقال في الملخص)
function importRows(rows, by, opts) {
  ensure();
  const dry = !(opts && opts.apply);
  const table = D.db.prepare('SELECT id, title, phase, status, source FROM dev_plan').all();
  const byTitle = new Map(table.map((r) => [norm(r.title), r]));
  const st = { rows: rows.length, matched: 0, phase_changed: 0, updated: 0, added: 0, missing: [], changes: [] };
  const run = () => {
    for (const c of rows) {
      const r = byTitle.get(norm(c.title));
      if (!r) {
        st.added++;
        if (!dry) {
          const i = D.db.prepare('INSERT INTO dev_plan(title,status,pct,pct_set,owner,owner_kind,note,ref,phase,source,order_no,evidence,evidence_state,prev_ref,group_name,updated_by,updated_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
            .run(c.title, c.rec || 'جديد', 0, 0, c.owner || 'المدير التنفيذي', 'موظف', null, c.code || null, c.phase, 'سجل الخطة', c.order, c.evidence || null, c.evidence_state || null, c.prev || null, c.group || null, by, D.now(), D.now());
          D.db.prepare('INSERT INTO dev_plan_hist(item_id,at,by,action,field,before,after) VALUES(?,?,?,?,?,?,?)').run(Number(i.lastInsertRowid), D.now(), by, 'استيراد', 'بند جديد', '', c.title.slice(0, 120));
        }
        continue;
      }
      st.matched++;
      const ch = [];
      if (Number(r.phase) !== Number(c.phase)) { st.phase_changed++; ch.push(['المرحلة', String(r.phase), String(c.phase)]); st.changes.push({ id: r.id, from: r.phase, to: c.phase, title: c.title.slice(0, 60) }); }
      if (dry) { st.updated += ch.length ? 1 : 0; continue; }
      D.db.prepare('UPDATE dev_plan SET phase=?, order_no=?, evidence=?, evidence_state=?, prev_ref=?, group_name=?, source=COALESCE(NULLIF(source,\'\'),\'سجل الخطة\'), ref=COALESCE(NULLIF(ref,\'\'),?), updated_at=? WHERE id=?')
        .run(c.phase, c.order, c.evidence || null, c.evidence_state || null, c.prev || null, c.group || null, c.code || null, D.now(), r.id);
      for (const [f, a, z] of ch) D.db.prepare('INSERT INTO dev_plan_hist(item_id,at,by,action,field,before,after) VALUES(?,?,?,?,?,?,?)').run(r.id, D.now(), by, 'استيراد', f, a, z);
      if (ch.length) st.updated++;
    }
    if (!dry) D.db.prepare('INSERT INTO roadmap_imports(at,by,file,rows,matched,updated,phase_changed,added,note) VALUES(?,?,?,?,?,?,?,?,?)')
      .run(D.now(), by, (opts && opts.file) || null, st.rows, st.matched, st.updated, st.phase_changed, st.added, (opts && opts.note) || null);
  };
  if (dry) run(); else D.tx(run);
  try { D.audit(by, 'roadmap_import', 'dev_plan', '', { dry, rows: st.rows, matched: st.matched, phase_changed: st.phase_changed, added: st.added, file: (opts && opts.file) || null }); } catch (e) {}
  return st;
}

// بنود جديدة من الشغل/الفحص (مصدر «بند جديد»)
function addNewItem(b, by, bad) {
  ensure();
  const title = String(b.title || '').trim().slice(0, 220);
  if (!title) throw bad('اكتب عنوان البند');
  const phase = Number.isInteger(+b.phase) ? +b.phase : 1;
  if (D.db.prepare('SELECT 1 FROM dev_plan WHERE lower(trim(title))=lower(trim(?))').get(title)) throw bad('البند ده موجود بالفعل بنفس العنوان');
  const i = D.db.prepare('INSERT INTO dev_plan(title,status,pct,pct_set,owner,owner_kind,note,phase,source,order_no,evidence,evidence_state,group_name,updated_by,updated_at,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run(title, 'جديد', 0, 0, b.owner || 'المدير التنفيذي', 'موظف', String(b.note || '').slice(0, 400) || null, phase, 'بند جديد', b.order_no || null, b.evidence || null, b.evidence_state || 'مش منفذ', b.group_name || null, by, D.now(), D.now());
  try { D.audit(by, 'roadmap_add_item', 'dev_plan', String(i.lastInsertRowid), { title, phase }); } catch (e) {}
  return { id: Number(i.lastInsertRowid), title, phase };
}

// الانتقال بين المراحل — بقاعدة الدليل + المرحلة الأولى فقط
const STAGES = ['مخطط', 'تحت التنفيذ', 'منفذ', 'مقفول'];
function moveStage(id, to, b, by, bad, forbid) {
  ensure();
  const r = D.db.prepare('SELECT * FROM dev_plan WHERE id=?').get(+id);
  if (!r) throw bad('البند غير موجود');
  const target = String(to || '').trim();
  if (!STAGES.includes(target)) throw bad('يجب أن تكون المرحلة واحدة من: ' + STAGES.join(' / '));
  if (Number(r.phase) !== 1) throw forbid('الانتقال مقفول على المرحلة الأولى بس — البند ده في مرحلة ' + r.phase);
  const evidence = String((b && b.evidence) || r.evidence || '').trim();
  if (target === 'مقفول' && !evidence) throw bad('مفيش إقفال من غير دليل — اكتب الدليل الأول (نص أو رابط)');
  if (target === 'منفذ' && !evidence) throw bad('«منفذ» محتاج دليل مكتوب كمان — مفيش تنفيذ من غير إثبات');
  const before = String(r.status || '');
  D.tx(() => {
    D.db.prepare('UPDATE dev_plan SET status=?, evidence=?, updated_by=?, updated_at=? WHERE id=?').run(target, evidence || r.evidence || null, by, D.now(), r.id);
    D.db.prepare('INSERT INTO dev_plan_hist(item_id,at,by,action,field,before,after) VALUES(?,?,?,?,?,?,?)').run(r.id, D.now(), by, 'انتقال مرحلة', 'الحالة', before, target);
  });
  try { D.audit(by, 'roadmap_stage', 'dev_plan', String(r.id), { from: before, to: target, evidence: evidence.slice(0, 200) }); } catch (e) {}
  return { id: r.id, from: before, to: target };
}

function board(q) {
  ensure();
  const f = q || {};
  let sql = 'SELECT * FROM dev_plan WHERE 1=1'; const args = [];
  if (f.phase) { sql += ' AND phase=?'; args.push(Number(f.phase)); }
  if (f.evidence_state) { sql += ' AND COALESCE(evidence_state,\'\')=?'; args.push(String(f.evidence_state)); }
  if (f.source) { sql += ' AND COALESCE(source,\'سجل الخطة\')=?'; args.push(String(f.source)); }
  sql += ' ORDER BY phase, COALESCE(order_no, 9999), id';
  const rows = D.db.prepare(sql).all(...args).map((r) => Object.assign({}, r, { can_move: Number(r.phase) === 1 }));
  const byPhase = {}; for (const r of rows) { byPhase[r.phase] = (byPhase[r.phase] || 0) + 1; }
  return { rows, counts: byPhase, total: rows.length, stages: STAGES };
}

module.exports = { ensure, parseCsv, importRows, addNewItem, moveStage, board, STAGES };

// CLI: node roadmap.js --import <file> [--apply] | --stats
if (require.main === module) {
  const a = process.argv.slice(2);
  const file = a[a.indexOf('--import') + 1];
  if (a.includes('--import') && file) {
    const rows = parseCsv(fs.readFileSync(file, 'utf8'));
    const st = importRows(rows, 'agent', { apply: a.includes('--apply'), file: file.split('/').pop(), note: a.includes('--apply') ? 'apply' : 'dry-run' });
    console.log(JSON.stringify({ rows: st.rows, matched: st.matched, updated: st.updated, phase_changed: st.phase_changed, added: st.added, sample: st.changes.slice(0, 5) }, null, 1));
  } else if (a.includes('--stats')) {
    ensure();
    console.log(JSON.stringify(D.db.prepare('SELECT phase, COUNT(*) c FROM dev_plan GROUP BY phase ORDER BY phase').all()));
  }
}
