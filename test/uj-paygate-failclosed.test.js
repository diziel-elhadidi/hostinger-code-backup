'use strict';
// ============================================================================
// test/uj-paygate-failclosed.test.js — قاعدة واحدة: الفشل يقفل، والإنسان يفتح باسمه
//
// قرار main ٢٢ ديسمبر ٢٠٢٦ — تلات مواقع بنفس الفلسفة:
//   ١) عميل فئته فاضية كان «معفي» من العربون → الفاضي بقى مش إعفاء.
//   ٢) paygate.guard كانت ترجع ok:true لو computeAll وقع → بقت تقفل، والمالية تفتح بسبب مكتوب.
//   ٣) فحص الديبوزيت اللي وقع في stages.js كان يخلي زر «تحرك» يبان جاهز → بقى شرط مقفول صريح.
//   node test/uj-paygate-failclosed.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

let PG = null, MG = null, K = null;
try { PG = require('../paygate'); } catch (e) { }
try { MG = require('../movegate'); } catch (e) { }
try { K = require('../compute'); } catch (e) { }
ok(!!PG, 'paygate بيتحمّل');
ok(!!MG, 'movegate بيتحمّل');
if (!PG || !MG || !K) { console.log('\n' + pass + ' نجح · ' + fail + ' فشل'); process.exit(1); }

// قرار محمد ٢٨ ديسمبر ٢٠٢٦ (282241170، على `origin/release`): الإعفاء = فئة «شركة» + توثيق ١٠٠٪.
// الفحص القديم كان بيعتبر أي «شركة» معفاة — القاعدة اتضيّقت، فبنثبّت نسبة التوثيق ١٠٠٪ هنا.
try { const _ds = require('../docscore'); _ds.partyScoreOf = () => ({ pct: 100, exempt: true, missing: [], missing_codes: [] }); } catch (e) { }
const op = (code, cls) => ({ code, c_class: cls, client_price: 10000, c_cur: 'جنيه', status: 'جاري التنفيذ', client: 'C-1' });
const comp = { maps: { ops: new Map([
  ['OP-EMPTY', op('OP-EMPTY', '')],
  ['OP-NULL', op('OP-NULL', null)],
  ['OP-CO', op('OP-CO', 'شركة')],
  ['OP-CON', op('OP-CON', 'مقاول')],
  ['OP-OFF', op('OP-OFF', 'مكتب')],
  ['OP-IND', op('OP-IND', 'فرد')],
]) } };

// ---------- ١) الفاضي مش إعفاء ----------
const safe = (code) => { try { return PG.checkMove(code, comp); } catch (e) { return { ok: false, why: 'THREW:' + e.message }; } };
const empty = safe('OP-EMPTY');
ok(empty.why !== 'CLIENT_EXEMPT', 'عميل فئته فاضية مش معفي من العربون', empty);
const nul = safe('OP-NULL');
ok(nul.why !== 'CLIENT_EXEMPT', 'عميل فئته null مش معفي', nul);
ok(safe('OP-CO').why === 'CLIENT_EXEMPT', 'شركة معفية (فئة معروفة ومكتوبة)');
// قرار محمد ١٩ ديسمبر: الإعفاء شركة/مصنع بس. مقاول ومكتب بيدفعوا (التوقع القديم كان معفيين).
ok(safe('OP-CON').why !== 'CLIENT_EXEMPT', 'مقاول مش معفي — بيدفع', safe('OP-CON').why);
ok(safe('OP-OFF').why !== 'CLIENT_EXEMPT', 'مكتب مش معفي — بيدفع', safe('OP-OFF').why);
ok(safe('OP-IND').why !== 'CLIENT_EXEMPT', 'فرد بيدفع (زي ما كان)');

