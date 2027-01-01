'use strict';
// AGENT-TENDERS-APPROVED-ONLY — الوكيل بيشوف المناقصات المعتمدة من الأوبريشن بس، والملاك ممنوعين
// (قرار محمد ١ يناير ٢٠٢٧: «العميل ينشرها ← الأوبريشن يراجعها ← تروح للوكلاء بس»)
// الضوابط السالبة: مناقصة غير معتمدة ⇒ مش ظاهرة · مالك ⇒ مرفوض · أرقام الهامش ⇒ مش بتطلع.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdataat');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const D = require('../db');
const AT = require('../agenttenders');

let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const throws = (fn, want, l) => { try { fn(); ok(false, l + ' (مترماش)'); } catch (e) { ok(e.status === want, l, { status: e.status, code: e.code }); } };

// بيانات: مناقصتين — واحدة معتمدة من الأوبريشن وواحدة لسه
D.db.prepare('INSERT INTO tenders(code,title,status,review_state,currency,deadline,cost_total,margin_value) VALUES(?,?,?,?,?,?,?,?)')
  .run('TN-1', 'مناقصة معتمدة', 'جاهزة للتقديم', 'تمت المراجعة', 'جنيه', '2027-02-01', 900, 100);
D.db.prepare('INSERT INTO tenders(code,title,status,review_state,currency,deadline,cost_total,margin_value) VALUES(?,?,?,?,?,?,?,?)')
  .run('TN-2', 'مناقصة قيد المراجعة', 'قيد المراجعة', 'مطلوب مراجعة', 'جنيه', '2027-03-01', 500, 50);

const AGENT = { username: 'agent1', role: 'agent' };
const OWNER = { username: 'owner1', role: 'owner' };

// ١) الوكيل بيشوف المعتمدة بس
{ const l = AT.list(AGENT);
  ok(l.length === 1 && l[0].code === 'TN-1', '١) الوكيل بيشوف المعتمدة بس', l.map((x) => x.code)); }

// ٢) غير المعتمدة مش موجودة للوكيل (404 عند الطلب المباشر)
throws(() => AT.offer('TN-2', { amount: 1000 }, AGENT), 404, '٢) عرض على مناقصة غير معتمدة ⇒ 404');

// ٣) المالك ممنوع
throws(() => AT.list(OWNER), 403, '٣) المالك ⇒ ٤٠٣ (المناقصات للوكلاء بس)');
throws(() => AT.offer('TN-1', { amount: 1000 }, OWNER), 403, '٣ب) المالك يقدّم عرض ⇒ ٤٠٣');

// ٤) أرقام الهامش ماتطلعش للوكيل
{ const t = AT.list(AGENT)[0];
  ok(!('cost_total' in t) && !('margin_value' in t), '٤) cost_total وmargin_value مش في رد الوكيل', Object.keys(t)); }

// ٥) تقديم عرض صح
{ const r = AT.offer('TN-1', { amount: 1200, note: 'عرض أول' }, AGENT);
  ok(r.ok === true && r.offer.amount === 1200 && r.offer.status === 'مقدم', '٥) تقديم عرض على المعتمدة ⇒ مقبول', r.offer); }

// ٦) عرض بمبلغ صفر ⇒ مرفوض
throws(() => AT.offer('TN-1', { amount: 0 }, AGENT), 400, '٦) مبلغ صفر ⇒ ٤٠٠');

// ٧) التقديم تاني = تعديل مش تكرار
{ AT.offer('TN-1', { amount: 1500 }, AGENT);
  const n = D.db.prepare('SELECT COUNT(*) c FROM tender_agent_offers WHERE tender=? AND agent=?').get('TN-1', 'agent1').c;
  const v = D.db.prepare('SELECT amount FROM tender_agent_offers WHERE tender=? AND agent=?').get('TN-1', 'agent1').amount;
  ok(n === 1 && v === 1500, '٧) التقديم التاني تعديل مش تكرار', { n, v }); }

// ٨) الوكيل بيشوف عرضه في القايمة
{ const t = AT.list(AGENT)[0];
  ok(t.my_offer && t.my_offer.amount === 1500, '٨) الوكيل بيشوف عرضه على المناقصة', t.my_offer); }

console.log(fail ? ('AGENT-TENDERS-APPROVED-ONLY: ' + fail + ' فحص فاشل') : 'AGENT-TENDERS-APPROVED-ONLY PASS');
process.exit(fail ? 1 : 0);
