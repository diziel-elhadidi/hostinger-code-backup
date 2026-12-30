'use strict';
// ============================================================================
// FILTER-PROD-1227 — فلتر التيست لازم يفضل شغال على برود
//
//   node test/filter-prod-behavior-1227.test.js
//
// السبب: ٢٧ ديسمبر — الدريل بقى بيشغّل بـFORCE_TEST_FILTER=0 عشان يبقى أداة قياس ثابتة
// (run-all.js بيجبره). التيست ده هو الدليل المقابل: بيتأكد إن الصف التجريبي (is_test=1)
// مش بيظهر في الموديولات المالية لما الفلتر شغال في وضع برود.
// بيشتغل في عملية ابن عشان testFilterOn() بتتكاش جوه العملية.
// ============================================================================
const path = require('node:path');
const { spawnSync } = require('node:child_process');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const child = path.join(__dirname, '_filter-prod-child-1227.js');
const env = Object.assign({}, process.env);
delete env.FORCE_TEST_FILTER;
const r = spawnSync(process.execPath, [child], { cwd: path.join(__dirname, '..'), env, encoding: 'utf8', timeout: 180000 });

let res = null;
try { const line = String(r.stdout || '').split('\n').map((x) => x.trim()).filter((x) => x.startsWith('{')).pop(); res = JSON.parse(line); } catch (e) { }

const TABLES = ['operations', 'invoices', 'ledger', 'gl_entries', 'bols', 'custody', 'expenses', 'parties', 'offers'];

t('العملية الابن طلعت نتيجة مفهومة', () => { ok(res, 'مفيش JSON — stderr: ' + String(r.stderr || '').slice(0, 300)); });
if (res) {
  t('الفلتر شغال في وضع برود (FORCE_TEST_FILTER مش مضبوط)', () => { ok(res.filterOn === true, 'testFilterOn()=' + res.filterOn); });
  for (const tb of TABLES) {
    t('الفلتر بيتطبّق على ' + tb, () => {
      const x = res.tables[tb] || {};
      ok(!x.err, 'الاستعلام وقع: ' + x.err);
      ok(x.filtered === true, 'الاستعلام عدّى من غير فلتر على ' + tb);
    });
  }
  for (const tb of TABLES) {
    t('استعلام rowid شغال على ' + tb, () => {
      const x = res.rowid[tb] || {};
      ok(x.ok === true, 'rowid وقع على ' + tb + ': ' + x.err);
    });
  }
  t('صف is_test=1 مخفي وصف is_test=0 ظاهر', () => {
    const x = res.insertHide || {};
    ok(!x.error, 'الإدخال وقع: ' + x.error);
    ok(x.testRowHidden === true, 'الصف التجريبي ظهر: ' + JSON.stringify(x.visible));
    ok(x.realRowVisible === true, 'الصف الحقيقي اختفى: ' + JSON.stringify(x.visible));
  });
  t('apps.js:40 — ORDER BY rowid شغال والصف التجريبي مخفي (زي برود)', () => {
    const x = res.apps || {};
    ok(x.ok === true, 'المسار وقع: ' + x.error);
    ok(x.testRowHidden === true, 'صف apps التجريبي ظهر');
    ok(x.realRowVisible === true, 'صف apps الحقيقي اختفى');
  });
}

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
if (fail) process.exit(1);
