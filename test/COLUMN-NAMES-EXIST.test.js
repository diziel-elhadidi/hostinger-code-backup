'use strict';
// COLUMN-NAMES-EXIST — كل عمود مكتوب في SELECT لازم يكون موجود في الجدول (١ يناير ٢٠٢٧، أمر main)
//   العيب اللي كشفه: `SELECT supplier_price FROM operations` — العمود مش موجود، والقراءة بتقع في catch
//   صامت وترجع null، فالقيمة بتضيع ومحدش بيدري (مبلغ التأمين المحجوز).
//   الفحص بياخد كل `SELECT <أعمدة> FROM <جدول>` حرفي في الكود ويقارنه بمخطط القاعدة الحقيقي.
// node test/COLUMN-NAMES-EXIST.test.js
const fs = require('node:fs'), path = require('node:path');
const H = require('./_evharness').boot('colnames');
const D = H.D;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 400) : '')); } };

const ROOT = path.join(__dirname, '..');
const files = fs.readdirSync(ROOT).filter((f) => f.endsWith('.js') && !f.startsWith('.'));

// أعمدة كل جدول من المخطط الحقيقي
const tables = {};
const tableNames = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => r.name);
for (const t of tableNames) {
  try { tables[t] = new Set(D.db.prepare('SELECT name FROM pragma_table_info(?)').all(t).map((r) => r.name)); } catch (e) { tables[t] = new Set(); }
}

// أعمدة بتتضاف وقت التشغيل بـALTER TABLE من ensure() بتاع الموديول — مش موجودة في مخطط التيست
// لأن الموديول نفسه مش محمّل. بنكتشفها من الكود نفسه (مفيش تحميل موديولات — تحميلها كلها بينفّذ سكربتات).
const runtimeAdded = new Set();
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const re = /ALTER\s+TABLE\s+"?([A-Za-z_][A-Za-z0-9_]*)"?\s+ADD\s+COLUMN\s+"?([A-Za-z_][A-Za-z0-9_]*)"?/gi;
  let m; while ((m = re.exec(src))) runtimeAdded.add(m[1] + '.' + m[2]);
  // ALTER مبني بحلقة: for (const [c, ty] of [['renewal_due','TEXT'], ...])
  const dyn = /\[\s*\[\s*'([A-Za-z_][A-Za-z0-9_]*)'\s*,\s*'[A-Z]+'\s*\]/g;
  let d; while ((d = dyn.exec(src))) runtimeAdded.add('*.' + d[1]);
}

const missing = [];
let checked = 0;
for (const f of files) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  const re = /SELECT\s+([A-Za-z0-9_,\s.()*]+?)\s+FROM\s+"?([A-Za-z_][A-Za-z0-9_]*)"?/gi;
  let m;
  while ((m = re.exec(src))) {
    const colsRaw = m[1], tbl = m[2];
    // استعلام متداخل (فيه SELECT جوه الأعمدة) مش بنحسبه — الإسناد بيبقى للجدول الغلط
    if (/SELECT/i.test(colsRaw) || colsRaw.includes('(')) continue;
    if (!tables[tbl]) continue;                       // جدول مش في المخطط (قد يكون مؤقت/خارجي) — مش شغلنا هنا
    const cols = colsRaw.split(',').map((c) => c.trim()).filter((c) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(c));
    if (!cols.length) continue;
    checked++;
    const bad = cols.filter((c) => !tables[tbl].has(c) && !runtimeAdded.has(tbl + '.' + c) && !runtimeAdded.has('*.' + c));
    if (bad.length) missing.push(f + ':' + src.slice(0, m.index).split('\n').length + ' — ' + tbl + '.' + bad.join('/'));
  }
}
ok(checked > 100, 'فحصنا استعلامات كفاية', checked);
if (missing.length) { console.log('  كل المشاكل (' + missing.length + '):'); for (const x of missing) console.log('   · ' + x); }
  ok(missing.length === 0, 'كل عمود في SELECT موجود في جدوله', missing.length + ' عمود مش موجود');
console.log('  اتحقق ' + checked + ' استعلام · جداول ' + Object.keys(tables).length);

// الضابط السالب: استعلام بعمود مش موجود لازم يتمسك
{
  const fake = 'SELECT supplier_price FROM operations';
  const mm = /SELECT\s+([A-Za-z0-9_,\s.()*]+?)\s+FROM\s+"?([A-Za-z_][A-Za-z0-9_]*)"?/i.exec(fake);
  const bad = mm[1].split(',').map((c) => c.trim()).filter((c) => tables[mm[2]] && !tables[mm[2]].has(c));
  ok(bad.length === 1 && bad[0] === 'supplier_price', 'الكاشف بيمسك العمود المش موجود (supplier_price على operations)', JSON.stringify(bad));
}

console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
H.done();
process.exit(fail ? 1 : 0);
