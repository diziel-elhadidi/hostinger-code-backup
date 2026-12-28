'use strict';
// PAYGATE-INDIVIDUAL-ONLY — قرار محمد ٢٧/١٢ (272589158): مفيش سماح للفرد — الفرد يسدد دايمًا.
// الشركة والوكيل بيعدّوا بقبول شروط الدفع. البند مفتوح لحد ما التلاتة يتنفذوا.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const DIR = path.join(os.homedir(), '.dz-test-payind');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
  exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
    check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) { }
const PG = require('../paygate');
const TA = require('../termsaccept');
const ACC = TA.record({ by: 'client-1' });   // TERMS-ACCEPT-RECORD-V1: القبول المسجل (إصدار + تاريخ)
let ok = 0, bad = 0;
const t = (n, c, x) => { if (c) { ok++; console.log('✓ ' + n); } else { bad++; console.log('✗ ' + n + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 180) : '')); } };
const mk = (code, cls, extra) => Object.assign({ code, c_class: cls, client_price: 10000, c_cur: 'جنيه', status: 'جاري التنفيذ', client: 'C-1' }, extra || {});
const comp = { maps: { ops: new Map([
  ['OP-IND', mk('OP-IND', 'فرد')],
  ['OP-EMPTY', mk('OP-EMPTY', '')],
  ['OP-CO', mk('OP-CO', 'شركة', { requester_terms: Object.assign({ pay_terms: 'آجل ٣٠ يوم' }, ACC) })],
  ['OP-FAC', mk('OP-FAC', 'مصنع', { requester_terms: Object.assign({ pay_terms: 'آجل ١٥ يوم' }, ACC) })],
  ['OP-AG', mk('OP-AG', 'وكيل', { requester_terms: Object.assign({ pay_terms: 'آجل ٣٠ يوم', pay_method: 'تحويل' }, ACC) })],
  ['OP-CO-NOTERMS', mk('OP-CO-NOTERMS', 'شركة')],
]) } };
const safe = (code) => { try { return PG.checkMove(code, comp) || {}; } catch (e) { return { ok: false, why: 'THREW:' + e.message }; } };
t('PAYGATE-INDIVIDUAL-ONLY · الفرد بيدفع — مش معفي', safe('OP-IND').why !== 'CLIENT_EXEMPT', safe('OP-IND'));
t('PAYGATE-INDIVIDUAL-ONLY · الفئة الفاضية بيدفع — مش إعفاء', safe('OP-EMPTY').why !== 'CLIENT_EXEMPT', safe('OP-EMPTY'));
t('PAYGATE-INDIVIDUAL-ONLY · الشركة معفية لما شروط الدفع متقبولة', safe('OP-CO').why === 'CLIENT_EXEMPT', safe('OP-CO'));
t('PAYGATE-INDIVIDUAL-ONLY · المصنع معفي لما شروط الدفع متقبولة', safe('OP-FAC').why === 'CLIENT_EXEMPT', safe('OP-FAC'));
// القرار: الوكيل بيعدّي بقبول شروط الدفع (مش إعفاء أعمى)
t('PAYGATE-INDIVIDUAL-ONLY · الوكيل بيعدّي لما شروط الدفع متقبولة', safe('OP-AG').why === 'CLIENT_EXEMPT' || safe('OP-AG').ok === true, safe('OP-AG'));
// القرار: الإعفاء مربوط بقبول شروط الدفع — شركة من غير شروط متقبولة ماتعدّيش ببلاش
t('PAYGATE-INDIVIDUAL-ONLY · شركة من غير قبول شروط الدفع ماتعدّيش كإعفاء', safe('OP-CO-NOTERMS').why !== 'CLIENT_EXEMPT', safe('OP-CO-NOTERMS'));
console.log('\nالنتيجة: نجح ' + ok + ' · فشل ' + bad);
process.exit(bad ? 1 : 0);
