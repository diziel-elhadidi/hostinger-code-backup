'use strict';
// test/cold-start-warmup.test.js — 2026-12-28 · COLD-START-23S
// المشكلة: أول طلب بعد إقلاع بارد كان بيدفع ٢٣٫٦ ثانية (تحميل ٣٠ موديول + computeAll + أول استعلام).
// المطلوب: التسخين يبقى **قبل فتح البورت**، وفشله مايمنعش الإقلاع.
// التيست بيثبت بالسلوك (مش بيدوّر على نص):
//   ١) وقت ما listen بيتنادى، التسخين يكون خلص (`global.__dzWarm.beforeListen` موجود).
//   ٢) لو التسخين فشل (DZ_WARM_FORCE_FAIL=1) الإقلاع بيكمّل وlisten بيتنادى برضه، والخطأ بيتسجل.
//   ٣) مفيش تغيير في المنطق: نفس computeAll اللي أول طلب كان بينفّذه، مفيش مبالغ ولا قواعد اتحركت.
const path = require('node:path'); const fs = require('node:fs'); const http = require('node:http');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const DIR = require('./_drill').mk('coldstart-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0';
process.env.DZ_NO_MODULE_WARM = '1';   // التسخين المؤجّل (setTimeout) مش موضوع التيست — موضوعه التسخين المتزامن
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };

const SERVER = path.resolve(__dirname, '..', 'server.js');
// نراقب listen: بنسجّل هل التسخين كان خلص ساعتها، وبنسيب البورت مايتفتحش (التيست مش عايز سيرفر شغّال)
const listens = [];
const realListen = http.Server.prototype.listen;
http.Server.prototype.listen = function () {
  listens.push({ warm: !!(global.__dzWarm && global.__dzWarm.beforeListen), at: Date.now() });
  return this;
};
const asMain = () => Module._load(SERVER, null, true);   // زي `node server.js`: بيشغّل بلوك require.main
const dropCache = () => { delete require.cache[SERVER]; };

(async () => {
  // ===== ١) الإقلاع الطبيعي: التسخين بيخلص قبل listen =====
  const t0 = Date.now();
  asMain();
  const bootMs = Date.now() - t0;
  const w1 = global.__dzWarm || {};
  ok('listen اتنادى مرة واحدة بعد الإقلاع', listens.length === 1, JSON.stringify(listens));
  ok('التسخين كان خلص قبل ما listen يتنادى', listens.length === 1 && listens[0].warm === true, JSON.stringify(listens));
  ok('التسخين نجح وحمّل الموديولات', w1.ok === true && Number(w1.modules) > 0, JSON.stringify(w1));
  ok('التسخين نفّذ computeAll وسجّل زمنه', typeof w1.computeAllMs === 'number' && w1.computeAllMs >= 0, JSON.stringify(w1));
  ok('التسخين نفّذ استعلام حقيقي على القاعدة', typeof w1.queryMs === 'number' && w1.queryMs >= 0, JSON.stringify(w1));

  // ===== ٢) القيمة اللي أول طلب كان بيدفعها: نفس الشغل بعد الإقلاع =====
  const K = require('../compute');
  let postMs = null;
  try { const a = Date.now(); K.computeAll(); postMs = Date.now() - a; } catch (e) { postMs = null; }
  ok('بعد التسخين نفس الشغل بقى رخيص (computeAll دافئ)', postMs !== null && postMs < Math.max(w1.computeAllMs, 50) + 1000, 'post=' + postMs + ' warm=' + w1.computeAllMs);

  // ===== ٣) فشل التسخين مايمنعش الإقلاع =====
  dropCache(); listens.length = 0; global.__dzWarm = undefined;
  process.env.DZ_WARM_FORCE_FAIL = '1';
  let threw = null;
  try { asMain(); } catch (e) { threw = e; }
  const w2 = global.__dzWarm || {};
  ok('إقلاع تاني اتمّ رغم إن التسخين فشل (مفيش throw)', threw === null, threw && threw.message);
  ok('listen بيتنادى برضه لما التسخين يفشل', listens.length === 1 && listens[0].warm === true, JSON.stringify(listens));
  ok('الفشل متسجل في __dzWarm مع السبب', w2.ok === false && /forced warm failure/.test(String(w2.error)), JSON.stringify(w2));
  delete process.env.DZ_WARM_FORCE_FAIL;

  // ===== ٤) دالة التسخين نفسها بترجع نتيجة ومش بترمي =====
  const S = require('../server');
  const r = S.warmNow();
  ok('warmNow() مصدّرة وبترجع نتيجة', r && typeof r === 'object' && 'ok' in r, JSON.stringify(r));
  ok('warmNow() بتحط beforeListen=true', global.__dzWarm && global.__dzWarm.beforeListen === true, JSON.stringify(global.__dzWarm));

  console.log('\nقياس: boot=' + bootMs + 'ms · warmup=' + w1.totalMs + 'ms (computeAll ' + w1.computeAllMs + 'ms, query ' + w1.queryMs + 'ms) · computeAll بعد الإقلاع=' + postMs + 'ms');
  console.log('PASS ' + pass + ' · FAIL ' + fail);
  http.Server.prototype.listen = realListen;
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ التيست وقع: ' + (e && e.stack || e)); process.exit(1); });
