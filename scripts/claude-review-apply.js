'use strict';
// 2026-12-19 (طلب محمد): قراءة حكم كلود من تاب «مراجعة كلود» وتحريك البند.
// الاستخدام: DATA_DIR=<ops-data> node scripts/claude-review-apply.js --code TRN-651 --decision معتمد|مرفوض --reason "…" [--dry]
//            DATA_DIR=<ops-data> node scripts/claude-review-apply.js --csv <claude-review.csv> [--dry]
// القواعد نفسها من planflow.js — مفيش قاعدة مكررة.
const fs = require('fs');
const D = require('../db');
const PF = require('../planflow');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d; };
const DRY = process.argv.includes('--dry');
const MAP = { 'معتمد': 'review', 'مقبول': 'review', 'مرفوض': 'reject', 'مرفوض لسبب': 'reject', 'approve': 'review', 'reject': 'reject' };
function parseCsv(txt) {
  const s = txt.replace(/^\ufeff/, ''); const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i];
    if (q) { if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c; }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function one(code, decision, reason) {
  const act = MAP[String(decision || '').trim()];
  if (!act) return { code, skipped: 'مفيش قرار معروف: ' + decision };
  const row = D.db.prepare("SELECT * FROM tasks WHERE code = ? AND auto_key LIKE 'plan:%'").get(code);
  if (!row) return { code, skipped: 'البند مش موجود' };
  let pf;
  try { pf = PF.apply(row, { action: act, note: reason, role: 'executive', who: 'claude', at: D.now() }); }
  catch (e) { return { code, skipped: e.message }; }
  if (!DRY) {
    const ks = Object.keys(pf.set);
    D.db.prepare('UPDATE tasks SET ' + ks.map((k) => k + '=?').join(',') + ' WHERE code=?').run(...ks.map((k) => pf.set[k]), code);
    try { D.audit('claude', 'planflow_' + act, 'tasks', code, pf.audit); } catch (e) {}
  }
  return { code, act, from: pf.from, to: pf.to, dry: DRY };
}
let out = [];
const csv = arg('csv', null);
if (csv) {
  const rows = parseCsv(fs.readFileSync(csv, 'utf8'));
  const H = rows[0] || []; const ci = H.indexOf('الكود'), di = H.indexOf('القرار'), ri = H.indexOf('سبب القرار');
  if (ci < 0 || di < 0) { console.error('الملف مش فيه عمود «الكود» أو «القرار»'); process.exit(2); }
  rows.slice(1).forEach((r) => { if (!r[ci] || !String(r[di] || '').trim()) return; out.push(one(r[ci], r[di], ri > -1 ? r[ri] : '')); });
} else {
  const code = arg('code', ''); if (!code) { console.error('مطلوب --code أو --csv'); process.exit(2); }
  out.push(one(code, arg('decision', ''), arg('reason', '')));
}
console.log(JSON.stringify({ dry: DRY, count: out.length, moved: out.filter((x) => x.act).length, skipped: out.filter((x) => x.skipped).length, rows: out }, null, 2));
