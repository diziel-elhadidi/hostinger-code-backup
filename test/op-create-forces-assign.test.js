'use strict';
// ============================================================================
// test/op-create-forces-assign.test.js — OP-CREATE-FORCES-ASSIGN (١ يناير ٢٠٢٧)
// البند: إنشاء النقلة كان بيجبر على الإسناد — truck وdriver عليهم reqNew:true في
//   كيان operations (meta.js:574 و576) ⇒ مفيش نقلة تتفتح قبل ما تحدد عربية وسواق.
// المطلوب (شرط الإقفال في الشيت): نقلة بتتعمل من غير إسناد.
//   node test/op-create-forces-assign.test.js
// ============================================================================
const path = require('node:path');
const M = require(path.join(__dirname, '..', 'meta'));
const ST = require(path.join(__dirname, '..', 'stages'));
const F = ((M.entities || {}).operations || {}).fields || [];
const fld = (k) => F.find((f) => f.k === k) || {};
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('X ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 120) : '')); } else { pass++; console.log('OK ' + l); } };

ok(fld('truck').k === 'truck' && fld('driver').k === 'driver', 'حقول الشاحنة والسواق لسه موجودة في كيان operations');
ok(!fld('truck').reqNew, 'الشاحنة مش إجبارية عند إنشاء النقلة (كانت reqNew)');
ok(!fld('driver').reqNew, 'السواق مش إجباري عند إنشاء النقلة (كانت reqNew)');
ok(!fld('truck').req && !fld('driver').req, 'ولا واحد منهم بقى إجباري دايمًا');
ok((fld('truck').edit || []).indexOf('operations') >= 0 && (fld('driver').edit || []).indexOf('operations') >= 0, 'التشغيل لسه بيقدر يعيّن العربية والسواق بعد الإنشاء');
ok(!!fld('from_place_id').reqNew, 'مكان التحميل لسه إجباري عند الإنشاء (السعر والمسافة بيعتمدوا عليه)');
const stagesFromStatus = Object.keys(ST.STATUS_STAGE || {}).map((k) => ST.STATUS_STAGE[k]);
ok(stagesFromStatus.indexOf(4) < 0, 'مرحلة الإسناد (٤) مش بتتسجل تلقائي من حالة النقلة', stagesFromStatus);
console.log('\n' + pass + ' OK / ' + fail + ' X');
process.exit(fail ? 1 : 0);
