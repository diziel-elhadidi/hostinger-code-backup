'use strict';
// ============================================================================
// بند UJ-PRICE-11 — رسائل واتساب للوكلاء
//   node test/uj-price11-agent-wa.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const DIR = path.join(os.homedir(), '.dz-test-uj-price11-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require(path.join(ROOT, 'db'));
const AW = require(path.join(ROOT, 'agentwa'));
AW.ensure();
const now = D.now();
const staff = { id: 31, username: 'sales11', role: 'sales' };

D.db.prepare('INSERT INTO parties(code,name,type,status,phone,created_at) VALUES(?,?,?,?,?,?)').run('OWN-11', 'مالك النقل السريع', 'مورد', 'نشط', '01001234567', now);

// ---------- من غير مفتاح: مقفول ----------
let err = null;
try { AW.send('OWN-11', { template: 'quote_request', ref: 'OP-2026-014' }, staff); } catch (e) { err = e; }
ok(err && err.code === 'AGENT_WA_OFF', 'UJ-PRICE-11 · المفتاح مقفول = مفيش رسالة', err && err.code);

// ---------- مفتوح من غير سقف: محتاج إعداد ----------
D.setSetting('agent_wa_on', 'on');
err = null;
try { AW.send('OWN-11', { template: 'quote_request', ref: 'OP-2026-014' }, staff); } catch (e) { err = e; }
ok(err && err.code === 'NEED_SETTING' && /agent_wa_max_per_hour/.test(err.message), 'UJ-PRICE-11 · مفيش سقف مخترع — «محتاج إعداد» بالاسم', err && err.code);

// ---------- الرقم لازم يتأكد الأول ----------
D.setSetting('agent_wa_max_per_hour', 5);
err = null;
try { AW.send('OWN-11', { template: 'quote_request' }, staff); } catch (e) { err = e; }
ok(err && err.code === 'NEED_VERIFY', 'UJ-PRICE-11 · مفيش رسالة لرقم ما اتأكدش', err && err.code);
ok(AW.state('OWN-11').phone_mask === '010****567', 'UJ-PRICE-11 · الرقم بيظهر مقنّع (مفيش رقم كامل في السجلات)', AW.state('OWN-11').phone_mask);

const v = AW.verify('OWN-11', staff, 'اتكلمت معاه بالتليفون');
ok(v.ok === true && !!v.verified_at, 'UJ-PRICE-11 · التحقق بيتسجل بالرقم الحالي', v && v.verified_at);

// ---------- الإرسال ----------
const r1 = AW.send('OWN-11', { template: 'quote_request', ref: 'OP-2026-014' }, staff);
ok(r1.ok === true && r1.id > 0, 'UJ-PRICE-11 · الرسالة اتسجلت', r1 && r1.status);
ok(r1.status === 'no_provider', 'UJ-PRICE-11 · من غير مزوّد في الإعدادات: الطابور بيقول «محتاج مزوّد» مش بيدّعي إرسال', r1.status);
const ob = D.db.prepare('SELECT * FROM notif_wa_outbox WHERE id=?').get(r1.outbox_id);
ok(!!ob && String(ob.phone) === '01001234567', 'UJ-PRICE-11 · الرسالة دخلت نفس طابور الإشعارات (notif_wa_outbox)', ob && ob.phone);
ok(!!ob && ob.user_id == null && String(ob.party_code) === 'OWN-11', 'UJ-PRICE-11 · صف الطابور مربوط بالطرف مش بمستخدم', ob && ob.party_code);
ok(/محتاجين سعرك/.test(String(ob && ob.body)), 'UJ-PRICE-11 · نص الرسالة من القالب', ob && String(ob.body).slice(0, 40));

// ---------- السجل ----------
const lg = AW.logList({ party: 'OWN-11' });
ok(lg.rows.length === 1, 'UJ-PRICE-11 · سجل الرسائل فيه صف واحد', lg.rows.length);
const row = lg.rows[0];
ok(row && row.party_code === 'OWN-11' && row.template === 'quote_request' && !!row.at && !!row.by, 'UJ-PRICE-11 · السجل: لمين · امتى · مين بعت · القالب', row && (row.by + ' / ' + row.at));
ok(row && row.status_label && row.status_label.ar === 'محتاج مزوّد' && row.status_label.en === 'No provider', 'UJ-PRICE-11 · حالة الرسالة عربي/إنجليزي', JSON.stringify(row && row.status_label));
ok(row && !String(JSON.stringify(row)).includes('01001234567'), 'UJ-PRICE-11 · الرقم الكامل مش متخزن في السجل (مقنّع + بصمة)');

