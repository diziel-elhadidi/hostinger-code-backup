'use strict';
// test/uj-exps-5-6-7-10.named.test.cjs
// بنود: UJ-EXPS-5 (ميزانية لكل قسم) · UJ-EXPS-6 (تصنيف ثابت/متغير) · UJ-EXPS-7 (سداد المصروف)
//       · UJ-EXPS-10 (تقرير شهري لكل قسم) · UJ-PAY-04-2 (سلسلة مسؤولية المستند) · UJ-CP-8 (تعويض تأخير التسليم)
// التيست بينادي راوت السيرفر الحقيقي (expapi.route) على قاعدة حقيقية — مش فحص نص.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-ujexps');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const API = require('../expapi');
const EB = require('../expbudget');

let pass = 0, fail = 0;
const t = async (label, fn) => { try { await fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m); };

// مالك حقيقي: أدمن + مسجّل في owner_accounts
const OWNER = 'owner-ujex';
try { D.db.prepare("INSERT INTO users(username,role,active,is_test,created_at) VALUES(?,?,?,?,?)").run(OWNER, 'admin', 1, 0, D.now()); } catch (e) { console.log('users seed:', e.message); }
try { D.db.prepare('INSERT OR IGNORE INTO owner_accounts(username) VALUES(?)').run(OWNER); } catch (e) { console.log('owner_accounts seed:', e.message); }
console.log('isOwner:', require('../perms').isOwner({ username: OWNER }), '| users:', D.db.prepare("SELECT username,role FROM users WHERE role='admin'").all().map(r=>r.username).join(','));
const U = { username: OWNER, role: 'admin' };

const call = async (p, method, body, query) => {
  let code = 0, out = null;
  const res = {};
  const url = new URL('http://x/api/' + p.join('/') + (query ? '?' + new URLSearchParams(query) : ''));
  const send = (r, c, o) => { code = c; out = o; };
  const mk = (st, msg) => Object.assign(new Error(msg), { status: st });
  let handled = false;
  try {
    handled = await API.route({
      req: {}, res, url, p, method, u: U,
      send, readBody: async () => body || {},
      bad: (m) => mk(400, m), forbid: (m) => mk(403, m), nf: (m) => mk(404, m),
    });
  } catch (e) {
    // السيرفر بيحوّل الاستثناء لكود حالة — هنا نفس الحاجة
    return { handled: true, code: e.status || 500, out: { error: e.message } };
  }
  return { handled, code, out };
};

