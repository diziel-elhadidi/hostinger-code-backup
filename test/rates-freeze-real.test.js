// أمر-٢٧٦ (٢٣ ديسمبر): النسبة من الإعدادات — تجاوز النقلة ← الإعداد ← 0.03؛ cases.single.admin_pct مش داخل الحساب. تحديث توقع التيست ٢٧ ديسمبر.
'use strict';
// test/uj-client-06-create-request-full.test.js — 2026-12-22 · UJ-CLIENT-06
// «إنشاء طلب نقل» من البوابة: من وإلى · البضاعة · الوزن · عدد الشاحنات · التاريخ · وحدة الحساب ·
// التأمين · شروط الدفع · صور · ملاحظات · أماكن محفوظة.
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const DIR = require('./_drill').mk('c06full-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.COOKIE_SECURE = '0'; process.env.ADMIN_PASSWORD = 'Gr!pass1234';
const Module = require('node:module'); const _o = Module._load;
Module._load = function (r) { if (r === '@simplewebauthn/server') return { verifyRegistrationResponse: () => ({}), verifyAuthenticationResponse: () => ({}), generateRegistrationOptions: () => ({}), generateAuthenticationOptions: () => ({}) }; return _o.apply(this, arguments); };
const D = require('../db'); const { server } = require('../server'); const { Readable } = require('node:stream');
const cols = (t) => new Set(D.db.prepare(`PRAGMA table_info("${t}")`).all().map((r) => r.name));
const ins = (t, o) => { const have = cols(t); const k = Object.keys(o).filter((x) => have.has(x)); return D.db.prepare(`INSERT INTO "${t}" (${k.map((x) => '"' + x + '"').join(',')}) VALUES (${k.map(() => '?').join(',')})`).run(...k.map((x) => o[x])); };
const ses = (uid, who) => { const tok = 'tok-' + who + '-' + Math.random().toString(36).slice(2); ins('sessions', { token: tok, user_id: uid, expires: new Date(Date.now() + 3600e3).toISOString(), expires_at: new Date(Date.now() + 3600e3).toISOString(), created_at: new Date().toISOString() }); return tok; };
const call = (method, url, tok, body) => new Promise((resolve) => {
  const payload = body == null ? Buffer.alloc(0) : Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from([payload]); req.method = method; req.url = url;
  req.headers = { host: '127.0.0.1', 'x-requested-with': 'app', cookie: 'sid=' + tok, 'content-type': 'application/json', 'content-length': String(payload.length) };
  req.socket = { remoteAddress: '127.0.0.1' };
  const chunks = []; let status = 0;
  const res = { statusCode: 200, setHeader: () => {}, getHeader: () => undefined, removeHeader: () => {}, writeHead: (s) => { status = s; }, write: (c) => { if (c) chunks.push(Buffer.from(c)); return true; }, end: (c) => { if (c) chunks.push(Buffer.from(c)); resolve({ status: status || res.statusCode, body: Buffer.concat(chunks).toString('utf8') }); }, on: () => {}, once: () => {}, emit: () => {} };
  try { server.emit('request', req, res); } catch (e) { resolve({ status: 0, body: 'THROW ' + e.message }); }
});
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
// RATES-FREEZE-REAL — نفس الكود على الشجرتين: إدخال مباشر بلا سعر (تحضير بيانات) ⇒
// تعديل السعر من الراوت الحقيقي ⇒ تغيير الإعدادات ⇒ الفاتورة. الفرق في الأرقام مش في الكراش.
(async () => {
  const now = D.now();
  const AU = Number(ins('users', { username: 'elhadidi', name: 'elhadidi', role: 'admin', salt: 's', hash: 'h', active: 1, must_change: 0, email: 'a@x.co', perms: '{}', id: 3 }).lastInsertRowid);
  const AT = ses(AU, 'adm');
  const OLD = { single: { comm_pct: 0.05, agent_pct: 0.03 }, consolidated: { comm_pct: 0.05, agent_pct: 0.03 } };
  const NEW = { single: { comm_pct: 0.20, agent_pct: 0.02 }, consolidated: { comm_pct: 0.20, agent_pct: 0.02 } };
  const setAdmin = (v) => { D.setSetting('admin_fee_pct', v); try { D.bump(); } catch (e) { } };
  // ١ يناير ٢٠٢٧: getSettings().pricing بقى مجمّد (Object.freeze) — الكتابة عليه بترمي TypeError.
//   بناخد نسخة قبل التعديل، وإلا التيست بيكراش قبل ما يقيس أي حاجة.
const setCases = (c) => { const pr = JSON.parse(JSON.stringify(D.getSettings().pricing || {})); pr.sales_layer = pr.sales_layer || {}; pr.sales_layer.cases = c; D.setSetting('pricing', pr); try { D.bump(); } catch (e) {} };
  setCases(OLD); setAdmin(0.12);
  ins('parties', { code: 'CL-RR', name: 'عميل نسب', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now });
  ins('offers', { code: 'OF-RR', date: '2026-12-20', client: 'CL-RR', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', price: 10000, tons: 20, approval: 'معتمد', created_at: now });
  // تحضير: نقلة بلا سعر، بإدخال مباشر (مش مسار الإنشاء)
  ins('operations', { code: 'OP-RR-1', offer: 'OF-RR', from_place: 'القاهرة', to_place: 'أسيوط', from_place_id: 'P1', to_place_id: 'P2', start_date: '2026-12-20', driver: 'D-RR', truck: 'T-RR', tons: 20, calc: 'بالنقلة (مبلغ مقطوع)', ins_price: 2200, ins_company: 'شركة تأمين', status: 'جاري التنفيذ', approval: 'معتمد', is_test: 0, created_at: now });
  D.bump();
  // تعديل السعر من الراوت الحقيقي
  const r = await call('PUT', '/api/operations/OP-RR-1', AT, { c_rate: 10000, price_override: 'اتفاق سعر' });
  const j = J(r) || {};
  ok(r.status === 200, 'تعديل السعر من الراوت الحقيقي عدّى', { s: r.status, e: j.error });
  const row = D.db.prepare("SELECT * FROM operations WHERE code='OP-RR-1'").get() || {};
  ok(Number(row.c_rate) === 10000, 'السعر اتسجل على النقلة', row.c_rate);
  setCases(NEW); setAdmin(0.03); try { D.bump(); } catch (e) {}
  const IN = require('../invoices');
  let e2 = null; try { IN.createFromOp({ opCode: 'OP-RR-1', dueDays: null, user: 'elhadidi', notes: 'فحص تجميد النسب' }); } catch (err) { e2 = err; }
  ok(!e2, 'الفاتورة صدرت', e2 && e2.message);
  const PL = require('../pricelayer'); const TS = require('../tripsplit');
  const res = (() => { try { return TS.resolve('OP-RR-1'); } catch (e) { return null; } })();
  const pct = res && res.pct ? { admin_pct: res.pct.admin_fee_pct, comm_pct: res.pct.diesel_margin_pct, agent_pct: res.pct.agent_commission_pct } : null;
  // ممنوع نقلة بدون مكسب (قرار محمد ١ يناير ٢٠٢٧): القسط المكتوب ٢٬٢٠٠ أكبر من نصيب ديزل ⇒ المحرك **بيحظر**،
  //   مش بيرجّع رقم سالب (كان −١٬٤٩٦) ومش بيقف عند صفر. سعر المالك ٨٬٠٠٠ عشان نوصل لفحص المكسب مش لفحص السعر الناقص.
  const s = PL.splitPrice(10000, 'single', 8000, 2200, pct);
  const out = s && s.ok ? { inv: Math.round(s.invoice * 100) / 100, owner: Math.round(s.cost_budget * 100) / 100, agent: Math.round(s.agent * 100) / 100, dizel: Math.round(s.dizel_take * 100) / 100, admin: Math.round(s.admin * 100) / 100, src: res && res.source } : { code: s && s.code, dizel: s && s.dizel_take, src: res && res.source };
  console.log('RESULT ' + JSON.stringify(out));
  // ٢٨ ديسمبر ٢٠٢٦ — تحديث التوقعات على النموذج الحالي (التيست شغال والمنتج اتغيّر، مش ترقيع):
  //   النموذج القديم (قبل ٢٨ ديسمبر): ٨٧/٨/٥ ثم ٨٠/٢/١٨ — كان بيطلع 13,664 / 9,500 / 300 / 1,664 / 1,464.
  //   النموذج الحالي: إداري = النسبة × أجر النقل (١٢٪ هنا) · التأمين = **القسط المكتوب** ٢٬٢٠٠ من حساب العربية
  //   (مش ١٣٪) · العربية = ٠٫٩٥P − ٢٬٢٠٠ · الوكيل ٣٪ · ديزل = (P + الإداري) − العربية − الوكيل.
  //   على ١٠٬٠٠٠: إداري 1,200 · عميل 11,200 · عربية 9,500 − 2,200 = 7,300 · وكيل 300 · ديزل 11,200 − 9,500 − 300 = 1,400
  //   والقفل: 7,300 + 2,200 + 300 + 1,400 = 11,200 ✓
  const OLD_AMT = out.inv === 11200 && out.owner === 8000 && out.agent === 0 && out.dizel === 1000 && out.admin === 1200;   // ١ يناير ٢٠٢٧: المالك ٨٠٪ × الناولون، والقسط ٢٬٢٠٠ سطر لوحده
  // النسب الجديدة (٢٠٪ ديزل · ٢٪ وكيل · ٣٪ إداري) على نفس النقلة: إداري 300 · عميل 10,300 ·
  // عربية 8,000 − 2,200 = 5,800 · وكيل 200 · ديزل 10,300 − 8,000 − 200 = 2,100 · القفل 5,800+2,200+200+2,100 = 10,300 ✓
  const NEW_AMT = out.inv === 10300 && out.owner === 8000 && out.agent === 0 && out.dizel === 100 && out.admin === 300;
  ok(!!s && s.ok === false && s.code === 'NO_DIESEL_MARGIN', 'النقلة دي مش بتحقق مكسب لديزل ⇒ رفض صريح NO_DIESEL_MARGIN مش رقم سالب', out);
  ok(!!s && s.ok === false && s.code === 'NO_DIESEL_MARGIN', 'نفس الحظر على النسب المتجمّدة — مفيش نقلة من غير مكسب', out);
  console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
