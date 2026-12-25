'use strict';
// ops/comment-decl-gate.js — INFRA-NO-DECL-IN-COMMENT: بوابة تمنع كود مدفون في تعليق //
//
// المشكلة: دالة بتتشال من الكود بالكومنت بدل الحذف — `// function calcX() {...}` — والكود
// اللي بينادي عليها بيفضل شغال. النتيجة: `ReferenceError` أو (أسوأ) نسخة قديمة من الملف
// المدموج نص-نص بتشتغل من غير ما حد ياخد باله. ده نفس صنف «نص الشجرة مدموج».
//
// القاعدة (ضيّقة بالقصد): بنبلّغ بس لما يكون فيه **نداء حقيقي** لاسم `X(` في الكود الحيّ،
// ومفيش تصدير/تعريف حيّ لـX في نفس الملف، وفيه تعريف **جوّه تعليق** لـX.
// كده أمثلة الاستخدام المكتوبة في تعليقات (زي `// const gate = require(...)`) مش بتتعلّم
// ككود مدفون، لأن `gate` مش بيتنادى كدالة في الكود الحيّ.
//
// الاستخدام: node ops/comment-decl-gate.js [--json] [ملفات...]
// الخروج 1 لو فيه بلاغ — عشان يبقى خطوة CI.
const fs = require('node:fs'), path = require('node:path');

const SKIP_DIRS = new Set(['node_modules', '.git', 'docs', 'dist', 'build', 'vendor', 'coverage']);
const SKIP_FILES = /\.(min|bundle)\.js$/;

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(path.join(dir, e.name), out); }
    else if (e.name.endsWith('.js') && !SKIP_FILES.test(e.name)) out.push(path.join(dir, e.name));
  }
  return out;
}

// أسماء اتعرّفت جوّه تعليق: `// function X(` · `// const X =` · `// module.exports.X =`
const DECL_IN_COMMENT = /^\s*\/\/\s*(?:async\s+)?(?:function\s+([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=|module\.exports\.([A-Za-z_$][\w$]*)\s*=)/;

// تعريف/تصدير حيّ في نفس الملف
const LIVE_DECL = (id) => new RegExp('(?:^|[^\\w$.])(?:async\\s+)?function\\s+' + id + '\\b|(?:^|[^\\w$.])(?:const|let|var)\\s+' + id + '\\s*=|module\\.exports\\.' + id + '\\s*=|exports\\.' + id + '\\s*=|(?:^|[^\\w$.])' + id + '\\s*:\\s*(?:async\\s*)?(?:function|\\()');
const LIVE_CALL = (id) => new RegExp('(?:^|[^\\w$.])' + id + '\\s*\\(');

function scan(file) {
  const src = fs.readFileSync(file, 'utf8');
  const lines = src.split('\n');
  const buried = new Map();          // id -> [سطر التعليق]
  const liveLines = [];
  lines.forEach((l, i) => {
    const m = DECL_IN_COMMENT.exec(l);
    if (m) {
      const id = m[1] || m[2] || m[3];
      if (!buried.has(id)) buried.set(id, []);
      buried.get(id).push(i + 1);
    } else if (!/^\s*\/\//.test(l)) {
      liveLines.push([i + 1, l]);
    }
  });
  const liveSrc = liveLines.map(([, l]) => l).join('\n');   // الكود الحيّ بس — التعليقات مستبعدة
  const findings = [];
  for (const [id, cLines] of buried) {
    if (LIVE_DECL(id).test(liveSrc)) continue;              // فيه تعريف حيّ — التعليق مجرد نسخة قديمة
    const call = liveLines.find(([, l]) => LIVE_CALL(id).test(l));
    if (!call) continue;                                 // الاسم مش بيتنادى — أمثلة توثيق مش كود مدفون
    findings.push({ file, id, comment_lines: cLines, called_at: call[0] });
  }
  return findings;
}

function main(argv) {
  const args = argv.slice(2);
  const json = args.includes('--json');
  const explicit = args.filter((a) => !a.startsWith('--'));
  const files = explicit.length ? explicit : walk(process.cwd(), []);
  const findings = [];
  for (const f of files) {
    try { findings.push(...scan(f)); } catch (e) { findings.push({ file: f, error: e.message }); }
  }
  if (json) { console.log(JSON.stringify({ scanned: files.length, count: findings.length, findings }, null, 2)); }
  else {
    console.log('COMMENT-DECL-GATE: فحص ' + files.length + ' ملف');
    for (const f of findings) {
      if (f.error) { console.log('::error::COMMENT-DECL-GATE: ' + f.file + ' — ' + f.error); continue; }
      console.log('::error::COMMENT-DECL-GATE: ' + f.file + ' — «' + f.id + '» بيتنادى في سطر ' + f.called_at + ' وتعرّفه موجود في تعليق بس (سطر ' + f.comment_lines.join(', ') + ')');
    }
    console.log('COMMENT-DECL-GATE: ' + (findings.length ? 'FAIL — ' + findings.length + ' بلاغ' : 'PASS — مفيش كود مدفون في تعليق'));
  }
  return findings.length ? 1 : 0;
}

if (require.main === module) process.exit(main(process.argv));
module.exports = { scan, walk, DECL_IN_COMMENT };
