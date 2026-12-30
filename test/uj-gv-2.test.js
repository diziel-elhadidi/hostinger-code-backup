'use strict';
// uj-gv-2.test.js — UJ-GV-2 «حصص الشركاء» (WP-27) — سجل تغيّر الحصص عبر الزمن
// كل تعديل على الحصص بيتحفظ بنسخته قبل وبعد، بمين عمله وسببه — مفيش تعديل بيضيع ومفيش حصة بتتغيّر من غير أثر.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const S = require(path.join(ROOT, 'partnershares'));
const admin = { username: 'boss', role: 'admin' };
const A = [{ partner_code: 'P-1', partner_name: 'محمد', pct: 60 }, { partner_code: 'P-2', partner_name: 'شريك', pct: 40 }];
const B = [{ partner_code: 'P-1', partner_name: 'محمد', pct: 70 }, { partner_code: 'P-2', partner_name: 'شريك', pct: 30 }];
const C = [{ partner_code: 'P-1', partner_name: 'محمد', pct: 50 }, { partner_code: 'P-2', partner_name: 'شريك', pct: 30 }, { partner_code: 'P-3', partner_name: 'شريك جديد', pct: 20 }];

ok(S.history().length === 0, 'قبل أي تعديل: السجل فاضي', S.history().length);
S.setShares(A, Object.assign({}, admin, { reason: 'التأسيس' }));
S.setShares(B, Object.assign({}, admin, { reason: 'اتفاق ديسمبر' }));
const h = S.history();
ok(h.length === 2, 'تعديلين = سطرين في السجل', h.length);
ok(h[0].after_total === 100 && h[1].after_total === 100, 'كل نسخة مجموعها ١٠٠٪', h.map((x) => x.after_total));
ok(h[0].reason === 'اتفاق ديسمبر' && h[1].reason === 'التأسيس', 'السبب متسجل على كل تعديل', h.map((x) => x.reason));
ok(h[0].by === 'boss', 'ومين عمل التعديل متسجل', h[0].by);
const after0 = h[0].after.map((r) => r.pct).sort().join('/'), before0 = h[0].before.map((r) => r.pct).sort().join('/');
ok(after0 === '30/70' && before0 === '40/60', 'الأحدث فيه «بعد» التعديل الجديد و«قبل» اللي قبله', { after0, before0 });
ok(h[1].before.length === 0 && h[1].before_total === 0, 'أول تعديل: مفيش «قبل»', h[1].before);
S.setShares(C, Object.assign({}, admin, { reason: 'دخول شريك جديد' }));
ok(S.history().length === 3, 'التالت بيتضاف مش بيستبدل السجل (append-only)', S.history().length);
ok(S.history(2).length === 2, 'القراءة بتحدد عدد السطور', S.history(2).length);
ok(S.history()[0].after.length === 3 && S.history()[0].after_total === 100, 'دخول شريك جديد بيتسجل بالثلاثة والمجموع ١٠٠', S.history()[0].after);
ok(S.list().length === 3, 'والقايمة الحالية فيها التلاتة', S.list().length);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
