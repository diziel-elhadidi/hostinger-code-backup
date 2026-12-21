'use strict';
// ============================================================================
// UJ-OWNER-13-4 — صور العربية والمقطورة: الإجبارية قبل الاعتماد
//   القاعدة: نفس طقم الزوايا (٥ إجبارية) للعربية والمقطورة.
//   الإجبارية بمفتاح settings.truck_photos_required — الافتراضي مقفول:
//     مقفول = الشاشة بتوري الناقص وتحذّر، والاعتماد مفتوح.
//     مفتوح = مفيش اعتماد والصور ناقصة، والأدمن بس يتجاوز بسبب مكتوب (٥+ حروف) بيتسجل في التدقيق.
// التشغيل: node test/uj-owner-13-4.test.cjs
// ============================================================================
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-owner-13-4');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => ({ ok: true }), assertNotProdWrite: () => true, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db'); const TP = require('../truckphotos'); const AP = require('../approve');
const db = D.db;

db.prepare("INSERT INTO trucks(code,head_plate,type,status) VALUES('TR-1','ن ر ق 1234','قلاب','متاحة')").run();
db.prepare("INSERT INTO trucks(code,head_plate,type,status) VALUES('TR-2','ن ر ق 5678','فرش','متاحة')").run();
db.prepare("INSERT INTO trailers(code,plate,type,status) VALUES('TL-1','م ق ط 4321','مقطورة','متاحة')").run();
const att = db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,stored) VALUES(?,?,?,?,'x')");
const ids = {};
for (const a of TP.REQUIRED) ids['trucks_' + a] = Number(att.run('trucks', 'TR-1', 'صورة العربية — ' + (TP.ANGLES.find((x) => x.key === a) || {}).ar, a + '.jpg').lastInsertRowid);
for (const a of TP.REQUIRED) ids['trailers_' + a] = Number(att.run('trailers', 'TL-1', 'صورة المقطورة — ' + (TP.ANGLES.find((x) => x.key === a) || {}).ar, 't' + a + '.jpg').lastInsertRowid);

const bad = (m) => { const e = new Error(m); e.status = 400; return e; };

ok(TP.REQUIRED.length === 5 && TP.SUBJECTS.trailers && TP.SUBJECTS.trucks, 'نفس الخمس زوايا للعربية والمقطورة (subject)', TP.REQUIRED);
let g = TP.approvalGate('trucks', 'TR-1');
ok(g.ok === false && g.missing.length === 5 && g.subject === 'trucks', 'عربية من غير صور: البوابة مقفولة والناقص ٥', g.missing);
ok(/صور العربية ناقصة/.test(g.why) && /أمامي/.test(g.why), 'الرسالة بتسمّي الوحدة والزاوية', g.why);
let gt = TP.approvalGate('trailers', 'TL-1');
ok(gt.ok === false && gt.missing.length === 5 && gt.subject === 'trailers', 'مقطورة من غير صور: نفس القاعدة', gt.missing);
ok(/صور المقطورة ناقصة/.test(gt.why), 'ورسالة المقطورة بتقول مقطورة', gt.why);

TP.add({ truck: 'TR-1', angle: 'front', attachment_id: ids.trucks_front, by: 'ops1' });
TP.add({ truck: 'TR-1', angle: 'rear', attachment_id: ids.trucks_rear, by: 'ops1' });
g = TP.approvalGate('trucks', 'TR-1');
ok(g.ok === false && g.missing.length === 3 && g.percent === 40, 'صورتين من ٥: ٤٠٪ والناقص ٣', { percent: g.percent, missing: g.missing });
ok(!/أمامي/.test(g.why) && /جانبي يمين/.test(g.why), 'الموجود مش في الناقص', g.why);
for (const a of ['right', 'left', 'plate']) TP.add({ truck: 'TR-1', angle: a, attachment_id: ids['trucks_' + a], by: 'ops1' });
g = TP.approvalGate('trucks', 'TR-1');
ok(g.ok === true && g.percent === 100, 'الخمسة كاملة: البوابة مفتوحة ١٠٠٪', g.percent);

for (const a of TP.REQUIRED) TP.add({ truck: 'TL-1', subject: 'trailers', angle: a, attachment_id: ids['trailers_' + a], by: 'ops1' });
gt = TP.approvalGate('trailers', 'TL-1');
ok(gt.ok === true && gt.percent === 100, 'مقطورة كاملة الزوايا: البوابة مفتوحة', gt.percent);
ok(TP.gaps('TR-1', 'trailers').complete === false, 'صور المقطورة ما بتحسبش للعربية اللي بنفس الكود — الفصل بالنوع', TP.gaps('TR-1', 'trailers'));

ok(TP.enforce() === false, 'المفتاح مقفول من غير أي إعداد (الافتراضي)', TP.enforce());
let passed = AP.photoBlock({ code: 'TR-2' }, {}, { role: 'operations', username: 'ops1' }, bad, 'trucks');
ok(passed === null, 'والمفتاح مقفول: photoBlock بترجع null — تحذير بس ومفيش منع', passed);
passed = AP.photoBlock({ code: 'TL-1' }, {}, { role: 'operations', username: 'ops1' }, bad, 'trailers');
ok(passed === null, 'ونفس الشيء للمقطورة', passed);
ok(TP.approvalGate('trucks', 'TR-2').missing.length === 5, 'والناقص بيتعرض برضه للعلم (٥ زوايا)', TP.approvalGate('trucks', 'TR-2').missing);

