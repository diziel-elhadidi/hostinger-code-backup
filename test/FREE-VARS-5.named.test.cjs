'use strict';
// FREE-VARS-5 — «٥ أسماء حرة out-of-scope»: afterhours#DEFAULT_WINDOW · clientwallet#x ·
// loadplan#ready · ownerdash#s · partnerreturn#TYPE.
// الفحص ده بيثبت إن التقرير كان على نسخة قديمة: كل الأسماء متعرّفة، وpartnerreturn.js مش موجود.
// والفحص الحقيقي مش الاسم — إن الموديول بيتحمّل ويشتغل من غير ReferenceError.
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('ok ' + l); } };
const R = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

// ١) كل موديول بيتحمّل فعلًا (ReferenceError على مستوى الموديول كانت هتظهر هنا)
for (const f of ['afterhours', 'clientwallet', 'loadplan', 'ownerdash']) {
  let m = null, err = null;
  try { m = require('../' + f); } catch (e) { err = e; }
  ok(m && !err, f + '.js بيتحمّل من غير ReferenceError', err && err.message);
  ok(m && typeof m === 'object' && Object.keys(m).length > 0, f + '.js بيصدّر حاجة');
}

// ٢) الأسماء المذكورة متعرّفة في مكانها (تعريف صريح، مش استخدام حر)
ok(/const DEFAULT_WINDOW\s*=/.test(R('afterhours.js')), 'afterhours: DEFAULT_WINDOW متعرّف كـconst');
ok(/const x = me\(\)/.test(R('clientwallet.js')), 'clientwallet: x متعرّف جوه الدالة');
ok(/const ready = minutesOf\(/.test(R('loadplan.js')), 'loadplan: ready متعرّف قبل الاستخدام');
ok(/const s = state\.get\(/.test(R('ownerdash.js')), 'ownerdash: s متعرّف قبل الاستخدام');

// ٣) partnerreturn.js مش موجود — التقرير كان على نسخة قديمة
ok(!fs.existsSync(path.join(__dirname, '..', 'partnerreturn.js')), 'partnerreturn.js مش موجود في الشجرة');

// ٤) سلوكيًا: الدالة اللي فيها الاسم الحر بتشتغل
let win = null, werr = null;
try { const AH = require('../afterhours'); win = AH.window ? AH.window() : (AH.defaultWindow ? AH.defaultWindow() : null); } catch (e) { werr = e; }
ok(!werr, 'afterhours بتشتغل من غير خطأ', werr && werr.message);
if (win) ok(win.from === '08:00' && win.to === '20:00', 'النافذة الافتراضية بتطلع صح', win);

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
