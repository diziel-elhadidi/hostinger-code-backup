'use strict';
// node scripts/h12-seed.js          → عدّ بس، من غير كتابة
// node scripts/h12-seed.js --apply  → يكتب المنح ويعلّم perm_caps_seeded=true. ما بيلمسش perm_by_role_full.
const apply = process.argv.includes('--apply');
const D = require('../db'); require('../caps');
const S = require('../h12seed');
const r = S.seed(D.db, { apply });
console.log(`صفوف المطلوبة ${r.total} · الناقص ${r.missing} · اتكتب ${r.applied}`);
if (apply) { D.setSetting('perm_caps_seeded', true, 'h12-seed'); try { D.bump(); } catch (e) {} console.log('perm_caps_seeded = true. التفعيل (perm_by_role_full) لسه بإيدكم.'); }
