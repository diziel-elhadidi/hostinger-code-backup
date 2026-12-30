// UJ-SHEETKEY — تنبيه قِدَم مفتاح تصدير الشيت تحت زرار التدوير (مش إيميل)
// 1) الـQR بيترسم محليًا من otpauth_uri، ومفيش HTML/SVG جاي من السيرفر.
// 2) مفتاح الشيت: تنبيه «المفتاح بقاله N يوم — دوّره» تحت زرار التدوير لما stale.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'public/app.js'), 'utf8');
const idx = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); } };

// ---- sheet key ----
ok('sheetKeyPanel موجودة', /function sheetKeyPanel\(\)/.test(app));
ok('بتقرا GET sheet-key', /api\('sheet-key'\)/.test(app));
ok('بتدوّر بـ POST sheet-key', /api\('sheet-key',\s*\{\s*method:\s*'POST'/.test(app));
ok('تنبيه stale بالنص المطلوب', /المفتاح بقاله\s*'?\s*\+?\s*\(?a\.age_days/.test(app) || /المفتاح بقاله ' \+ \(a\.age_days/.test(app));
ok('التنبيه تحت زرار التدوير (warn بعد bar)', /body\.append\(keyLine, metaLine[\s\S]*?rotate\), warn\);/.test(app));
ok('بيتادى في شاشة المالك', /S\.meta\.user\.is_owner\) main\.appendChild\(sheetKeyPanel\(\)\)/.test(app));
const panel = app.slice(app.indexOf('function sheetKeyPanel'), app.indexOf('function sheetKeyPanel') + 2600);
ok('مفيش إيميل/إشعار خارجي في بانل المفتاح', !/notify\(|sendMail|api\('mail|email/i.test(panel));
// ٢٥ ديسمبر ٢٠٢٦: التنبيه مربوط بـstale من الـAPI — بيظهر لما stale وبيتشال لما لأ، وبيختفي بعد التدوير.
ok('التنبيه مشروط بـa.stale', /if \(a\.stale\)/.test(panel) && /else warn\.replaceChildren\(\)/.test(panel));
ok('بعد التدوير التنبيه بيختفي (stale:false)', /stale: false/.test(panel));

console.log('\n' + pass + '/' + (pass + fail) + ' passed');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
