'use strict';
// test/UI-273.test.js — بند UI-273: فرع «مش عندك صلاحية» كان فيه fuel وparts وهم مش ممكن يوصلوه أبدًا.
// السبب: parts بتتوجّه قبل الفرع ده (pageParts)، وfuel/fueladmin بيتوجّهوا قبلها كمان (pageFuelAdmin)،
// فالشروط دي ميتة. وsettings أصلًا ليه ROUTE_PERM، فالبطاقة بتطلع من permCard.
// بعد: الفرع الميت اتشال؛ parts وfuel لسه بيتوجّهوا لمكانهم، وsettings لسه بيوري بطاقة صلاحية.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const dead = S.indexOf("k === 'settings' || k === 'fuel' || k === 'parts'");
ok(dead < 0, 'UI-273: الفرع الميت (settings/fuel/parts) اتشال');

const iParts = S.indexOf("else if (k === 'parts') await pageParts(main)");
ok(iParts > 0, 'UI-273: parts لسه بيتوجّه لصفحته');
const iFuel = S.indexOf("else if (k === 'fuel' || k === 'fueladmin') await pageFuelAdmin(main)");
ok(iFuel > 0, 'UI-273: fuel/fueladmin لسه بيتوجّهوا لصفحتهم');
const iSettings = S.indexOf("else if (k === 'settings' && ['admin', 'executive'].includes(S.meta.user.role)) pageSettings(main)");
ok(iSettings > 0, 'UI-273: settings لسه بيتوجّه لصفحته للمخوّلين');
ok(iParts < iFuel, 'UI-273: ترتيب التوجيه صح (parts قبل fuel)', iParts + ' / ' + iFuel);

const rp = S.slice(S.indexOf('const ROUTE_PERM'), S.indexOf('function permCard'));
ok(/settings: 'مدير النظام'/.test(rp), 'UI-273: settings مذكور في ROUTE_PERM — بطاقة الصلاحية بتطلع من permCard');
ok(/function permCard\(k, main\) \{[\s\S]*?ROUTE_PERM\[k\]/.test(S), 'UI-273: permCard بيقرا ROUTE_PERM');

console.log((fail ? 'FAIL' : 'OK') + ' UI-273 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
