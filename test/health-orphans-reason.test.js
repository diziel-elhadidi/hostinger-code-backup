'use strict';
// ============================================================================
// test/health-orphans-reason.test.js — ٢٣ ديسمبر ٢٠٢٦
// سبب فحص orphans كان بيطلع 'orphans:warn' ومش بيفرّق بين «فيه أورفانز فعلًا»
// و«الاستعلام وقع». الفحص ده يثبت: (١) الاستثناء بقى معلّم err، (٢) السبب
// بقى بيشيل العدّادين أو :err، (٣) مفيش تغيير في منطق الفحص نفسه.
//   node test/health-orphans-reason.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const H = require('../health');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

// ١) قاعدة بيانات بترمي → warn معلّم بـerr (مش warn مبهمة)
const bad = { db: { prepare() { throw new Error('no such table: parties'); } } };
const r1 = H._checks.orphansCheck(bad);
ok(r1.status === 'warn', 'استثناء = warn', r1.status);
ok(r1.err === true, 'الاستثناء معلّم err:true');
ok(/^orphans: /.test(String(r1.error || '')), 'الرسالة بتبدأ بـorphans:', r1.error);

// ٢) قاعدة بيانات سليمة بترجّع صفر → up مع العدّادين
const good = { db: { prepare(sql) {
  return { all: () => [], get: () => ({ n: 0 }) };
} } };
const r2 = H._checks.orphansCheck(good);
ok(r2.status === 'ok', 'مفيش أورفانز = ok (مش up — serve بيفلتر بـ!== ok)', r2.status);
ok(r2.orphan_party_codes === 0 && r2.accounts === 0, 'العدّادين موجودين في النتيجة');

// ٣) صياغة السبب في serve() — العدّادين أو :err
const SRC = fs.readFileSync(path.join(__dirname, '..', 'health.js'), 'utf8');
ok(/k === 'orphans' && typeof c\.orphan_party_codes === 'number'/.test(SRC), 'السبب بيشيل العدّادين لأورفانز');
ok(/c && c\.err \? ':err'/.test(SRC), 'السبب بيقول :err للاستثناء');

// ٤) التسجيل مرة واحدة — مفيش سطر لوج لكل طلب
ok(/_orphErrOnce !== _m/.test(SRC), 'الاستثناء بيتسجل مرة واحدة لكل رسالة');

// ٥) المنطق ما اتغيّرش: استثناء السواقين لسه موجود
ok(/NOT \(u\.role='driver' AND EXISTS \(SELECT 1 FROM drivers d WHERE d\.code=u\.party\)\)/.test(SRC), 'استثناء السواقين زي ما هو (drivers مش parties)');

console.log('\nHEALTH-ORPHANS-REASON: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
