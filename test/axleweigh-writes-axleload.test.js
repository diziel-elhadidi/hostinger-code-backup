'use strict';
// test/axleweigh-writes-axleload.test.js — AXLEWEIGH-WRITES-AXLELOAD: كل بوابة بتسجّل في جدولها
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-axw-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { } } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const W = require(path.join(ROOT, 'warngate'));
const AL = require(path.join(ROOT, 'axleload'));
const src = fs.readFileSync(path.join(ROOT, 'axleload.js'), 'utf8');
ok(/gate\('axleweigh'/.test(src), 'مسار الميزان بينادي gate(axleweigh)');
ok(/gate\('axleload'/.test(src), 'مسار الحمولة بينادي gate(axleload)');
const weighUses = (src.match(/gate\('axleload'/g) || []).length;
ok(weighUses === 1, 'مفيش أكتر من نداء واحد على axleload (الميزان مابيسجّلش فيه)', weighUses);
ok(W.HARD.orgteam === 'block', 'orgteam منع دائم (HARD)', W.HARD.orgteam);
ok(W.HARD.contractgate === 'block', 'contractgate منع دائم (HARD)', W.HARD.contractgate);
// تسجيل فعلي: warn على axleweigh بيكتب في dz_axleweigh_warn مش dz_axleload_warn
const setMode = (k, v) => { try { D.setSetting('lists', D.getSettings().lists || {}); } catch (e) {} try { D.db.prepare("INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=?").run(k, JSON.stringify(v), JSON.stringify(v)); } catch (e) { try { D.db.prepare('INSERT OR REPLACE INTO settings(k,v) VALUES(?,?)').run(k, JSON.stringify(v)); } catch (e2) {} } try { D.db.prepare("UPDATE settings SET v=v WHERE k='data_version'").run(); } catch (e) {} };
setMode('axleweigh_gate_mode', 'warn');
const before = { w: W.count('axleweigh'), l: W.count('axleload') };
W.gate('axleweigh', true, 'T-AXW-1', { side: 'weigh' });
const after = { w: W.count('axleweigh'), l: W.count('axleload') };
ok(after.w === before.w + 1, 'التحذير اتسجل في dz_axleweigh_warn', JSON.stringify([before.w, after.w]));
ok(after.l === before.l, 'dz_axleload_warn ماتغيّرش', JSON.stringify([before.l, after.l]));
console.log('\naxleweigh-writes-axleload: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
