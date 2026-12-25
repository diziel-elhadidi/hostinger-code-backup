// UJ-I18N-DASH — كل نصوص شاشة /dashboard بتمر على tr() + كتالوج i18n-en (دليل الإثبات)
// window.dzI18nKey أو من كتالوج /i18n-en.js، ومفيش نص عربي ثابت في الكود بره القاموس.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(root, 'public/dash-app.js'), 'utf8');
const html = fs.readFileSync(path.join(root, 'private/dash.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' — ' + x : '')); } };

ok('tr() موجودة', /function tr\(key\)/.test(src));
ok('tr() بتستعمل dzI18nKey', /window\.dzI18nKey/.test(src));
ok('tr() بترجع لكتالوج I18N_EN', /window\.I18N_EN/.test(src));
ok('بتحترم تفضيل اللغة dz-prefs.lang', /dz-prefs/.test(src) && /lang\(\)/.test(src));

const dictStart = src.indexOf('var AR = {'), dictEnd = src.indexOf('};', dictStart);
const dict = src.slice(dictStart, dictEnd);
const keys = (dict.match(/'(dash\.[A-Za-z.]+)'\s*:/g) || []).length;
ok('القاموس فيه مفاتيح dash.*', keys >= 15, 'keys=' + keys);

// مفيش نص عربي ثابت بره القاموس (تعليقات مش نص واجهة)
const after = src.slice(dictEnd);
const arabic = after.split('\n').filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
  .match(/'[^'\n]*[\u0600-\u06FF][^'\n]*'/g) || [];
ok('مفيش نص عربي ثابت بره القاموس', arabic.length === 0, arabic.slice(0, 3).join(' | '));

ok('كل نص في el(...) بيمر على tr(', !/text:\s*'[^']*[\u0600-\u06FF]/.test(src));
ok('dash.html بيحمّل i18n-en.js', html.indexOf('/i18n-en.js') > -1);
ok('i18n-en.js قبل dash-app.js', html.indexOf('/i18n-en.js') > -1 && html.indexOf('/i18n-en.js') < html.indexOf('/dash-app.js'));
ok('مفيش إسناد innerHTML', !/\.innerHTML\s*(\+=|=)/.test(src), (src.match(/[^\n]*\.innerHTML[^\n]*/) || [''])[0].slice(0, 80));
console.log('\n' + pass + '/' + (pass + fail) + ' passed');
process.exit(fail ? 1 : 0);