D.setSetting('truck_photos_required', true);
ok(TP.enforce() === true, 'بعد تفعيل settings.truck_photos_required', TP.enforce());
let threw = null;
try { AP.photoBlock({ code: 'TR-2' }, {}, { role: 'operations', username: 'ops1' }, bad, 'trucks'); } catch (e) { threw = e; }
ok(!!threw && /صور العربية ناقصة/.test(threw.message), 'مفعّل: اعتماد عربية من غير صور مرفوض بالاسم', threw && threw.message);
ok(!!threw && !/photo_override/.test(threw.message), 'الموظف مش بيشوف خيار التجاوز', threw && threw.message);
threw = null;
try { AP.photoBlock({ code: 'TL-1' }, {}, { role: 'operations', username: 'ops1' }, bad, 'trailers'); } catch (e) { threw = e; }
ok(threw === null, 'مفعّل: مقطورة كاملة الصور بتعدي', threw && threw.message);
threw = null;
try { AP.photoBlock({ code: 'TR-2' }, { photo_override: 'تم' }, { role: 'admin', username: 'admin' }, bad, 'trucks'); } catch (e) { threw = e; }
ok(!!threw && /photo_override/.test(threw.message), 'الأدمن بسبب قصير: مرفوض والرسالة بتقول إزاي يتجاوز', threw && threw.message);
const before = Number((db.prepare("SELECT COUNT(*) c FROM audit WHERE action='truck_photos_override'").get() || {}).c || 0);
ok(AP.photoBlock({ code: 'TR-2' }, { photo_override: 'الصور في الورشة وتتصور بكرة' }, { role: 'admin', username: 'admin' }, bad, 'trucks') === true, 'الأدمن بسبب مكتوب: بيمشي');
const after = Number((db.prepare("SELECT COUNT(*) c FROM audit WHERE action='truck_photos_override'").get() || {}).c || 0);
ok(after === before + 1, 'والتجاوز اتسجل في التدقيق', { before, after });
ok(AP.photoBlock({ code: 'TR-1' }, {}, { role: 'operations', username: 'ops1' }, bad, 'trucks') === true, 'عربية كاملة الصور: بتعدي من غير تجاوز');
D.setSetting('truck_photos_required', false);
ok(TP.enforce() === false, 'والمفتاح بيرجع يتقفل من الإعدادات', TP.enforce());

const SV = fs.readFileSync(path.join(__dirname, '..', 'approve.js'), 'utf8');
const trucksBlock = (SV.match(/if \(e === 'trucks'\) \{[\s\S]*?\n      \}/) || [''])[0];
ok(/photoBlock\(r, b, u, bad, 'trucks'\)/.test(trucksBlock), 'الفحص متوصّل في فرع اعتماد الشاحنة');
ok(/if \(e === 'trailers'\) photoBlock\(r, b, u, bad, 'trailers'\)/.test(SV), 'والفحص متوصّل في فرع اعتماد المقطورة');
ok(/p\[3\] === 'approve'/.test(SV), 'والفحص بيمشي على قرار الاعتماد نفسه');

const VIEW = path.join(__dirname, '..', 'public', 'truckphotosview.js');
ok(fs.existsSync(VIEW), 'شاشة الصور موجودة (public/truckphotosview.js)');
const VW = fs.readFileSync(VIEW, 'utf8');
ok(/window\.pageTruckPhotos = async function/.test(VW), 'الشاشة مسجّلة كـpageTruckPhotos');
ok(/api\('truck-photos'\)/.test(VW) && /api\('truck-photos', \{ method: 'POST'/.test(VW), 'بتقرا الناقص وبتسجل الزاوية');
ok(/state\.tab === 'trailers'/.test(VW) && /tp-tab/.test(VW), 'وفيها تاب تاني للمقطورات');
ok(/entity: entity/.test(VW) && /'trailers' : 'trucks'/.test(VW), 'ورفع صورة المقطورة بيتربط بمستندات المقطورة');
ok(/الإجبارية مقفولة — بتتفعّل من الإعدادات/.test(VW), 'وفيها سطر «الإجبارية مقفولة — بتتفعّل من الإعدادات»');
ok(/الإجبارية مفعّلة/.test(VW), 'وسطر تاني لما تتفعّل');
const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8');
ok(/truckphotosview\.js/.test(HTML), 'الشاشة متحمّلة كـ<script> في index.html');
const APP2 = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(/k === 'truck-photos'.*pageTruckPhotos/.test(APP2), 'وراوتر app.js بيفتح #/truck-photos');
ok(/\['truck-photos', 'صور العربية'\]/.test(APP2), 'ولها مدخل في القائمة');

// ===== ٦) المفتاح من الإعدادات =====
const SV2 = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok(/const KNOWN = \[[^\]]*'truck_photos_required'/.test(SV2), 'المفتاح مسموح في حفظ الإعدادات (KNOWN)');
ok(/if \('truck_photos_required' in b\)/.test(SV2), 'وله معالج حفظ صريح');
ok(/settings_truck_photos_required/.test(SV2), 'وتغييره بيتسجل في التدقيق');
ok(/truck_photos_required: tpOn\.checked/.test(APP2), 'وفي الشاشة مفتاح «إجبارية صور العربية والمقطورة» في الإعدادات');

console.log('\nUJ-OWNER-13-4: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
