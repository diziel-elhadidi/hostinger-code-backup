'use strict';
// 2026-12-19 (طلب محمد): قايمة «مراجعة كلود» — كل بند حالته «بانتظار المراجعة» بالحقول المطلوبة.
// بيقرا القاعدة للقراءة بس (readonly) — مفيش كتابة.
// التشغيل: node scripts/claude-review-export.js [--db FILE] [--out DIR]
const fs = require('fs'), path = require('path');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > -1 ? process.argv[i + 1] : d; };
const DB = arg('db', path.join(process.env.DATA_DIR || path.join(process.cwd(), 'ops-data'), 'app.db'));
const OUT = arg('out', path.dirname(DB));
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(DB, { readOnly: true });
const rows = db.prepare("SELECT t.code, t.title, t.dept, t.proof_url, t.proof_at, t.review_state, t.status, (SELECT p.screen_no FROM task_proofs p WHERE p.task_code = t.code ORDER BY p.at DESC, p.id DESC LIMIT 1) AS screen_no, (SELECT p.button_no FROM task_proofs p WHERE p.task_code = t.code ORDER BY p.at DESC, p.id DESC LIMIT 1) AS button_no FROM tasks t WHERE t.proof_kind = 'pending_review' ORDER BY t.code").all();
const head = ['الكود', 'الاسم', 'القسم', 'الدليل', 'الشاشة', 'الزرار', 'الحالة', 'القرار', 'سبب القرار'];
const esc = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
const lines = [head.map(esc).join(',')].concat(rows.map((r) => [r.code, r.title, r.dept, r.proof_url, r.screen_no, r.button_no, r.review_state || 'بانتظار المراجعة', '', ''].map(esc).join(',')));
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'claude-review.csv'), '\ufeff' + lines.join('\r\n') + '\r\n', 'utf8');
fs.writeFileSync(path.join(OUT, 'claude-review.json'), JSON.stringify({ count: rows.length, at: new Date().toISOString(), db: DB, rows }, null, 2), 'utf8');
console.log('claude-review: ' + rows.length + ' بند → ' + path.join(OUT, 'claude-review.csv'));
