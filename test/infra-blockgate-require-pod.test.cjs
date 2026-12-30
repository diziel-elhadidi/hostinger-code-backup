'use strict';
// test/infra-blockgate-require-pod.test.cjs — بند INFRA-BLOCKGATE-REQUIRE (٢٥ ديسمبر ٢٠٢٦).
// المطلوب: مفيش صرف لمستحق المورد قبل ما يتحط إثبات تسليم (POD) على النقلة، والبوابة مربوطة بمسار الصرف
// الفعلي مش بتيست بس، والاستثناء بصلاحية + سبب مكتوب + سطر تدقيق، والفشل في الفحص = موقوف (fail-closed).
const H = require('./_ujops');
const { D } = H.boot('bgpod');
const t = H.harness();
const K = require('../compute');
const s = H.seed(D);
const PG = require('../prepodgate');
const C = require('../collect');

// ١) نقلة بدون إثبات تسليم: الصرف موقوف بسبب واضح
const b0 = C.supplierPayBlock({ code: s.op, _pod: 0 });
t.ok(b0.blocked === true && /إثبات التسليم|POD/.test(String(b0.why)), 'صرف مستحق المورد قبل POD موقوف', JSON.stringify(b0));

// ٢) POD حقيقي على النقلة (مرفق بنوع إثبات التسليم) بيتحسب في compute → الصرف مسموح
D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,stored,created_at,created_by) VALUES(?,?,?,?,?,?,?)').run('operations', s.op, K.POD_KIND, 'pod-test.pdf', 'test/pod-test.pdf', D.now(), 'test');
let pod = 0; try { const c = K.computeAll(); pod = ((c.maps.ops.get(s.op)) || {})._pod || 0; } catch (e) { pod = 0; }
t.ok(pod === 1, 'إثبات التسليم المرفوع بيتحسب على النقلة (op._pod)', pod);
const b1 = C.supplierPayBlock({ code: s.op, _pod: pod });
t.ok(b1.blocked === false, 'بعد رفع POD الصرف مسموح', JSON.stringify(b1));

// ٣) نفس القرار من prepodgate.check (اللي server.js بينادي عليه)
t.ok(PG.check({ code: s.op, _pod: 0 }, { username: 'acc1' }).blocked === true, 'prepodgate بيمنع بدون POD', '');
t.ok(PG.check({ code: s.op, _pod: 1 }, { username: 'acc1' }).blocked === false, 'prepodgate بيسمح مع POD', '');

// ٤) الفشل في الفحص = موقوف مش مفتوح + سطر تدقيق بالخطأ
const orig = C.supplierPayBlock;
C.supplierPayBlock = () => { throw new Error('db down'); };
const bf = PG.check({ code: s.op }, { username: 'acc1' });
C.supplierPayBlock = orig;
t.ok(bf.blocked === true && bf.fail_closed === true, 'لو الفحص رمى الصرف موقوف (fail-closed) مش مفتوح', JSON.stringify(bf));
t.ok(D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='supplier_prepod_gate_error'").get().c > 0, 'عطل الفحص بيتسجل في audit', '');

// ٥) البوابة متوصلة على مسار الصرف الفعلي في server.js (قيد «سداد لمورد»)، مش في التيست بس
const srv = H.read('server.js');
const at = srv.indexOf("full.type === 'سداد لمورد' && full.operation");
t.ok(at > 0 && /prepodgate'\)\.check\(_po, u\)/.test(srv.slice(at, at + 700)), 'البوابة متوصلة على مسار تسجيل «سداد لمورد» في server.js', at);
const seg = at > 0 ? srv.slice(at, at + 1600) : '';
t.ok(/moneyBoss\(u\)/.test(seg) && /spay_prepod_override/.test(seg), 'الاستثناء لمسؤول مالي بسبب مكتوب (spay_prepod_override)', '');
t.ok(/supplier_prepod_override'[\s\S]{0,300}operation: _po && _po\.code[\s\S]{0,220}amount: Number\(full\.net\)[\s\S]{0,220}reason: why2/.test(seg), 'الاستثناء بيتسجل في audit بالنقلة والمبلغ والسبب', '');

// ٦) مسارات تانية بتكتب «سداد لمورد» مباشرة في الدفتر — بتتعرض هنا عشان تفضل ظاهرة لحد ما تتقفل
const others = ['paytransfer.js', 'paymentreceipts.js', 'claims.js', 'invoices.js'].filter((f) => { try { return /'سداد لمورد'/.test(H.read(f)); } catch (e) { return false; } });
console.log('  ⚠ مسارات بتكتب «سداد لمورد» مباشرة (نفس بوابة POD لسه مش متوصلة عليها): ' + (others.join(' · ') || 'مفيش'));
t.done();
