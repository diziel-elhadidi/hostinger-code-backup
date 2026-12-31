'use strict';
// ============================================================================
// test/def-392-max-net-payload.test.js — DEF-392 (BR-06، قرار محمد ٣١ ديسمبر ٢٠٢٦)
//
// العيب: الحد ٤٠ طن **صافي** (البضاعة) مش معرّف في الكود ولا مطبّق في أي بوابة.
//   البوابة الوحيدة كانت الوزن الإجمالي على المحاور — والتريلا صافيها المسموح ٣١ طن
//   (٤٧ gross − ١٦ فارغ)، فاللي تركيبة محاوره كبيرة كان ممكن يشيل ٣٩ طن صافي ويعدّي «قانوني».
//
// الإصلاح: meta.js عرّف السقف (max_net_payload_kg = 40000) وweigh.js بيفحص الحمولة الصافية
//   قبل فحص الإجمالي، وبيمنع النقلة الحقيقية اللي تعدّيه (التيست: تنبيه مش قفل).
//
//   node test/def-392-max-net-payload.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-def392-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
// envguard/procsafe بيتستبدلوا هنا بس (نفس عُرف test/axleweigh-writes-axleload.test.js) — عشان التيست
// يقدر يشتغل على شجرة الفرع نفسها بره مسار السيرفر.
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertWrite: () => { }, isDrillDir: () => true, DRILL_ROOT: DIR } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const W = require(path.join(ROOT, 'weigh'));
const M = require(path.join(ROOT, 'meta'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } else { pass++; console.log('✓ ' + l); } };

W.ensure();
const now = D.now();
const today = new Date().toISOString().slice(0, 10);
const mk = (tag, netKg, isTest) => {
  const tr = 'TR-' + tag, op = 'OP-' + tag;
  D.db.prepare('INSERT INTO trucks(code,head_plate,type,empty_kg,status) VALUES(?,?,?,?,?)').run(tr, 'PLATE ' + tag, 'تريلا ستارة', 16000, 'AVAIL');
  D.db.prepare('INSERT INTO offers(code,client,date,status,created_at) VALUES(?,?,?,?,?)').run('OF-' + tag, null, today, 'DEAL', now);
  D.db.prepare('INSERT INTO operations(code,offer,truck,status,start_date,created_at,is_test) VALUES(?,?,?,?,?,?,?)').run(op, 'OF-' + tag, tr, 'جاري التنفيذ', today, now, isTest ? 1 : 0);
  D.db.prepare('INSERT INTO weigh_parts(operation,side,net) VALUES(?,?,?)').run(op, 'load', netKg);
  return op;
};
// الصفوف التجريبية محجوبة بفلتر التيست في db.js — القراءة بتلف في D.withTest زي أي شاشة إدارة
const chk = (op) => { try { return D.withTest(() => W.limitCheck(op)) || {}; } catch (e) { return { err: e.message }; } };

// ١) السقف معرّف ومقروء من مكان واحد
ok(M.MAX_NET_PAYLOAD_KG === 40000, '١) meta.js عرّف سقف الحمولة الصافية ٤٠٠٠٠ كجم', M.MAX_NET_PAYLOAD_KG);
ok(M.maxNetPayloadKg() === 40000, '١) maxNetPayloadKg() بترجّع ٤٠٠٠٠ افتراضيًا', M.maxNetPayloadKg());
ok(M.maxNetPayloadKg({ max_net_payload_kg: 45000 }) === 45000, '١) السقف بيتقرا من إعدادات القوايم لو اتغيّر', M.maxNetPayloadKg({ max_net_payload_kg: 45000 }));

// ٢) ٤١ طن صافي = فوق السقف → قفل النقلة الحقيقية
const over = chk(mk('OVER', 41000, false));
ok(over.band === 'net_over', '٢) ٤١ طن صافي بترجع band=net_over', over.band || over.err);
ok(over.blocked === true && over.ok === false, '٢) النقلة الحقيقية اللي تعدّي السقف مقفولة', { blocked: over.blocked, ok: over.ok });
ok(over.net_over_kg === 1000, '٢) الزيادة محسوبة بالكيلو (١٠٠٠)', over.net_over_kg);
ok(/40/.test(String(over.message)) || /٤٠/.test(String(over.message)), '٢) الرسالة بتقول السقف ٤٠ طن', String(over.message).slice(0, 120));
ok(/BR-06/.test(String(over.message)) || /BR-06/.test(String(over.basis)), '٢) الرسالة/الأساس بيسمّي BR-06', over.basis);

// ٣) ٤٠ طن بالظبط = مش فوق السقف (السقف شامل)
const edge = chk(mk('EDGE', 40000, false));
ok(edge.band !== 'net_over', '٣) ٤٠ طن بالظبط مش زيادة', edge.band || edge.err);

// ٤) ٣٩ طن = تحت السقف
const under = chk(mk('UNDER', 39000, false));
ok(under.band !== 'net_over', '٤) ٣٩ طن صافي مش بتتوقف على قاعدة السقف', under.band || under.err);
ok(under.net_over_kg === 0, '٤) net_over_kg = 0 تحت السقف', under.net_over_kg);

// ٥) النقلة التيست: تنبيه مش قفل (نفس عُرف بوابة المستندات)
const testOp = chk(mk('TEST', 43000, true));
ok(testOp.band === 'net_over' && testOp.blocked === false, '٥) نقلة تيست فوق السقف = تنبيه مش قفل', { band: testOp.band, blocked: testOp.blocked });

// ٦) المصدر: الفحص موجود ومكانه قبل فحص الإجمالي
const WSRC = fs.readFileSync(path.join(ROOT, 'weigh.js'), 'utf8');
const MSRC = fs.readFileSync(path.join(ROOT, 'meta.js'), 'utf8');
ok(/max_net_payload_kg:\s*40000/.test(MSRC), '٦) الرقم مكتوب في meta.js مرة واحدة (قايمة القوايم)', 'لا');
ok(/maxNetPayloadKg\(D\.getSettings\(\)/.test(WSRC), '٦) weigh.js بيقرا السقف من meta', 'لا');
ok(WSRC.indexOf("band: 'net_over'") < WSRC.lastIndexOf("const AX = require('./axleload')"), '٦) فحص الحمولة الصافية قبل فحص الوزن الإجمالي', 'لا');
ok(/net_limit_kg: netMax/.test(WSRC), '٦) كل نتيجة وزن بتحمل السقف اللي اتحاسب عليه', 'لا');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
