'use strict';
// test/docsgate-catch-opens-gate.test.js — DOCSGATE-CATCH-OPENS-GATE
//
// البند: «catch في docgate بيفتح البوابة».
// العيب: server.js:1328 — try { g = require('./docscore').gate(kind, c); } catch (e) { return; }
// أي خطأ في حساب التوثيق كان بيطلع من الدالة بصمت ⇒ البوابة بتتفتح والإسناد بيعدي.
//
// الإصلاح: docscore.gateStrict() — الخطأ بيقفل البوابة، بيتسجل في التدقيق، والطلب بيترفض.
// بيفشل على الكود القديم (مفيش gateStrict) وبينجح بعد الإصلاح.
const fs = require('node:fs');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('docgate');
const DS = require('../docscore');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };

ok(typeof DS.gateStrict === 'function', '١) فيه بوابة صارمة (docscore.gateStrict)');

let threw = null;
try { DS.gateStrict('trucks', 'TRK-X', () => { throw new Error('db is locked'); }); } catch (e) { threw = e; }
ok(!!threw, '٢) خطأ الحساب بيرمي (مابيعديش بصمت)', threw && String(threw.message).slice(0, 80));
ok(threw && Number(threw.status) === 400, '٣) الرفض بكود ٤٠٠', threw && threw.status);
ok(threw && threw.code === 'DOCGATE_ERROR', '٤) الرفض معروف بكوده (DOCGATE_ERROR)', threw && threw.code);
ok(threw && /الإسناد متوقف/.test(String(threw.message)), '٥) الرسالة بتقول إن الإسناد متوقف', threw && String(threw.message).slice(0, 100));

const aud = H.db.prepare("SELECT count(*) n FROM audit WHERE action='docgate_error'").get() || { n: 0 };
ok(Number(aud.n) > 0, '٦) خطأ البوابة مسجّل في التدقيق', aud.n);

const r = DS.gateStrict('trucks', 'TRK-NONE', () => ({ ok: false, score: 10, min: 70, missing: ['التأمين'] }));
ok(r && r.ok === false && r.min === 70, '٧) النتيجة العادية بترجع زي ما هي', JSON.stringify(r).slice(0, 100));
ok(DS.gateStrict('trucks', '', () => { throw new Error('x'); }) === null, '٨) كود فاضي مابيشغّلش البوابة');

const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(/require\('\.\/docscore'\)\.gateStrict\(kind, c\)/.test(srv), '٩) server.js بيستخدم gateStrict');
ok(!/catch \(e\) \{ return; \}\s*\n\s*if \(!g \|\| g\.ok !== false\) return;/.test(srv), '١٠) الـcatch اللي كان بيفتح البوابة اتشال');

H.done();
