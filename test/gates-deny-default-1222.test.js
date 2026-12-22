'use strict';
// test/gates-deny-default-1222.test.js — 2026-12-22 (قرار محمد): خمس بوابات مالهاش إعداد
// (move_pay · load_pay · payout · payplan · bol) تبقى «منع» افتراضيًا، وتتقرا كـboolean مش نص.
// العيب اللي بنقفله: الإعداد كان بيتقرا String(...) ويتقارن بقايمة، فقيمة منطقية (true/false)
// كانت بتتقرا كنص فماتأثرش في البوابة خالص — نفس عيب docs_gate_enforce.
const path = require('node:path'); const fs = require('node:fs');
const DIR = path.join(__dirname, '..', '.testdata-denydefault1222');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, exports: {
  ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
  drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
  envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const D = require('../db');
const WG = require('../warngate');
const PG = require('../paygate');
const PP = require('../payplan');
const POG = require('../payoutgate');
const BOL = require('../bol');

let pass = 0, fail = 0;
const t = (l, f) => { try { f(); console.log('✓ ' + l); pass++; } catch (e) { console.log('✗ ' + l + ' — ' + e.message); fail++; } };
const set = (k, v) => D.setSetting(k, v, 'test');
const clear = (k) => { try { D.db.prepare('DELETE FROM settings WHERE k=?').run(k); } catch (e) {} };

// ===== ١) قراءة القيمة: boolean مش نص =====
t('norm: true = منع', () => { if (WG.norm(true) !== 'block') throw new Error(WG.norm(true)); });
t('norm: false = مقفولة', () => { if (WG.norm(false) !== 'off') throw new Error(WG.norm(false)); });
t('norm: نص "true" = منع (مش بيتقري كـ«قيمة مش معروفة»)', () => { if (WG.norm('true') !== 'block') throw new Error(WG.norm('true')); });
t('norm: نص "false" = مقفولة', () => { if (WG.norm('false') !== 'off') throw new Error(WG.norm('false')); });
t('norm: "1" منع و"0" مقفولة', () => { if (WG.norm('1') !== 'block' || WG.norm('0') !== 'off') throw new Error(WG.norm('1') + '/' + WG.norm('0')); });
t('norm: "warn" = تحذير', () => { if (WG.norm('warn') !== 'warn') throw new Error(WG.norm('warn')); });
t('norm: قيمة مش معروفة = فاضي (والبوابة تاخد الافتراضي)', () => { if (WG.norm('xyz') !== '' || WG.norm('') !== '') throw new Error('قيمة مش معروفة اتحسبت وضع'); });

// ===== ٢) غياب الإعداد = منع، لكل بوابة =====
clear('load_pay_gate_mode'); clear('move_pay_gate_mode'); clear('payout_gate_mode'); clear('payplan_gate_mode'); clear('bol_gate_mode');
t('load_pay: مفيش إعداد = منع', () => { if (PG.mode() !== 'block') throw new Error(PG.mode()); });
t('move_pay: مفيش إعداد = منع (مقدم ١٠٪ قبل التحرك)', () => { if (PG.moveMode() !== 'block') throw new Error(PG.moveMode()); });
t('payout: مفيش إعداد = منع', () => { if (POG.mode() !== 'block') throw new Error(POG.mode()); });
t('payplan: مفيش إعداد = منع', () => { if (PP.mode() !== 'block') throw new Error(PP.mode()); });
t('bol: مفيش إعداد = منع (البوليصة من غير تأمين الناقل ماتطلعش)', () => { if (BOL.gateMode() !== 'block') throw new Error(BOL.gateMode()); });

// ===== ٣) قيمة منطقية صريحة بتتحول لوضع مفهوم =====
set('load_pay_gate_mode', false);
t('load_pay: false منطقية = مقفولة (مش منع ولا تجاهل)', () => { if (PG.mode() !== 'off') throw new Error(PG.mode()); });
set('load_pay_gate_mode', 'warn');
t('load_pay: "warn" = تحذير', () => { if (PG.mode() !== 'warn') throw new Error(PG.mode()); });
set('move_pay_gate_mode', false);
t('move_pay: false منطقية = مقفولة', () => { if (PG.moveMode() !== 'off') throw new Error(PG.moveMode()); });
set('payout_gate_mode', 'false');
t('payout: نص "false" = مقفولة (النص بيتقرا مش بيتجاهل)', () => { if (POG.mode() !== 'off') throw new Error(POG.mode()); });
set('payplan_gate_mode', true);
t('payplan: true منطقية = منع', () => { if (PP.mode() !== 'block') throw new Error(PP.mode()); });
set('bol_gate_mode', 'warn');
t('bol: "warn" = تحذير', () => { if (BOL.gateMode() !== 'warn') throw new Error(BOL.gateMode()); });
set('bol_gate_mode', false);
t('bol: false = منع (البوليصة مالهاش وضع مقفولة)', () => { if (BOL.gateMode() !== 'block') throw new Error(BOL.gateMode()); });

// ===== ٤) قيمة مش معروفة = منع، مش مفتوحة =====
set('load_pay_gate_mode', 'حاجة غريبة');
t('load_pay: قيمة مش معروفة = منع (مش مقفولة)', () => { if (PG.mode() !== 'block') throw new Error(PG.mode()); });

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
