'use strict';
// ============================================================================
// بند: تتبع البالتات والمرتجع — pallets.js
//   node test/pallets.test.js
//   بيثبت: إضافة بالتات بأكواد QR، خروج ورجوع، رفض الخروج مرتين،
//   رصيد كل عميل، والتأخير في الرجوع، ومسح الكود بيرجّع تاريخ الحركة.
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pallets-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
let clock = '2026-12-01T09:00:00Z';
const PL = require('../pallets').setDb({ db, now: () => clock, audit: () => {}, getSettings: () => ({}) });

// ---- ١) الإضافة ----
const a = PL.add({ count: 3, type: 'خشب', size: '120×100' }, { username: 'ops1' });
eq(a.count, 3, 'اتضافت ٣ بالتات');
eq(a.codes[0], 'PLT-000001', 'الكود الأول PLT-000001 (هو محتوى الـQR)');
eq(PL.list({ state: 'في المخزن' }).length, 3, 'التلاتة في المخزن');

// ---- ٢) خروج للعميل ----
const s = PL.send({ code: 'PLT-000001', client: 'CD-001', operation: 'OP-2026-101', due_at: '2026-12-10' }, { username: 'ops1' });
ok(s.ok, 'البالتة خرجت للعميل');
eq(s.state, 'عند العميل', 'حالتها بقت «عند العميل»');
let threw = null; try { PL.send({ code: 'PLT-000001', client: 'CD-002' }, { username: 'ops1' }); } catch (e) { threw = e; }
ok(threw && /مش في المخزن/.test(threw.message), 'نفس البالتة مايخرجش تاني وهي عند عميل');
threw = null; try { PL.send({ code: 'PLT-000002' }, { username: 'ops1' }); } catch (e) { threw = e; }
ok(threw && /العميل مطلوب/.test(threw.message), 'خروج من غير عميل بيترفض');
threw = null; try { PL.send({ code: 'PLT-999999', client: 'CD-001' }, { username: 'ops1' }); } catch (e) { threw = e; }
ok(threw && /غير موجودة/.test(threw.message), 'كود مش موجود بيترفض');

// ---- ٣) مسح الكود: تاريخ الحركة ----
const sc = PL.scan('PLT-000001');
eq(sc.pallet.state, 'عند العميل', 'المسح بيرجّع حالة البالتة');
eq(sc.last.kind, 'خروج', 'آخر حركة: خروج');
eq(sc.moves.length, 2, 'الحركة كلها متسجلة (إضافة + خروج)');

// ---- ٤) رصيد كل عميل ----
clock = '2026-12-05T09:00:00Z';
PL.send({ code: 'PLT-000002', client: 'CD-001', due_at: '2026-12-25' }, { username: 'ops1' });
PL.send({ code: 'PLT-000003', client: 'CD-002', due_at: '2026-12-30' }, { username: 'ops1' });
const bal = PL.balance();
eq(bal.rows.find(r => r.client === 'CD-001').n, 2, 'CD-001 عنده بالتتين');
eq(bal.rows.find(r => r.client === 'CD-002').n, 1, 'CD-002 عنده بالتة');

// ---- ٥) التأخير في الرجوع ----
clock = '2026-12-21T09:00:00Z';
const od = PL.overdue('2026-12-21');
eq(od.count, 1, 'بالتة واحدة فات ميعاد رجوعها');
eq(od.rows[0].code, 'PLT-000001', 'المتأخرة هي PLT-000001');
eq(od.rows[0].days_late, 11, 'متأخرة ١١ يوم');

// ---- ٦) الرجوع ----
const r = PL.receive({ code: 'PLT-000001', condition: 'سليمة' }, { username: 'ops1' });
ok(r.ok, 'البالتة رجعت');
eq(r.state, 'في المخزن', 'حالتها رجعت «في المخزن»');
eq(r.days_out, 20, 'مدة الخروج ٢٠ يوم');
ok(r.late, 'واتسجل إنها رجعت متأخرة');
eq(PL.overdue('2026-12-21').count, 0, 'بعد الرجوع مفيش متأخرات');
threw = null; try { PL.receive({ code: 'PLT-000001' }, { username: 'ops1' }); } catch (e) { threw = e; }
ok(threw && /مش عند عميل/.test(threw.message), 'رجوع بالتة في المخزن بيترفض');

// ---- ٧) بالتة تالفة ما ترجعش للمخزن ----
const rt = PL.receive({ code: 'PLT-000002', condition: 'مكسورة' }, { username: 'ops1' });
eq(rt.state, 'تالف', 'التالفة بتتحول «تالف» مش مخزن');
eq(PL.list({ state: 'في المخزن' }).length, 1, 'المخزن فيه بالتة سليمة واحدة');

// ---- ٨) مرتجع العملية ----
const op = PL.returnsForOperation('OP-2026-101');
eq(op.total, 1, 'العملية OP-2026-101 ليها بالتة واحدة');
eq(op.back, 1, 'ورجعت');

console.log(fails ? '\nFAIL ' + fails : '\nOK — تتبع البالتات والمرتجع سليم');
process.exit(fails ? 1 : 0);
