'use strict';
// 2026-12-19 (قرار محمد): تركيب بوابة الإغلاق على برود + إرجاع أي بند مقفول من غير دليل.
// التشغيل: node scripts/close-guard-apply.js [--db FILE] [--dry]
const { DatabaseSync } = require('node:sqlite');
const CG = require('../closeguard');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d; };
const DB = arg('db', '/home/u203575446/domains/dashboard.diziel.app/ops-data/app.db');
const DRY = process.argv.includes('--dry');
const db = new DatabaseSync(DB);
const out = { db: DB, dry: DRY, installed: 0, reopened: 0, codes: [], total: 0 };
const now = new Date().toISOString();
if (!DRY) {
  db.exec('BEGIN');
  try {
    out.installed = CG.install(db);
    const r = CG.reopenUnproven(db, {});
    const ins = db.prepare("INSERT INTO audit(at,user,action,entity,code,detail,ip) VALUES(?,?,?,?,?,?,?)");
    for (const code of r.codes) ins.run(now, 'agent', 'close_guard_reopen', 'tasks', code, r.reason, '');
    out.reopened = r.count; out.codes = r.codes;
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); console.error('ROLLBACK: ' + e.message); process.exit(1); }
} else { out.reopened = CG.reopenUnproven(db, { dry: true }).count; }
out.triggers = db.prepare("SELECT name FROM sqlite_master WHERE type='trigger' AND name LIKE 'tasks_close_guard%'").all().map((x) => x.name);
out.total = db.prepare('SELECT COUNT(*) c FROM tasks').get().c;
out.closed_kinds = db.prepare("SELECT COUNT(*) c FROM tasks WHERE proof_kind IN ('proof','operational')").get().c;
console.log(JSON.stringify(out, null, 1));
