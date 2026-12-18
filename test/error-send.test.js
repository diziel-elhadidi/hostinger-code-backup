'use strict';
// ============================================================================
// test/error-send.test.js — بند تدقيق النصوص ٣: ردود الخطأ المباشرة (res.end) بالعربي والإنجليزي
//   node test/error-send.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const { sendErr } = require('../httperr');

// ---------- ١) الشكل اللي بيطلع ----------
function fakeRes() {
  const out = { status: null, headers: null, body: null, ended: false };
  return { out, writeHead(s, h) { out.status = s; out.headers = h; }, end(b) { out.body = b; out.ended = true; } };
}
let r = fakeRes();
sendErr(r, 404, 'الملف غير موجود', 'File not found');
const j = JSON.parse(r.out.body);
ok(r.out.status === 404, 'بيسجل كود الحالة الصح', r.out.status);
ok(j.error === 'الملف غير موجود', 'فيه النسخة العربية');
ok(j.error_en === 'File not found', 'فيه النسخة الإنجليزية');
ok(/application\/json/.test(r.out.headers['Content-Type']), 'الرد JSON بترميز utf-8');

// ---------- ٢) مفيش إنجليزي: بيرجع العربي (مش فاضي) ----------
r = fakeRes(); sendErr(r, 400, 'خطأ عربي');
ok(JSON.parse(r.out.body).error_en === 'خطأ عربي', 'من غير نسخة إنجليزية: error_en بترجع العربي');

// ---------- ٣) بيانات زيادة وهيدرات ----------
r = fakeRes(); sendErr(r, 403, 'محتاج رابط', 'Needs a link', { extra: { gate: true, need_gate: true }, headers: { 'X-Robots-Tag': 'noindex, nofollow' } });
const j3 = JSON.parse(r.out.body);
ok(j3.gate === true && j3.need_gate === true, 'البيانات الزيادة بتتحفظ (gate/need_gate)');
ok(r.out.headers['X-Robots-Tag'] === 'noindex, nofollow', 'الهيدرات الزيادة بتتحفظ');

// ---------- ٤) 429 مع Retry-After ----------
r = fakeRes(); sendErr(r, 429, 'محاولات كثيرة', 'Too many attempts', { headers: { 'Retry-After': '60' } });
ok(r.out.status === 429 && r.out.headers['Retry-After'] === '60', '٤٢٩ بيطلع مع Retry-After');

// ---------- ٥) res واقع في مشكلة: مش بيكسر ----------
const broken = { writeHead() { throw new Error('boom'); }, end() { throw new Error('boom2'); } };
let threw = false; try { sendErr(broken, 500, 'خطأ', 'Error'); } catch (e) { threw = true; }
ok(threw === false, 'لو الرد نفسه فشل، الدالة ما بترميش');

// ---------- ٦) المواضع اتحولت ----------
const server = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const docs = fs.readFileSync(path.join(ROOT, 'documents.js'), 'utf8');
const convo = fs.readFileSync(path.join(ROOT, 'convo.js'), 'utf8');
const dc = fs.readFileSync(path.join(ROOT, 'doccenter.js'), 'utf8');
ok(/require\('\.\/httperr'\)/.test(server), 'server.js بيستورد sendErr');
ok(/require\('\.\/httperr'\)/.test(docs), 'documents.js بيستورد sendErr');
ok((server.match(/sendErr\(res, /g) || []).length >= 8, 'server.js فيه ٨ ردود على الأقل بقت sendErr', 'العدد: ' + (server.match(/sendErr\(res, /g) || []).length);
ok(/sendErr\(res, 404, 'الملف غير موجود على الخادم'/.test(docs), 'documents.js: الرد ٤٠٤ بقى sendErr');
ok(/error_en: 'The provider rejected the request/.test(convo), 'convo.js: خطأ المزوّد بقى له نسخة إنجليزية');
ok(/error_en: 'Could not reach the provider'/.test(convo), 'convo.js: خطأ الوصول بقى له نسخة إنجليزية');
ok(/error_en: 'Could not render the screens'/.test(dc), 'doccenter.js: خطأ الشاشات بقى له نسخة إنجليزية');

// ---------- ٧) مفيش رد JSON عربي من غير إنجليزي في الملفات دي ----------
const arRe = /[\u0600-\u06FF]/;
const bad = [];
for (const f of ['server.js', 'documents.js', 'doccenter.js', 'convo.js', 'adhan.js']) {
  const lines = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n');
  lines.forEach((ln, i) => {
    // بس الردود المباشرة (res.end) — أي رد بيمر على send() بياخد error_en تلقائي من server.js:166
    if (/res\.end\(/.test(ln) && /\{ *error: *'/.test(ln) && arRe.test(ln) && !/error_en/.test(ln) && !/sendErr/.test(ln)) bad.push(f + ':' + (i + 1));
  });
}
ok(bad.length === 0, 'مفيش رد JSON عربي من غير error_en في الملفات دي', bad.slice(0, 5).join(' · '));

console.log(fails ? `\n${fails} فشل` : '\nكله نجح');
process.exit(fails ? 1 : 0);
