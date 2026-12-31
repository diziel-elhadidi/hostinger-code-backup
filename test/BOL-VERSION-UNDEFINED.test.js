'use strict';
// ============================================================================
// test/BOL-VERSION-UNDEFINED.test.js — البند: BOL-VERSION-UNDEFINED
//   صفحة تتبع البوليصة (bol.js) كانت بتطبع «إصدار vundefined» لما الصف يوصل من غير version.
//   المطلوب: fallback صريح — الإصدار يبدأ من ١، والفاضي/غير الرقمي/الصفر = ١، ومفيش «v undefined».
//   node test/BOL-VERSION-UNDEFINED.test.js
// ============================================================================
const N = require('./_named')('BOL-VERSION-UNDEFINED');
const B = N.req('bol');
const D = N.boot();
const db = D.db;

const put = (code, v) => {
  db.prepare("INSERT INTO bols(bol_no,seal_no,verify_code,op_code,version,status,snapshot,lawyer_draft,issued_by,issued_at,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
    .run('DZL-2026-' + code, 'S-' + code, code, 'OP-' + code, v, 'valid', '{}', 0, 'test', '2026-12-29T10:00:00.000Z', 1);
};

const cases = [['فاضي', '', '1'], ['صفر', 0, '1'], ['نص مش رقم', 'abc', '1'], ['نص رقم', '3', '3'], ['رقم', 7, '7'], ['كسر', 2.9, '2']];
for (const [label, v, expected] of cases) {
  const code = 'VC-' + Math.random().toString(36).slice(2, 8).toUpperCase();
  put(code, v);
  let html = '';
  try { html = B.trackPage(code) || ''; } catch (e) { html = ''; }
  const bad = /v\s*undefined|v\s*null|v\s*NaN/i.test(html);
  const m = html.match(/إصدار v([^<\s]+)/);
  const shown = m ? m[1] : '(مش ظاهر)';
  N.ok(!bad, 'إصدار = ' + label + ' ⇒ مفيش «v undefined» في الصفحة', shown);
  N.ok(shown === expected, 'إصدار = ' + label + ' ⇒ بيظهر v' + expected, 'ظهر: ' + shown);
}

// المصدر نفسه: مفيش طباعة مباشرة لـrow.version من غير fallback
const SRC = N.read('bol.js');
N.ok(!/إصدار v\$\{esc\(row\.version\)\}/.test(SRC), 'مفيش طباعة مباشرة لـrow.version في صفحة التتبع');
N.ok(/function bolVer\(/.test(SRC), 'دالة fallback صريحة (bolVer) موجودة');
N.done();
