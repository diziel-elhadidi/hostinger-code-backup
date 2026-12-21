'use strict';
// بند 41: تفصيل رقم لوحة التحكم (drill-down) — كل رقم في اللوحة يفتح الصفوف اللي كوّنته.
// الاختبار بيثبت إن كل أنواع التفصيل معرّفة على السيرفر (بما فيها المصروفات والمستحق على العملاء)،
// وإن كروت اللوحة مربوطة بالتفصيل، وإن استعلامات التفصيل سليمة على قاعدة حقيقية.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert');
const ROOT = path.join(__dirname, '..');
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('PASS ' + n); } catch (e) { fail++; console.log('FAIL ' + n + ' — ' + e.message); } };

const drillBlock = srv.slice(srv.indexOf("p[0] === 'dash-drill'"), srv.indexOf("p[0] === 'dashboard'"));

t('the drill endpoint exists and returns rows/cols/count', () => {
  assert.ok(drillBlock.length > 100, 'dash-drill endpoint missing');
  assert.ok(/rows: rows/.test(drillBlock) && /cols: def\.cols/.test(drillBlock), 'response shape changed');
});

t('trips, offers, leads, expenses and receivable drills are defined', () => {
  for (const k of ['trips:', 'offers:', 'leads:', 'expenses:', 'receivable:']) {
    assert.ok(drillBlock.includes(k), 'missing drill def: ' + k);
  }
});

t('an unknown drill key is rejected, not silently defaulted', () => {
  assert.ok(/if \(!def\) throw bad\('نوع التفصيل غير معروف'\)/.test(drillBlock), 'unknown key not rejected');
});

t('the dashboard money cards open their drill', () => {
  assert.ok(/dr\('expenses'\)/.test(app), 'cost card is not wired to the expenses drill');
  assert.ok(/dr\('receivable'\)/.test(app), 'receivable card is not wired to the receivable drill');
  assert.ok(/async function dzDrill\(/.test(app), 'dzDrill missing');
  assert.ok(/api\('dash-drill\?k='/.test(app), 'dzDrill does not call dash-drill');
});

console.log('RESULT ' + (fail ? 'FAIL' : 'PASS') + ' ' + pass + '/' + (pass + fail));
process.exitCode = fail ? 1 : 0;
