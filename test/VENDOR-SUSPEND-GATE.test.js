'use strict';
// ============================================================================
// P40 · VENDOR-SUSPEND-GATE — بوابة الجلسة العامة للمزود الموقوف
// التيست بينادي الكود الحقيقي (vendorsuspend.gateUser + suspend/lift) — مفيش نسخة من المنطق هنا.
//   node test/VENDOR-SUSPEND-GATE.test.js
// ============================================================================
const path = require('node:path');
const drill = require('./_drill');
const DIR = drill.mk('vsgate');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');

let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

const D = require('../db');
const VS = require('../vendorsuspend');
const ADMIN = { role: 'admin', username: 'qa.admin' };

D.db.prepare("INSERT INTO parties(code,name,type) VALUES(?,?,?)").run('SP-G1', 'مزود موقوف', 'مورد');
D.db.prepare("INSERT INTO parties(code,name,type) VALUES(?,?,?)").run('SP-G2', 'مزود سليم', 'مورد');
D.db.prepare("INSERT INTO parties(code,name,type) VALUES(?,?,?)").run('CL-G1', 'عميل', 'عميل مباشر');

const spUser = { id: 7, role: 'portal', party: 'SP-G1', username: 'sp1' };
const spUser2 = { id: 8, role: 'portal', party: 'SP-G2', username: 'sp2' };
const clUser = { id: 9, role: 'portal', party: 'CL-G1', username: 'cl1' };
const staff = { id: 1, role: 'admin', username: 'qa.admin' };

// ١) قبل الإيقاف: مفيش منع
ok('مزود سليم قبل الإيقاف ⇒ مفيش 403', VS.gateUser(spUser, ['portal', 'offers']) === null);
ok('عميل ⇒ مفيش 403 أبدًا', VS.gateUser(clUser, ['portal', 'offers']) === null);
ok('موظف ⇒ مفيش 403 أبدًا', VS.gateUser(staff, ['parties']) === null);

// ٢) الإيقاف عبر الكود الحقيقي
VS.suspend({ party: 'SP-G1', reason: 'مستندات منتهية' }, ADMIN);

// ٣) كل مساراته ⇒ ٤٠٣
const routes = ['portal', 'me', 'account', 'load-board', 'doc-requests', 'party-docs', 'radar', 'contacts'];
let blocked = 0;
for (const r of routes) { const g = VS.gateUser(spUser, [r]); if (g && g.status === 403) blocked++; }
ok('كل مسارات المزود الموقوف ⇒ ٤٠٣ (' + routes.length + ' مسار)', blocked === routes.length, 'blocked=' + blocked);
const g1 = VS.gateUser(spUser, ['portal', 'offers']);
ok('الرد فيه كود VENDOR_SUSPENDED والسبب', g1 && g1.code === 'VENDOR_SUSPENDED' && /مستندات منتهية/.test(g1.error), JSON.stringify(g1));
ok('مزود تاني مش متأثر', VS.gateUser(spUser2, ['portal', 'offers']) === null);
ok('عميل مش متأثر', VS.gateUser(clUser, ['portal', 'offers']) === null);

// ٤) مفيش مسار بيتفلت من الفلتر (كل مسار غير مستثنى بيتقفل)
const allowed = VS.GATE_ALLOW;
let leaks = 0;
for (const r of ['offers', 'trucks', 'invoices', 'settle', 'fuel', 'map', 'quote', 'docs', 'trips', 'admin']) if (!VS.gateUser(spUser, [r])) leaks++;
ok('مفيش مسار عمل بيتفلت (' + 10 + ' مسار)', leaks === 0, 'leaks=' + leaks);
let allowedOk = 0;
for (const r of allowed) if (VS.gateUser(spUser, [r]) === null) allowedOk++;
ok('المسارات المستثناة بس (' + allowed.length + ') هي اللي بتعدي', allowedOk === allowed.length, 'ok=' + allowedOk);

// ٥) رفع الإيقاف ⇒ يرجع
VS.lift({ party: 'SP-G1', reason: 'المستندات اتجددت' }, ADMIN);
ok('بعد رفع الإيقاف ⇒ مفيش 403', VS.gateUser(spUser, ['portal', 'offers']) === null);

// ٦) إيقاف تاني ⇒ يقفل تاني (البوابة بتقرا الحالة الحية مش كاش)
VS.suspend({ party: 'SP-G1', reason: 'إيقاف تاني لسبب تاني' }, ADMIN);
const g2 = VS.gateUser(spUser, ['portal']);
ok('إيقاف تاني ⇒ ٤٠٣ تاني بالسبب الجديد', g2 && g2.status === 403 && /إيقاف تاني/.test(g2.error), JSON.stringify(g2));

console.log('RESULT VENDOR-SUSPEND-GATE pass=' + pass + ' fail=' + fail);
process.exit(fail ? 1 : 0);
