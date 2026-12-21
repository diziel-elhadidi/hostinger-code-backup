'use strict';
// ============================================================================
// بند: باقات اشتراك للعميل — clientplans.js
//   node test/clientplans.test.js
//   بيثبت: الباقة لازم عربي وإنجليزي وسعر (مفيش سعر افتراضي)، الاشتراك بيربط عميل،
//   الأولوية بتغيّر الترتيب، والتقارير المشمولة بتتجمع، والانتهاء بيلغي الأثر.
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'clientplans-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`CREATE TABLE parties (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, name TEXT)`);
for (const c of ['CD-001', 'CD-002', 'CD-003']) db.prepare('INSERT INTO parties(code,name) VALUES(?,?)').run(c, 'عميل ' + c);

const CP = require('../clientplans').setDb({ db, now: () => '2026-12-21T09:00:00Z', audit: () => {}, getSettings: () => ({}) });

// ---- ١) الباقة: عربي وإنجليزي وسعر من الإدخال ----
let threw = null;
try { CP.savePackage({ code: 'GOLD', name_ar: 'ذهبية', price: 5000 }, { username: 'admin' }); } catch (e) { threw = e; }
ok(threw && /الإنجليزي/.test(threw.message), 'باقة من غير اسم إنجليزي بتترفض');
threw = null;
try { CP.savePackage({ code: 'GOLD', name_ar: 'ذهبية', name_en: 'Gold' }, { username: 'admin' }); } catch (e) { threw = e; }
ok(threw && /سعر الباقة مطلوب/.test(threw.message), 'باقة من غير سعر بتترفض — مفيش سعر افتراضي في الكود');

const p1 = CP.savePackage({ code: 'GOLD', name_ar: 'ذهبية', name_en: 'Gold', price: 5000, cycle: 'شهري', priority_rank: 1, reports: ['كشف حساب تفصيلي', 'تقرير الاستهلاك'] }, { username: 'admin' });
ok(p1.ok && p1.created, 'الباقة الذهبية اتعملت');
CP.savePackage({ code: 'SILVER', name_ar: 'فضية', name_en: 'Silver', price: 2000, cycle: 'شهري', priority_rank: 3, reports: ['كشف حساب تفصيلي'] }, { username: 'admin' });
CP.savePackage({ code: 'BASIC', name_ar: 'أساسية', name_en: 'Basic', price: 0, cycle: 'شهري', priority_rank: 5, reports: [] }, { username: 'admin' });
eq(CP.packages(true).length, 3, '٣ باقات نشطة');
eq(CP.packages(true)[0].code, 'GOLD', 'الباقات مرتبة بالأولوية');

// ---- ٢) الاشتراك ----
threw = null; try { CP.subscribe({ client: 'CD-001', package: 'NOPE' }, { username: 'admin' }); } catch (e) { threw = e; }
ok(threw && /الباقة غير موجودة/.test(threw.message), 'اشتراك في باقة مش موجودة بيترفض');
threw = null; try { CP.subscribe({ client: 'CD-999', package: 'GOLD' }, { username: 'admin' }); } catch (e) { threw = e; }
ok(threw && /العميل غير موجود/.test(threw.message), 'اشتراك لعميل مش موجود بيترفض');
const s1 = CP.subscribe({ client: 'CD-001', package: 'GOLD', from_date: '2026-12-01', to_date: '2027-03-31' }, { username: 'admin' });
ok(s1.ok, 'اشتراك العميل CD-001 في الذهبية');
CP.subscribe({ client: 'CD-002', package: 'SILVER', from_date: '2026-12-01' }, { username: 'admin' });

// ---- ٣) الأولوية ----
eq(CP.priorityOf('CD-001', '2026-12-21').rank, 1, 'CD-001 أولويته ١ (الذهبية)');
eq(CP.priorityOf('CD-002', '2026-12-21').rank, 3, 'CD-002 أولويته ٣ (الفضية)');
ok(CP.priorityOf('CD-003', '2026-12-21') === null, 'عميل من غير باقة: مفيش أولوية (آخر الترتيب)');
const ordered = CP.sortByPriority(['CD-003', 'CD-002', 'CD-001'], x => x, '2026-12-21');
eq(ordered.join(','), 'CD-001,CD-002,CD-003', 'الترتيب بقى: ذهبية ← فضية ← من غير باقة');

// ---- ٤) التقارير المشمولة ----
const r1 = CP.reportsFor('CD-001', '2026-12-21');
ok(r1.includes('تقرير الاستهلاك') && r1.includes('كشف حساب تفصيلي'), 'تقارير الذهبية مشمولة');
eq(CP.reportsFor('CD-003', '2026-12-21').length, 0, 'عميل من غير باقة: مفيش تقارير مشمولة');

// ---- ٥) الانتهاء والإلغاء ----
ok(CP.priorityOf('CD-001', '2027-05-01') === null, 'بعد نهاية الاشتراك: الأولوية رجعت null');
const sub2 = CP.subscribe({ client: 'CD-003', package: 'BASIC' }, { username: 'admin' });
ok(sub2.ok, 'اشتراك أساسية من غير تاريخ نهاية');
eq(CP.priorityOf('CD-003', '2030-01-01').rank, 5, 'من غير تاريخ نهاية: الاشتراك مستمر');
CP.cancel(sub2.id, { username: 'admin' });
ok(CP.priorityOf('CD-003', '2026-12-21') === null, 'الاشتراك الملغي مابيأثرش');

// ---- ٦) باقة موقوفة مايتملاش اشتراك جديد فيها ----
CP.savePackage({ code: 'BASIC', name_ar: 'أساسية', name_en: 'Basic', price: 0, priority_rank: 5, active: false }, { username: 'admin' });
threw = null; try { CP.subscribe({ client: 'CD-001', package: 'BASIC' }, { username: 'admin' }); } catch (e) { threw = e; }
ok(threw && /موقوفة/.test(threw.message), 'باقة موقوفة مايتملاش فيها اشتراك');

// ---- ٧) نظرة عامة ----
const ov = CP.overview('CD-001', '2026-12-21');
eq(ov.priority.rank, 1, 'النظرة العامة بترجّع الأولوية');
ok(ov.active.length === 1, 'وفيها الاشتراك الساري');

console.log(fails ? '\nFAIL ' + fails : '\nOK — باقات اشتراك العميل سليمة');
process.exit(fails ? 1 : 0);
