'use strict';
// UJ-MONEY-04 — إثبات مشغلات الحذف (dq): الحكم لازم يطابق اللي بيحصل فعلًا في SQLite.
//
// العيب: الفحص القديم (dqtrig.scan) بيدوّر على regex «VALUES ("» في نص sqlite_master، فمش شايف
// المشغّل اللي أول قيمة فيه نص مفرد والتالتة تنصيص مزدوج — وده بالظبط اللي بيوقّع الـDELETE
// («no such column») على node:sqlite. يعني الفحص بيقول «سليم» والحذف واقع.
//
// التيست: (١) يثبت الحقيقة الأرضية بتشغيل DELETE فعلي، (٢) يطلب الحكم من الأداة المتاحة
// (ops/dq-delete-proof لو موجودة، وإلا dqtrig.scan) ويقارنه بالحقيقة.
//   node test/uj-money-04-dq-proof.behavior.test.cjs
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => {
  if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); }
  else { pass++; console.log('✓ ' + l); }
};

function mkDb() {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE audit_delete_shadow(id INTEGER PRIMARY KEY, tbl TEXT, rowid_ INTEGER, by_ TEXT)');
  db.exec('CREATE TABLE truck_agent_links(id INTEGER PRIMARY KEY, a TEXT)');
  db.exec('CREATE TABLE driver_links(id INTEGER PRIMARY KEY, a TEXT)');
  // المكسور المخفي: القيمة الأولى نص مفرد، والتالتة بين تنصيص مزدوج = اسم عمود مش موجود
  db.exec('CREATE TRIGGER trg_del_truck_agent_links AFTER DELETE ON truck_agent_links BEGIN INSERT INTO audit_delete_shadow(tbl,rowid_,by_) VALUES (\'truck_agent_links\',1,"trigger"); END');
  // السليم: كله نص مفرد
  db.exec("CREATE TRIGGER trg_del_driver_links AFTER DELETE ON driver_links BEGIN INSERT INTO audit_delete_shadow(tbl,rowid_,by_) VALUES ('driver_links',1,'trigger'); END");
  return db;
}

// ---- ١) الحقيقة الأرضية من SQLite نفسه ----
const g = mkDb();
g.exec("INSERT INTO truck_agent_links(a) VALUES('x')");
let brokeMsg = null;
try { g.exec('DELETE FROM truck_agent_links WHERE id=1'); } catch (e) { brokeMsg = String((e && e.message) || e); }
ok(!!brokeMsg && /no such column/i.test(brokeMsg), 'الحقيقة: الحذف من truck_agent_links بيقع (المشغّل مكسور)', brokeMsg);

g.exec("INSERT INTO driver_links(a) VALUES('y')");
let healthyDel = true, healthyErr = null;
try { g.exec('DELETE FROM driver_links WHERE id=1'); } catch (e) { healthyDel = false; healthyErr = String((e && e.message) || e); }
ok(healthyDel, 'الحقيقة: الحذف من driver_links بيعدّي (المشغّل سليم)', healthyErr);

// ---- ٢) حكم الأداة على نفس القاعدة ----
let tool = '', verdictBroken = null, verdictHealthy = null;
try {
  const P = require('../ops/dq-delete-proof');
  tool = 'ops/dq-delete-proof.js';
  const r = P.proof(mkDb());
  const row = (r.rows || []).find((x) => x.trigger === 'trg_del_truck_agent_links');
  const rowOk = (r.rows || []).find((x) => x.trigger === 'trg_del_driver_links');
  verdictBroken = row ? row.ok === false : null;
  verdictHealthy = rowOk ? rowOk.ok === false : null;   // سليم = مش موسوم كمكسور
} catch (e) {
  const DQ = require('../dqtrig');
  tool = 'dqtrig.scan (regex)';
  const bad = DQ.scan(mkDb()).map((x) => x.name);
  verdictBroken = bad.includes('trg_del_truck_agent_links');
  verdictHealthy = bad.includes('trg_del_driver_links');   // سليم = مش موسوم
}

ok(verdictBroken === true, 'الأداة (' + tool + ') حكمت إن المشغّل المكسور مكسور — مطابق للحقيقة', { tool, verdictBroken });
ok(verdictHealthy === false, 'الأداة (' + tool + ') مابتوهمش على المشغّل السليم', { tool, verdictHealthy });

console.log('\n' + (fail ? '✗' : '✓') + ' UJ-MONEY-04: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
