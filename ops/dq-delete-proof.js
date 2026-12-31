'use strict';
// ops/dq-delete-proof.js — إثبات حقيقي لمشغلات الحذف (UJ-MONEY-04).
//
// ليه: dqtrig.scan بيدوّر على نص في sqlite_master.sql (regex على «VALUES ("»). ده **مش دليل**:
// sqlite_master بيسجّل النص الأصلي زي ما اتكتب، والمشغّل ممكن يبقى شغال صح رغم النص، أو العكس.
// (٢٢ ديسمبر: الـdry-run على قاعدة برود الحقيقي طلع ١٣٣ مشغّل و٠ بالنص المزدوج — يعني البند
//  على الأقل مش موجود بالشكل اللي الكود بيدوّر عليه.)
//
// الإثبات هنا: بناخد التعبير اللي جوه VALUES(...) من نص المشغّل نفسه وبننفّذه:
//   SELECT ("truck_agent_links",1,"trigger")
// لو التنصيص المزدوج بيشاور على عمود مش موجود، SQLite بيرمي «no such column» — وده بالظبط
// اللي بيوقّع الـDELETE. لو عدّى، التعبير سليم.
// قراءة بس: مفيش INSERT ولا DELETE ولا UPDATE، ومفيش كتابة على القاعدة.
//
//   node ops/dq-delete-proof.js <path-to-app.db> [--json]
// الخروج: 0 كل المشغلات سليمة · 1 فيه مشغّل بيوقع
const fs = require('node:fs');
const path = require('node:path');

const TABLES = ['truck_agent_links', 'driver_links', 'truck_owner_links', 'op_stage_events'];

// ناخد أقواس VALUES(...) كاملة مع احترام الأقواس المتداخلة والاقتباسات
function valuesTuple(sql) {
  const s = String(sql || '');
  const i = s.search(/VALUES\s*\(/i);
  if (i < 0) return null;
  const open = s.indexOf('(', i);
  if (open < 0) return null;
  let depth = 0, quote = null;
  for (let k = open; k < s.length; k++) {
    const ch = s[k];
    if (quote) { if (ch === quote) { if (s[k + 1] === quote) { k++; } else quote = null; } continue; }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '(') depth++;
    else if (ch === ')') { depth--; if (depth === 0) return s.slice(open, k + 1); }
  }
  return null;
}

function proof(db) {
  const out = [];
  let trg = [];
  try { trg = db.prepare("SELECT name, tbl_name, sql FROM sqlite_master WHERE type='trigger'").all(); } catch (e) { trg = []; }
  for (const t of trg) {
    if (TABLES.indexOf(String(t.tbl_name)) < 0) continue;
    const tuple = valuesTuple(t.sql);
    if (!tuple) { out.push({ trigger: t.name, table: t.tbl_name, ok: null, why: 'مفيش VALUES في نص المشغّل' }); continue; }
    try {
      db.prepare('SELECT * FROM (VALUES ' + tuple + ')').get();   // التعبير لازم يتقيّم كصف زي ما المشغّل بيعمله
      out.push({ trigger: t.name, table: t.tbl_name, ok: true, expr: tuple.slice(0, 120), why: '' });
    } catch (e) {
      out.push({ trigger: t.name, table: t.tbl_name, ok: false, expr: tuple.slice(0, 120), why: String((e && e.message) || e).slice(0, 160) });
    }
  }
  const covered = new Set(out.map((x) => x.table));
  const missing = TABLES.filter((t) => !covered.has(t));
  return { triggers: out.length, rows: out, failing: out.filter((x) => x.ok === false), tables_without_trigger: missing };
}

if (require.main === module) {
  const dbPath = process.argv[2];
  if (!dbPath) { console.error('لازم مسار قاعدة البيانات كأول وسيط'); process.exit(2); }
  const abs = path.resolve(dbPath);
  if (!fs.existsSync(abs)) { console.error('مفيش ملف قاعدة في: ' + abs); process.exit(2); }
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(abs, { readOnly: true });
  const r = proof(db);
  if (process.argv.indexOf('--json') > 0) { console.log(JSON.stringify(r, null, 2)); process.exit(r.failing.length ? 1 : 0); }
  console.log('قاعدة البيانات: ' + abs + ' (قراءة بس)');
  console.log('مشغلات على الجداول الأربعة: ' + r.triggers);
  for (const x of r.rows) {
    console.log('  ' + (x.ok === true ? '✓' : x.ok === false ? '✗' : '?') + ' ' + x.trigger + ' على ' + x.table + (x.ok === false ? ' — ' + x.why : ''));
  }
  if (r.tables_without_trigger.length) console.log('  جداول من غير مشغّل: ' + r.tables_without_trigger.join(' · '));
  console.log('النتيجة: ' + (r.failing.length ? r.failing.length + ' مشغّل بيوقع الحذف' : 'كل المشغلات سليمة — الحذف شغال'));
  process.exit(r.failing.length ? 1 : 0);
}

module.exports = { proof, valuesTuple, TABLES };
