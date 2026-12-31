'use strict';
// persons-repair.js — ٢٢ ديسمبر ٢٠٢٦ (UJ-VR-06 / UJ-VR-11)
//   بيربط الكيانات القائمة (سواقين/أطراف/وكلاء) بالشخص بتاعها عن طريق الرقم القومي،
//   ويسجّل الشخص لو مش مسجل، ويعبّي users.person_code.
//   من غير --apply: تقرير بس (مفيش أي كتابة). ومع --apply: بيكتب — على تيست بس.
//   التشغيل: DATA_DIR=…/test.diziel.app/ops-data DIZIEL_TEST=1 node persons-repair.js [--apply]
const D = require('./db');
const P = require('./persons');

const apply = process.argv.includes('--apply');
if (apply) {
  if (!/test/i.test(String(D.DATA_DIR || ''))) { console.error('STOP: مسار القاعدة ليس تيست — ' + D.DATA_DIR); process.exit(3); }
  if (process.env.DIZIEL_TEST !== '1') { console.error('STOP: لازم DIZIEL_TEST=1'); process.exit(3); }
}

const r = P.repair({ apply });
const count = (a) => (Array.isArray(a) ? a.length : 0);
console.log(JSON.stringify({
  mode: apply ? 'apply' : 'report',
  data_dir: D.DATA_DIR,
  entities_needing_link: count(r.links_needed) + count(r.links_done),
  links_written: count(r.links_done),
  persons_created: count(r.persons_created),
  users_person_code_needed: r.person_code_needed || 0,
  users_person_code_written: r.person_code_set || 0,
  no_national_id: count(r.no_nid),
  invalid_national_id: count(r.invalid_nid),
  orphans: count(r.orphans),
  orphans_list: r.orphans.slice(0, 20),
  invalid_list: r.invalid_nid.slice(0, 20),
  users_without_person_now: D.db.prepare("SELECT COUNT(*) n FROM users WHERE active=1 AND COALESCE(TRIM(person_code),'')=''").get().n,
  persons_rows: D.db.prepare('SELECT COUNT(*) n FROM persons').get().n,
  links_rows: D.db.prepare('SELECT COUNT(*) n FROM person_links').get().n,
}, null, 1));
