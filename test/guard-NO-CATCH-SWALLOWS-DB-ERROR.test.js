'use strict';
// ============================================================================
// guard-NO-CATCH-SWALLOWS-DB-ERROR — مفيش catch حوالين استعلام يبلع الخطأ في صمت.
// السبب: خطأ عمود/جدول مش موجود (42703/42P01 في Postgres · «no such column/table» في SQLite)
//   لما يتبلع بيرجع رقم غلط بدل ما يقف — وده اللي خلّى `operations.client` و`supplier_price`
//   يفضلوا شغالين شهور وهم بيرجعوا null.
// النطاق: موديولات الفلوس. db.js **مستثنى بقصد** — الـcatch فيه لسهولات DDL/migration
//   (ALTER على قاعدة قديمة) ورميها بيوقف البوت؛ وكل واحدة منها مسجّلة في سجل الترحيل.
//   node test/guard-NO-CATCH-SWALLOWS-DB-ERROR.test.js
// ============================================================================
const path = require('node:path'); const fs = require('node:fs');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else console.log('✓ ' + l); };
const ROOT = path.join(__dirname, '..');
const MODS = ['moneyrule.js', 'pricelayer.js', 'tax.js', 'tripsplit.js', 'invoices.js', 'compute.js', 'settle.js', 'journal.js', 'creditnotes.js', 'clientprice.js', 'vatguard.js', 'adminfee.js', 'ratedefaults.js', 'pct.js'];
const DBISH = /\.(prepare|exec|run|get|all|pragma)\s*\(/;
const RECORDS = /\bthrow\b|note\(|alert\(|console\.|procsafe|audit\(/;

function swallowers(file) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const out = [];
  const re = /catch\s*(?:\([^)]*\))?\s*\{/g;
  let m;
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length, depth = 1, j = i;
    while (j < src.length && depth > 0) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
    const body = src.slice(i, j - 1);
    const prev = src.slice(Math.max(0, m.index - 300), m.index);
    if (!DBISH.test(prev)) continue;
    if (RECORDS.test(body)) continue;
    out.push(file + ':' + (src.slice(0, m.index).split('\n').length));
  }
  return out;
}

let all = [];
for (const f of MODS) { if (!fs.existsSync(path.join(ROOT, f))) continue; all = all.concat(swallowers(f)); }
ok(all.length === 0, '(١) مفيش catch بيبلع خطأ استعلام في موديولات الفلوس', all.join(', '));

// (٢) الضابط السالب: الكاشف نفسه بيكشف حالة بلع — لو بقى أعمى، الحارس ده ما بيساوي حاجة
const probe = "try { D.db.prepare('SELECT x').get(); } catch (e) { }";
const tmp = path.join(ROOT, '.__swallow_probe.js');
fs.writeFileSync(tmp, probe);
let detected = 0;
try { detected = swallowers('.__swallow_probe.js').length; } finally { fs.unlinkSync(tmp); }
ok(detected === 1, '(٢) الضابط السالب: الكاشف بيمسك catch فاضي حوالين استعلام', detected);

// (٣) والمواضع اللي كانت بتبلع بقت بتسجّل
const plSrc = fs.readFileSync(path.join(ROOT, 'pricelayer.js'), 'utf8');
ok(/note\('swallowed_read'/.test(plSrc), '(٣) pricelayer بيسجّل أي قراءة فشلت');
const tsSrc = fs.readFileSync(path.join(ROOT, 'tripsplit.js'), 'utf8');
ok(/note\('swallowed_read'/.test(tsSrc), '(٣) tripsplit بيسجّل أي قراءة فشلت');

console.log(fails ? '\nFAIL nocatch — ' + fails : '\nOK nocatch — كله أخضر');
process.exit(fails ? 1 : 0);
