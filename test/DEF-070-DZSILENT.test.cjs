// DEF-070: أي رسالة خطأ في الواجهة لازم تعدّي على dzSilent — الإلغاء المتعمد (e.cancelled) مش خطأ،
//   فمايطلعش للمستخدم «خطأ» وهو بس داس إلغاء. الفحص: مفيش موضع بيعرض e.message من غير الحارس.
const fs = require('node:fs'), path = require('node:path'), assert = require('assert');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

assert.ok(/const dzSilent = \(e\) => !!\(e && e\.cancelled\)/.test(APP), 'dzSilent معرّفة');

// كل الأسماء — مش `err` بس: `msg` · `er` · `er2` · `errEl` · `delErr` · `rowErr` · `eErr` · `wErr` · `fErr` · `out`
//   ونفس العيب. أي واحد فيهم بيعرض `e.message` من غير الحارس = إلغاء متعمد يطلع للمستخدم كخطأ.
const raw = [...APP.matchAll(/([A-Za-z_$.]+)\.textContent = tr\(e\.message\)/g)].map((m) => m[1]);
assert.strictEqual(raw.length, 0, 'مفيش موضع بيعرض الرسالة من غير الحارس — لقيته في: ' + raw.join(','));

const guarded = [...APP.matchAll(/dzSilent\(e\) \? '' : tr\(e\.message\)/g)].length;
assert.ok(guarded >= 100, 'كل مسارات الخطأ بتعدّي على الحارس (' + guarded + ' موضع)');

console.log('DEF-070-DZSILENT PASS ' + JSON.stringify({ unguarded: 0, guarded, all_vars: true }));
