'use strict';
// ============================================================================
// UJ-TWOWAY — تقييم في الاتجاهين بعد الرحلة: العميل يقيّم السواق، والسواق يقيّم العميل
//   اللي بيتأكد هنا: التقييم بيفتح بعد التسليم بس · كل طرف بيقيّم مرة واحدة ·
//   التقييم مخفي لحد ما الطرف التاني يقيّم · التقييم السالب بيعمل سجل نزاع · مفيش تقييم لطرف غلط.
//   node test/uj-twoway-ratings.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-twoway-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { if (process.env.DZ_TEST_VERBOSE) console.log('skip: ' + e.message); }

const D = require(path.join(ROOT, 'db'));
const TW = require(path.join(ROOT, 'twoway'));
const db = D.db;
try { db.exec('ALTER TABLE users ADD COLUMN review_account INTEGER DEFAULT 0'); } catch (e) { }

const today = new Date().toISOString().slice(0, 10);
db.prepare("INSERT INTO parties(code,name,type,status,approval) VALUES('CL-R1','عميل تقييم','عميل مباشر','نشط','معتمد')").run();
try { db.prepare("INSERT INTO drivers(code,name) VALUES('DR-R1','سواق تقييم')").run(); } catch (e) { db.prepare("INSERT INTO drivers(code,name,display_handle) VALUES('DR-R1','سواق تقييم','سواق تقييم')").run(); }
const mkUser = (name, role, party) => { const h = D.hashPw('pw'); return Number(db.prepare('INSERT INTO users(username,name,role,party,salt,hash,active,must_change) VALUES(?,?,?,?,?,?,1,0)').run(name, name, role, party || null, h.salt, h.hash).lastInsertRowid); };
const uClient = mkUser('clr1', 'portal', 'CL-R1');
const uDriver = mkUser('drvr1', 'driver', 'DR-R1');
const uOther = mkUser('other1', 'portal', 'CL-R1');   // نفس الطرف لكن مش على الرحلة

