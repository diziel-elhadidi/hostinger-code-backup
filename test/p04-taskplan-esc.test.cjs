'use strict';
// TASKPLAN-ESC — صفحة جدول المهام كانت بترجع ٥٠٠.
//   العيب: `esc` مستخدم ٧ مرات في الكود و**معرّف ٠ مرة**؛ الـ`function esc(...)` الوحيد كان
//   **جوه نص HTML** في القالب (بيتبعت للمتصفح كنص)، فالرسم على السيرفر كان بيرمي ReferenceError.
//   المسار حي: server.js بينادي taskplan.route، وroute GET بيرسم page(labels) للمالك/الأدمن.
//   الفحص: نادي route الحقيقي ونشوف الرد — قبل الإصلاح كان بيرمي، بعده بيرجّع HTML ٢٠٠.
const H = require('./_evharness').boot('taskplan-esc');
let pass = 0, fail = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { fail++; console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); } };

(async () => {
  const TP = require('../taskplan');
  let html = null, code = null, err = null;
  const ctx = {
    req: { url: '/api/taskplan', method: 'GET', headers: {} },
    res: { writeHead(c) { code = c; }, end(b) { html = b; }, setHeader() { } },
    url: new URL('http://x/api/taskplan'),
    p: ['taskplan'], method: 'GET',
    u: { id: 1, role: 'admin', username: 'admin' },
    send: (res, c, b) => { code = c; html = b; return true; }
  };
  try { await TP.route(ctx); } catch (e) { err = String((e && e.message) || e); }

  ok('١) الرسم مابيرميش ReferenceError', err === null, err ? err.slice(0, 70) : 'نضيف');
  ok('٢) الرد HTML ٢٠٠', code === 200 && typeof html === 'string' && html.length > 500, 'code=' + code + ' len=' + (html ? html.length : 0));
  ok('٣) الصفحة فيها عنوانها', typeof html === 'string' && /جدول المهام|المهام/.test(html), 'title ok');
  ok('٤) مفيش "undefined" في خيارات الأقسام', typeof html === 'string' && !/value="undefined"/.test(html), 'clean');

  // (٥) المصدر: التعريف بقى في الكود (قبل page) مش جوه القالب
  const fs = require('node:fs'), path = require('node:path');
  const src = fs.readFileSync(path.join(__dirname, '..', 'taskplan.js'), 'utf8');
  const iFn = src.indexOf('function esc(s)');
  const iPage = src.indexOf('function page(deptLabels)');
  ok('٥) تعريف esc في الكود قبل page', iFn > 0 && iPage > iFn, 'esc@' + iFn + ' page@' + iPage);

  console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
  H.done(null, { pass: pass });
})().catch((e) => { console.error('ERR', e && e.message); process.exit(1); });
