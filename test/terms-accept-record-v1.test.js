'use strict';
// TERMS-ACCEPT-RECORD-V1 — قرار محمد ٢٨ ديسمبر: قبول شروط الدفع لحظة الطلب مطلوب
// ومتسجل بالإصدار والتاريخ على كل طلب. البوابة بتتحقق من القبول المسجل، مش من وجود الشروط.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const DIR = path.join(os.homedir(), '.dz-test-termsaccept');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) { }
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 200) : '')); } };
let TA = null;
try { TA = require('../termsaccept'); } catch (e) { }
t('TERMS-ACCEPT-RECORD-V1 · موديول القبول موجود', !!TA && typeof TA.check === 'function', 'termsaccept.js مش موجود');
if (!TA) { console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad); process.exit(1); }
t('TERMS-ACCEPT-RECORD-V1 · طلب من غير قبول مسجل ⇒ مرفوض', TA.check({ pay_terms: 'آجل ٣٠ يوم' }).ok === false && TA.check({}).why === 'NO_ACCEPTANCE', TA.check({ pay_terms: 'آجل' }));
const rec = TA.record({ by: 'client-1' });
t('TERMS-ACCEPT-RECORD-V1 · القبول بيسجل الإصدار والتاريخ ومين قبل', !!rec.terms_version && !!rec.terms_accepted_at && rec.terms_accepted_by === 'client-1', rec);
const good = TA.check(rec);
t('TERMS-ACCEPT-RECORD-V1 · طلب بقبول مسجل ⇒ بيعدي', good.ok === true && good.version === TA.VERSION, good);
const stale = TA.check({ terms_version: 'PAY-TERMS-v0', terms_accepted_at: rec.terms_accepted_at, terms_accepted_by: 'client-1' });
t('TERMS-ACCEPT-RECORD-V1 · تغيير إصدار الشروط ⇒ القبول القديم مايتحسبش', stale.ok === false && stale.why === 'STALE_VERSION', stale);
let PG = null;
try { PG = require('../paygate'); } catch (e) { }
const comp = (op) => ({ maps: { ops: new Map([[op.code, op]]) } });
const mk = (code, cls, terms) => Object.assign({ code, c_class: cls, client_price: 10000, c_cur: 'جنيه', status: 'جاري التنفيذ', client: 'C-1' }, terms ? { requester_terms: terms } : {});
const safe = (op) => { try { return PG.checkMove(op.code, comp(op)) || {}; } catch (e) { return { why: 'THREW:' + e.message }; } };
t('TERMS-ACCEPT-RECORD-V1 · البوابة: شركة من غير قبول مسجل ⇒ مرفوضة', safe(mk('OP-X1', 'شركة', { pay_terms: 'آجل ٣٠ يوم' })).why !== 'CLIENT_EXEMPT', safe(mk('OP-X1', 'شركة', { pay_terms: 'آجل ٣٠ يوم' })));
t('TERMS-ACCEPT-RECORD-V1 · البوابة: شركة بقبول مسجل ⇒ بيعدي', safe(mk('OP-X2', 'شركة', Object.assign({ pay_terms: 'آجل ٣٠ يوم' }, rec))).why === 'CLIENT_EXEMPT', safe(mk('OP-X2', 'شركة', Object.assign({ pay_terms: 'آجل ٣٠ يوم' }, rec))));
t('TERMS-ACCEPT-RECORD-V1 · البوابة: قبول بإصدار قديم ⇒ مايتحسبش', safe(mk('OP-X3', 'شركة', { pay_terms: 'آجل', terms_version: 'PAY-TERMS-v0', terms_accepted_at: rec.terms_accepted_at })).why !== 'CLIENT_EXEMPT', null);
console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
