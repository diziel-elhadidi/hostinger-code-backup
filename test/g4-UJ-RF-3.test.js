'use strict';
// ============================================================================
// test/g4-UJ-RF-3.test.js — UJ-RF-3 «مكافأة المحيل والمحال»
//
// البند: الإحالة بتكافئ **الناحيتين** — المُحيل والمُحال — كل واحدة بقيمتها من الإعدادات،
// والاتنين على نفس النقلة المقفولة. القيمة صفر = الناحية دي مقفولة (مفيش صف ليها).
// السقف `reward_cap_egp` بيقص القيمة، والمدة `reward_expiry_days` بتحط تاريخ انتهاء.
// التفرّد على (النقلة + الناحية): إعادة المسح ما بتكررش الصف.
//
// التشغيل: node test/g4-UJ-RF-3.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-g4-ujrf3');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
// بوابة الدفع بند لوحده (UJ-RF-4.1) — هنا بنعزلها عشان نقيس ناحية المكافأة بس
try { const pg = require.resolve('../paygate'); require.cache[pg] = { id: pg, filename: pg, loaded: true, exports: { check: () => ({ ok: true, missing: 0 }) } }; } catch (e) { }

const D = require('../db');
const R = require('../referral');

const set = (k, v) => { try { D.setSetting(k, v, 'system'); } catch (e) { } };
const rows = () => D.db.prepare('SELECT side, referrer_user, referred_user, beneficiary_user, trip, amount, status, capped, expires_at FROM rewards ORDER BY side').all();
const mkUser = (o) => D.db.prepare("INSERT INTO users(username,name,phone,role,party,active,created_at,my_code,referrer_user) VALUES(?,?,?,?,?,1,?,?,?)").run(o.username, o.name, o.phone, o.role || 'client', o.party || null, D.now(), o.my_code || null, o.referrer_user || null).lastInsertRowid;

(async () => {
  R.ensure();
  const refId = mkUser({ username: 'REF-1', name: 'المُحيل', phone: '01112220001', my_code: 'CLI0001TEST', party: 'CD-R1' });
  const refdId = mkUser({ username: 'REFD-1', name: 'المُحال', phone: '01112220002', referrer_user: refId, party: 'CD-D1' });
  const op = { code: 'OP-RF-3', status: 'مقفلة مالياً', client: 'CD-D1', delivery_date: '2026-12-20' };

  console.log('== UJ-RF-3: ناحيتين على نفس النقلة، كل واحدة بقيمتها ==');
  set('rewards_enabled', true); set('reward_referral_value', 100); set('reward_referee_value', 50); set('reward_cap_egp', 0); set('reward_expiry_days', 30);
  let out = R.sweep([op], {});
  let rs = rows();
  const refSide = rs.find((r) => r.side === 'referrer');
  const refdSide = rs.find((r) => r.side === 'referee');
  ok('اتسجلت ناحيتين (مُحيل + مُحال)', rs.length === 2 && !!refSide && !!refdSide, JSON.stringify(rs));
  ok('مكافأة المُحيل = قيمة المُحيل من الإعدادات (١٠٠)', !!refSide && Number(refSide.amount) === 100, refSide);
  ok('مكافأة المُحال = قيمة المُحال من الإعدادات (٥٠)', !!refdSide && Number(refdSide.amount) === 50, refdSide);
  ok('الاتنين على نفس النقلة', !!refSide && !!refdSide && refSide.trip === 'OP-RF-3' && refdSide.trip === 'OP-RF-3');
  ok('المستفيد من كل ناحية هو صاحبها', !!refSide && !!refdSide && Number(refSide.beneficiary_user) === Number(refId) && Number(refdSide.beneficiary_user) === Number(refdId), JSON.stringify({ refSide, refdSide }));
  ok('الحالتين «مستحقة» (البوابة سليمة ومفيش تحايل)', !!refSide && !!refdSide && refSide.status === 'eligible' && refdSide.status === 'eligible', JSON.stringify(rs));
  const exp = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  ok('تاريخ الانتهاء = النهارده + مدة الصلاحية (٣٠ يوم)', !!refSide && String(refSide.expires_at) === exp, refSide && refSide.expires_at);

  console.log('== UJ-RF-3: إعادة المسح ما بتكررش المكافأة ==');
  R.sweep([op], {});
  rs = rows();
  ok('بعد مسح تاني: لسه صفين بس (تفرّد على النقلة+الناحية)', rs.length === 2, JSON.stringify(rs));

  console.log('== UJ-RF-3: السقف بيقص القيمتين ==');
  set('reward_cap_egp', 30);
  D.db.prepare("DELETE FROM rewards WHERE trip='OP-RF-3'").run();
  R.sweep([op], {});
  rs = rows();
  ok('القيمتين اتقصّوا للسقف (٣٠) واتعلموا capped', rs.length === 2 && rs.every((r) => Number(r.amount) === 30 && Number(r.capped) === 1), JSON.stringify(rs));

  console.log('== UJ-RF-3: قيمة صفر = الناحية مقفولة ==');
  set('reward_cap_egp', 0); set('reward_referee_value', 0);
  D.db.prepare("DELETE FROM rewards WHERE trip='OP-RF-3'").run();
  R.sweep([op], {});
  rs = rows();
  ok('بمكافأة مُحال = ٠: صف واحد بس للمُحيل', rs.length === 1 && rs[0].side === 'referrer' && Number(rs[0].amount) === 100, JSON.stringify(rs));

  console.log('== UJ-RF-3: مفيش مكافأة قبل ما النقلة تتقفل ماليًا ==');
  set('reward_referee_value', 50);
  D.db.prepare("DELETE FROM rewards WHERE trip='OP-RF-3'").run();
  R.sweep([{ code: 'OP-RF-3', status: 'في الطريق', client: 'CD-D1' }], {});
  ok('نقلة لسه ماشية ⇒ صفر مكافآت', rows().length === 0, JSON.stringify(rows()));

  console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
