'use strict';
// test/uj-ops-tf-preserve.test.js — UJ-OPS-TF-PRESERVE
// العيب: paintTypeBox() بيهد بلوك «مواصفات الشاحنة» ويعيد بناءه فاضي، فالقيم اللي الموظف كتبها
// بتضيع لما يغيّر «وصف الشاحنة» أو «نوع النقل» أو لما مسودة ترجع. وكمان tfIn مكانش في snapshot()
// فالمسودة كانت بترجع الحقول دي فاضية.
// التيست ده بيشغّل **كود paintTypeBox الحقيقي** من public/app.js على DOM مصغّر، مش نسخة منه.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ---------- DOM مصغّر ----------
const mk = (tag) => ({
  tagName: String(tag || 'div').toUpperCase(), value: '', style: {}, children: [], options: [],
  replaceChildren(...n) { this.children = n; },
  append(...n) { this.children.push(...n); },
});
const h = (tag, attrs, ...kids) => { const e = mk(tag); if (attrs) { if (attrs.value != null) e.value = attrs.value; } e.children = kids.filter((x) => x != null); return e; };
const sel = (opts) => { const e = mk('select'); e.options = [{ value: '' }].concat((opts || []).map((o) => ({ value: o }))); return e; };
const fld = (k, label, node) => { const e = mk('div'); e.children = [node]; return e; };

// ---------- استخراج كود paintTypeBox الحقيقي ----------
const iA = SRC.indexOf("  const typeBox = h('div', { class: 'typebox' });");
const iB = SRC.indexOf('  const tDescSel = sheetPicker(');
ok(iA > 0 && iB > iA, 'لقيت بلوك paintTypeBox في app.js', [iA, iB]);
const slice = SRC.slice(iA, iB);
const hasPreserve = /const tfKeep = /.test(slice) && /const tfPut = /.test(slice);
const V = (el) => (el && el.value != null ? el.value : undefined);

// نوعين: «تريلا» فيه axles + ramp · «ربع نقل» فيه axles + tipper
const FIELDS = {
  'تريلا': [{ k: 'axles', l: 'عدد المحاور' }, { k: 'ramp', l: 'نوع السطح', sel: ['هيدروليك', 'عادي'] }],
  'ربع نقل': [{ k: 'axles', l: 'عدد المحاور' }, { k: 'tipper', l: 'نوع التفريغ', sel: ['خلفي', 'جانبي'] }],
};
const TYPE_FIELDS = (d) => FIELDS[d] || [];

const build = () => {
  const tfIn = {};
  const tDescSel = { value: 'تريلا' };
  const f = new Function('h', 'sel', 'fld', 'TYPE_FIELDS', 'tfIn', 'tDescSel',
    slice + '\nreturn { paintTypeBox: paintTypeBox, typeBox: typeBox, tfMem: (typeof tfMem !== "undefined" ? tfMem : null), setDraft: (v) => { if (typeof tfDraft !== "undefined") tfDraft = v; } };');
  const api = f(h, sel, fld, TYPE_FIELDS, tfIn, tDescSel);
  return { tfIn, tDescSel, api };
};
ok(hasPreserve, 'البلوك بيحفظ القيم قبل replaceChildren ويرجّعها بعد البناء (tfKeep · tfPut)', { tfKeep: /const tfKeep = /.test(slice), tfPut: /const tfPut = /.test(slice) });

// ---------- ١) الكتابة بتفضل لما «وصف الشاحنة» يتغيّر ومفاتيحه زي ما هي ----------
{
  const { tfIn, api } = build();
  api.paintTypeBox();
  if (tfIn.axles) tfIn.axles.value = '3';
  if (tfIn.ramp) tfIn.ramp.value = 'هيدروليك';
  api.paintTypeBox();   // إعادة رسم بنفس النوع
  ok(V(tfIn.axles) === '3', 'عدد المحاور فضل 3 بعد إعادة الرسم', tfIn.axles.value);
  ok(V(tfIn.ramp) === 'هيدروليك', 'نوع السطح فضل «هيدروليك» بعد إعادة الرسم', tfIn.ramp.value);
}

