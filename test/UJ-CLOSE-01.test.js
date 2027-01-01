'use strict';
// test/UJ-CLOSE-01.test.js — «تجميع مستندات النقلة في مكان واحد بحالتها»
// شرط الإقفال: دليل — شحنة #1، خطوة المستندات، تفاصيل النقلة · كل مستندات النقلة متجمعة في مكان واحد بحالتها.
// بيقيس closedocs.review: المستندات المطلوبة لنوع العربية، الناقص منها (اللي بيمنع الإقفال)، والموجود الزيادة.
const path = require('node:path'); const os = require('node:os'); const fs = require('node:fs');
const N = require('./_named')('UJ-CLOSE-01');
const DIR = path.join(os.homedir(), '.dz-test-ujclose01-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require('../db');
const CD = require('../closedocs');
const DG = require('../docsgate');
const addDoc = (kind) => D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,mime,size,stored,created_at,created_by) VALUES('trucks','TK-C1',?,?,'image/jpeg',10,'x',?,'test')").run(kind, kind + '.jpg', D.now());
(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,approval) VALUES(?,?,?,?,?,?)').run('SP-C1', 'مورد', 'مورد', 'نشط', t, 'معتمد');
  D.db.prepare('INSERT INTO trucks(code,type,supplier,status,approval,head_plate) VALUES(?,?,?,?,?,?)').run('TK-C1', 'تريلا', 'SP-C1', 'متاحة', 'معتمد', 'س ص ع 1234');
  D.db.prepare('INSERT INTO operations(code,offer,truck,status,start_date) VALUES(?,?,?,?,?)').run('OP-C1', null, 'TK-C1', 'تم التحميل', D.today());
  D.bump();
  const required = DG.requiredFor('تريلا');
  N.ok(Array.isArray(required) && required.length > 0, '١) نوع العربية ليه مستندات إجبارية معرّفة', { required });
  const r1 = CD.review('OP-C1');
  N.ok(r1.can_close === false && r1.blocking.length === required.length, '٢) من غير أي مستند: كل المطلوب ناقص والإقفال ممنوع', { blocking: r1.blocking, can_close: r1.can_close });
  N.ok(String(r1.why || '').length > 0, '٣) الرفض بيقول ناقص إيه بالاسم', { why: r1.why });
  addDoc(required[0]); D.bump();
  const r2 = CD.review('OP-C1');
  N.ok(r2.blocking.length === required.length - 1, '٤) مستند إجباري واحد اترفع ⇒ الناقص قلّ بواحد', { blocking: r2.blocking });
  for (const k of required.slice(1)) addDoc(k);
  addDoc('صورة زيادة'); D.bump();
  const r3 = CD.review('OP-C1');
  N.ok(r3.can_close === true && r3.blocking.length === 0, '٥) كل المطلوب موجود ⇒ الإقفال مسموح', { blocking: r3.blocking, can_close: r3.can_close });
  N.ok((r3.other || []).indexOf('صورة زيادة') >= 0, '٦) المستند الزيادة بيتعرض في نفس المكان ومابيمنعش الإقفال', { other: r3.other });
  N.ok(r3.required.length === required.length, '٧) القايمة بتعرض المطلوب كله مش الناقص بس', { required: r3.required.length });
  N.done();
})().catch((e) => { console.log('✗ x UJ-CLOSE-01: الفحص وقع — ' + ((e && e.message) || e)); console.log('COUNTER ok=0 bad=1'); process.exit(1); });
