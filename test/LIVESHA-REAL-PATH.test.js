// LIVESHA-REAL-PATH (٣١ ديسمبر ٢٠٢٦): المسار لازم يشتغل من مسار النسخة الحقيقي
// (hbuilds/versions/<v>/nodejs) مش من السيملينك — لأن node بيفك السيملينك فـ__dirname حقيقي.
const assert = require('node:assert');
const path = require('node:path');
const fs = require('node:fs');
const src = fs.readFileSync(path.join(__dirname, '..', 'health.js'), 'utf8');
const m = src.match(/SHA_FILE\s*=\s*require\('node:path'\)\.resolve\(__dirname,\s*'([^']+)'\)/);
assert.ok(m, 'SHA_FILE resolve line found');
const rel = m[1];
const realDir = '/home/x/domains/dashboard.diziel.app/hbuilds/versions/20261231T000000Z-abc1234/nodejs';
const resolved = path.resolve(realDir, rel);
assert.strictEqual(resolved, '/home/x/domains/dashboard.diziel.app/hbuilds/.deployed_sha',
  'من مسار النسخة الحقيقي لازم يوصل hbuilds/.deployed_sha — مش hbuilds/versions/');
console.log('OK livesha real-path resolution: ' + rel + ' -> ' + resolved);
