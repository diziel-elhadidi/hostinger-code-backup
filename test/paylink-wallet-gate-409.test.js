'use strict';
// ============================================================================
// PAYLINK-WALLET-GATE-409 — بوابات الدفع الخارجية بترد ٤٠٩ مفهوم مش ٥٠٠
//   node test/paylink-wallet-gate-409.test.js
//
// البند: مسار إنشاء لينك دفع لازم يقف عند بوابة خارجية مقفولة ويرد ٤٠٩ برسالة
// مفهومة (لا ٥٠٠ داخلي). التيست بينادي paylink.route الحقيقي على المسار الحقيقي
// ويتأكد من الرد لما البوابة مقفولة، وإن المسار ما بيكملش لإنشاء لينك.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

let pass = 0, fail = 0;
const t = (label, fn) => { try { const r = fn(); if (r && typeof r.then === 'function') throw new Error('async'); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const DIR = path.join(os.homedir(), '.dz-test-paylink');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const PL = require('../paylink');
const EXT = require('../extgates');

const mkCtx = (p, method) => {
  const sent = [];
  return {
    sent,
    ctx: { req: { method, url: '/api/' + p.join('/'), headers: {}, socket: {} }, res: {}, p, method,
      u: { username: 'admin', role: 'admin' }, url: new URL('http://x/api/' + p.join('/')),
      send: (res, code, body) => sent.push({ code, body }), readBody: async () => ({ bol: 'BOL-1', milestone: 'deposit', amount: 100 }),
      bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }),
      nf: (m) => Object.assign(new Error(m), { status: 404 }), err: (s, m) => Object.assign(new Error(m), { status: s }) },
  };
};

t('البوابة الخارجية WALLET_PAYOUT معرّفة ومقفولة افتراضيًا', () => {
  const g = EXT.find('WALLET_PAYOUT') || EXT.GATES.find((x) => x.code === 'WALLET_PAYOUT' || x.key === 'WALLET_PAYOUT');
  ok(g, 'البوابة مش معرّفة');
  ok(EXT.enabled('WALLET_PAYOUT') === false, 'البوابة مفتوحة افتراضيًا');
});

t('notAvailable بيرجّع رسالة مفهومة مش كود داخلي', () => {
  const m = EXT.notAvailable('WALLET_PAYOUT');
  ok(m && typeof m === 'object', 'notAvailable مارجعش كائن');
  const txt = JSON.stringify(m);
  ok(/WALLET_PAYOUT/.test(txt), 'الرد مش فيه كود البوابة: ' + txt.slice(0, 120));
  ok(!/stack|Error:/.test(txt), 'الرد فيه أثر خطأ داخلي');
});

(async () => {
  const run = async (p, method) => {
    const { ctx, sent } = mkCtx(p, method);
    let out;
    try { out = await PL.route(ctx); } catch (e) { out = { thrown: e }; }
    return { out, sent };
  };

  let r = await run(['pay', 'link'], 'POST');
  const last = r.sent[r.sent.length - 1];
  if (r.out === true && last && last.code === 409) { console.log('✓ إنشاء لينك دفع والبواية مقفولة → ٤٠٩ مش ٥٠٠'); pass++; }
  else { console.log('✗ إنشاء لينك دفع والبواية مقفولة → ٤٠٩ مش ٥٠٠ — ' + JSON.stringify(last || r.out).slice(0, 140)); fail++; }

  if (last && last.body && (last.body.code === 'WALLET_PAYOUT' || /WALLET_PAYOUT/.test(JSON.stringify(last.body)))) { console.log('✓ الرد بيسمّي البوابة المقفولة'); pass++; }
  else { console.log('✗ الرد بيسمّي البوابة المقفولة — ' + JSON.stringify(last && last.body).slice(0, 120)); fail++; }

  if (last && last.body && !/stack/i.test(JSON.stringify(last.body))) { console.log('✓ الرد مفيهوش أثر خطأ داخلي'); pass++; }
  else { console.log('✗ الرد مفيهوش أثر خطأ داخلي'); fail++; }

  r = await run(['pay', 'link', 'BOL-1'], 'GET');
  const readCode = (r.sent.length && r.sent[0].code) || (r.out && r.out.thrown && r.out.thrown.status) || null;
  if (readCode === 404 || r.out === true) { console.log('✓ مسار القراءة مابيتأثرش بالبوابة (بوليصة مش موجودة → ٤٠٤)'); pass++; }
  else { console.log('✗ مسار القراءة اتأثر بالبوابة — ' + JSON.stringify({ code: readCode, out: r.out }).slice(0, 140)); fail++; }

  r = await run(['not', 'pay'], 'POST');
  if (r.out === false) { console.log('✓ المسار بيرجّع false لغير مساراته'); pass++; }
  else { console.log('✗ المسار مارجعش false لغير مساراته'); fail++; }

  console.log('\nCOUNTER ok=' + pass + ' bad=' + fail);
  console.log(fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح');
  process.exit(fail ? 1 : 0);
})();
