'use strict';
// test/11b-ui-294-push-permission.test.js — UI-294 (دفعة ١١-ب)
// العيب: البوابة كانت بتطلب إذن الإشعارات أوتوماتيك أول تحميل (pushAuto) قبل ما العميل يفهم ليه،
// والمتصفح بيعلّم الموقع ومعدلات الرفض بتعلى (والرفض مش بيتصلح بعدها من نفس المتصفح).
// الإصلاح: مفيش طلب أوتوماتيك — الطلب بيجي جوه ضغطة من المستخدم بس (pushAutoGesture).
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const iA = SRC.indexOf('function ntfStart() {');
const iB = SRC.indexOf('\n}', iA);
const ntf = iA > 0 ? SRC.slice(iA, iB) : '';
ok(iA > 0, 'دالة ntfStart موجودة');
ok(ntf.length > 0 && !/pushAuto\(\);/.test(ntf), 'ntfStart مابقاش بينادي pushAuto() أوتوماتيك');
ok(/pushSync\(\)/.test(ntf), 'ntfStart لسه بيزامن الجهاز المفعّل قبل كده (pushSync)');
ok(/pushAutoGesture/.test(ntf), 'الإذن بيتطلب من اللمسة (pushAutoGesture)');

const gA = SRC.indexOf('function pushAutoGesture()');
const gB = SRC.indexOf('\n}', gA);
const ges = gA > 0 ? SRC.slice(gA, gB) : '';
ok(gA > 0, 'دالة pushAutoGesture موجودة');
ok(/Notification\.permission !== 'default'/.test(ges), 'اللمسة مابتطلبش إذن لو مش default (مفيش إزعاج مكرر)');
ok(/pushAuto\(\);/.test(ges), 'اللمسة بتنادي pushAuto جوه حدث المستخدم');

// pushAuto نفسها لسه محافظة على الحالات (متفعّل / مرفوض / لسه)
const pA = SRC.indexOf('async function pushAuto() {');
const pB = SRC.indexOf('\n}', pA);
const pa = pA > 0 ? SRC.slice(pA, pB) : '';
ok(/if \(p0 === 'granted'\)/.test(pa) && /if \(p0 === 'denied'\) return/.test(pa), 'pushAuto لسه بتحترم الحالة الحالية للإذن');

console.log('\n11b-ui-294: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
