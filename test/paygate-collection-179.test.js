'use strict';
// ============================================================================
// GATES-179 — تحصيل العميل بيتحدد بنص عربي في SQL
//
// الورقة (٢٨ ديسمبر ٢٠٢٦): الاستعلام في `paygate.js` كان بيقارن نص عربي جوّه SQL
// (`type='تحصيل من عميل' … review='معتمد'`). المطلوب: الاستعلام يرجّع الحالة الخام،
// والقرار ينتقل لـJS عبر `resolveStatusKey` في دالة واحدة `clientCollectionDue`.
//
// التشغيل: node test/paygate-collection-179.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-gates179');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const PG = require('../paygate');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'paygate.js'), 'utf8');
// ٣٠/١٢/٢٠٢٦ (DELIVERY-GATE-IGNORES-LEDGER-COLLECTIONS): المستحق بقى = مستحق العميل زي الفاتورة (cinv)، والسيناريو هنا بيحدد ١٠٠٠ صريحة
const op = (status, extra) => Object.assign({ code: 'OP-179', status: status, client_price: 1000, cinv: 1000, c_cur: 'جنيه' }, extra || {});
// على الأصل الدالة مش موجودة — النداء لازم يفشل كفحص، مش يوقّع التست كله
const due = (o, p) => (typeof PG.clientCollectionDue === 'function' ? PG.clientCollectionDue(o, p) : { ok: null, code: 'MISSING', due: null, known: null, message_ar: '' });

console.log('== GATES-179: دالة القرار الواحدة ==');
ok('GATES-179 clientCollectionDue مصدَّرة', typeof PG.clientCollectionDue === 'function');
let r = due(op('تم التسليم'), { collected: 400 });
ok('GATES-179 مسلّمة والمسدد أقل ⇒ مسموح والمستحق = الفرق', r.ok === true && r.code === 'DUE' && r.due === 600, r);
r = due(op('تم التسليم'), { collected: 1000 });
ok('GATES-179 مسلّمة والمسدد كامل ⇒ مفيش مستحق', r.ok === false && r.code === 'NOTHING_DUE' && r.due === 0, r);
r = due(op('جاري التنفيذ'), { collected: 0 });
ok('GATES-179 قيد التنفيذ ⇒ مرفوض (لسه ما اتسلّمتش)', r.ok === false && r.code === 'COLLECT_NOT_DELIVERED', r);
r = due(op('ملغاة'), { collected: 0 });
ok('GATES-179 ملغية ⇒ مفيش تحصيل', r.ok === false && r.code === 'NO_COLLECTION_CANCELLED', r);
r = due(op('مقفلة مالياً'), { collected: 1000 });
ok('GATES-179 مقفلة والمسدد كامل ⇒ مفيش مستحق', r.ok === false && r.code === 'NOTHING_DUE', r);
r = due(op('حالة مخترعة'), { collected: 0 });
ok('GATES-179 حالة غير معروفة ⇒ ممنوع وتسجيل (فشل مغلق)', r.ok === false && r.code === 'UNKNOWN_STATUS' && r.known === false, r);
r = due(op('delivered'), { collected: 250 });
ok('GATES-179 المفتاح اللاتيني مقبول زي العربي', r.ok === true && r.due === 750, r);
ok('GATES-179 رسالة العميل مفيهاش سعر عربية ولا تأمين ولا تليفون سواق', !/سعر عربية|تأمين|تليفون/.test(String(r.message_ar)), r.message_ar);

console.log('== GATES-179: القرار خرج من SQL ==');
const sqlArabic = SRC.split('\n').filter((ln) => /\bWHERE\b/.test(ln) && /[\u0600-\u06FF]/.test(ln));
ok('GATES-179 مفيش نص عربي في أي شرط SQL بالموديول', sqlArabic.length === 0, sqlArabic.join(' | ').slice(0, 200));
// ١ يناير ٢٠٢٧ (PAY-LEDGER-LINK): الاستعلام زوّد عمود source_ref للربط مع bol_payments — نفس الحالة الخام زي ما هي.
ok('GATES-179 الاستعلام بيرجّع الحالة الخام (type/review/void)', /SELECT operation, offer, net, currency, type, review, void(, source_ref)? FROM ledger/.test(SRC));
ok('GATES-179 القرار على مفتاح الحالة مش على النص', /resolveStatusKey\(r\.review\)\.key === 'approved'/.test(SRC));
ok('GATES-179 مفيش نسخة تانية من دالة التحويل في paygate', !/function\s+resolveStatusKey/.test(SRC));

console.log('== GATES-179: المتحصل المعتمد لسه بنفس المعنى ==');
const comp = { maps: { ops: new Map([['OP-179', op('تم التسليم')]]), off: new Map() }, R: { operations: [op('تم التسليم')] } };
const paid = PG.paidFor(comp, 'OP-179');
ok('GATES-179 paidFor بيرجع نفس شكل النتيجة (own/offer_level/share/collected)', ['own', 'offer_level', 'share', 'collected'].every((k) => typeof paid[k] === 'number'), paid);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
