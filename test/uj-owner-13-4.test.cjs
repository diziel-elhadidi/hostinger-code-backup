'use strict';
// ============================================================================
// UJ-OWNER-13-4 — صور العربية والمقطورة: الإجبارية قبل الاعتماد
//   القاعدة: العربية ما تتاعتمدش وصورها الإجبارية (٥ زوايا) ناقصة، والرسالة بتسمّي الناقص.
//   الأدمن بس يتجاوز بسبب مكتوب (٥ أحرف على الأقل) — والتجاوز يتسجل في التدقيق.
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

// عربية واحدة، ومرفقات الصور بتربط بالزوايا
db.prepare("INSERT INTO trucks(code,head_plate,type,status) VALUES('TR-1','ن ر ق 1234','قلاب','متاحة')").run();
const att = db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,stored) VALUES('trucks','TR-1',?,?,'x')");
const ids = {};
for (const a of TP.REQUIRED) ids[a] = Number(att.run('صورة العربية — ' + (TP.ANGLES.find((x) => x.key === a) || {}).ar, a + '.jpg').lastInsertRowid);

const bad = (m) => { const e = new Error(m); e.status = 400; return e; };

// ===== ١) البوابة نفسها =====
let g = TP.approvalGate('trucks', 'TR-1');
ok(g.ok === false && g.missing.length === 5, 'عربية من غير صور: البوابة مقفولة والناقص ٥ زوايا', g.missing);
ok(/صور العربية ناقصة/.test(g.why) && /أمامي/.test(g.why), 'الرسالة بتقول «صور العربية ناقصة» وبتسمّي الزاوية', g.why);

TP.add({ truck: 'TR-1', angle: 'front', attachment_id: ids.front, by: 'ops1' });
TP.add({ truck: 'TR-1', angle: 'rear', attachment_id: ids.rear, by: 'ops1' });
g = TP.approvalGate('trucks', 'TR-1');
ok(g.ok === false && g.missing.length === 3, 'بصورتين من ٥: لسه مقفولة والناقص ٣', g.missing);
ok(!/أمامي/.test(g.why) && /جانبي يمين/.test(g.why), 'الموجود مش في الناقص، والناقص بالتسمية', g.why);

for (const a of ['right', 'left', 'plate']) TP.add({ truck: 'TR-1', angle: a, attachment_id: ids[a], by: 'ops1' });
g = TP.approvalGate('trucks', 'TR-1');
ok(g.ok === true && g.percent === 100, 'الزوايا الخمسة كاملة: البوابة مفتوحة ١٠٠٪', g);

// ===== ٢) المنع وقت الاعتماد =====
db.prepare("INSERT INTO trucks(code,head_plate,type,status) VALUES('TR-2','ن ر ق 5678','فرش','متاحة')").run();
let threw = null;
try { AP.photoBlock({ code: 'TR-2' }, {}, { role: 'operations', username: 'ops1' }, bad); } catch (e) { threw = e; }
ok(!!threw && /صور العربية ناقصة/.test(threw.message), 'اعتماد عربية من غير صور: مرفوض برسالة الصور', threw && threw.message);
ok(!!threw && !/photo_override/.test(threw.message), 'الموظف مش بيشوف خيار التجاوز — التجاوز للأدمن بس', threw && threw.message);

threw = null;
try { AP.photoBlock({ code: 'TR-2' }, { photo_override: 'تم' }, { role: 'admin', username: 'admin' }, bad); } catch (e) { threw = e; }
ok(!!threw && /صور العربية ناقصة/.test(threw.message), 'الأدمن بسبب قصير (٣ حروف): مرفوض', threw && threw.message);
ok(!!threw && /photo_override/.test(threw.message), 'والرسالة بتقول للأدمن إزاي يتجاوز', threw && threw.message);

const before = Number((db.prepare("SELECT COUNT(*) c FROM audit WHERE action='truck_photos_override'").get() || {}).c || 0);
const passed = AP.photoBlock({ code: 'TR-2' }, { photo_override: 'الصور في الورشة وتتصور بكرة' }, { role: 'admin', username: 'admin' }, bad);
const after = Number((db.prepare("SELECT COUNT(*) c FROM audit WHERE action='truck_photos_override'").get() || {}).c || 0);
ok(passed === true && after === before + 1, 'الأدمن بكتب سبب (٥+ حروف): الاعتماد بيمشي والتجاوز اتسجل في التدقيق', { before, after });

ok(AP.photoBlock({ code: 'TR-1' }, {}, { role: 'operations', username: 'ops1' }, bad) === true, 'عربية كاملة الصور: بتعدي من غير أي تجاوز');
ok(TP.approvalGate('trailers', 'TL-1').ok === true, 'المقطورة: مفيش طقم زوايا ليها لسه — البوابة مش بتقفل حاجة مش موجودة');

// ===== ٣) التوصيل في مسار الاعتماد =====
const SV = fs.readFileSync(path.join(__dirname, '..', 'approve.js'), 'utf8');
const trucksBlock = (SV.match(/if \(e === 'trucks'\) \{[\s\S]*?\n      \}/) || [''])[0];
ok(/photoBlock\(r, b, u, bad\)/.test(trucksBlock), 'الفحص متوصّل جوه فرع اعتماد الشاحنة في approve.js');
ok(/p\[3\] === 'approve'/.test(SV), 'الفحص بيمشي على قرار الاعتماد نفسه');

console.log('\nUJ-OWNER-13-4: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
