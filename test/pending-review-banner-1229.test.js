// ٢٩ ديسمبر ٢٠٢٦: الحساب اللي «بانتظار المراجعة» لازم يشوف شريط واضح في شاشته الرئيسية.
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-banner-1229');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { } } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db.js'));
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const src = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
ok(/pending_review: _pendingReview/.test(src) && /String\(p\.approval \|\| ''\) === 'بانتظار الموافقة'/.test(src), '١) السيرفر بيحسب pending_review من approval الطرف');
ok(/pending_review_msg/.test(src) && /حسابك تحت المراجعة — تقدر تعمل طلبك الأول، والموافقة بتوصل قريب\./.test(src), '٢) الرسالة نصها المطلوب بالحرف');
ok(/dz-pending-review/.test(app), '٣) [بنيوي] الواجهة بترسم شريط المراجعة');
ok(/\.\.\.\(reviewBar \? \[reviewBar\] : \[\]\)/.test(app), '٤) [بنيوي] الشريط بيتحط أول عنصر في شاشة العميل');
console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
