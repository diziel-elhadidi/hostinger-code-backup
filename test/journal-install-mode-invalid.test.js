"use strict";
// ============================================================================
// JOURNAL-INSTALL-MODE-INVALID — وضع قيود الأقساط الغلط مايتحولش للافتراضي بصمت
//   install_ledger_mode مش في INSTALL_MODES كان بيرجع invoice_on_contract
//   = جدول سداد مختلف عن اللي حد قصده، بلا أي أثر.
//   node test/journal-install-mode-invalid.test.js
// ============================================================================
// ٣١ ديسمبر ٢٠٢٦: الاختبار بيعمل بيئته بنفسه. ENV GUARD بيرفض أي DATA_DIR بره نمط الدريل
//   (/tmp/dz-test-*) — وده شرط الحماية نفسه، مش عيب في الاختبار. قبل كده كان بيقف على الحارس
//   ومابيقيسش حاجة، و«مش بيقف» كان بيتحسب أخضر.
if (!process.env.DATA_DIR) {
  process.env.DATA_DIR = require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'dz-test-jimi-'));
}
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };

try { require.cache[require.resolve(path.join(__dirname, '..', 'installmode'))] = { id: 'stub', loaded: true, exports: { plan: () => ({ mode: 'bogus' }) } }; } catch (e) { }

const db = require(path.join(__dirname, '..', 'db'));
const SA = require(path.join(__dirname, '..', 'setaudit'));
let store = { install_ledger_mode: 'bogus' };
try { db.getSettings = () => store; } catch (e) { }

// سجل مراقبة: الـaudit وnoteFallback
const audits = [], notes = [];
try { db.audit = (who, action, entity, ref, meta) => { audits.push({ action, ref, meta }); }; } catch (e) { }
try { SA.noteFallback = (k, v) => { notes.push(['fallback', k, v]); }; } catch (e) { }
try { SA.noteSet = (k) => { notes.push(['set', k]); }; } catch (e) { }

const J = require(path.join(__dirname, '..', 'journal'));

audits.length = 0; notes.length = 0;
const m1 = J.installModeOf();
ok(m1 === 'invoice_on_contract', '(١) وضع غلط => الافتراضي invoice_on_contract', m1);
ok(audits.some((a) => a.action === 'setting_invalid' && a.ref === 'install_ledger_mode'), '(١) سطر setting_invalid في التدقيق بالقيمة المخزّنة', JSON.stringify(audits));
ok(notes.some((n) => n[0] === 'fallback' && n[1] === 'install_ledger_mode'), '(١) noteFallback للبوابات', JSON.stringify(notes));

store = { install_ledger_mode: 'on_pay' };
audits.length = 0; notes.length = 0;
const m2 = J.installModeOf();
ok(m2 === 'on_pay', '(٢) وضع معروف بيتقرا زي ما هو', m2);
ok(!audits.some((a) => a.action === 'setting_invalid'), '(٢) مفيش setting_invalid لوضع سليم', JSON.stringify(audits));
ok(!notes.some((n) => n[0] === 'fallback'), '(٢) مفيش fallback لوضع سليم', JSON.stringify(notes));

store = {};
audits.length = 0; notes.length = 0;
const m3 = J.installModeOf();
ok(m3 === 'invoice_on_contract', '(٣) فاضي => الافتراضي', m3);
ok(notes.some((n) => n[0] === 'fallback'), '(٣) الفاضي كمان بيتسجل', JSON.stringify(notes));

console.log('');
if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
console.log('OK journal-install-mode-invalid — كل الفحوص خضراء');
