'use strict';
// ٢٩ ديسمبر ٢٠٢٦ — بند ASSIST-LANDING-KNOWLEDGE:
// مساعد صفحة الطلب كان بيشتغل بلا معرفة على برود لأن /landing-knowledge.json كان ٤٠٤
// (الملف في جذر الريبو مش في public/). المطلوب: الراوت يرجّع الملف، والمساعد يقرا من نفس الملف.
const fs = require('node:fs'), path = require('node:path');
const N = require('./_named')('ASSIST-LANDING-KNOWLEDGE');
const ROOT = path.join(__dirname, '..');
const site = require(path.join(ROOT, 'site'));

(async () => {
  // ١) الراوت نفسه: ٢٠٠ + JSON سليم + الإصدار
  let code = 0, body = null, headers = {};
  const send = (res, c, b, h) => { code = c; body = b; headers = h || {}; };
  const handled = await site.publicRoute({ req: { headers: {} }, res: {}, p: ['landing-knowledge.json'], method: 'GET', send, readBody: async () => ({}), ip: '1.2.3.4' });
  N.ok(handled === true, '١) راوت /landing-knowledge.json موجود في site.js');
  N.ok(code === 200, '٢) الراوت بيرد ٢٠٠', String(code));
  let j = null; try { j = JSON.parse(body); } catch (e) { }
  N.ok(!!j, '٣) الرد JSON سليم');
  N.ok(j && typeof j.version === 'string' && j.version.length > 2, '٤) فيه رقم إصدار', j && j.version);
  N.ok(j && !!j.brand, '٥) فيه البراند (معرفة حقيقية مش ملف فاضي)', j && j.brand);
  N.ok(String(headers['Content-Type'] || '').includes('application/json'), '٦) نوع المحتوى JSON');

  // ٧) المساعد بيقرا نفس الملف (مش نسخة مضمّنة قديمة)
  const rfq = fs.readFileSync(path.join(ROOT, 'landing-rfq.js'), 'utf8');
  N.ok(/readFileSync\(path\.join\(__dirname, 'landing-knowledge\.json'\)/.test(rfq), '٧) [بنيوي] المساعد بيقرا landing-knowledge.json من نفس مسار الراوت');
  N.ok(/const KNOW = /.test(rfq) && /المصدر الوحيد للمعلومات هو ملف المعرفة/.test(rfq), '٨) [بنيوي] ملف المعرفة هو مصدر الـsystem prompt');
  const fileVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'landing-knowledge.json'), 'utf8')).version;
  N.ok(j && j.version === fileVersion, '٩) إصدار الراوت = إصدار الملف اللي المساعد بيقراه', (j && j.version) + ' vs ' + fileVersion);

  // ١٠) الراوت كمان موجود على مستوى السيرفر (المسار اللي بيخدم على برود)
  const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  N.ok(/url\.pathname === '\/landing-knowledge\.json'/.test(srv), '١٠) [بنيوي] server.js بيرجّع نفس الملف على /landing-knowledge.json');
  N.done();
})();
