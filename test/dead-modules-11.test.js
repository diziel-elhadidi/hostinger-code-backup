'use strict';
// ============================================================================
// test/dead-modules-11.test.js — DEAD-MODULES-11
//   البند بيقول: ١١ موديول فيهم CREATE TABLE وعمرهم ما اتحملوا (كود ميت، مفيش خطر).
//   الحقيقة اللي الفحص طلعها: **١٥** موديول — البند ناقص ٦ أسماء (شوف القايمة تحت).
//   التيست ده **حارس**: بيثبت الحالة الحالية ويفشل لو ظهر موديول جديد بيعمل جداول ومحدش بيحمّله.
//   مفيش فشل-أول — التيست بيثبت الحالة الحالية (البند نفسه «مفيش خطر» مش «عيب»).
//   node test/dead-modules-11.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), glob = require('node:fs');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

// خط الأساس (٢٥ ديسمبر ٢٠٢٦) — كود ميت معروف، مش محتاج حذف النهاردة.
const KNOWN_DEAD = ['agent-actions', 'coord', 'depositreceipts', 'docacl-migrate', 'docacl-migrate2', 'paydemand', 'paymentreceipts', 'planproof', 'podpurge', 'priceapprove', 'rate', 'roadmap', 's14plates', 'salesconfirmlink', 'schema-extra.gen'];

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'public' || e.name === '.git') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js')) out.push(p);
  }
  return out;
}

const files = walk(ROOT, []);
const src = new Map();
for (const f of files) { try { src.set(f, fs.readFileSync(f, 'utf8')); } catch (e) { } }
const tops = files.filter((f) => path.dirname(f) === ROOT && /CREATE TABLE/.test(src.get(f) || ''));

const dead = [];
for (const f of tops) {
  const name = path.basename(f, '.js');
  const re = new RegExp("require\\(\\s*['\"][./]*" + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "['\"]\\s*\\)");
  let used = false;
  for (const [g, s] of src) { if (g !== f && re.test(s)) { used = true; break; } }
  if (!used) dead.push(name);
}

ok('١) الفحص لقي موديولات بتعمل جداول ومحدش بيحمّلها', dead.length > 0, String(dead.length));
const extra = dead.filter((n) => KNOWN_DEAD.indexOf(n) < 0);
ok('٢) مفيش موديول ميت جديد بره القايمة المعروفة', extra.length === 0, 'جديد: ' + JSON.stringify(extra));
const gone = KNOWN_DEAD.filter((n) => dead.indexOf(n) < 0);
ok('٣) القايمة المعروفة لسه ميتة زي ما هي (ولا واحد اتحمّل)', gone.length === 0, 'بقى مستخدم: ' + JSON.stringify(gone));
ok('٤) العدد الحقيقي ١٥ مش ١١ (البند ناقص ٦ أسماء)', dead.length === 15 && KNOWN_DEAD.length === 15, 'dead=' + dead.length + ' known=' + KNOWN_DEAD.length);

console.log('dead-modules-11: ' + pass + ' pass, ' + fail + ' fail · العدد الحقيقي: ' + dead.length);
process.exit(fail ? 1 : 0);
