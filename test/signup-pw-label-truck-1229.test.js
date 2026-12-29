// ٢٩ ديسمبر ٢٠٢٦: (١) لابل كلمة السر في التسجيل بيقرا الحد الأدنى من السيرفر ويتغيّر حسب نوع الحساب
//            (٢) كارت الشاحنة على الطلب بيعرض لوحة الشاحنة مش [object Object]
const fs = require('fs'), path = require('path'), vm = require('vm'), http = require('http');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');

// بيسحب دالة من app.js سواء اتكتبت function X() أو const X = () => {…}
const pick = (name) => {
  let i = APP.indexOf('function ' + name + '(');
  let arrow = false;
  if (i < 0) { i = APP.indexOf('const ' + name + ' = '); arrow = true; }
  if (i < 0) throw new Error('مش لاقي ' + name);
  if (!arrow) { const j = APP.indexOf('\n}', i); return APP.slice(i, j + 2); }
  let depth = 0, started = false;
  for (let k = i; k < APP.length; k++) {
    const ch = APP[k];
    if (ch === '{') { depth++; started = true; }
    else if (ch === '}') { depth--; if (started && depth === 0) return APP.slice(i, k + 1) + ';'; }
  }
  throw new Error('مش لاقي نهاية ' + name);
};

let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };

const ctx = { window: {}, dzDigits: (v) => String(v).replace(/[0-9]/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]), trf: (t, v) => String(t).replace(/\{(\w+)\}/g, (m, k) => (v && v[k] != null ? String(v[k]) : m)), tr: (x) => x };
vm.createContext(ctx);
vm.runInContext(pick('pwMinFor') + '\n' + pick('pwLabelFor') + '\n' + pick('truckLabelOf') + '\n;globalThis.truckLabelOf = truckLabelOf;', ctx);

// ١) الحد الأدنى حسب نوع الحساب — من السيرفر
const PUB = { pw_min: 6, pw_min_staff: 12 };
ok(ctx.pwMinFor('client', PUB) === 6, '١) عميل ⇒ ٦', ctx.pwMinFor('client', PUB));
ok(ctx.pwMinFor('staff', PUB) === 12, '٢) موظف ⇒ ١٢', ctx.pwMinFor('staff', PUB));
ok(ctx.pwMinFor('driver', PUB) === 6 && ctx.pwMinFor('supplier', PUB) === 6, '٣) سواق/مورد ⇒ ٦ (مش موظفين)');
ok(/٦/.test(ctx.pwLabelFor('client', PUB)) && !/١٢/.test(ctx.pwLabelFor('client', PUB)), '٤) اللابل بيقول ٦ للعميل', ctx.pwLabelFor('client', PUB));
ok(/١٢/.test(ctx.pwLabelFor('staff', PUB)), '٥) اللابل بيقول ١٢ للموظف', ctx.pwLabelFor('staff', PUB));
ok(!/٨/.test(ctx.pwLabelFor('client', PUB)), '٦) الرقم ٨ القديم مش موجود في اللابل');
ok(ctx.pwMinFor('client', {}) === null && !/\d/.test(ctx.pwLabelFor('client', {})), '٧) مفيش رقم من السيرفر ⇒ لابل بدون رقم غلط', ctx.pwLabelFor('client', {}));

// ٢) كارت الشاحنة
ok(ctx.truckLabelOf({ truck: { code: 'TR-066', plate: 'ر ن أ 4521', type: 'تريلا' } }) === 'ر ن أ 4521', '٨) كائن شاحنة ⇒ اللوحة', ctx.truckLabelOf({ truck: { code: 'TR-066', plate: 'ر ن أ 4521' } }));
ok(ctx.truckLabelOf({ truck: { code: 'TR-066' } }) === 'TR-066', '٩) كائن من غير لوحة ⇒ الكود');
ok(ctx.truckLabelOf({ truck: 'TR-9' }) === 'TR-9', '١٠) نص ⇒ زي ما هو');
ok(ctx.truckLabelOf({ plate: 'أ ب ج 123' }) === 'أ ب ج 123', '١١) plate مباشرة');
ok(ctx.truckLabelOf({}) === '' && ctx.truckLabelOf(null) === '', '١٢) مفيش شاحنة ⇒ فاضي (الشاشة بتكتب «بدون تعيين»)');
const samples = [{ truck: { code: 'TR-1', plate: 'س ص ع 1' } }, { truck: { code: 'TR-2' } }, { truck: { type: 'تريلا' } }];
ok(samples.every(s => !/\[object Object\]/.test(ctx.truckLabelOf(s))), '١٣) مفيش [object Object] في أي حالة');

// ٣) السيرفر بيرجّع الرقم من نفس مصدر السياسة
const { server } = require(path.join(ROOT, 'server.js'));
const get = (port, p) => new Promise((res, rej) => { const r = http.request({ host: '127.0.0.1', port, path: p, method: 'GET' }, (x) => { let b = ''; x.on('data', c => b += c); x.on('end', () => res({ s: x.statusCode, b })); }); r.on('error', rej); r.end(); });
server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  try {
    const pub = await get(port, '/api/public');
    let j = {}; try { j = JSON.parse(pub.b); } catch (e) { }
    const PWP = require(path.join(ROOT, 'pwpolicy.js'));
    ok(pub.s === 200 && j.pw_min === PWP.minFor('client'), '١٤) /api/public بيرجّع pw_min من pwpolicy', pub.s + ' ' + j.pw_min + ' vs ' + PWP.minFor('client'));
    ok(j.pw_min_staff === PWP.minFor('staff'), '١٥) وبيرجّع pw_min_staff من نفس المصدر', j.pw_min_staff);
    ok(j.pw_min_staff > j.pw_min, '١٦) الموظف حدّه أعلى من العميل', j.pw_min + '/' + j.pw_min_staff);
  } catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
  console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
