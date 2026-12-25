'use strict';
// test/uj-owner-13-8-sharp.test.js — UJ-OWNER-13-8: التخزين والتحقق
// الصورة بتتخزن كمرفق (بصمة sha256 على المرفق)، والربط بمرفق مش موجود بيترفض
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-o138-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const D = require(path.join(ROOT, 'db'));
const TP = require(path.join(ROOT, 'truckphotos'));
const bad = (m) => { const e = new Error(m); e.status = 400; throw e; };
const nf = (m) => { const e = new Error(m); e.status = 404; throw e; };
try { D.db.prepare("INSERT OR REPLACE INTO trucks(code,head_plate,type,status,is_test) VALUES(?,?,?,?,0)").run('TR-O138', 'ط ع 8', 'تريلا', 'متاحة'); } catch (e) { }

const cols = new Set(D.db.prepare('PRAGMA table_info("attachments")').all().map((r) => r.name));
ok('جدول المرفقات فيه بصمة sha256', cols.has('sha256'));
const a = D.db.prepare("INSERT INTO attachments(entity,ref_code,kind,name,stored,created_at,sha256) VALUES(?,?,?,?,?,?,?)").run('trucks', 'TR-O138', 'صور العربية', 'front.jpg', 'f.jpg', D.now(), 'b'.repeat(64));
const attId = Number(a.lastInsertRowid);
ok('المرفق بيتخزن ببصمته', !!D.db.prepare('SELECT sha256 FROM attachments WHERE id=?').get(attId));

let notFound = null; try { TP.add({ truck: 'TR-O138', subject: 'trucks', angle: TP.ANGLES[0].key, attachment_id: 987654, bad, nf }); } catch (e) { notFound = e; }
ok('مرفق مش موجود بيترفض', !!notFound && notFound.status === 400, notFound && notFound.message);
const good = TP.add({ truck: 'TR-O138', subject: 'trucks', angle: TP.ANGLES[0].key, attachment_id: attId, by: 'ops1', bad, nf });
ok('مرفق موجود بيتقبل', !!good && good.ok === true, good && JSON.stringify(good));
const row = D.db.prepare("SELECT * FROM truck_photos WHERE truck='TR-O138'").get();
ok('الربط مخزّن بمعرّف المرفق', !!row && Number(row.attachment_id) === attId, row && row.attachment_id);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
