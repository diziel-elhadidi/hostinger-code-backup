'use strict';
// ============================================================================
// SILENT-CATCH-BUDGET — بوابة تمنع زيادة الـcatch الصامت اللي بيغذّي شاشة
//   node test/silent-catch-budget.test.js
//
// الفكرة: ٤٩٤٤ catch صامت في الشجرة (جرد ٣١ ديسمبر) — مش معقول تيست لكل واحد.
//   اللي بيهم المستخدم هو catch بيبلع فشل **قراءة** جوه راوت، لأن النتيجة شاشة فاضية.
//   العدد ده اتقفل على بيسلاين في `test/silent-catch-baseline.json`:
//     • عدد أقل ⇒ تمام (إصلاح)، والتيست بيقولك حدّث البيسلاين.
//     • عدد أكبر ⇒ فشل، وبيطبع كل `ملف:سطر` جديد — يعني اللي ضاف catch صامت جديد هيعرف فورًا.
//   وده «التيست السلبي» القابل للتطبيق على الشجرة كلها بدل تيست لكل catch.
//
// الإصلاح المتوقع لأي سطر في القايمة: `require('./loudread').tryRead('مكان.القراءة', fn, احتياطي, errs)`
//   — بيسجل `swallowed_read` في api-errors.log وبيرجّع الخطأ للشاشة.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const BASE_FILE = path.join(__dirname, 'silent-catch-baseline.json');
const SKIP_DIRS = new Set(['node_modules', '.git', 'test', 'data', 'dist', 'build', '.testdata']);
const LOUD = /\bthrow\b|console\.|procsafe|D\.audit|\baudit\s*\(|notify\s*\(|\balert\s*\(|res\.status|res\.json|res\.send|gatefail|throwGate|logErr|sendError|\bfail\s*\(|loudread|tryRead|mustRead/;

function walk(dir, out) {
  let ents = [];
  try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const d of ents) {
    if (d.name.startsWith('.') && d.name !== '.') { if (SKIP_DIRS.has(d.name)) continue; }
    if (SKIP_DIRS.has(d.name)) continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) walk(p, out);
    else if (d.isFile() && d.name.endsWith('.js')) out.push(p);
  }
  return out;
}

function blocks(s) {
  const out = [];
  const re = /\bcatch\b/g;
  let m;
  while ((m = re.exec(s))) {
    let j = m.index + m[0].length;
    while (j < s.length && /\s/.test(s[j])) j++;
    if (s[j] === '(') { let d = 0; while (j < s.length) { if (s[j] === '(') d++; else if (s[j] === ')') { d--; if (!d) { j++; break; } } j++; } }
    while (j < s.length && /\s/.test(s[j])) j++;
    if (s[j] !== '{') continue;
    let k = j, d = 0;
    while (k < s.length) {
      const c = s[k];
      if (c === '{') d++;
      else if (c === '}') { d--; if (!d) { k++; break; } }
      else if (c === '"' || c === "'") { const q = c; k++; while (k < s.length && s[k] !== q) { if (s[k] === '\\') k++; k++; } }
      k++;
    }
    out.push({ at: m.index, body: s.slice(j, k) });
  }
  return out;
}

function lineOf(s, i) { return s.split('\n').length && s.slice(0, i).split('\n').length; }
// ١ يناير ٢٠٢٧ (SILENT-CATCH-GUARD): التعليق مش تسجيل — catch فيه تعليق بس يتحسب فاضي.
//   قبل كده العدّاد كان بيعتبر `catch (e) { /* شرح */ }` مسجّل، وهو بيبلع الخطأ بالحرف.
function stripComments(t) { return t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, ''); }

// ١ يناير ٢٠٢٧ (SILENT-CATCH-GUARD): الحارس بقى قابل للنداء من تيست تاني — عشان نثبت إنه **بيbite**
// على شجرة مؤقتة فيها catch فاضي مزروع، من غير ما نلوّث الريبو.
function scanAt(root) {
  const keys = [];
  let empty = 0;   // كل catch فاضي في الشجرة — مش راوت ولا قراءة، أي حاجة
  for (const file of walk(root, [])) {
    let s = '';
    try { s = fs.readFileSync(file, 'utf8'); } catch (e) { continue; }
    for (const b of blocks(s)) {
      const inner = b.body.slice(1, -1);
      if (!stripComments(inner).trim()) empty++;            // catch {} فاضي (والتعليق مش تسجيل)
      if (LOUD.test(inner)) continue;                       // مش صامت
      const ctx = s.slice(Math.max(0, b.at - 4000), b.at + 400);
      if (!/send\s*\(\s*res|res\.(end|write|json)\s*\(/.test(ctx)) continue;   // مش راوت
      // اللي بيتقرا جوه try: ندوّر على try المقفولة قبله
      const back = s.slice(0, b.at).replace(/\s+$/, '');
      let guarded = '';
      if (back.endsWith('}')) {
        let e = back.length - 1, d = 0, p = e;
        while (p >= 0) { const c = back[p]; if (c === '}') d++; else if (c === '{') { d--; if (!d) break; } p--; }
        if (back.slice(0, p).replace(/\s+$/, '').endsWith('try')) guarded = back.slice(p, e + 1);
      }
      if (!/\bSELECT\b|\.all\s*\(|\.get\s*\(/.test(guarded)) continue;        // مش قراءة
      keys.push(path.relative(root, file).split(path.sep).join('/') + ':' + lineOf(s, b.at));
    }
  }
  return { keys: Array.from(new Set(keys)).sort(), empty };
}

if (require.main !== module) { module.exports = { scanAt, blocks, walk, LOUD, lineOf }; return; }
const cur = scanAt(ROOT);
const current = cur.keys;

let base = null;
try { base = JSON.parse(fs.readFileSync(BASE_FILE, 'utf8')); } catch (e) { base = null; }

if (!base || base.baseline == null) {
  fs.writeFileSync(BASE_FILE, JSON.stringify({ note: 'بيسلاين catch القراءة الصامت في راوت — العدد مايزيدش', baseline: current.length, empty_baseline: cur.empty, keys: current }, null, 1) + '\n');
  console.log('أول تشغيل: اتكتبت ' + BASE_FILE + ' بـ' + current.length + ' حالة قراءة + ' + cur.empty + ' catch فاضي — اعمله كوميت.');
  console.log('\n1 ✓ / 0 ✗');
  process.exit(0);
}

// ---- الحارس التاني: كل catch فاضي في الشجرة ----
// (مش بيسجل الموجود — بيمنع إن واحد جديد يتضاف. الـ2261 الحاليين موثّقين في البيسلاين)
let emptyBad = false;
if (base.empty_baseline == null) {
  base.empty_baseline = cur.empty;
  try { fs.writeFileSync(BASE_FILE, JSON.stringify(base, null, 1) + '\n'); } catch (e) { }
  console.log('اتقفل بيسلاين catch الفاضي على ' + cur.empty + ' — اعمله كوميت.');
} else if (cur.empty > base.empty_baseline) {
  emptyBad = true;
  console.log('FAIL - catch فاضي جديد: البيسلاين ' + base.empty_baseline + ' · الحالي ' + cur.empty + ' (+' + (cur.empty - base.empty_baseline) + ')');
  console.log('أي catch فاضي جديد = فشل بيتبلع. لو الفشل مش بيأثر على المستخدم، سجّله على الأقل:');
  console.log("  require('./procsafe').note('swallowed_read', e, { where: 'الملف:السطر' });");
} else {
  console.log('catch فاضي: ' + cur.empty + ' / البيسلاين ' + base.empty_baseline + ' — تمام');
}

const baseKeys = new Set(base.keys || []);
const added = current.filter((k) => !baseKeys.has(k));
const removed = (base.keys || []).filter((k) => current.indexOf(k) < 0);

console.log('البيسلاين: ' + (base.baseline || baseKeys.size) + ' · الحالي: ' + current.length);
if (removed.length) console.log('اتصلح ' + removed.length + ': ' + removed.slice(0, 10).join(' · ') + (removed.length > 10 ? ' …' : ''));
if (added.length) {
  console.log('\nFAIL - catch قراءة صامت جديد (' + added.length + '):');
  for (const k of added) console.log('   ' + k);
  console.log('\nاستخدم require(\'./loudread\').tryRead(\'مكان.القراءة\', fn, احتياطي, errs) بدل ما ترجع [] بسكوت.');
  console.log('\n0 ✓ / 1 ✗');
  process.exit(1);
}

if (removed.length) console.log('تمام — العدد قل. حدّث البيسلاين: ' + BASE_FILE);
if (emptyBad) { console.log('\n0 ✓ / 1 ✗'); process.exit(1); }
console.log('\n1 ✓ / 0 ✗');
process.exit(0);
