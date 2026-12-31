// UI-117 — /collect: تغيير الوضع لـ«منع» بيوقف عملاء عن طلب شغل جديد فورًا، والحفظ كان من غير تأكيد.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'collectview.js'), 'utf8');

const i = src.indexOf('save.onclick');
assert(i > -1, 'UI-117: مفيش save handler');
const block = src.slice(i, i + 1400);

// 1) تأكيد قبل النداء
assert(/askConfirm\(/.test(block), 'UI-117: الحفظ من غير تأكيد');
assert(block.indexOf('askConfirm') < block.indexOf("api('collect/settings'"), 'UI-117: التأكيد بعد النداء');

// 2) التأكيد بيقول كام عميل هيتوقف
assert(/wouldStop\(\)/.test(block), 'UI-117: مفيش حساب لعدد العملاء اللي هيتوقفوا');
assert(/بيوقف ' \+ n \+ ' عميل/.test(block), 'UI-117: نص التأكيد مش بيقول العدد');

// 3) بيحسب صح: متأخر >= المبلغ وأقدم تأخير >= الأيام
const w = src.slice(src.indexOf('var wouldStop'), src.indexOf('var wouldStop') + 320);
assert(/c\.overdue/.test(w) && /c\.oldest_days/.test(w), 'UI-117: الحساب مش بيستخدم overdue/oldest_days');

// 4) بيظهر بس عند التحويل لـ«منع» من وضع تاني
assert(/mode\.value === 'block' && cfg\.service_stop_mode !== 'block'/.test(block), 'UI-117: التأكيد مش مربوط بتغيير الوضع');

// 5) لو رفض، مفيش حفظ
assert(/if \(!okGo\) return;/.test(block), 'UI-117: بيرفض التأكيد وبيكمل حفظ');

// 6) حماية من الضغط مرتين
assert(/if \(save\.disabled\) return;/.test(block), 'UI-117: مفيش حماية من الضغط مرتين');

console.log('ui-117-collect-confirm: 8✓ 0✗');
