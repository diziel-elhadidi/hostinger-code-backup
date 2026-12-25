'use strict';
// ============================================================================
// test/uj-aqo-8.test.cjs — UJ-AQO-8.3: قاعدة قبول الملاك (مستندات إجبارية قبل القبول)
//   نوع الإقفال: **بدليل وجود** — الكوميت 3a1f3c8 بيضيف تيستات بس («مفيش كود جديد»)؛ المحرك
//   candrules.js موجود في الأب 13cfbd3d (`git show 3a1f3c8^:candrules.js` فيه قواعد المالك الإجبارية).
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const stmt = { get: () => null, all: () => [], run: () => ({}) };
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db: { prepare: () => stmt, exec: () => {} }, getSettings: () => ({}), setSetting: () => {}, audit: () => {}, now: () => '2026-12-25T00:00:00Z', noTest: () => '' } };

let CR = null, err = null;
try { CR = require('../candrules'); } catch (e) { err = e; }
ok(!!CR, 'UJ-AQO-8: محرك قواعد القبول موجود', err && err.message);
ok(CR && typeof CR.canAccept === 'function', 'UJ-AQO-8: canAccept موجودة (القبول من بوابة واحدة)', CR && typeof CR.canAccept);
ok(CR && typeof CR.evaluate === 'function', 'UJ-AQO-8: evaluate موجودة', CR && typeof CR.evaluate);

const SRC = fs.readFileSync(path.join(__dirname, '..', 'candrules.js'), 'utf8');
ok(/'supplier', 'فرد', 'mandatory', 'doc_ok'/.test(SRC), 'UJ-AQO-8: قاعدة إجبارية للمالك (فرد) على مستنداته', null);
ok(/بطاقة الرقم القومي معتمدة \(مالك\)/.test(SRC), 'UJ-AQO-8: المستند الإجباري مسمّى (بطاقة الرقم القومي — مالك)', null);
ok(/rخصة عربية|رخصة عربية/.test(SRC), 'UJ-AQO-8: رخصة العربية من مستندات المالك', null);

// القبول بيمر على التقييم: طلب مش موجود ⇒ رفض صريح مش قبول
let r = null, e2 = null;
try { r = CR.canAccept(999999); } catch (e) { e2 = e; }
ok(!e2 && r && r.ok === false, 'UJ-AQO-8: طلب مش موجود ⇒ مفيش قبول (مش قبول صامت)', e2 ? String(e2.message).slice(0, 80) : r);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
