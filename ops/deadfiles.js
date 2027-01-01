'use strict';
// ops/deadfiles.js — فحص الملفات الميتة (CLEANUP-CSRF).
//
// السؤال: إزاي نعرف إن ملف .js في الجذر مش بيتطلب من أي حتة؟
//   • بنجمع كل ملفات .js في الجذر (من غير مجلدات زي test/ وpublic/ وscripts/ وops/).
//   • لكل ملف، بندور على اسمه كنص في كل ملفات الكود: 'x' · "./x" · "/x" · "x.js" ·
//     وكمان require('./' + name) الديناميكي (بنشوف لو الاسم مكتوب كنص في أي مكان).
//   • الملف اللي اسمه مش موجود في أي مكان = ميت (مفيش «بيتطلب من»).
//   • استثناءات: نقاط الدخول (server.js · hostinger.js · hostinger-test.js) ومحتوى الاختبارات.
//
// الاستخدام: node ops/deadfiles.js [--json]
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'test', 'public', 'data', 'incoming', 'backups-protected', 'backups-archive', 'uploads', 'files', 'scripts', 'tools', 'app-private', 'docs', 'archive']);   // archive/: كود مش شغال محفوظ بقرار — مش مرشح حذف ومش جزء من الفحص
const ENTRY = new Set(['server.js', 'hostinger.js', 'hostinger-test.js', 'procsafe.js', 'meta.js']);

function listJs(dir, rel) {
  const out = [];
  let items = [];
  try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
  for (const it of items) {
    const r = rel ? rel + '/' + it.name : it.name;
    if (it.isDirectory()) { if (!SKIP_DIRS.has(it.name)) out.push(...listJs(path.join(dir, it.name), r)); continue; }
    if (/\.(js|cjs)$/.test(it.name)) out.push(r);
  }
  return out;
}

function readAll(files) {
  const map = new Map();
  for (const f of files) {
    try { map.set(f, fs.readFileSync(path.join(ROOT, f), 'utf8')); } catch (e) { map.set(f, ''); }
  }
  return map;
}

// opts: { root, skipDirs, entry }
function scan(opts) {
  const o = opts || {};
  const root = o.root || ROOT;
  const files = listJs(root, '');
  const src = readAll(files);
  const all = [...src.values()].join('\n');
  const dead = [], alive = [];
  for (const f of files) {
    const base = path.basename(f).replace(/\.(js|cjs)$/, '');
    if (ENTRY.has(path.basename(f))) { alive.push({ file: f, why: 'نقطة دخول' }); continue; }
    // أي إشارة للاسم كنص — بما فيها require الديناميكي (require('./' + name))
    const re = new RegExp("['\"`/.]" + base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "(\\.js|\\.cjs)?['\"`/]", 'g');
    const refs = [];
    for (const [g, text] of src) {
      if (g === f) continue;
      const m = text.match(re);
      if (m) refs.push(g);
    }
    if (refs.length) alive.push({ file: f, refs: refs.slice(0, 3) });
    else dead.push({ file: f });
  }
  return { scanned: files.length, dead, alive, referenced_names: all.length };
}

if (require.main === module) {
  const r = scan();
  if (process.argv.indexOf('--json') > 0) { console.log(JSON.stringify(r, null, 2)); process.exit(0); }
  console.log('ملفات مفحوصة: ' + r.scanned);
  console.log('ميتة (مفيش بيتطلب من): ' + r.dead.length);
  for (const d of r.dead) console.log('  - ' + d.file);
  process.exit(r.dead.length ? 1 : 0);
}

module.exports = { scan, listJs, ENTRY };
