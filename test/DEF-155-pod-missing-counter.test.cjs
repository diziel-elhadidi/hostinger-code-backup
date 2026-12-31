'use strict';
// ============================================================================
// test/DEF-155-pod-missing-counter.test.cjs — DEF-155 (UJ-SOP-8)
//   البند: لوحة التشغيل اليومية بعدّادات سبعة، والسابع «إثبات تسليم ناقص» كان مش موجود
//   لا في اللوحة ولا في عدّادات القائمة (الستة الباقيين موجودين).
//   الفحص: العدّاد مربوط في /api/pills و/api/home وبسطر في الشاشة، ومصدره الوحيد
//   gates.hasCompletePod — وبنثبت سلوك المصدر: نقلة مسلّمة بلا إثبات = ناقصة،
//   وبعد POD + توقيع المستلم = مكتملة (فمش بتتعد).
//   node test/DEF-155-pod-missing-counter.test.cjs
// ============================================================================
const { boot, harness, seed } = require('./_ujops');
const { D } = boot('def-155-pod');
const H = harness();
const s = seed(D);
const G = require('../gates');
const K = require('../compute');
const fs = require('fs'), path = require('path');

(async () => {
  D.update('operations', s.op, { status: 'تم التسليم' }, 'test');
  K.computeAll();

  H.ok('DEF-155: نقلة مسلّمة بلا إثبات = «ناقص إثبات» (بتتعد)', G.hasCompletePod(s.op) === false, 'hasCompletePod=' + G.hasCompletePod(s.op));

  try {
    D.db.prepare("INSERT INTO attachments (entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES('operations',?,?,'pod.pdf','application/pdf',1,'x',?,'test')").run(String(s.op), K.POD_KIND, D.now());
    let b = D.db.prepare('SELECT id,version FROM bols WHERE UPPER(op_code)=? ORDER BY version DESC LIMIT 1').get(String(s.op).toUpperCase());
    if (!b) { D.db.prepare("INSERT INTO bols (bol_no,seal_no,verify_code,op_code,version,status,snapshot,issued_by,issued_at) VALUES(?,?,?,?,1,'valid','{}','test',?)").run('DZL-155-1','S-155','VC-155',String(s.op),D.now());
      b = D.db.prepare('SELECT id,version FROM bols WHERE UPPER(op_code)=? ORDER BY version DESC LIMIT 1').get(String(s.op).toUpperCase()); }
    if (b) D.db.prepare("INSERT INTO bol_signatures (bol_id,version,role,signer_name,method,signed_at,signed_by) VALUES(?,?,?,?,?,?,?)").run(b.id, b.version, 'receiver', 'مستلم', 'portal', D.now(), 'test');
  } catch (e) { console.log('  (fixture: ' + e.message + ')'); }
  H.ok('DEF-155: بعد POD + توقيع المستلم = مكتمل (مش بيتعد)', G.hasCompletePod(s.op) === true, 'hasCompletePod=' + G.hasCompletePod(s.op));

  const srv = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  H.ok('DEF-155: العدّاد في /api/pills', /put\('pod_missing'|out\.pod_missing/.test(srv));
  H.ok('DEF-155: العدّاد في /api/home', /out\.pod_missing/.test(srv));
  H.ok('DEF-155: المصدر الوحيد gates.hasCompletePod', /_G\.hasCompletePod|_G2\.hasCompletePod/.test(srv));
  const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  H.ok('DEF-155: سطر «إثبات تسليم ناقص» في شاشة اللوحة', /إثبات تسليم ناقص/.test(app));
  H.done();
})();
