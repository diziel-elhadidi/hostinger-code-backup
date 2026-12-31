'use strict';
// اختبار المساعد الصوتي (UJ-AI-2) — من غير شبكة ومن غير قاعدة حقيقية.
//   node test/uj-ai-2.test.js
const fs = require('node:fs'); const path = require('node:path'); const Module = require('node:module');
let fails = 0;
const ok = (c, label, extra) => { if (!c) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };
const eq = (g, w, label) => ok(String(g) === String(w), label, `متوقع ${w} · طلع ${g}`);

// ---------- بدائل للموديولات اللي بتفتح قاعدة حقيقية ----------
function stub(file, exports) {
  const p = require.resolve(file);
  const m = new Module(p); m.filename = p; m.loaded = true; m.exports = exports; require.cache[p] = m;
}
const fakeDb = { exec() {}, prepare() { return { get() { return { c: 0 }; }, run() {}, all() { return []; } }; } };
stub('../db', { db: fakeDb, audit: () => {} });
stub('../meta', { entities: {} });
stub('../extras', {});
stub('../assist', { ctxOf: () => ({}), ask: () => ({}), guide: () => null });
stub('../cairoday', { todayISO: () => '2026-12-21' });
delete process.env.GEMINI_API_KEY;
process.env.GEMINI_KEY_FILE = '/nonexistent/gemini-key';
const V = require('../assist-voice');

(async () => {
  // ---------- فلتر النص ----------
  ok(!/https?:/.test(V.cleanSay('شوف https://x.test/a?b=1 بعدين')), 'فلتر النص بيشيل اللينكات');
  ok(!/www\./.test(V.cleanSay('روح www.example.com')), 'بيشيل www');
  ok(!/diziel\.app/.test(V.cleanSay('افتح diziel.app/ops')), 'بيشيل الدومين العريان');
  const long = V.cleanSay('كلمة '.repeat(400));
  ok(long.length <= V.SAY_MAX + 1, 'بيقصّ الرد الطويل عند السقف', String(long.length));
  ok(long.endsWith('…'), 'القص بيبان بعلامة …');

  // ---------- المسارات من غير مفتاح: 503 واضح ----------
  let last = null; const send = (res, code, body) => { last = { code, body }; return true; };
  const nf = (m) => Object.assign(new Error(m || 'not found'), { status: 404 });
  const base = { req: { headers: {} }, res: {}, send, nf, readBody: async () => ({}), u: { id: 1, username: 'admin1', role: 'admin' } };
  const ctxOf = (p, method) => Object.assign({}, base, { p, method, url: new URL('http://x/api/' + p.join('/')) });
  eq(await V.route(ctxOf(['assist', 'voice'], 'POST')), true, 'مسار الصوت مربوط ومسؤول عن /api/assist/voice');
  eq(last.code, 503, 'من غير مفتاح صوت: 503 برسالة واضحة بدل 500', JSON.stringify(last.body));
  ok(/مفتاح|غير مفعّل/.test(last.body.error), 'الرسالة بتقول المفتاح ناقص');
  last = null;
  eq(await V.route(ctxOf(['assist', 'speak'], 'POST')), true, 'مسار النطق مربوط ومسؤول عن /api/assist/speak');
  eq(last.code, 503, 'النطق من غير مفتاح: 503 برسالة واضحة');
  eq(await V.route(ctxOf(['assist', 'menu'], 'GET')), false, 'المسار مش بيمسك طلبات المساعد التانية');

  // ---------- بمفتاح: التحقق من النص قبل أي نداء خارجي ----------
  process.env.GEMINI_API_KEY = 'test-key';
  last = null;
  await V.route(ctxOf(['assist', 'speak'], 'POST'));
  eq(last.code, 400, 'نص فاضي: 400 قبل أي نداء خارجي', JSON.stringify(last.body));
  ok(V.dayCount({ id: 1 }, 'speak') >= 0, 'عدّاد الاستخدام اليومي بيتقرأ من القاعدة');

  // ---------- التوصيل في السيرفر والواجهة ----------
  const root = path.join(__dirname, '..');
  const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
  ok(/require\('\.\/assist-voice'\)\.route/.test(server), 'server.js بينادي assist-voice.route');
  const index = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8');
  ok(/assistant-voice\.js/.test(index), 'الواجهة بتحمّل assistant-voice.js');
  const ui = fs.readFileSync(path.join(root, 'public', 'assistant-voice.js'), 'utf8');
  ok(/dz-assistant-voice/.test(ui), 'واجهة المساعد الصوتي موجودة وبتعرّف نفسها');

  console.log(fails ? `\nFAILED (${fails})` : '\nكل الاختبارات نجحت');
  process.exit(fails ? 1 : 0);
})();