// عرض + نقلة مسلّمة
try { db.prepare("INSERT INTO offers(code,client) VALUES('OF-R1','CL-R1')").run(); } catch (e) { }
const ocols = db.prepare('PRAGMA table_info(operations)').all().map((c) => c.name);
const orow = { code: 'OP-R1', status: 'تم التسليم', client: 'CL-R1', supplier: 'SP-R1', driver: 'DR-R1', offer: 'OF-R1', delivery_date: today, start_date: today, approval: 'معتمد' };
const use = Object.keys(orow).filter((k) => ocols.includes(k));
db.prepare('INSERT INTO operations(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => orow[k]));

// ---------- ١) التقييم بيفتح للطرفين بعد التسليم ----------
const stC = TW.state({ id: uClient, role: 'portal', party: 'CL-R1' }, 'OP-R1');
const stD = TW.state({ id: uDriver, role: 'driver', party: 'DR-R1' }, 'OP-R1');
ok(stC && stC.side === 'client' && stC.can_rate === true, 'العميل يقدر يقيّم بعد التسليم', JSON.stringify(stC && { side: stC.side, can_rate: stC.can_rate }));
ok(stD && stD.side === 'driver' && stD.can_rate === true, 'السواق يقدر يقيّم بعد التسليم', JSON.stringify(stD && { side: stD.side, can_rate: stD.can_rate }));
ok(stC && stC.ratee && stC.ratee.code === 'DR-R1', 'العميل بيقيّم السواق', stC && stC.ratee && stC.ratee.code);
ok(stD && stD.ratee && stD.ratee.code === 'CL-R1', 'السواق بيقيّم العميل', stD && stD.ratee && stD.ratee.code);

// ---------- ٢) العميل يقيّم ----------
const r1 = TW.submit({ id: uClient, role: 'portal', party: 'CL-R1', username: 'clr1' }, { code: 'OP-R1', stars: 5, tags: ['في الميعاد'], note: 'تمام' }, { headers: {} });
ok(r1 && r1.ok && r1.stars === 5, 'تقييم العميل للسواق اتسجل', JSON.stringify(r1 && { stars: r1.stars }));
const rowC = db.prepare("SELECT * FROM trip_ratings WHERE operation='OP-R1' AND side='client'").get();
ok(!!rowC && rowC.ratee_side === 'driver' && rowC.ratee_code === 'DR-R1', 'الصف متسجل: من العميل للسواق', rowC && [rowC.side, rowC.ratee_side, rowC.ratee_code].join('|'));

// ---------- ٣) تقييم السواق مخفي لحد ما يقيّم هو ----------
const stC2 = TW.state({ id: uClient, role: 'portal', party: 'CL-R1' }, 'OP-R1');
ok(stC2.theirs === null && stC2.theirs_pending === false, 'العميل ما بيشوفش تقييم لسه مفيش', JSON.stringify({ theirs: stC2.theirs, pending: stC2.theirs_pending }));

// ---------- ٤) السواق يقيّم العميل (سلبي) ----------
const r2 = TW.submit({ id: uDriver, role: 'driver', party: 'DR-R1', username: 'drvr1' }, { code: 'OP-R1', stars: 2, tags: ['انتظار طويل'], note: 'استنى كتير' }, { headers: {} });
ok(r2 && r2.ok && r2.stars === 2, 'تقييم السواق للعميل اتسجل', JSON.stringify(r2 && { stars: r2.stars }));
const rowD = db.prepare("SELECT * FROM trip_ratings WHERE operation='OP-R1' AND side='driver'").get();
ok(!!rowD && rowD.ratee_side === 'client' && rowD.ratee_code === 'CL-R1', 'الصف متسجل: من السواق للعميل', rowD && [rowD.side, rowD.ratee_side, rowD.ratee_code].join('|'));

// ---------- ٥) التقييم السالب عمل سجل نزاع ----------
const inc = db.prepare("SELECT * FROM incidents WHERE operation='OP-R1'").all();
ok(inc.length === 1, 'تقييم نجتين عمل سجل في النزاعات والحوادث', inc.length);
ok(!!rowD && !!rowD.case_code, 'التقييم نفسه مربوط بكود النزاع', rowD && rowD.case_code);

// ---------- ٦) بعد ما الطرفين قيّموا، كل واحد بيشوف تقييم التاني ----------
const stC3 = TW.state({ id: uClient, role: 'portal', party: 'CL-R1' }, 'OP-R1');
ok(stC3.theirs && stC3.theirs.stars === 2, 'العميل بقى شايف تقييم السواق (نجمتين)', JSON.stringify(stC3.theirs));
const stD3 = TW.state({ id: uDriver, role: 'driver', party: 'DR-R1' }, 'OP-R1');
ok(stD3.theirs && stD3.theirs.stars === 5, 'السواق بقى شايف تقييم العميل (٥ نجوم)', JSON.stringify(stD3.theirs));

// ---------- ٧) UJ-TWOWAY-FINAL: التقييم نهائي — مفيش تعديل ----------
let finalErr = null;
try { TW.submit({ id: uClient, role: 'portal', party: 'CL-R1', username: 'clr1' }, { code: 'OP-R1', stars: 4 }, { headers: {} }); } catch (e) { finalErr = e; }
ok(!!finalErr && finalErr.status === 409, 'محاولة تعديل التقييم بترفض 409', finalErr && finalErr.status);
ok(!!finalErr && /نهائي/.test(finalErr.message) && /شكوى/.test(finalErr.message), 'الرسالة بتقول التقييم نهائي وبتوجّه للشكاوى', finalErr && finalErr.message);
const cnt = db.prepare("SELECT COUNT(*) n FROM trip_ratings WHERE operation='OP-R1' AND side='client'").get().n;
const starsNow = db.prepare("SELECT stars FROM trip_ratings WHERE operation='OP-R1' AND side='client'").get().stars;
ok(cnt === 1 && starsNow === 5, 'التقييم ما اتغيرش (لسه ٥ نجوم وصف واحد)', cnt + '/' + starsNow);
const stF = TW.state({ id: uClient, role: 'portal', party: 'CL-R1' }, 'OP-R1');
ok(stF.can_edit === false && stF.can_rate === false, 'الحالة بتقول مفيش تعديل ولا تقييم تاني', JSON.stringify({ can_edit: stF.can_edit, can_rate: stF.can_rate }));

// ---------- ٨) طرف مش على الرحلة ما يقدرش يقيّم ----------
let blocked = false;
try { TW.submit({ id: uOther, role: 'portal', party: 'CL-R1', username: 'other1' }, { code: 'OP-R1', stars: 5 }, { headers: {} }); } catch (e) { blocked = true; }
ok(blocked, 'حساب تاني على نفس الطرف ما يقدرش يقيّم مكان العميل');

// ---------- ٩) رحلة لسه ما اتسلمتش = مفيش تقييم ----------
db.prepare("UPDATE operations SET status='في الطريق' WHERE code='OP-R1'").run();
let blocked2 = false;
try { TW.submit({ id: uDriver, role: 'driver', party: 'DR-R1', username: 'drvr1' }, { code: 'OP-R1', stars: 5 }, { headers: {} }); } catch (e) { blocked2 = true; }
ok(blocked2, 'التقييم مقفول قبل التسليم');

console.log((fail ? 'FAIL' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
