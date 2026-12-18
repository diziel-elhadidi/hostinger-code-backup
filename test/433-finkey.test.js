'use strict';
// بند ٤٣٣ — قرار محمد ١٨ ديسمبر: «الضرائب تشتغل على القوانين المنشورة والمطبقة حاليًا».
// يعني المفتاح المؤقت (ساعة) بيحكم القوائم المالية بس، ومش بيحكم الضرائب ولا تصدير المحاسب.
const fs = require('fs'), path = require('path');
let pass = 0, fail = 0;
const ok = (n, c, e) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (e ? ' :: ' + e : '')); } };
const root = path.join(__dirname, '..');
const rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const code = (s) => String(s).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const fkC = code(rd('fintestkey.js'));
ok('key has an expiry', /expires_at/.test(fkC) && /remaining_seconds/.test(fkC));
ok('key auto-deactivates when expired', /active=0/.test(fkC));
ok('key only exists on the test environment', /const ON = \(\) =>/.test(fkC) && /isTestEnv\(\)/.test(fkC));
ok('admin-only activation', /u\.role !== 'admin'/.test(fkC));

const stC = code(rd('statements.js'));
ok('financial statements are gated by the key', /requireActive\(forbid\)/.test(stC));

const taxSrc = rd('tax.js'), taxC = code(taxSrc);
ok('tax route does NOT call the key (decision 18 Dec)', !/requireActive\s*\(/.test(taxC));
ok('tax keeps its own role guard', /M\.FINANCE\.includes\(u\.role\)/.test(taxC));
ok('decision text is recorded in the code with its date', /القوانين المنشورة والمطبقة حاليًا/.test(taxSrc) && /١٨ ديسمبر ٢٠٢٦/.test(taxSrc));

// المفتاح متندى من مكان واحد بس في الشجرة كلها
const files = fs.readdirSync(root).filter((f) => f.endsWith('.js'));
const callers = files.filter((f) => { try { return /requireActive\s*\(/.test(code(rd(f))); } catch (e) { return false; } });
ok('the key gate covers statements and journal only', callers.every((f) => ['statements.js', 'journal.js', 'fintestkey.js'].includes(f)) && callers.includes('statements.js'), JSON.stringify(callers));
ok('tax is NOT among the gated modules', !callers.includes('tax.js'), JSON.stringify(callers));
// تصدير المحاسب: مفيش راوت ليه أصلاً — نتأكد إن محدش بيحكمه بالمفتاح
const exportCallers = files.filter((f) => { try { const c = code(rd(f)); return /accountant[-_]?export/i.test(c) && /requireActive/.test(c); } catch (e) { return false; } });
ok('no accountant-export route is gated by the key', exportCallers.length === 0, JSON.stringify(exportCallers));

const appC = code(rd('public/app.js'));
ok('red banner exists', /finKeyBanner/.test(appC) && /#b3261e/.test(appC));
ok('settings screen toggles the key', /fin-test-key/.test(appC));

console.log('\n433: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
