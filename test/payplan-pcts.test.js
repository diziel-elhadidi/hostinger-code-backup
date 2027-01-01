'use strict';
// ============================================================================
// خطة سداد النقلة — النسب من إعدادات paysched (مش أرقام مدفونة)
//
// 2026-12-21 (قرار محمد عبر Main: «خليها من اعدادات» — مصدر واحد للنسب في النظام كله).
// الاختبار بيتأكد إن:
//   ١) مفيش نسبة مكتوبة جوه payplan.js — كلها من paysched.pcts().
//   ٢) تغيير الإعداد بيغيّر الخطة نفسها (المبلغ والنسبة والليبل) من غير أي تعديل في الكود.
//   ٣) الليبل والمبلغ بيتحسبوا من نفس النسب (البوابة نفسها مغطاة في تيست payplan الموجود).
//   node test/payplan-pcts.test.js
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'payplan.js'), 'utf8');

// ---------- ١) مفيش نسب مدفونة ----------
ok(!/const PCT\s*=/.test(SRC), 'مفيش ثابت PCT بالنسب جوه payplan.js');
ok(!/10,\s*on_arrival:\s*50|deposit:\s*10/.test(SRC), 'مفيش ١٠/٥٠/٤٠ مكتوبة كأرقام');
ok(/require\('\.\/paysched'\)/.test(SRC), 'payplan.js بياخد النسب من paysched');
ok(/function pcts\(\)\s*\{\s*const q = PS\.pcts\(\)/.test(SRC), 'دالة pcts() بتقرا من paysched.pcts()');
ok(/pcts,\s*ST,\s*mode/.test(SRC), 'pcts متصدّرة للمراجعة');
ok(!/LABELS\[/.test(SRC), 'الليبل مابقاش ثابت — بيتحسب من النسبة الحالية');
ok(/labelOf\(k, P\[k\]\)/.test(SRC), 'الليبل بيتكتب بالنسبة اللي جاية من الإعدادات');

// ---------- ٢) موديولات مزيّفة ----------
const ROWS = [];
const OPS = { 'OP-1': { code: 'OP-1', status: 'جاري التنفيذ', client_price: 20000, agreed_price: 20000, start_date: '2026-12-22', created_at: '2026-12-21T09:00:00' } };
const fakeDb = {
  db: {
    exec() { },
    prepare(sql) {
      const s = String(sql);
      return {
        get: (...a) => {
          if (s.indexOf('FROM operations') >= 0) return OPS[a[0]];
          if (s.indexOf('FROM dz_trip_payplan WHERE id') >= 0) return ROWS.find(r => r.id === Number(a[0]));
          if (s.indexOf('contract_pay_terms') >= 0) return { n: 1 };
          return null;
        },
        all: (...a) => (s.indexOf('FROM dz_trip_payplan') >= 0 ? ROWS.filter(r => r.op_code === a[0]).sort((x, y) => x.seq - y.seq) : []),
        run: (...a) => {
          if (s.indexOf('INSERT INTO dz_trip_payplan') >= 0) {
            ROWS.push({ id: ROWS.length + 1, op_code: a[0], seq: a[1], key: a[2], label: a[3], pct: a[4], amount: a[5], due_at: a[6], status: a[7] });
          }
          return { changes: 1, lastInsertRowid: ROWS.length };
        }
      };
    }
  },
  getSettings: () => ({}),
  now: () => '2026-12-21T10:00:00',
  tx: (fn) => fn()
};
let PCTS = [10, 60, 30];
const stub = (rel, exp) => { const p = require.resolve(path.join(ROOT, rel)); require.cache[p] = { id: p, filename: p, loaded: true, exports: exp }; };
stub('db.js', fakeDb);
stub('paysched.js', { pcts: () => PCTS.slice(), schedule: () => null });
const PP = require(path.join(ROOT, 'payplan.js'));

// ---------- ٣) الخطة بتتبع الإعدادات ----------
const plan = PP.planFor('OP-1');
ok(plan.length === 3, 'الخطة ٣ بنود', String(plan.length));
ok(plan.map(r => r.pct).join('/') === '10/60/30', 'النسب من paysched: ١٠/٦٠/٣٠ (مش ١٠/٥٠/٤٠)', plan.map(r => r.pct).join('/'));
ok(plan.map(r => r.amount).join('/') === '2000/12000/6000', 'المبالغ محسوبة من النسب: ٢٠٠٠/١٢٠٠٠/٦٠٠٠', plan.map(r => r.amount).join('/'));
ok(plan[1].label.indexOf('60٪') >= 0, 'الليبل بيقول النسبة الحالية (٦٠٪)', plan[1].label);
ok(plan.reduce((s, r) => s + Number(r.amount), 0) === 20000, 'مجموع البنود = إجمالي النقلة');

// تغيير الإعداد = تغيير الخطة من غير لمس الكود
ROWS.length = 0;
PCTS = [15, 50, 35];
const plan2 = PP.planFor('OP-1');
ok(plan2.map(r => r.pct).join('/') === '15/50/35', 'بعد ما الإعدادات تتغيّر، النسب بتتغيّر معاها', plan2.map(r => r.pct).join('/'));
ok(plan2[0].amount === 3000, 'العربون بقى ١٥٪ = ٣٠٠٠', String(plan2[0].amount));
ok(plan2[0].label.indexOf('15٪') >= 0, 'الليبل اتحدّث للنسبة الجديدة', plan2[0].label);

console.log(fails ? `\nFAIL ${fails}` : '\nOK payplan pcts: all checks');
process.exit(fails ? 1 : 0);
