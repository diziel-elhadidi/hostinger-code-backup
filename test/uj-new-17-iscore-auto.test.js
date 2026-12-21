'use strict';
// test/uj-new-17-iscore-auto.test.js — UJ-NEW-17: الربط الآلي مع I-Score (أمر main، ٢١ ديسمبر ٢٠٢٦)
//   node test/uj-new-17-iscore-auto.test.js
// المطلوب: بدل الإدخال اليدوي (good/fair/bad) في creditscore.js: سحب آلي من I-Score وتخزينه مع وقته،
// والتقييم يقراه. والقاعدة الحاكمة: مقفول = ٤٠٩ «مش متاحة دلوقتي» · مفتوح بلا اعتماد = ٤٠٩ بقايمة الناقص بالاسم.
// مفيش شبكة في التيست: fetch محقون.
const { boot } = require('./_extgates-boot');
const fs = require('node:fs'), path = require('node:path');
let fails = 0, checks = 0;
const ok = (c, l, x) => { checks++; if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } };
const { db, EXT, ROOT, DIR, D } = boot('uj17iscore');
(async () => {
  const ISC = require('../iscore-client');
  const CS = require('../creditscore');

  ok(EXT.enabled('ISCORE') === false, 'مفتاح I-Score مقفول افتراضيًا');
  ok(ISC.configured() === false, 'الربط مش متظبط (مفيش عنوان ولا مفتاح)');
  let out = null;
  await CS.route({ req: {}, res: {}, url: new URL('http://x/api/credit-score/iscore-refresh'), p: ['credit-score', 'iscore-refresh'], method: 'POST', u: { role: 'admin', username: 'boss' }, send: (r, s, b) => { out = { s, b }; return true; }, readBody: async () => ({ client: 'C1' }), bad: (m) => { throw new Error(m); }, forbid: (m) => { throw new Error(m); } });
  ok(!!out && out.s === 409 && out.b.code === 'FEATURE_NOT_AVAILABLE', 'مقفول → ٤٠٩ برسالة «مش متاحة»', JSON.stringify(out));
  ok(/مش متاحة/.test(out.b.error) && /not available yet/i.test(out.b.error_en), 'الرسالة عربي + إنجليزي');

  EXT.set('ISCORE', true, 'boss');
  out = null;
  await CS.route({ req: {}, res: {}, url: new URL('http://x/api/credit-score/iscore-refresh'), p: ['credit-score', 'iscore-refresh'], method: 'POST', u: { role: 'admin', username: 'boss' }, send: (r, s, b) => { out = { s, b }; return true; }, readBody: async () => ({ client: 'C1' }), bad: (m) => { throw new Error(m); }, forbid: (m) => { throw new Error(m); } });
  ok(!!out && out.s === 409 && out.b.code === 'ISCORE_NOT_CONFIGURED', 'مفتوح بلا اعتماد → ٤٠٩ ISCORE_NOT_CONFIGURED', JSON.stringify(out));
  const miss = (out.b.missing || []).join(' | ');
  ok(/api_url/.test(miss) && /submit_path/.test(miss) && /result_path/.test(miss) && /API_KEY/.test(miss), 'الناقص مسمّى: عنوان + مسارات + المفتاح', miss);
  ok(/not configured yet/i.test(out.b.error_en), 'رسالة الناقص ليها نسخة إنجليزية');

  D.setSetting('iscore_cfg', { api_url: 'https://iscore.example/api', submit_path: '/enquiry', result_path: '/result/:id', good_min: 650, fair_min: 500, max_age_days: 30 });
  process.env.ISCORE_API_KEY = 'test-key';
  ok(ISC.configured() === true, 'الربط بقى متظبط (عنوان + مسارات + مفتاح)');
  const calls = [];
  const fake = async (url, opt) => {
    calls.push(String(url));
    if (String(url).endsWith('/enquiry')) return { ok: true, status: 200, json: async () => ({ request_id: 'REQ-9' }) };
    return { ok: true, status: 200, json: async () => ({ score: 700, grade: 'A' }) };
  };
  const rec = await ISC.refresh('C1', { username: 'boss' }, { party: { national_id: '29001011234567' }, fetchImpl: fake });
  ok(rec && rec.score === 700 && rec.band === 'good', 'السحب رجّع ٧٠٠ = شريحة جيدة', JSON.stringify(rec));
  ok(calls.length === 2 && calls[0].endsWith('/enquiry') && calls[1].includes('/result/REQ-9'), 'اتنين نداءات: تقديم ثم نتيجة بالمعرّف', calls.join(' , '));
  const saved = ISC.of('C1');
  ok(!!saved && saved.score === 700 && saved.request_id === 'REQ-9', 'النتيجة اتخزنت بمعرّف الطلب');
  ok(saved.stale === false, 'النتيجة لسه حديثة (مش قديمة)');
  const aud = db.prepare("SELECT \"user\" AS actor, action FROM audit WHERE action='iscore_refresh' ORDER BY id DESC LIMIT 1").get();
  ok(!!aud && aud.actor === 'boss', 'السحب متسجل في التدقيق باسم اللي عمله');

  ok(ISC.band(700) === 'good' && ISC.band(550) === 'fair' && ISC.band(400) === 'bad', 'حدود الشريحة بتتحول صح');
  const src = fs.readFileSync(path.join(ROOT, 'creditscore.js'), 'utf8');
  ok(/iscore_source/.test(src) && /Object\.assign\(\{\}, answers, \{ iscore: auto\.band \}\)/.test(src), 'التقييم بيستخدم الشريحة الآلية في الحساب');
  ok(/credit_iscore/.test(fs.readFileSync(path.join(ROOT, 'iscore-client.js'), 'utf8')), 'الإجابات المخزنة ما اتغيّرتش — التخزين في مفتاح منفصل credit_iscore');

  let e1 = null; try { await ISC.refresh('C2', { username: 'boss' }, { party: {}, fetchImpl: fake }); } catch (e) { e1 = e; }
  ok(!!e1 && e1.code === 'ISCORE_NO_ID', 'عميل بلا رقم قومي → ISCORE_NO_ID برسالة مفهومة', e1 && e1.message);
  let e2 = null; try { await ISC.refresh('C3', { username: 'boss' }, { party: { national_id: '1' }, fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }) }); } catch (e) { e2 = e; }
  ok(!!e2 && e2.code === 'ISCORE_SUBMIT_FAILED', 'رفض المزود → ISCORE_SUBMIT_FAILED', e2 && e2.message);

  const SRV = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const known = (SRV.match(/const KNOWN = \[([\s\S]*?)\];/) || ['', ''])[1];
  ok(known.indexOf("'iscore_cfg'") >= 0, 'iscore_cfg في قايمة KNOWN');
  ok(SRV.indexOf("'iscore_cfg' in b") >= 0 && /إعدادات ربط I-Score لمدير النظام فقط/.test(SRV), 'iscore_cfg ليه معالج أدمن فقط');

  EXT.set('ISCORE', false, 'boss');
  fs.rmSync(DIR, { recursive: true, force: true });
  console.log(fails ? '\nFAILED uj-new-17 — ' + fails + '/' + checks : '\nOK uj-new-17 — ' + checks + '/' + checks + ' فحص: I-Score بقى سحب آلي (تقديم + نتيجة + تخزين + تدقيق)، مقفول برسالة، ومفتوح بلا تعاقد بيقول الناقص بالاسم');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + e.stack); process.exit(1); });
