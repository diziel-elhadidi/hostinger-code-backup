'use strict';
// ============================================================================
// test/REQ-NEW-01-DRAFT-CODE.test.js — كود مسودة مش موجود ميقفلش الطلب
// (١ يناير ٢٠٢٧: POST /api/portal/requests رجّع ٤٠٠ «رقم الطلب غير معروف.» بعد ما العميل كمّل
//  ٦ خطوات — لأن الكود اللي في الذاكرة مالهوش صف. القرار بقى: كود غريب = طلب جديد.)
// التشغيل: node test/REQ-NEW-01-DRAFT-CODE.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-reqnew01');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const P = require('../portal');
const D = P.draftDecision;
ok(typeof D === 'function', '١) draftDecision موجودة ومصدّرة');

ok(D(null, '').use === false && D(null, '').reason === 'new', '٢) من غير كود ⇒ طلب جديد', D(null, ''));
const missing = D(null, 'OF-9999');
ok(missing.use === false && missing.reason === 'missing' && !missing.error, '٣) كود مش موجود ⇒ طلب جديد مش خطأ (دي كانت الـ٤٠٠)', missing);
const sent = D({ status: 'جديد' }, 'OF-1');
ok(sent.use === false && !!sent.error && sent.reason === 'already_sent', '٤) طلب اتبعت خلاص ⇒ يرفض برسالته', sent);
const draft = D({ status: 'مسودة' }, 'OF-1');
ok(draft.use === true && draft.reason === 'draft', '٥) مسودة موجودة ⇒ بنكمّل عليها', draft);

// الحارس: مسار الإرسال مبقاش يرمي ٤٠٠ على كود مش موجود
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const idx = SRC.indexOf("if (!draftRow) throw bad('رقم الطلب غير معروف.')");
ok(idx < 0, '٦) الـ٤٠٠ القديم اتشال من مسار الإرسال');
ok(SRC.indexOf('draftDecision(draftRow') > 0, '٧) مسار الإرسال بيستخدم draftDecision');

console.log('\nREQ-NEW-01-DRAFT-CODE: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