// ---------- ٢) نوع تاني مالوش المفتاح: القيمة متتنقلش وتتشال من الحقول ----------
{
  const { tfIn, tDescSel, api } = build();
  api.paintTypeBox();
  if (tfIn.axles) tfIn.axles.value = '3'; if (tfIn.ramp) tfIn.ramp.value = 'هيدروليك';
  tDescSel.value = 'ربع نقل';
  api.paintTypeBox();
  ok(tfIn.ramp === undefined, 'حقل «نوع السطح» اتشال من النوع الجديد (مش شايل قيمة تريلا)', V(tfIn.ramp));
  ok(V(tfIn.axles) === '3', 'المفتاح المشترك «عدد المحاور» احتفظ بقيمته');
  ok(V(tfIn.tipper) === '', 'الحقل الجديد «نوع التفريغ» ابتدى فاضي — مفيش قيمة اتنقلت له', V(tfIn.tipper));
}

// ---------- ٣) رجوع للنوع الأول: القيمة بترجع ----------
{
  const { tfIn, tDescSel, api } = build();
  api.paintTypeBox();
  if (tfIn.axles) tfIn.axles.value = '3'; if (tfIn.ramp) tfIn.ramp.value = 'هيدروليك';
  tDescSel.value = 'ربع نقل'; api.paintTypeBox();
  tDescSel.value = 'تريلا'; api.paintTypeBox();
  ok(tfIn.ramp && V(tfIn.ramp) === 'هيدروليك', 'رجوع لنوع «تريلا» رجّع قيمة «نوع السطح»', V(tfIn.ramp));
  ok(V(tfIn.axles) === '3', 'و«عدد المحاور» فضل 3');
}

// ---------- ٤) المسودة: المفاتيح الحالية بس ----------
{
  const { tfIn, tDescSel, api } = build();
  api.paintTypeBox();
  if (tfIn.axles) tfIn.axles.value = '3'; if (tfIn.ramp) tfIn.ramp.value = 'هيدروليك';
  tDescSel.value = 'ربع نقل'; api.paintTypeBox();
  const draftTf = Object.fromEntries(Object.entries(tfIn).map(([k, el]) => [k, el && el.value]));
  ok(!('ramp' in draftTf), 'المفتاح المش موجودش في المسودة (اتشال)', draftTf);
  ok('axles' in draftTf && draftTf.axles === '3', 'المفتاح الموجود محفوظ في المسودة', draftTf);
}

// ---------- ٥) مسودة قديمة: القيمة ترجع للنوع المطابق بس ----------
{
  const { tfIn, tDescSel, api } = build();
  tDescSel.value = 'ربع نقل';
  api.setDraft({ axles: '4', ramp: 'هيدروليك' });   // مسودة نوعها «تريلا»
  api.paintTypeBox();
  ok(V(tfIn.axles) === '4', 'مسودة: المفتاح المشترك رجع (4)');
  ok(tfIn.ramp === undefined, 'مسودة: مفتاح مش في النوع ده ماتحطش في حقل غلط');
  ok(V(tfIn.tipper) === '', 'مسودة: حقل النوع الجديد فاضي');
}

// ---------- ٦) snapshot() بيحفظ tf من الكود الحقيقي ----------
{
  ok(/tf: Object\.fromEntries\(Object\.entries\(tfIn\)\.map\(\(\[k, el\]\) => \[k, el && el\.value\]\)\)/.test(SRC), 'snapshot() بيحفظ حقول نوع الشاحنة (tf)');
  ok(/tfDraft = \(d0 && d0\.tf\) \|\| null;/.test(SRC), 'استرجاع المسودة بيبعت قيم tf قبل الرسم');
}

console.log('\nuj-ops-tf-preserve: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
