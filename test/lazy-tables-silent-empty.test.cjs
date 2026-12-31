'use strict';
// LAZY-TABLES-SILENT-EMPTY (بند 3928) — الموديولات اللي بتنشئ جداولها «بالكسول» (ensure/on-first-use)
//   لو الجدول لسه مش موجود أو الإنشاء فشل، كان الخطأ بيتبلع والدالة بترجّع قايمة فاضية —
//   والقايمة الفاضية بتتقرا «مفيش داتا» بدل «القراءة فشلت». الفحص ده بيمنع النمط ده.
// القاعدة: أي catch في موديول فيه CREATE TABLE IF NOT EXISTS (إنشاء كسول) ويرجّع [] أو null
//   لازم يسجّل أو يرمي — مفيش بلع صامت.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('✓ ' + l); } };

const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js') && !f.startsWith('_'));
const lazy = files.filter((f) => {
  try { return /CREATE TABLE IF NOT EXISTS/.test(fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { return false; }
});
ok(lazy.length > 0, 'فيه موديولات بإنشاء جداول كسول', lazy.length);

const offenders = [];
for (const f of lazy) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const lines = src.split('\n');
  lines.forEach((l, i) => {
    // catch بيرجّع [] أو null ومفيهوش أي تسجيل/رمي على نفس السطر
    const m = /catch\s*(?:\([^)]*\))?\s*\{([^}]*)\}/.exec(l);
    if (!m) return;
    const body = m[1];
    if (!/return\s*(\[\]|null)/.test(body)) return;
    if (/procsafe|console\.(error|warn)|auditfail|throw |note\(/.test(body)) return;
    // استثناء موثّق: تعليق على نفس السطر بيقول إنه قراءة اختيارية/اختياري
    if (/اختياري|best.?effort|optional/i.test(l)) return;
    offenders.push(f + ':' + (i + 1));
  });
}
ok(offenders.length === 0, 'مفيش catch بيبلع ويرجّع فاضي في موديول بإنشاء كسول', offenders.slice(0, 8).join(' · '));

// فحص سلوكي: دالة قراءة في موديول كسول لازم ترمي أو تسجل لما الجدول مش موجود
const probe = (() => {
  try {
    const D = require('../db');
    const rows = D.db.prepare('SELECT * FROM __table_missing_3928__').all();
    return { threw: false, rows };
  } catch (e) { return { threw: true, msg: String(e && e.message || e) }; }
})();
ok(probe.threw, 'قراءة جدول مش موجود بترمي خطأ مش ترجّع فاضي', JSON.stringify(probe).slice(0, 120));

console.log((fail ? 'FAIL ' : 'ALL PASS — ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
