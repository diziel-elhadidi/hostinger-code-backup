'use strict';
// ============================================================================
// test/DEF-213-weigh-vs-ordered.test.cjs — DEF-213 (UJ-OPS-11)
//   البند: «وزن الميزان يُقارن بوزن الطلب». كان فيه فرق بين التحميل والتفريغ بس،
//   مفيش مقارنة بالكمية المتفق عليها.
//   الفحص: overOrdered() بيرجّع الطلب والتحميل والفرق و«تجاوز» صح، والعدّاد في /api/pills
//   و/api/home، والسطر في شاشة اللوحة.
//   node test/DEF-213-weigh-vs-ordered.test.cjs
// ============================================================================
const { boot, harness, seed } = require('./_ujops');
const { D } = boot('def-213-weigh');
const H = harness();
const s = seed(D);
const W = require('../weigh');
const K = require('../compute');
const fs = require('fs'), path = require('path');

(async () => {
  D.update('operations', s.op, { qty_plan: 20 }, 'test');
  K.computeAll();
  const none = W.overOrdered(s.op);
  H.ok('DEF-213: بلا وزن ميزان = مش تجاوز', none.over === false && none.ordered === 20, JSON.stringify(none));

  try { D.db.prepare("INSERT INTO weigh_tickets (operation,load_weight,unload_weight,weight_diff,state,created_at) VALUES(?,?,?,?,?,?)").run(String(s.op), 22.5, 22.5, 0, 'معتمد', D.now()); } catch (e) { console.log('  (fixture: ' + e.message + ')'); }
  const over = W.overOrdered(s.op);
  H.ok('DEF-213: تحميل ٢٢٫٥ على طلب ٢٠ = تجاوز', over.over === true && Math.abs(over.diff - 2.5) < 0.01, JSON.stringify(over));

  try { D.db.prepare('UPDATE weigh_tickets SET load_weight=19, unload_weight=19 WHERE operation=?').run(String(s.op)); } catch (e) { console.log('  (fixture2: ' + e.message + ')'); }
  const under = W.overOrdered(s.op);
  H.ok('DEF-213: تحميل ١٩ على طلب ٢٠ = مش تجاوز', under.over === false, JSON.stringify(under));

  const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  H.ok('DEF-213: العدّاد مربوط في /api/pills و/api/home', (srv.match(/weight_over_ordered/g) || []).length >= 2, 'count=' + (srv.match(/weight_over_ordered/g) || []).length);
  H.ok('DEF-213: المصدر weigh.overOrdered', /_W\.overOrdered|_W2\.overOrdered/.test(srv));
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  H.ok('DEF-213: سطر «وزن الميزان أكبر من وزن الطلب» في اللوحة', /وزن الميزان أكبر من وزن الطلب/.test(app));
  H.done();
})();
