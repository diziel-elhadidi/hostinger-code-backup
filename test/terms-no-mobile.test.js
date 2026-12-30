// PROD-QUOTE-WHATSAPP-EMAIL (٢٩ ديسمبر ٢٠٢٦): /terms عليها info@diziel.com بس — مفيش موبايل.
// الفحص على الصفحة المرندرة من السيرفر الحقيقي، مش على الملف.
const http = require('http');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { server } = require(path.join(ROOT, 'server.js'));

const get = (port, p) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, path: p, method: 'GET' }, (res) => {
    let b = ''; res.setEncoding('utf8');
    res.on('data', (c) => { b += c; });
    res.on('end', () => resolve({ status: res.statusCode, body: b }));
  });
  req.on('error', reject); req.end();
});

let pass = 0, fail = 0;
const ok = (cond, name, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra !== undefined ? ' — ' + extra : '')); } };

server.listen(0, '127.0.0.1', async () => {
  const port = server.address().port;
  try {
    const t = await get(port, '/terms');
    ok(t.status === 200, '١) /terms بتفتح (٢٠٠)', t.status);
    ok(!/01068817128/.test(t.body), '٢) رقم الموبايل مش موجود في الصفحة', (t.body.match(/01068817128/g) || []).length + ' مرة');
    ok(!/wa\.me\/201068817128/.test(t.body), '٣) مفيش رابط واتساب للموبايل', (t.body.match(/wa\.me\/201068817128/g) || []).length);
    ok(!/tel:\+?201068817128/.test(t.body), '٤) مفيش رابط tel: للموبايل');
    ok(/info@diziel\.com/.test(t.body), '٥) info@diziel.com موجود');
    const foot = (t.body.match(/<footer[\s\S]*?<\/footer>/i) || [''])[0];
    ok(foot.length > 0, '٦) الفوتر موجود');
    ok(/info@diziel\.com/.test(foot), '٧) الفوتر فيه info@diziel.com');
    ok(!/01068817128/.test(foot), '٨) الفوتر مفيهوش موبايل');
  } catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.message)); }
  console.log('\n' + (fail ? 'FAILED ' + fail + '/' + (pass + fail) : 'OK ' + pass + '/' + (pass + fail)));
  try { server.close(); } catch (e) { }
  process.exit(fail ? 1 : 0);
});
