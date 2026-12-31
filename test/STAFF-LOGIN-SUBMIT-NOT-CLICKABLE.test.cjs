// STAFF-LOGIN-SUBMIT-NOT-CLICKABLE — البند اتقال مرتين من غير تيست. الفحص ده بيقيس حاجتين:
//   (١) زرار الدخول في شاشة الدخول (`showLogin`) **مش متعطّل** ومتوصّل بمسار الدخول (`go`) —
//       يعني مفيش `disabled` ولا `pointer-events:none` على الزرار نفسه.
//   (٢) المسار اللي الزرار بينده عليه شغّال فعلًا على السيرفر: POST /api/login بحساب موظف صحيح
//       بيرجّع ٢٠٠ وبيفتح جلسة — يعني الضغط بيوصّل، مش بيتوه في الطريق.
const H = require('./_evharness').boot('stafflogin');
const fs = require('node:fs'), path = require('node:path'), assert = require('assert');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

(async () => {
  // ---------- (١) الزرار ----------
  const iFn = SRC.indexOf('function showLogin');
  assert.ok(iFn > 0, 'شاشة الدخول موجودة في app.js');
  const body = SRC.slice(iFn, iFn + 40000);
  const iBtn = body.indexOf("onclick: go }, 'متابعة'");
  assert.ok(iBtn > 0, 'زرار الدخول (متابعة) متوصّل بدالة الدخول go');
  const start = body.lastIndexOf("h('button'", iBtn);
  const btn = body.slice(start, iBtn + 40);
  assert.ok(!/disabled\s*:\s*true/.test(btn), 'الزرار مش متعطّل في التعريف — ' + btn.slice(0, 160));
  assert.ok(!/pointer-events\s*:\s*none/.test(btn), 'الزرار مش ممنوع من الكليك في التعريف');
  assert.ok(!/disabled\s*:\s*true/.test(body.slice(0, start + 400)), 'ومفيش تعطيل بيتحط عليه قبل ما يتعرض');
  // ودالة go بتنده مسار الدخول الحقيقي
  const iGo = SRC.indexOf('const go =', iFn) > 0 ? SRC.indexOf('const go =', iFn) : SRC.indexOf('async function go', iFn);
  assert.ok(iGo > 0, 'دالة الدخول معرّفة');
  const goBody = SRC.slice(iGo, iGo + 3000);
  assert.ok(/api\('login'|api\("login"|'login'/.test(goBody), 'دالة الدخول بتنادي /api/login — ' + goBody.slice(0, 120));

  // ---------- (٢) المسار شغّال على السيرفر ----------
  H.user('staff_login_qa', 'operations');   // الهارنس بيحط كلمة السر 'pw-' + الاسم
  const r = await H.call('POST', '/api/login', { body: { username: 'staff_login_qa', password: 'pw-staff_login_qa' } });
  assert.ok([200, 201].includes(r.status), 'POST /api/login بحساب موظف صحيح بيرد ٢٠٠ — الفعلي ' + r.status + ' ' + String(r.body).slice(0, 160));
  const setCookie = String((r.headers && (r.headers['set-cookie'] || r.headers['Set-Cookie'])) || '');
  assert.ok(/sid=|csid=/.test(setCookie) || /token/.test(String(r.body)), 'الدخول بيفتح جلسة (كوكي أو توكن)');

  console.log('STAFF-LOGIN-SUBMIT PASS ' + JSON.stringify({ button: 'متابعة→go', disabled: false, login_status: r.status, session: /sid=|csid=/.test(setCookie) ? 'cookie' : 'body' }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
