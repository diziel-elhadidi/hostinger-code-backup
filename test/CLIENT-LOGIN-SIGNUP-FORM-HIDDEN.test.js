'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند CLIENT-LOGIN-SIGNUP-FORM-HIDDEN:
// #login و#signup كانوا موجودين في الـDOM بس صفحة الهبوط التسويقية بتفضل معروضة فوقهم/تحتهم، فالفورم مش بيتشاف.
// الصواب: الدخول/التسجيل شاشة مستقلة (هيدر + فورم + فوتر) بتحل محل الهبوط، وبيرجع منها بزر رجوع.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const N = require('./_named')('CLIENT-LOGIN-SIGNUP-FORM-HIDDEN');
const app = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'public', 'style.css'), 'utf8');
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');

const _ew = app.indexOf('function entryWrap(card)'); const entry = _ew >= 0 ? app.slice(_ew, _ew + 700) : '';
N.ok(!!entry, '١) [بنيوي] entryWrap موجود');
N.ok(/SITE \? h\('div', \{ class: 'dz site sb lx-site' \}, siteTop\(\), h\('main', \{ class: 'dz-entry' \}/.test(entry), '٢) [بنيوي] شاشة الدخول/التسجيل بتتبني في <main class="dz-entry"> مع هيدر الموقع');
N.ok(/siteFoot\(S\.pub\)/.test(entry), '٣) [بنيوي] ومعاها فوتر الموقع — شاشة كاملة مش فورم مدفون تحت الهبوط');
N.ok(/lx-backbtn/.test(entry) && /siteBackHome/.test(entry), '٤) [بنيوي] فيه زرار «رجوع للرئيسية»');
const _se = app.indexOf('function showEntry()'); const showEntry = _se >= 0 ? app.slice(_se, _se + 900) : '';
N.ok(/if \(location\.hash === '#login'\) return showLogin\(\);/.test(showEntry) && /if \(location\.hash === '#signup'\) return showSignup\('client'\);/.test(showEntry), '٥) [بنيوي] #login و#signup بيوصلوا لشاشاتهم قبل أي رسم للهبوط');
N.ok(/return siteNavTo\(location\.pathname \+ location\.search, false\);/.test(showEntry), '٦) [بنيوي] من غير هاش الدخول/التسجيل بيرجع للهبوط — يعني مش الاتنين معروضين مع بعض');
N.ok(/\.dz-entry\{flex:1;display:flex/.test(css) && !/\.dz-entry\{[^}]*display:none/.test(css), '٧) [بنيوي] CSS: .dz-entry ظاهر (مفيش display:none)');
N.ok(/CLIENT-LOGIN-AT-INDEX/.test(srv), '٨) [بنيوي] /index.html هو اللي بيخدم التطبيق اللي فيه #login و#signup (تعليق الإصلاح في server.js)');
N.done();
