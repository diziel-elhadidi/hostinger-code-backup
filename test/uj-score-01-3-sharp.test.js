'use strict';
// test/uj-score-01-3-sharp.test.js — UJ-SCORE-01-3 / UJ-SCORE-01-4: نسبة التوثيق بتتحسب من الأوزان وبتتحدث لوحدها
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/tds13-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; }
try { stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) }); } catch (e) { }
try { stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } }); } catch (e) { }
const D = require(path.join(ROOT, 'db'));
const DS = require(path.join(ROOT, 'docscore'));
D.db.prepare("INSERT OR REPLACE INTO trucks(code,head_plate,type,status,is_test) VALUES(?,?,?,?,0)").run('TR-SC', 'ط س 999', 'تريلا', 'متاحة');
const s0 = DS.compute('trucks', 'TR-SC');
ok('عربية فاضية = ٠٪', !!s0 && s0.score === 0 && s0.required_total > 0, s0 && s0.score);
ok('كل بند في الحساب له وزن', !!s0 && Array.isArray(s0.items) && s0.items.every((i) => typeof i.w === 'number' && i.w > 0), s0 && (s0.items || []).length);
const insW = s0.items.find((i) => i.k === 'insurance').w;
const a = D.db.prepare('INSERT INTO attachments(entity,ref_code,kind,name,stored,created_at) VALUES(?,?,?,?,?,?)').run('trucks', 'TR-SC', 'التأمين', 'تأمين.pdf', 'x.pdf', D.now());
DS.approve({ entity: 'trucks', code: 'TR-SC', kind: 'التأمين', attachment_id: Number(a.lastInsertRowid), by: 'test', expires_at: null });
const s1 = DS.compute('trucks', 'TR-SC');
ok('النسبة اتحدثت لوحدها بعد الاعتماد', s1.score > s0.score && s1.score === insW, s0.score + '→' + s1.score);
console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
