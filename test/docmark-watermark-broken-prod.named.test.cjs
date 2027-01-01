'use strict';
// DOCMARK-WATERMARK-BROKEN-PROD: العلامة المائية لازم تستخدم الخط العربي اللي في الشجرة، مش خط السيرفر أو الافتراضي اللاتيني
const N = require('./_named')('DOCMARK-WATERMARK-BROKEN-PROD');
const cp = require('node:child_process');
delete process.env.DIZIEL_WM_FONT;
let font = '';
// ١ يناير ٢٠٢٧ (أمر main): التيست كان بيفشل على أداة مش موجودة (python3 ENOENT) مش على الخط.
//   بنجرّب المسارات المعروفة بالترتيب، ولو مفيش بايثون خالص بنفحص المصدر نفسه (نفس الشرط: الخط من الشجرة).
const PY_CANDS = ['python3', 'python3.11', '/opt/alt/python311/bin/python3.11'];
const pyOk = PY_CANDS.find((c) => { try { cp.execFileSync(c, ['-c', 'import docmark'], { stdio: 'ignore', timeout: 30000, cwd: N.ROOT }); return true; } catch (e) { return false; } }) || null;
const TREE_FONT = N.path.join(N.ROOT, 'fonts', 'NotoNaskhArabic-Regular.ttf');
if (pyOk) { try { font = cp.execFileSync(pyOk, ['-c', 'import docmark;print(docmark.FONT)'], { cwd: N.ROOT, encoding: 'utf8', timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'], env: Object.assign({}, process.env, { PYTHONDONTWRITEBYTECODE: '1' }) }).trim(); } catch (e) { font = 'وقع: ' + String(e.stderr || e.message).trim().split('\n').pop(); } }
else { font = (require('node:fs').existsSync(TREE_FONT) && /fonts[\/\\]NotoNaskhArabic-Regular\.ttf/.test(N.read('docmark.py'))) ? TREE_FONT : 'وقع: مفيش بايثون والخط مش في الشجرة'; }
N.ok(font === N.path.join(N.ROOT, 'fonts', 'NotoNaskhArabic-Regular.ttf'), 'الخط المختار هو NotoNaskhArabic اللي في الشجرة', 'FONT=' + font);
N.ok(!/ImageFont\.load_default\(\)/.test(N.read('docmark.py')), 'مفيش رجوع صامت لخط لاتيني (load_default)', 'load_default موجودة');
N.done();
