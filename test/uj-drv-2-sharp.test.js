'use strict';
// uj-drv-2-sharp.test.js — UJ-DRV-2 «رخصه وبياناته في الطلب»
// طلب السواق: بيتعمل بسواق نشط وعلى مالك/عربية موجودين، بيقف منتظر رد، والقرار من صاحب الطلب أو الستاف بس.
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
const Q = require(path.join(ROOT, 'drvreq'));
D.db.exec('CREATE TABLE IF NOT EXISTS drivers(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, status TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS parties(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, name TEXT, type TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS trucks(id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT UNIQUE, head_plate TEXT, owner1 TEXT, owner2 TEXT, supplier TEXT, agent TEXT)');
D.db.prepare("INSERT INTO drivers(code,name,status) VALUES('DRV-1','سواق نشط','نشط')").run();
D.db.prepare("INSERT INTO drivers(code,name,status) VALUES('DRV-2','سواق موقوف','موقوف')").run();
D.db.prepare("INSERT INTO parties(code,name,type) VALUES('OWN-1','مالك أول','owner')").run();
D.db.prepare("INSERT INTO trucks(code,head_plate,owner1) VALUES('TR-1','ن ق ل 4521','OWN-1')").run();
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const nf = (m) => { const e = new Error(m); e.status = 404; throw e; };
const staff = { role: 'operations' };

let noDrv = null;
try { Q.create({ driver: 'DRV-X', party: 'OWN-1', by: 'DRV-1', bad }); } catch (e) { noDrv = e; }
ok(noDrv && noDrv.status === 400, 'سواق مش موجود = ٤٠٠', noDrv && noDrv.message);
let offDrv = null;
try { Q.create({ driver: 'DRV-2', party: 'OWN-1', by: 'DRV-2', bad }); } catch (e) { offDrv = e; }
ok(offDrv && /نشط/.test(offDrv.message), 'سواق موقوف مايعملش طلب', offDrv && offDrv.message);
let nothing = null;
try { Q.create({ driver: 'DRV-1', by: 'DRV-1', bad }); } catch (e) { nothing = e; }
ok(nothing && /حدد/.test(nothing.message), 'طلب من غير مالك ولا عربية مرفوض', nothing && nothing.message);

const r1 = Q.create({ driver: 'DRV-1', party: 'OWN-1', hours: 72, by: 'DRV-1', bad });
ok(r1.ok && r1.id > 0 && r1.hours === 72, 'الطلب بيتعمل وينتظر رد ٧٢ ساعة', r1);
ok(Q.stateOf(D.db.prepare('SELECT * FROM driver_truck_requests WHERE id=?').get(r1.id)) === 'pending', 'حالته pending', true);

let stranger = null;
try { Q.decide({ id: r1.id, action: 'accept', by: 'someone-else', bad, nf }); } catch (e) { stranger = e; }
ok(stranger && /مش عليك/.test(stranger.message), 'قرار من شخص مش صاحب الطلب مرفوض', stranger && stranger.message);

const acc = Q.decide({ id: r1.id, action: 'accept', by: 'OWN-1', bad, nf });
ok(acc.ok && acc.status === 'accepted', 'المالك قبل الطلب → accepted', acc);
let twice = null;
try { Q.decide({ id: r1.id, action: 'reject', by: 'OWN-1', bad, nf }); } catch (e) { twice = e; }
ok(twice && /منتظر/.test(twice.message), 'قرار تاني على طلب اتقرر مرفوض', twice && twice.message);

const r2 = Q.create({ driver: 'DRV-1', truck: 'TR-1', by: 'DRV-1', bad });
ok(!!r2.id, 'طلب على عربية موجودة كمان بيتعمل', r2);
const cn = Q.cancel({ id: r2.id, by: 'DRV-1', reason: 'مش محتاج', bad, nf });
ok(cn.ok && cn.status === 'cancelled', 'السواق بيلغي طلبه → cancelled', cn);

for (let i = 0; i < 10; i++) { try { Q.create({ driver: 'DRV-1', party: 'OWN-1', by: 'DRV-1', bad }); } catch (e) { break; } }
let capHit = null;
try { Q.create({ driver: 'DRV-1', party: 'OWN-1', by: 'DRV-1', bad }); } catch (e) { capHit = e; }
ok(capHit && /١٠ طلبات|10 طلبات/.test(capHit.message), 'سقف ١٠ طلبات منتظرة بيتفرض', capHit && capHit.message);
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
