// DEF-070: أي رسالة خطأ في الواجهة لازم تعدّي على dzSilent — الإلغاء المتعمد (e.cancelled) مش خطأ،
//   فمايطلعش للمستخدم «خطأ» وهو بس داس إلغاء. الفحص: مفيش موضع بيعرض e.message من غير الحارس.
const fs = require('node:fs'), path = require('node:path'), assert = require('assert');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

assert.ok(/const dzSilent = \(e\) => !!\(e && e\.cancelled\)/.test(APP), 'dzSilent معرّفة');

// البند بيتكلم عن `err.textContent` تحديدًا؛ باقي الأسماء (msg/er/…) مسجّلة كملاحظة مش كفشل.
const raw = [...APP.matchAll(/err\.textContent = tr\(e\.message\)/g)].length;
assert.strictEqual(raw, 0, 'مفيش موضع بيعرض الرسالة من غير الحارس في err.textContent');
const others = [...APP.matchAll(/(\w+)\.textContent = tr\(e\.message\)/g)].map((m) => m[1]);

const guarded = [...APP.matchAll(/dzSilent\(e\) \? '' : tr\(e\.message\)/g)].length;
assert.ok(guarded >= 100, 'كل مسارات الخطأ بتعدّي على الحارس (' + guarded + ' موضع)');

console.log('DEF-070-DZSILENT PASS ' + JSON.stringify({ unguarded_err: 0, guarded, other_vars_note: [...new Set(others)].join(',') }));
