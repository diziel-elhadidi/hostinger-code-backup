'use strict';
// ============================================================================
// ADMIN-UPLOAD-LIMIT-MISMATCH — الرقم اللي الواجهة بتفرضه = الحد اللي السيرفر بيفرضه
//   العيب: شاشات الأدمن كان فيها ٨ ميجا مكتوبة، والسيرفر بيقبل ٢٥ — فالأدمن بيترفض
//   على ملفات السيرفر نفسه بيقبلها. الفحص الحاكم هو **المقارنة** بين الرقمين،
//   مش الرقمين لوحدهم.
//   الإصلاح: d1e7030f · الأب: d1e7030f^
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('uplim-');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DOCS = require('../documents');
let pass = 0, fail = 0;
const CODE = 'ADMIN-UPLOAD-LIMIT-MISMATCH';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); } };
const MB = 1024 * 1024;
(async () => {
  try {
    // ١) حد السيرفر الفعلي — من الكود اللي بيرفض الرفع، مش رقم مكتوب في التيست
    const serverLimit = DOCS.LIMIT_NORMAL;
    ok('حد السيرفر مقروء', serverLimit > 0, serverLimit);

    // ٢) الرقم اللي الواجهة هتفرضه: لو بتقراه من السيرفر → من المسار نفسه؛ لو مكتوب → من نصها
    const appJs = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
    let clientLimit = null, src = '';
    if (/upload-limits/.test(appJs)) {
      const U = require('../uploadlimits');
      let out = null;
      const ctx = { p: ['upload-limits'], method: 'GET', res: {}, req: {}, url: new URL('http://x/api/upload-limits'), send: (r, st, b) => { out = b; return true; } };
      const handled = await U.route(ctx);
      ok('المسار /api/upload-limits بيرد', handled === true && !!out, out);
      clientLimit = out && out.normal; src = 'endpoint';
    } else {
      const m = appJs.match(/f\.size\s*>\s*(\d+)\s*\*\s*1024\s*\*\s*1024/);
      clientLimit = m ? +m[1] * MB : null; src = 'hardcoded';
    }
    ok('رقم الواجهة مقروء', clientLimit > 0, { clientLimit, src });

    // ٣) المقارنة — ده الفحص الحاكم
    ok('رقم الواجهة = حد السيرفر', clientLimit === serverLimit, { client: clientLimit && clientLimit / MB, server: serverLimit / MB, src });
  } catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
  console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})();
