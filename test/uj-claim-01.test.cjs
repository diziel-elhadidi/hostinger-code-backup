'use strict';
// ============================================================================
// test/uj-claim-01.test.cjs — UJ-CLAIM-01: جدول المطالبات بيترجع لو مشي
//   العيب: claimstore.ensure() كانت ماسكة _ok في الذاكرة — أول نداء بيعمل الجدول ويعلّم _ok،
//   وبعد كده لو الجدول مشي (استرجاع قاعدة/حذف) ensure() بترجع فورًا، والراوت بيرجّع ٢٠٠ بقايمة
//   فاضية وهو فاكر إنه ضمن الجدول.
//   الإصلاح: 4909ef2 — البوابة بتتحقق من الجدول نفسه (hasTable) مش من الذاكرة.
//   الدليل: على 13cfbd3 بيفشل، على 4909ef2 بيعدي.
// ============================================================================
const { DatabaseSync } = require('node:sqlite');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

const db = new DatabaseSync(':memory:');
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: { db, noTest: () => '', audit: () => {}, now: () => '2026-12-25T00:00:00Z', getSettings: () => ({}), setSetting: () => {} } };

let CS = null, loadErr = null;
try { CS = require('../claimstore'); } catch (e) { loadErr = e; }
ok(!!CS && typeof CS.ensure === 'function', 'UJ-CLAIM-01: موديول المطالبات بيتحمّل وensure موجود', loadErr && loadErr.message);

const has = () => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='claims'").get();
try { CS.ensure(); } catch (e) { console.log('ensure threw: ' + e.message); }
ok(has(), 'UJ-CLAIM-01: ensure() بيعمل جدول claims أول مرة', null);

// الجدول مشي (استرجاع قاعدة أو حذف) — النداء التاني لازم يرجّعه
db.exec('DROP TABLE claims');
ok(!has(), 'UJ-CLAIM-01: الجدول مشي (محاكاة استرجاع قاعدة)', null);
let e2 = null;
try { CS.ensure(); } catch (e) { e2 = e; }
ok(!e2, 'UJ-CLAIM-01: ensure() التانية ما بترميش', e2 && String(e2.message).slice(0, 120));
ok(has(), 'UJ-CLAIM-01: ensure() رجّعت الجدول بعد ما مشي (مش معتمدة على الذاكرة)', has());

// والقايمة بترجع من جدول حقيقي مش من ذاكرة
let rows = null, e3 = null;
try { rows = CS.list({}); } catch (e) { e3 = e; }
ok(!e3 && Array.isArray(rows), 'UJ-CLAIM-01: list بترجع قايمة من الجدول الموجود', e3 && String(e3.message).slice(0, 120));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
