// UJ-NAV-GROUPS: الأربع شاشات لازم يكونوا في جروب في القايمة — مش بس مسجّلين في NAV
// العيب الأصلي: creditnotes · depositreceipts · monitorstatus · taxclients موجودين في NAV
// ومفيش ليهم جروب في NAV_GROUPS ⇒ الشاشة موجودة بس مفيش طريق ليها من القايمة.
const fs = require('fs');
const path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; } else { fail++; console.log('✗ ' + m); } };

const m = src.match(/const NAV_GROUPS = (\[\[[\s\S]*?\]\]);/);
ok(!!m, 'NAV_GROUPS موجودة في app.js');
const groups = m ? eval(m[1]) : [];
ok(groups.length >= 13, 'عدد الجروبات ' + groups.length);

const WANT = {
  creditnotes: 'الحسابات',
  depositreceipts: 'الحسابات',
  monitorstatus: 'الحسابات',
  taxclients: 'الحسابات',
};
for (const [key, grp] of Object.entries(WANT)) {
  const hits = groups.filter(([, keys]) => keys.includes(key)).map(([t]) => t || '');
  ok(hits.length === 1, key + ': في ' + hits.length + ' جروب (المفروض جروب واحد)');
  ok(hits[0] === grp, key + ': جروبه «' + hits[0] + '» مش «' + grp + '»');
  // ولازم يبقى مسجّل في NAV كمان
  ok(new RegExp("\\['" + key + "',\\s*'").test(src), key + ': مسجّل في NAV');
}

// مفيش مفتاح في أكتر من جروب (تكرار بيطلّع الشاشة مرتين في القايمة)
const seen = {};
for (const [t, keys] of groups) for (const k of keys) (seen[k] = seen[k] || []).push(t || '');
const dup = Object.entries(seen).filter(([, v]) => v.length > 1);
ok(dup.length === 0, 'مفاتيح مكرّرة في أكتر من جروب: ' + dup.map(([k]) => k).join(', '));

console.log((fail === 0 ? '✓ ' : '✗ ') + 'uj-nav-groups: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
