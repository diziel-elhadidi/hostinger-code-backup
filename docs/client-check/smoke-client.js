'use strict';
// فحص مسارات تطبيق العميل على test.diziel.app — يتشغل على السيرفر من مجلد تطبيق التيست.
//   DZ_USER=<اسم المستخدم> DZ_PASS=<الباسورد> node smoke-client.js <مجلد تطبيق التيست> [--create]
// بيحسب كوكي البوابة من .testgate-token في الذاكرة. عمره ما بيطبع المفتاح ولا الكوكي ولا الباسورد ولا الكود.
// قراءة بس، إلا الدخول. --create بيعمل طلب نقل تيست واحد. مفيش تحويل ولا حذف حساب ولا توكن إشعارات.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), readline = require('readline');
const BASE = 'https://test.diziel.app';   // ثابت عمدًا: السكربت ده ما يضربش غير التيست
const appDir = process.argv[2], create = process.argv.includes('--create');
const { DZ_USER, DZ_PASS } = process.env;
if (!appDir || !DZ_USER || !DZ_PASS) { console.error('الاستعمال: DZ_USER=.. DZ_PASS=.. node smoke-client.js <appDir> [--create]'); process.exit(2); }
const token = fs.readFileSync(path.join(appDir, '.testgate-token'), 'utf8').trim();
const jar = new Map([['dzgate', crypto.createHmac('sha256', token).update('diziel-test-gate-v1').digest('hex')]]);
const results = [];
async function call(label, method, p, body, extra) {
  const headers = Object.assign({ Cookie: [...jar].map(([k, v]) => k + '=' + v).join('; '), 'X-App-Area': 'client', Accept: 'application/json', 'User-Agent': 'dz-smoke' }, body ? { 'Content-Type': 'application/json' } : {}, extra || {});
  let status = 0, data = null;
  try {
    const r = await fetch(BASE + p, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: 'manual', signal: AbortSignal.timeout(30000) });
    status = r.status;
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); if (i > 0) jar.set(kv.slice(0, i), kv.slice(i + 1)); }
    data = await r.json().catch(() => null);
  } catch (e) { data = { error: 'network: ' + e.name }; }
  const note = status >= 200 && status < 300 ? 'مفاتيح: ' + Object.keys(data || {}).slice(0, 8).join(',') : String((data && data.error) || '').slice(0, 160);
  results.push([label, method + ' ' + p.split('?')[0], status]);
  console.log(`${label} | ${method} ${p.split('?')[0]} | ${status} | ${note}`);
  return { status, data: data || {} };
}
const ask = (q) => new Promise((res) => { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); rl.question(q, (a) => { rl.close(); res(a.trim()); }); });
(async () => {
  const cred = { username: DZ_USER, password: DZ_PASS, remember: 1 };
  let r = await call('١ دخول', 'POST', '/api/login', cred);
  if (r.data.need_email_otp) {
    console.log('portal_login_otp مفعّل على التيست: محتاج كود الإيميل.');
    r = await call('١ دخول بالكود', 'POST', '/api/login', Object.assign({ otp: await ask('كود الإيميل: ') }, cred));
  } else if (r.status === 200) console.log('دخل من غير كود إيميل (مقفول أو الحساب مستثنى).');
  if (r.status !== 200) process.exit(1);
  const home = await call('١ الرئيسية', 'GET', '/api/portal/home');
  if (create) {
    const c = await call('٢ طلب جديد', 'POST', '/api/portal/requests', { from_place: 'تيست فحص - القاهرة', to_place: 'تيست فحص - الإسكندرية', from_lat: 30.0444, from_lng: 31.2357, to_lat: 31.2001, to_lng: 29.9187, tons: 10, truck_type: 'تريلا فرش (سطحة)', note: 'طلب تيست من smoke-client' }, { 'Idempotency-Key': 'smoke-' + Date.now() });
    if (c.data.code) await call('٣ الطلب', 'GET', '/api/portal/requests/' + encodeURIComponent(c.data.code));
  }
  const h = home.data, reqCode = (h.requests || h.quotes || [])[0]?.code, ship = (h.shipments || [])[0]?.code;
  if (!create) { if (reqCode) await call('٣ الطلب', 'GET', '/api/portal/requests/' + encodeURIComponent(reqCode)); else console.log('٣ الطلب | مفيش طلب على الحساب — شغّل بـ--create'); }
  if (ship) {
    await call('٣ بيانات التحويل', 'GET', '/api/portal/transfer/info?operation=' + encodeURIComponent(ship));
    await call('٤ التتبع', 'GET', '/api/portal/shipment/' + encodeURIComponent(ship));
  } else console.log('٣ تحويل / ٤ تتبع | مفيش نقلة على الحساب — محتاج نقلة تيست مربوطة بالعميل');
  await call('٥ المستندات', 'GET', '/api/portal/docs');
  await call('٦ حسابي', 'GET', '/api/portal/me');
  console.log('٧ حذف الحساب | ما اتنداش (بيخرّج الحساب ويسجل طلب حذف)\n٨ الإشعارات | ما اتنداش (محتاج توكن حقيقي من تليفون)');
  await call('خروج', 'POST', '/api/logout');
  console.log('\nنجح ' + results.filter((x) => x[2] >= 200 && x[2] < 300).length + ' من ' + results.length);
})();
