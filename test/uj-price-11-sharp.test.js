'use strict';
// uj-price-11-sharp.test.js — UJ-PRICE-11 «رسائل واتساب للوكلاء»: الإرسال مقفول افتراضيًا، ومحتاج سقف في الساعة من الإعدادات،
// والأرقام بتتخزن مقنّعة (mask)، وكل إرسال بيتسجل في السجل والتدقيق.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));




const A = require(path.join(ROOT, 'agentwa'));
A.ensure();
try { D.db.prepare("INSERT INTO parties (code,name,phone,type,status) VALUES ('P1','وكيل أ','01001234567','agent','نشط')").run(); } catch (e) { }
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
ok(Object.keys(A.TEMPLATES).length === 4 && Object.values(A.TEMPLATES).every((t) => t.ar && t.en), 'فيه ٤ قوالب رسائل بعربي وإنجليزي', Object.keys(A.TEMPLATES));
ok(A.mask('01001234567') === '010****567', 'التليفون بيتقنّع (أول ٣ وآخر ٣)', A.mask('01001234567'));
ok(A.mask('123') === '****', 'رقم قصير بيتقنّع بالكامل', A.mask('123'));
ok(A.label('queued') && A.label('queued').ar && A.label('queued').en, 'لكل حالة إرسال اسم عربي وإنجليزي', A.label('queued'));
let off = null; try { A.send('P1', { body: 'مرحبا' }, { username: 'موظف' }); } catch (e) { off = e; }
ok(off && off.status === 403 && off.code === 'AGENT_WA_OFF', 'الإرسال مقفول افتراضيًا (٤٠٣ AGENT_WA_OFF)', off && off.message);
D.setSetting('agent_wa_on', 'on');
let noCap = null; try { A.send('P1', { body: 'مرحبا' }, { username: 'موظف' }); } catch (e) { noCap = e; }
ok(noCap && /agent_wa_max_per_hour/.test(String(noCap.message || '')), 'من غير سقف = بيطلب الإعداد بالاسم مش رقم مخترع', noCap && noCap.message);
D.setSetting('agent_wa_max_per_hour', 5);
let badParty = null; try { A.send('NO-SUCH-PARTY', { body: 'مرحبا' }, { username: 'موظف' }); } catch (e) { badParty = e; }
ok(badParty && badParty.status === 400, 'طرف مش موجود = ٤٠٠ بسبب واضح', badParty && badParty.message);
ok(typeof A.sentLastHour() === 'number', 'فيه عدّاد رسائل آخر ساعة', A.sentLastHour());
const pv = A.preview('P1', { template: 'quote_request', ref: 'OP-1' });
ok(pv && pv.body && pv.template === 'quote_request', 'وفيه معاينة نص القالب قبل الإرسال', pv && pv.body.slice(0, 30));
ok(pv && pv.can_send === false && /أكّده|الرقم/.test(String(pv.why || '')), 'والمعاينة بتقول إن الرقم لسه ما اتأكدش', pv && pv.why);
done();