// ---------- ٢) الحساب اللي وقع مايفتحش البوابة ----------
const DB = require('../db');
DB.setSetting('load_pay_gate_mode', 'block');   // block عشان نقيس الإقفال مش التسجيل
const orig = K.computeAll;
K.computeAll = () => { throw new Error('boom'); };
let threw = null;
try { PG.guard('OP-IND', { username: 'u1', role: 'operations' }, {}, null); } catch (e) { threw = e; }
K.computeAll = orig;
ok(!!threw, 'computeAll واقع + وضع block → البوابة بترمي (مش بتفتح)');
ok(!!threw && String(threw.message).length > 10, 'الرسالة بتشرح للموظف', threw ? String(threw.message).slice(0, 100) : 'no throw');

// في وضع warn: بتسجل ومش بتمنع (السلوك متعمد ومقصود، مش فتح)
const setS = (k, v) => { try { DB.setSetting(k, v); } catch (e) { } };
setS('load_pay_gate_mode', 'warn');
let warned = null;
try { warned = PG.guard('OP-IND', { username: 'u1', role: 'operations' }, {}, null); } catch (e) { warned = null; }
ok(warned !== null, 'وضع warn صريح: مفيش throw — بيسجل ومش بيمنع', warned && JSON.stringify(warned).slice(0, 200));
setS('load_pay_gate_mode', 'block');

// ---------- ٣) فحص الديبوزيت اللي وقع = مش جاهز ----------
const r0 = MG.readiness({ stage_no: 0, has_truck: true, has_driver: true, client_ok: 'موافق', accept_state: 'accepted', deposit: null, today: '2026-12-22' });
ok(r0.can_move === true, 'القديم: dep = null → مفيش شرط ديبوزيت خالص والزر جاهز (ده الثقب)');
const r1 = MG.readiness({ stage_no: 0, has_truck: true, has_driver: true, client_ok: 'موافق', accept_state: 'accepted', deposit: { mode: 'block', missing: 500, cur: 'EGP' }, today: '2026-12-22' });
ok(r1.can_move === false, 'ديبوزيت ناقص ٥٠٠ → مش جاهز');

const ST = fs.readFileSync(path.join(ROOT, 'stages.js'), 'utf8');
ok(/depFailed = \(e && e\.message\) \|\| 'check failed'/.test(ST), 'stages.js: الفحص اللي وقع بيتسجل مش بيتبلع');
ok(/if \(depFailed\) \{ _ready\.can_move = false;/.test(ST), 'stages.js: الفحص اللي وقع بيقفل الزر');
ok(/_ready\.blockers = \(_ready\.blockers \|\| \[\]\)\.concat/.test(ST), 'stages.js: وبيضيف شرط مقفول صريح بسبب');
ok(ST.indexOf("catch (e) { dep = null; }") < 0, 'stages.js: البلع القديم (catch → dep = null) اتشال');

const PGSRC = fs.readFileSync(path.join(ROOT, 'paygate.js'), 'utf8');
ok(PGSRC.indexOf("return { ok: true, why: 'COMPUTE_FAILED'") < 0, 'paygate.js: الافتراضي المفتوح عند عطل الحساب اتشال');
ok(/const r = compFail \? \{ ok: false, why: 'COMPUTE_FAILED'/.test(PGSRC), 'paygate.js: COMPUTE_FAILED بقى ok:false');
// خريطة التحويل (٢٨ ديسمبر): القايمة القديمة ['شركة','مصنع'] اتلغت — «مصنع» طلع من الإعفاء،
// والإعفاء بقى «شركة + توثيق ١٠٠٪». الفحص بقى على القاعدة الجديدة مش على نص القايمة القديمة.
ok(/(CLIENT_COMPANY|'شركة')/.test(PGSRC) && /pct === 100/.test(PGSRC) && !/EXEMPT_CLASSES = \['شركة', 'مصنع'\]/.test(PGSRC),
  'paygate.js: الإعفاء = شركة + توثيق ١٠٠٪ (قرار محمد ٢٨ ديسمبر) — مفيش قايمة «شركة ومصنع» القديمة');
ok(PGSRC.indexOf("if (cls !== 'فرد')") < 0, 'paygate.js: شرط «أي حاجة مش فرد = معفي» اتشال');

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
