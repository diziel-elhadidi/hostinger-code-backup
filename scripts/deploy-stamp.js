'use strict';
// 2026-12-19 (قرار main): كل رفعة تكتب ops-data/deployed.json — { commit, at, files, pid }
// الاستخدام: node scripts/deploy-stamp.js --data=/path/to/ops-data --repo=/path/to/worktree [--files=a,b]
const fs = require('node:fs'), path = require('node:path'), cp = require('node:child_process');
const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith('--' + n + '=')); return a ? a.slice(n.length + 3) : d; };
const data = arg('data'), repo = arg('repo', process.cwd());
if (!data) { console.error('لازم --data=<ops-data>'); process.exit(2); }
let commit = null; try { commit = cp.execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(); } catch (e) {}
let pid = null; try { const l = fs.readFileSync(path.join(data, 'startup.log'), 'utf8').trim().split('\n'); pid = JSON.parse(l[l.length - 1]).pid; } catch (e) {}
const files = String(arg('files', '')).split(',').map((s) => s.trim()).filter(Boolean);
const out = { commit, at: new Date().toISOString(), files, pid };
fs.writeFileSync(path.join(data, 'deployed.json'), JSON.stringify(out, null, 1));
console.log(JSON.stringify(out));
