'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — عطل إنتاج: «اعتماد تسجيل وكيل بيرجع 400 — القيمة في (agents.code) مستخدمة بالفعل».
//   السبب: ترقيم كود الوكيل (agent.js nextCode) كان بيقرأ agents من الطبقة المفلترة (is_test=0)،
//   فالصف المخفي AG-005 (وكيل فحص is_test=1) مش ظاهر في الترقيم، الكود الجديد يطلع AG-005 برضه،
//   والـUNIQUE على agents.code يرفض الاعتماد — يعني كل اعتماد وكيل على الإنتاج بيفشل.
// الإصلاح: الترقيم بيقرأ الجدول الخام شامل صفوف is_test (D.withTest).
const N = require('./_named')('AGENT-CODE-HIDDEN-ISTEST');
const D = N.boot();
const OB = N.req('onboard');
const admin = { username: 'qa', name: 'QA', role: 'admin' };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const NOW = D.now();
const allAgents = () => D.withTest(() => D.db.prepare('SELECT id,code,name,is_test FROM agents ORDER BY code').all());

// نفس وضع الإنتاج: AG-001..AG-004 ظاهرة + AG-005 مخفي is_test=1
D.withTest(() => {
  for (let i = 1; i <= 4; i++) {
    const c = 'AG-' + String(i).padStart(3, '0');
    D.db.prepare("INSERT INTO agents(code,user_id,name,phone,status,created_at,created_by,is_test) VALUES(?,NULL,?,?,'نشط',?,'seed',0)")
      .run(c, 'وكيل ' + c, '0100000960' + i, NOW);
  }
  D.db.prepare("INSERT INTO agents(code,user_id,name,phone,status,created_at,created_by,is_test) VALUES('AG-005',NULL,'وكيل فحص ٢ (QA)','01048404794','نشط',?,'qa-setup',1)")
    .run(NOW);
});

N.ok(allAgents().length === 5 && allAgents().filter(a => a.code === 'AG-005').length === 1, '١) الجدول فيه AG-005 مخفي is_test=1 (نفس وضع الإنتاج)');
N.ok(D.db.prepare("SELECT code FROM agents WHERE code='AG-005'").get() === undefined, '٢) الصف مخفي عن القراءة العادية (is_test=0) — فخ الترقيم القديم');

// اعتماد تسجيل وكيل حقيقي من نفس المسار (onboard.convert → agent.createFromSignup)
const uid = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,perms,phone,email,active,must_change,created_at) VALUES(?,?,?,?,?,?,?,?,1,0,?)")
  .run('01000009611', 'متقدم وكيل', 'applicant', null, null, JSON.stringify({ kind: 'supplier' }), '01000009611', 'a@diziel.app', NOW).lastInsertRowid);
const sid = Number(D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,contact,address,status,created_at,national_id,email) VALUES(?,?,?,?,?,?,?,?,?,?)")
  .run(uid, 'agent', 'متقدم وكيل', '01000009611', 'استقطاب سائقين وملاك فقط', 'القاهرة', 'بانتظار الموافقة', NOW, '29001011234911', 'a@diziel.app').lastInsertRowid);

let ref = null, err = null;
try { ref = OB.convert(D.db.prepare('SELECT * FROM signups WHERE id=?').get(sid), {}, admin, bad); } catch (e) { err = e.message; }
N.ok(!err, '٣) اعتماد تسجيل وكيل نجح مع وجود صف مخفي (مفيش UNIQUE على agents.code)', err);
N.ok(ref === 'AG-006', '٤) كود الوكيل الجديد AG-006 — عدّى AG-005 المحجوز لصف الفحص', ref);
N.ok(allAgents().filter(a => a.code === 'AG-006').length === 1, '٥) سجل الوكيل الجديد اتكتب فعلاً بكود AG-006', ref);

// الصف المخفي ما اتلمسش
const hid = allAgents().filter(a => a.code === 'AG-005')[0] || {};
N.ok(String(hid.name) === 'وكيل فحص ٢ (QA)' && Number(hid.is_test) === 1, '٦) صف الفحص AG-005 زي ما هو (اسمه وis_test=1)', hid);

// الترقيم بعده: الصف الجديد ظاهر، فالكود اللي بعده AG-007
const uid2 = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,perms,phone,email,active,must_change,created_at) VALUES(?,?,?,?,?,?,?,?,1,0,?)")
  .run('01000009612', 'متقدم وكيل ٢', 'applicant', null, null, JSON.stringify({ kind: 'supplier' }), '01000009612', 'b@diziel.app', NOW).lastInsertRowid);
const sid2 = Number(D.db.prepare("INSERT INTO signups(user_id,kind,name,phone,contact,address,status,created_at,national_id,email) VALUES(?,?,?,?,?,?,?,?,?,?)")
  .run(uid2, 'agent', 'متقدم وكيل ٢', '01000009612', 'استقطاب سائقين وملاك فقط', 'القاهرة', 'بانتظار الموافقة', NOW, '29001011234912', 'b@diziel.app').lastInsertRowid);
let ref2 = null, err2 = null;
try { ref2 = OB.convert(D.db.prepare('SELECT * FROM signups WHERE id=?').get(sid2), {}, admin, bad); } catch (e) { err2 = e.message; }
N.ok(!err2 && ref2 === 'AG-007', '٧) الاعتماد اللي بعده بياخد AG-007 (الترقيم ماشي صح)', err2 || ref2);

const codes = allAgents().map(a => a.code);
N.ok(new Set(codes).size === codes.length, '٨) مفيش كود وكيل مكرر في الجدول', codes);
N.done();
