'use strict';
// DOCMARK-WATERMARK-BROKEN-PROD: العلامة المائية لازم تستخدم الخط العربي اللي في الشجرة، مش خط السيرفر أو الافتراضي اللاتيني
const N = require('./_named')('DOCMARK-WATERMARK-BROKEN-PROD');
const cp = require('node:child_process');
delete process.env.DIZIEL_WM_FONT;
let font = '';
try { font = cp.execFileSync('python3', ['-c', 'import docmark;print(docmark.FONT)'], { cwd: N.ROOT, encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, { PYTHONDONTWRITEBYTECODE: '1' }) }).trim(); } catch (e) { font = 'وقع: ' + String(e.stderr || e.message).trim().split('\n').pop(); }
N.ok(font === N.path.join(N.ROOT, 'fonts', 'NotoNaskhArabic-Regular.ttf'), 'الخط المختار هو NotoNaskhArabic اللي في الشجرة', 'FONT=' + font);
N.ok(!/ImageFont\.load_default\(\)/.test(N.read('docmark.py')), 'مفيش رجوع صامت لخط لاتيني (load_default)', 'load_default موجودة');
N.done();
