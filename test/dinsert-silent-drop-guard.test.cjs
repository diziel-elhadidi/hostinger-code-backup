'use strict';
// DINSERT-SILENT-DROP — إثبات سلوكي على D.insert الحقيقي.
// العيب: أي عمود مش معرّف كان بيتشال بصمت فالصف بيتكتب ناقص من غير أي إشارة.
// الفحص: نطلب db الحقيقي على قاعدة دريل، وندي D.insert عمود غريب ⇒ لازم يرمي
// DINSERT_UNKNOWN_COLUMN وفيه اسم العمود والكيان، وميتكتبش صف ناقص.
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-dinsert-'));
process.env.DZ_DATA_DIR = dir;
const ROOT = path.join(__dirname, '..');
const D = require(path.join(ROOT, 'db'));
let SB = null; try { SB = require(path.join(ROOT, 'schemaboot')); } catch (e) {}
if (SB && SB.applyOn) { try { SB.applyOn(D.db); } catch (e) {} }

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ DINSERT-SILENT-DROP: ' + l); } else { fail++; console.log('✗ DINSERT-SILENT-DROP: ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

const before = (() => { try { return D.db.prepare('SELECT COUNT(*) n FROM drivers').get().n; } catch (e) { return null; } })();
let err = null;
try { D.insert('drivers', { name: 'سواق فحص الحارس', phone: '01000000777', column_ghost_9: 'x' }, 'test'); } catch (e) { err = e; }
ok(!!err, 'D.insert رمى خطأ على عمود مش معرّف (مش ساب الصف ينكتب ناقص)');
ok(err && err.code === 'DINSERT_UNKNOWN_COLUMN', 'كود الخطأ DINSERT_UNKNOWN_COLUMN', err && err.code);
ok(err && err.entity === 'drivers', 'الخطأ بيقول الكيان', err && err.entity);
ok(err && Array.isArray(err.columns) && err.columns.indexOf('column_ghost_9') > -1, 'الخطأ بيقول اسم العمود', err && err.columns);
const after = (() => { try { return D.db.prepare('SELECT COUNT(*) n FROM drivers').get().n; } catch (e) { return null; } })();
ok(before === after, 'مفيش صف اتحفظ بعد الرفض', { before, after });
let okRow = null;
try { okRow = D.insert('drivers', { name: 'سواق فحص سليم', phone: '01000000778' }, 'test'); } catch (e) { okRow = null; }
ok(!!okRow, 'الأعمدة المعرّفة بتتحفظ عادي (الحارس مش بيمنع الشغل السليم)');

console.log('DINSERT-SILENT-DROP: ' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
