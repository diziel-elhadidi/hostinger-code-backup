'use strict';
// P04 · GATES-SCREEN-17-OF-20 — شاشة البوابات كانت بتعرض ١٧ صف في الجدول وفوقهم «٢٠ إجمالي»،
// لأن بوابات العائلات التلاتة (التحميل/التحرك/الائتمان) كانت بتتحسب في الرقم ومش صفوف في الجدول.
// القياس هنا على الشاشة نفسها في متصفح حقيقي: عدد صفوف الجدول لازم يساوي «إجمالي البوابات»،
// وكل بوابة عائلة لازم يكون ليها صف بمفتاح إعدادها.
const H = require('./_browserharness.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('  FAIL ' + l + (x ? '  [' + x + ']' : '')); } else { pass++; console.log('  ok   ' + l + (x ? '  [' + x + ']' : '')); } };

(async () => {
  const s = await H.start('p04gatesrows');
  const W = require('../warngate');
  const api = await fetch(s.base + '/api/gates', { headers: { cookie: s.cookie, 'x-requested-with': 'app' } });
  const d = await api.json().catch(() => ({}));
  console.log('  (API: gates=' + (d.gates || []).length + ' total=' + (d.counts || {}).total + ' warn=' + (d.counts || {}).warning + ' block=' + (d.counts || {}).blocking + ')');
  ok(api.status === 200, 'الشاشة بترجع بيانات للمالك/الأدمن', 'status=' + api.status);
  ok((d.gates || []).length === (d.counts || {}).total, 'عدد الصفوف = إجمالي البوابات (مفيش فرق)', (d.gates || []).length + ' vs ' + (d.counts || {}).total);

  const fams = (d.gates || []).filter((g) => g.family).map((g) => g.name);
  console.log('  (بوابات العائلات في الجدول: ' + JSON.stringify(fams) + ')');
  ok(['load_pay_gate', 'move_pay_gate', 'credit_gate'].every((n) => fams.includes(n)), 'التلاتة اللي كانوا ناقصين بقوا صفوف في الجدول', JSON.stringify(fams));
  const keysOk = ['load_pay_gate', 'move_pay_gate', 'credit_gate'].every((n) => {
    const g = (d.gates || []).find((x) => x.name === n) || {};
    return String(g.setting || '').length > 0 || g.source === 'code_default';
  });
  ok(keysOk, 'كل بوابة عائلة ليها مفتاح إعداد (أو مصدرها افتراضي الكود)', 'ok');

  // الشاشة نفسها: عدد الصفوف في الـDOM لازم يساوي الرقم اللي فوق
  const { page } = await H.open(s, '/gates.html');
  await page.waitForFunction(() => {
    const el = document.getElementById('rows');
    return el && el.querySelectorAll('tr').length > 0;
  }, { timeout: 20000 });
  const dom = await page.evaluate(() => ({
    rows: document.querySelectorAll('#rows tr').length,
    kpi: (document.querySelector('#kpis .n') || {}).textContent || '',
    msg: (document.getElementById('msg') || {}).textContent || '',
    firstCells: Array.from(document.querySelectorAll('#rows tr td:first-child')).map((td) => td.textContent).slice(-4),
    title: (document.getElementById('rowsTitle') || {}).textContent || ''
  }));
  console.log('  (DOM: rows=' + dom.rows + ' · kpi=' + dom.kpi + ' · msg=' + dom.msg + ')');
  ok(dom.rows === Number(dom.kpi), 'صفوف الجدول في الشاشة = «إجمالي البوابات» المعروض', dom.rows + ' vs ' + dom.kpi);
  ok(dom.rows === (d.gates || []).length, 'صفوف الشاشة = صفوف الـAPI', dom.rows + ' vs ' + (d.gates || []).length);
  ok(dom.firstCells.some((t) => /بوابة (التحميل|التحرك|الائتمان)/.test(t)), 'صفوف العائلات ظاهرة باسم مفهوم للمستخدم', JSON.stringify(dom.firstCells));
  console.log('  (عنوان الجدول: ' + dom.title + ')');
  ok(String(dom.title).replace(/[^0-9٠-٩]/g, '') === String(dom.rows) || String(dom.title).includes(String(dom.rows)), 'عنوان الجدول بيرقّم بعدد الصفوف الفعلي (كان ١٥ ثابت)', dom.title);

  await s.close();
  console.log('\n' + (fail ? 'FAIL' : 'OK') + ' p04-gatesrows — ' + pass + ' ناجح، ' + fail + ' فاشل');
  if (!pass) { console.log('صفر فحوص = دليل باطل'); process.exit(2); }
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(3); });