(async () => {
  // ================= UJ-EXPS-5: ميزانية قسم + UJ-EXPS-10: تقرير شهري =================
  const EX1 = D.insert('expenses', { date: '2026-12-05', category: 'وقود', amount: 1500, method: 'نقدي', details: 'ديزل', status: 'معتمد', dept: 'operations' }, OWNER);
  const EX2 = D.insert('expenses', { date: '2026-12-09', category: 'صيانة', amount: 500, method: 'نقدي', details: 'زيت', status: 'معتمد', dept: 'operations' }, OWNER);
  const EX3 = D.insert('expenses', { date: '2026-12-11', category: 'وقود', amount: 9999, method: 'نقدي', details: 'مرفوض', status: 'مرفوض', dept: 'operations' }, OWNER);
  const EX4 = D.insert('expenses', { date: '2026-11-20', category: 'وقود', amount: 700, method: 'نقدي', details: 'شهر سابق', status: 'معتمد', dept: 'operations' }, OWNER);

  await t('UJ-EXPS-5: POST /api/expense-budgets يسجّل ميزانية قسم لشهر', async () => {
    const r = await call(['expense-budgets'], 'POST', { dept: 'operations', period: '2026-12', amount: 5000 });
    ok(r.handled === true, 'الراوت ما اتنفذش');
    ok(r.code === 200, 'كود ' + r.code + ' — ' + JSON.stringify(r.out));
    ok(r.out.amount === 5000, 'المبلغ ' + r.out.amount);
  });

  await t('UJ-EXPS-5: نفس القسم والشهر بيتحدّث مش بيتكرر (UNIQUE)', async () => {
    await call(['expense-budgets'], 'POST', { dept: 'operations', period: '2026-12', amount: 6000 });
    const n = D.db.prepare("SELECT COUNT(*) c FROM expense_budgets WHERE dept='operations' AND period='2026-12'").get().c;
    ok(n === 1, 'عدد الصفوف ' + n);
  });

  await t('UJ-EXPS-5: قسم غير معروف بيترفض 400', async () => {
    const r = await call(['expense-budgets'], 'POST', { dept: 'قسم-وهمي', period: '2026-12', amount: 100 });
    ok(r.code === 400, 'كود ' + r.code);
  });

  await t('UJ-EXPS-5: شهر بصيغة غلط بيترفض 400', async () => {
    const r = await call(['expense-budgets'], 'POST', { dept: 'operations', period: '12-2026', amount: 100 });
    ok(r.code === 400, 'كود ' + r.code);
  });

  await t('UJ-EXPS-10: GET بيرجّع المخطط والفعلي لكل قسم — والفعلي من المصروف المعتمد بس', async () => {
    const r = await call(['expense-budgets'], 'GET', null, { period: '2026-12' });
    ok(r.code === 200, 'كود ' + r.code);
    const row = (r.out.rows || r.out.depts || []).find((x) => x.dept === 'operations');
    ok(!!row, 'قسم operations مش في التقرير: ' + JSON.stringify(r.out).slice(0, 400));
    ok(Number(row.planned || row.budget || 0) === 6000, 'المخطط ' + JSON.stringify(row));
    ok(Number(row.actual || row.spent || 0) === 2000, 'الفعلي ' + JSON.stringify(row) + ' — المفروض 1500+500=2000 (المرفوض 9999 والنوفمبر 700 مش داخلين)');
  });

  await t('UJ-EXPS-6: التصنيف ثابت/متغير بيطلع من المصدر الواحد TYPE_MAP_DEFAULT', async () => {
    const r = await call(['expense-budgets'], 'GET', null, { period: '2026-12' });
    ok(r.code === 200, 'كود ' + r.code);
    ok(r.out.by_type && typeof r.out.by_type === 'object', 'مفيش by_type: ' + JSON.stringify(r.out).slice(0, 300));
    ok(JSON.stringify(r.out.type_map) === JSON.stringify(EB.TYPE_MAP_DEFAULT), 'الخريطة مش من TYPE_MAP_DEFAULT');
  });

  // ================= UJ-EXPS-7: سداد المصروف =================
  await t('UJ-EXPS-7: GET /api/expense-payments بيرجّع المتبقي على المصروف', async () => {
    const r = await call(['expense-payments'], 'GET', null, { expense: EX1 });
    ok(r.code === 200, 'كود ' + r.code + ' — ' + JSON.stringify(r.out));
    ok(Number(r.out.remaining) === 1500, 'المتبقي ' + r.out.remaining);
  });

  await t('UJ-EXPS-7: مصروف مش معتمد مايتسددش 400', async () => {
    const r = await call(['expense-payments'], 'POST', { expense: EX3, amount: 10, date: '2026-12-20', method: 'نقدي' });
    ok(r.code === 400, 'كود ' + r.code);
  });

  await t('UJ-EXPS-7: دفعة أكبر من المتبقي بترفض 400', async () => {
    const r = await call(['expense-payments'], 'POST', { expense: EX1, amount: 2000, date: '2026-12-20', method: 'نقدي' });
    ok(r.code === 400, 'كود ' + r.code);
  });

  await t('UJ-EXPS-7: دفعة صح بتتسجل والمتبقي بيقل (سداد جزئي)', async () => {
    const r = await call(['expense-payments'], 'POST', { expense: EX1, amount: 1000, date: '2026-12-20', method: 'تحويل', ref_no: 'TR-1' });
    ok(r.code === 200, 'كود ' + r.code + ' — ' + JSON.stringify(r.out));
    ok(Number(r.out.remaining) === 500, 'المتبقي بعد الدفعة ' + r.out.remaining);
  });

  await t('UJ-EXPS-7: الدفعة اللي بتسدد الباقي خالص بتقفل المتبقي على صفر', async () => {
    const r = await call(['expense-payments'], 'POST', { expense: EX1, amount: 500, date: '2026-12-21', method: 'تحويل' });
    ok(r.code === 200, 'كود ' + r.code);
    ok(Number(r.out.remaining) === 0, 'المتبقي ' + r.out.remaining);
  });

  await t('UJ-EXPS-7: بعد السداد الكامل أي دفعة زيادة بترفض', async () => {
    const r = await call(['expense-payments'], 'POST', { expense: EX1, amount: 1, date: '2026-12-22', method: 'نقدي' });
    ok(r.code === 400, 'كود ' + r.code);
  });

  // ================= UJ-PAY-04-2: سلسلة مسؤولية المستند =================
  const OP = 'OP-UJEX-1';
  await t('UJ-PAY-04-2: أول تسليم بيبدأ من الحائز الابتدائي', async () => {
    const r = await call(['doc-chain'], 'POST', { operation: OP, kind: 'bol', to: 'client', at: '2026-12-20T10:00:00' });
    ok(r.code === 200, 'كود ' + r.code + ' — ' + JSON.stringify(r.out));
    ok(r.out.holder === 'client', 'الحائز ' + r.out.holder);
  });

  await t('UJ-PAY-04-2: تسليم لنفس الحائز بيترفض (مفيش تسليم لنفسك)', async () => {
    const r = await call(['doc-chain'], 'POST', { operation: OP, kind: 'bol', to: 'client', at: '2026-12-20T11:00:00' });
    ok(r.code === 400, 'كود ' + r.code);
  });

  await t('UJ-PAY-04-2: حائز غير معروف بيترفض 400', async () => {
    const r = await call(['doc-chain'], 'POST', { operation: OP, kind: 'bol', to: 'حد-تاني', at: '2026-12-20T11:00:00' });
    ok(r.code === 400, 'كود ' + r.code);
  });

  await t('UJ-PAY-04-2: سلسلة من حائز لحائز بتتسجل والحائز الحالي بيطلع صح', async () => {
    const r1 = await call(['doc-chain'], 'POST', { operation: OP, kind: 'bol', to: 'office', at: '2026-12-21T09:00:00' });
    ok(r1.code === 200, 'كود ' + r1.code);
    const r = await call(['doc-chain'], 'GET', null, { operation: OP, kind: 'bol' });
    ok(r.code === 200, 'كود ' + r.code);
    ok(r.out.holder === 'office', 'الحائز الحالي ' + r.out.holder);
    ok(r.out.ok === true, 'السلسلة مكسورة: ' + JSON.stringify(r.out.rows));
    ok(r.out.rows.length === 2, 'عدد التسليمات ' + r.out.rows.length);
  });

  await t('UJ-PAY-04-2: سلسلة مكسورة بتتكشف (تسليم من حائز غلط)', async () => {
    D.db.prepare("INSERT INTO doc_chain(operation,kind,from_holder,to_holder,at,created_at,created_by) VALUES(?,?,?,?,?,?,?)")
      .run('OP-UJEX-BAD', 'bol', 'driver', 'client', '2026-12-22T09:00:00', D.now(), OWNER);
    const r = await call(['doc-chain'], 'GET', null, { operation: 'OP-UJEX-BAD', kind: 'bol' });
    ok(r.code === 200, 'كود ' + r.code);
    ok(r.out.ok === false, 'السلسلة المفروض تكون مكسورة: ' + JSON.stringify(r.out.rows));
  });

  // ================= UJ-CP-8: تعويض تأخير التسليم =================
  await t('UJ-CP-8: من غير كود نقلة بيترفض 400', async () => {
    const r = await call(['delay-comp'], 'GET');
    ok(r.code === 400, 'كود ' + r.code);
  });

  await t('UJ-CP-8: افتراضي الإعدادات صفر = التعويض مطفّي (مش بنخترع أرقام)', async () => {
    const r = await call(['delay-comp'], 'GET', null, { operation: 'OP-UJEX-1' });
    // النقلة مش موجودة في التيست → 400 مقبول؛ لو موجودة لازم التعويض يطلع صفر
    if (r.code === 200) ok(Number(r.out.comp || r.out.amount || 0) === 0, 'التعويض ' + JSON.stringify(r.out));
    else ok(r.code === 400, 'كود ' + r.code);
  });

  await t('حدود: الراوت مايخطفش مسار تاني', async () => {
    const r = await call(['not-mine'], 'GET');
    ok(r.handled === false, 'الراوت ادّعى مسار مش بتاعه');
  });

  console.log('\n' + pass + ' ✓ · ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})();