// ---------- السقف ----------
D.setSetting('agent_wa_max_per_hour', 1);
err = null;
try { AW.send('OWN-11', { template: 'quote_award', ref: 'OP-2026-015' }, staff); } catch (e) { err = e; }
ok(err && err.code === 'RATE_LIMIT', 'UJ-PRICE-11 · السقف في الساعة بيمنع', err && err.code);

// ---------- الرقم اتغيّر بعد التحقق ----------
D.setSetting('agent_wa_max_per_hour', 5);
D.db.prepare("UPDATE parties SET phone='01099999999' WHERE code='OWN-11'").run();
err = null;
try { AW.send('OWN-11', { template: 'quote_award' }, staff); } catch (e) { err = e; }
ok(err && err.code === 'PHONE_CHANGED', 'UJ-PRICE-11 · رقم اتغيّر بعد التحقق = مفيش إرسال لحد ما يتأكد تاني', err && err.code);
AW.verify('OWN-11', staff, 'الرقم الجديد اتأكد');
ok(AW.state('OWN-11').ok === true, 'UJ-PRICE-11 · بعد التحقق التاني الرسالة مسموحة');

// ---------- الإرسال الفعلي من نفس الطابور ----------
(async () => {
  const f = await AW.flush(staff, 10);
  ok(f.ok === true && typeof f.sent === 'number', 'UJ-PRICE-11 · flush بيشتغل على نفس الطابور', JSON.stringify({ sent: f.sent, skipped: f.skipped }));
  ok((f.skipped === 'no_provider' || f.skipped === 'disabled') && f.sent === 0, 'UJ-PRICE-11 · من غير مزوّد مفيش إرسال وهمي', f.skipped);

  // مزوّد مضبوط (محلي): الطابور بيبعت والنتيجة بتتزامن في السجل
  const http = require('node:http');
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (d) => b += d); req.on('end', () => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}'); }); });
  await new Promise((r) => srv.listen(8931, r));
  // 2026-12-21: بعض البيئات (نسخة البوابة) بتمنع الاتصال بـ127.0.0.1 — بنكتشفها ونسجّل SKIP بدل فشل كاذب
  const _loop = await new Promise((r) => { const q = require('node:http').get('http://127.0.0.1:8931/ping', (x) => { x.resume(); r(true); }); q.on('error', () => r(false)); setTimeout(() => r(false), 1500); });
  if (!_loop) { console.log('SKIP: البيئة دي بتمنع الاتصال بـ127.0.0.1 — إرسال المزوّد مش قابل للاختبار هنا'); srv.close(); return; }

  D.setSetting('notif_whatsapp', { enabled: true, provider: 'generic', endpoint: 'http://127.0.0.1:8931/send' });
  const r2 = AW.send('OWN-11', { template: 'price_change', ref: 'OP-2026-016' }, staff);
  ok(r2.status === 'queued', 'UJ-PRICE-11 · بمزوّد مضبوط الرسالة بتدخل الطابور', r2.status);
  const f2 = await AW.flush(staff, 10);
  ok(f2.sent >= 1, 'UJ-PRICE-11 · flush بعت الرسالة للمزوّد', f2.sent);
  const sentRow = D.db.prepare("SELECT * FROM agent_wa_log WHERE status='sent' ORDER BY id DESC LIMIT 1").get();
  ok(!!sentRow && !!sentRow.sent_at, 'UJ-PRICE-11 · السجل اتزامن: «اتبعتت» + وقت الإرسال', sentRow && sentRow.sent_at);
  srv.close();

  // ---------- المسار ----------
  const SRC = fs.readFileSync(path.join(ROOT, 'agentwa.js'), 'utf8');
  ok(/p\[0\] !== 'agent-wa'/.test(SRC), 'UJ-PRICE-11 · راوتر agent-wa موجود');
  ok(/waEnqueuePhone/.test(SRC) && !/CREATE TABLE IF NOT EXISTS notif_wa_outbox/.test(SRC), 'UJ-PRICE-11 · مفيش طابور تاني — بيستخدم طابور notify.js');

  console.log('\n' + (fail ? 'فشل' : 'OK') + ' — ✓' + pass + ' ✗' + fail);
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
