'use strict';
// PUBLIC-PAGES-EXPOSED-9-NO-XFRAME — كل صفحة بترجع X-Frame-Options: DENY (مفيش تأطير).
const DIR = require('./_drill').mk('p03xframe-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03xframe');
const D = H.D;

const PATHS = ['/hq.html', '/staff-reports.html', '/control.html', '/assistant.html', '/room.html', '/chat.html', '/mock-req.html', '/pricing-calc.html', '/docscore.html'];

(async () => {
  let missing = [];
  for (const p of PATHS) {
    const r = await H.call('GET', p, {});
    const xf = (r.headers && (r.headers['X-Frame-Options'] || r.headers['x-frame-options'])) || '';
    if (String(xf).toUpperCase() !== 'DENY') missing.push(p + '=' + (xf || 'none') + '/' + r.status);
  }
  H.ok(missing.length === 0, 'PUBLIC-PAGES-EXPOSED-9-NO-XFRAME: التسعة بيرجعوا X-Frame-Options: DENY', missing.join(' , '));
  H.done();
})();
