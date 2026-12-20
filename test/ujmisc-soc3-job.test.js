'use strict';
// test/ujmisc-soc3-job.test.js — UJ-SOC-3: جوب النشر التلقائي (nightly.socialTick) بشرط الموافقة البشرية.
//   node test/ujmisc-soc3-job.test.js
const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-soc3job');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const SA = require('../socialauto');
const N = require('../nightly');
const mk = { username: 'mk1', role: 'marketing' };
const boss = { username: 'ex1', role: 'executive' };

D.setSetting('social_live', true);
D.setSetting('social_api', { 'فيسبوك': { token: 'tok' } });

// بوست معتمد ومستحق
const a = SA.create({ platform: 'فيسبوك', body: 'معتمد ومستحق', scheduled_at: '2026-12-19T09:00' }, mk);
SA.act(a.id, 'submit', {}, mk); SA.act(a.id, 'approve', {}, boss);
// بوست بانتظار الموافقة ومستحق
const b = SA.create({ platform: 'فيسبوك', body: 'مش معتمد', scheduled_at: '2026-12-19T09:00' }, mk);
SA.act(b.id, 'submit', {}, mk);
// بوست مسودة ومستحق
const c = SA.create({ platform: 'فيسبوك', body: 'مسودة', scheduled_at: '2026-12-19T09:00' }, mk);

// صفوف التيست بتتعلّم is_test=0 عشان فلتر التيست في الكويري ما يستبعدهاش (TEST-FILTER)
for (const _t of ['operations','offers','parties','trucks','drivers','ledger','expenses','content_items','campaigns','signups','incidents','projects']) { try { D.db.prepare('UPDATE ' + _t + ' SET is_test=0 WHERE is_test IS NULL').run(); } catch (e) { } }

// ===== ١) الجوب مقفول افتراضيًا =====
const off = N.socialTick(true);
ok(off && off.skipped === 'off', 'الجوب مقفول افتراضيًا (settings.social_auto مش true)', off);
ok(SA.get(a.id).published_at === null, 'مفيش نشر والجوب مقفول');

// ===== ٢) بالتشغيل: ينشر المعتمد المستحق بس =====
D.setSetting('social_auto', true);
const on = N.socialTick(true);
ok(on && on.tried === 1 && on.published === 1, 'الجوب حاول بوست واحد ونشر واحد', on);
ok(SA.get(a.id).status === 'منشور' && SA.get(a.id).published_at, 'البوست المعتمد اتنتشر');
ok(SA.get(b.id).status === 'بانتظار الموافقة' && SA.get(b.id).published_at === null, 'البوست اللي بانتظار الموافقة مااتنشرش');
ok(SA.get(c.id).status === 'مسودة' && SA.get(c.id).published_at === null, 'المسودة مااتنشرتش');

// ===== ٣) تشغيل تاني: مفيش نشر مزدوج =====
const again = N.socialTick(true);
ok(again && again.tried === 0 && again.published === 0, 'تشغيل تاني مايعيدش نشر المنشور', again);

// ===== ٤) الموافقة البشرية شرط: حتى لو الجوب شغال، بوست من غير موافقة مايتنشرش أبدًا =====
const d = SA.create({ platform: 'فيسبوك', body: 'مستحق من غير موافقة', scheduled_at: '2026-12-01T09:00' }, mk);
SA.act(d.id, 'submit', {}, mk);
for (let i = 0; i < 3; i++) N.socialTick(true);
ok(SA.get(d.id).published_at === null && SA.get(d.id).status === 'بانتظار الموافقة', 'الجوب عمره ما ينشر بوست من غير موافقة شخص غير اللي كتبه');
// واللي كتبه مايقدرش يوافق بنفسه
let blocked = false;
try { SA.act(d.id, 'approve', {}, mk); } catch (e) { blocked = /مايوافقش/.test(e.message); }
ok(blocked, 'اللي كتب البوست مايقدرش يوافق عليه — فالموافقة لازم تكون من شخص تاني');

// ===== ٥) الجوب موصول بالفحص الخفيف =====
const src = fs.readFileSync(path.join(__dirname, '..', 'nightly.js'), 'utf8');
ok(/try \{ socialTick\(\); \}/.test(src), 'lightTick بينادي socialTick (الجوب بيشتغل مع أي طلب مسجّل)');
ok(/S\.social_auto !== true/.test(src), 'الجوب بيتأكد من مفتاح التشغيل قبل أي نشر');
ok(/module\.exports = \{ socialTick,/.test(src), 'socialTick مصدَّر');

console.log('\n' + (fail ? '✗' : '✓') + ' soc3-job: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
