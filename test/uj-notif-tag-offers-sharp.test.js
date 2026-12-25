'use strict';
// test/uj-notif-tag-offers-sharp.test.js — UJ-NOTIF-TAG-OFFERS
// كل إشعار عرض (للمورد/العميل/الموظفين) لازم يمشي بمُميّز حدث: tag بيبدأ بـ«offer-» لأحداث العرض
// على العميل، وكود العرض q.code للمورد/الموظفين — عشان حدثين = إشعارين، والحدث الواحد مرتين = إشعار واحد.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };

const src = fs.readFileSync(path.join(ROOT, 'quotes.js'), 'utf8');
function calls(fn) {
  const out = []; const re = new RegExp('\\b' + fn + '\\s*\\(', 'g'); let m;
  while ((m = re.exec(src))) {
    const open = m.index + m[0].length - 1; let d = 0, j = open;
    for (; j < src.length; j++) { const c = src[j]; if (c === '(') d++; else if (c === ')') { d--; if (!d) break; } }
    out.push({ line: src.slice(0, m.index).split('\n').length, text: src.slice(open, j + 1) });
  }
  return out;
}
const cli = calls('toClient'), sup = calls('toSupplier'), stf = calls('toStaff');
ok('فيه إشعارات عرض للعميل', cli.length >= 3, cli.length);
ok('فيه إشعارات عرض للمورد', sup.length >= 3, sup.length);
ok('فيه إشعارات عرض للموظفين', stf.length >= 3, stf.length);

const noTag = cli.filter((c) => !/\btag\s*:/.test(c.text)).map((c) => 'quotes.js:' + c.line);
ok('كل إشعار للعميل معاه tag', noTag.length === 0, noTag.join(' · '));
const badPrefix = cli.filter((c) => /\btag\s*:/.test(c.text) && !/tag\s*:\s*['"`]offer-/.test(c.text)).map((c) => 'quotes.js:' + c.line);
ok('tag العميل بادئته «offer-» (مُميّز حدث مش كيان)', badPrefix.length === 0, badPrefix.join(' · '));
const EVENTS = ['-new-', '-ok', '-expired', '-due', '-declined'];
const missingEv = EVENTS.filter((e) => src.indexOf(e + "'") < 0);
ok('الخمسة أحداث لكل منهم tag خاص', missingEv.length === 0, missingEv.join(' · '));
const supNoTag = sup.filter((c) => !/\btag\s*:/.test(c.text)).map((c) => 'quotes.js:' + c.line);
ok('كل إشعار للمورد معاه tag بكود العرض', supNoTag.length === 0, supNoTag.join(' · '));
const stfNoTag = stf.filter((c) => !/\btag\s*:/.test(c.text)).map((c) => 'quotes.js:' + c.line);
ok('كل إشعار للموظفين معاه tag', stfNoTag.length === 0, stfNoTag.join(' · '));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
