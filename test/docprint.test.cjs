'use strict';
// TEST-FIXTURE-FILTER-OFF-1227 (قرار محمد ٢٧ ديسمبر، عبر main): التيست بيعمل صفوف is_test كفيكستشر،
// والفلتر شغال افتراضيًا زي برود — فلازم يتقفل جوه الملف ده بس عشان يقدر يقرا اللي عمله.
// الران كله بيفضل بفلتر شغال (run-all.js زي الأصل) — الإطفاء محلي على مستوى الملف.
process.env.FORCE_TEST_FILTER = '0';
// test/docprint.test.cjs — UJ-CLOSE-03: إثبات التسليم · تصريح الدخول · سند العهدة
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-dp-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }
const D = require('../db');
const DP = require('../docprint');

const pod = DP.podHtml({ code: 'OP-2026-001', client_name: 'شركة الدلتا', plate: 'أ ب ج 1234', driver_name: 'محمد سيد', delivery_date: '2026-12-19', closed_at: '2026-12-19T10:00:00Z', proof_by_role: 'driver', proof_at: '2026-12-19T09:50:00Z', cargo_condition_delivery: 'سليمة' });
ok(pod.includes('إثبات تسليم البضاعة'), 'POD: العنوان');
ok(pod.includes('OP-2026-001') && pod.includes('شركة الدلتا') && pod.includes('أ ب ج 1234'), 'POD: بيانات النقلة والعربية');
ok(pod.includes('مندوب ديزل') && pod.includes('المستلم'), 'POD: خانات التوقيع');
ok(!/undefined/.test(pod), 'POD: مفيش undefined');
ok(pod.includes('dir="rtl"'), 'POD: عربي RTL');

const podBad = DP.podHtml({ code: 'OP-X' });
ok(podBad.includes('المستند ناقص'), 'POD: بيقول صريح إن البيانات ناقصة', podBad.includes('مفيش إثبات تسليم') ? 'ok' : 'no');

const perm = DP.permitHtml({ code: 'PM-001', op_code: 'OP-2026-001', site: 'مصنع العاشر', plate: 'أ ب ج 1234', driver_name: 'محمد سيد', from_date: '2026-12-18', to_date: '2026-12-20', status_label: 'ساري' });
ok(perm.includes('تصريح دخول') && perm.includes('PM-001') && perm.includes('مصنع العاشر'), 'PERMIT: العنوان والجهة');
ok(perm.includes('20/12/2026'), 'PERMIT: تاريخ الانتهاء dd/mm/yyyy');
ok(!perm.includes('التصريح ناقص'), 'PERMIT: مفيش تحذير نقص لما البيانات كاملة');

const cust = DP.custodyHtml({ code: 'CU-001', date: '2026-12-19', operation: 'OP-2026-001', amount: 5000, side: 'العميل والمورد', method: 'كاش', received_by: 'محمد سيد', state: 'سارية' });
ok(cust.includes('سند عهدة') && cust.includes('CU-001'), 'CUSTODY: العنوان');
ok(cust.includes('5,000.00'), 'CUSTODY: المبلغ منسّق', (cust.match(/\d[\d,]*\.\d\d/) || [''])[0]);
ok(cust.includes('الحسابات'), 'CUSTODY: توقيع الحسابات');
ok(!cust.includes('المبلغ غير مسجّل'), 'CUSTODY: مفيش تحذير لما المبلغ موجود');

// التوجيه
const op = D.insert('operations', { client: 'CD-001', status: 'مقفلة مالياً' }, 't');
D.db.prepare('UPDATE operations SET closed_at=?, proof_at=?, proof_doc_id=?, proof_by_role=? WHERE code=?').run('2026-12-19T10:00:00Z', '2026-12-19T09:50:00Z', 7, 'driver', op);
const r1 = DP.render('pod', op);
ok(r1.ok && r1.html.includes('إثبات تسليم'), 'render(pod) على نقلة حقيقية');
const r2 = DP.render('pod', 'OP-NOPE');
ok(!r2.ok && r2.status === 404, 'render(pod) لنقلة مش موجودة = 404');
const r3 = DP.render('weird', 'X');
ok(!r3.ok && r3.status === 404, 'نوع مستند غير معروف = 404');
const r4 = DP.render('custody', 'CU-NOPE');
ok(!r4.ok && r4.status === 404, 'سند مش موجود = 404');


// ---------- قرار main: POD ما يتطبعش ناقص ----------
const opNoProof = D.insert('operations', { client: 'CD-001', status: 'جاري التنفيذ' }, 't');
const rNoProof = DP.render('pod', opNoProof);
ok(!rNoProof.ok && rNoProof.status === 409 && rNoProof.locked === true, 'POD بدون إثبات = مقفول 409 مش مطبوع بتحذير');
ok(/الطبعة مقفولة/.test(rNoProof.html || ''), 'صفحة القفل بتشرح السبب');
const opProofNoClose = D.insert('operations', { client: 'CD-001', status: 'جاري التنفيذ', proof_at: '2026-12-19T09:00:00Z', proof_doc_id: 5 }, 't');
ok(DP.render('pod', opProofNoClose).status === 409, 'POD بإثبات بس من غير إقفال = مقفول برضه');

// ---------- قراءة فقط: مفيش أي كتابة في الجداول ----------
const tables = ['operations', 'custody', 'incidents', 'ledger', 'client_credits', 'entry_permits'];
const snap = () => tables.map((t) => { try { return t + ':' + D.db.prepare('SELECT COUNT(*) n FROM ' + t).get().n; } catch (e) { return t + ':na'; } }).join('|');
const before = snap();
DP.render('pod', op);
DP.render('custody', 'CU-NOPE');
DP.render('permit', 'PM-NOPE');
DP.podHtml({ code: 'X' }); DP.permitHtml({ code: 'Y' }); DP.custodyHtml({ code: 'Z' });
const after = snap();
ok(before === after, 'الطباعة مش بتكتب أي صف في أي جدول', before + ' ≠ ' + after);


// ---------- قواعد واجهة محمد (٢٠ ديسمبر): dd/mm/yyyy · أرقام لاتينية · «—» بدل الفاضي ----------
const dmy = DP.podHtml({ code: 'OP-9', delivery_date: '2026-12-19', proof_at: '2026-12-19T09:50:00Z', closed_at: '2026-12-19T10:00:00Z', proof_doc_id: 1 });
ok(dmy.includes('19/12/2026'), 'التاريخ بصيغة dd/mm/yyyy', (dmy.match(/\d{2}\/\d{2}\/\d{4}/) || ['none'])[0]);
ok(!/\d{4}-\d{2}-\d{2}/.test(dmy), 'مفيش تاريخ ISO خام في المستند');
ok(!/[٠-٩]/.test(dmy.replace(/[^\d٠-٩]/g, '')), 'أرقام المستند لاتينية مش عربي-هندي');
const empty = DP.custodyHtml({ code: 'CU-9' });
ok(empty.includes('—'), 'الحقل الفاضي بيطلع «—» مش فراغ');
ok(!/undefined|null/.test(empty), 'مفيش undefined ولا null');

console.log('\n' + (fail ? 'FAILED' : 'ALL PASS') + ' — ' + pass + ' ok / ' + fail + ' failed');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
