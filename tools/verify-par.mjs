#!/usr/bin/env node
// verify-par.mjs — ٤ عمّال على worktrees موجودة. الأب=<fix>^ + التيست من <fix> · الإصلاح=<fix>.
// ممنوع git clean من غير استثناء tools/ وtest/ (ده اللي مسح سكربتاتي مرة).
import fs from 'node:fs';
import { exec } from 'node:child_process';
import { promisify } from 'node:util';
const ex = promisify(exec);
const [tsv, outFile] = process.argv.slice(2);
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : d; };
const BUDGET = arg('--budget', 95) * 1000;
const WTS = ['/workspace/wt', '/workspace/wt3', '/workspace/wtp', '/workspace/repo'];
const T0 = Date.now();
const rows = fs.readFileSync(tsv, 'utf8').split('\n').filter((l) => l.trim());
rows.shift();
const items = rows.map((l) => { const c = l.split('\t'); return { row: c[0], code: c[1], test: (c[2] || '').trim(), fix: (c[3] || '').trim() }; });
const done = new Set();
if (fs.existsSync(outFile)) { for (const l of fs.readFileSync(outFile, 'utf8').split('\n').filter(Boolean).slice(1)) { const c = l.split('\t'); if (c[1]) done.add(c[1]); } }
else fs.writeFileSync(outFile, 'row\tcode\ttest\tfix\tverdict\tparent_ok\tparent_fail\tfix_ok\tfix_fail\tworker\n');
const todo = items.filter((i) => !done.has(i.code));
const sh = (cmd, cwd) => ex(cmd, { cwd, maxBuffer: 1 << 28, timeout: 120000 });
const CLEAN = 'git reset --hard -q HEAD && git clean -fdq -e node_modules -e tools -e test';
function counts(o) {
  const m = o.match(/(\d+) passed, (\d+) failed/); if (m) return { ok: +m[1], fail: +m[2] };
  const m2 = o.match(/OK (\d+)\/(\d+)/); if (m2) return { ok: +m2[1], fail: +m2[2] - +m2[1] };
  let ok = 0, fail = 0;
  for (const line of o.split('\n')) { if (/^\s*(✓|OK\s|ok\s)/.test(line) && !/FAIL/.test(line)) ok++; else if (/^\s*(✗|FAIL|✘)/.test(line)) fail++; }
  return { ok, fail };
}
async function runTest(cwd, test) {
  try { const r = await ex(`node ${test}`, { cwd, maxBuffer: 1 << 26, timeout: 120000, env: Object.assign({}, process.env, { GITHUB_WORKSPACE: cwd, RUNNER_TEMP: '/tmp' }) }); const c = counts(r.stdout); return Object.assign(c, { crash: 0 }); }
  catch (e) { const o = String(e.stdout || '') + String(e.stderr || ''); const c = counts(o); return Object.assign(c, { crash: (!c.ok && !c.fail) ? 1 : 0 }); }
}
let idx = 0;
async function worker(wt, wid) {
  if (!fs.existsSync(wt)) return;
  while (idx < todo.length && Date.now() - T0 < BUDGET) {
    const it = todo[idx++];
    let P = { ok: 0, fail: 0, crash: 1 }, F = { ok: 0, fail: 0, crash: 1 }, verdict;
    try {
      if (!it.test) verdict = 'OPEN_NO_TEST';
      else if (!it.fix) verdict = 'NO_FIX';
      else {
        await sh(`git checkout -q ${it.fix} -- .`, wt); F = await runTest(wt, it.test);
        await sh(`git checkout -q ${it.fix}^ -- .`, wt);
        let added = [];
        try { added = (await sh(`git diff --diff-filter=A --name-only ${it.fix}^ ${it.fix}`, wt)).stdout.split('\n').filter(Boolean); } catch (e) { }
        for (const f of added.concat([it.test])) {
          if (!/^(test|fixtures)\//.test(f)) continue;
          try { const t = `${wt}/${f}`; fs.mkdirSync(t.slice(0, t.lastIndexOf('/')), { recursive: true }); const c = await sh(`git show ${it.fix}:${f}`, wt); fs.writeFileSync(t, c.stdout); } catch (e) { }
        }
        P = await runTest(wt, it.test);
        if (F.crash && !F.ok && !F.fail) verdict = 'NEEDS_PROOF';
        else if (F.fail > 0) verdict = 'NEEDS_FIX';
        else if (P.fail > 0 && F.fail === 0 && F.ok > 0) verdict = 'PROVEN';
        else verdict = 'NEEDS_PROOF';
      }
    } catch (e) { verdict = 'ERROR'; }
    finally { try { await sh(CLEAN, wt); } catch (e) { } }
    fs.appendFileSync(outFile, [it.row, it.code, it.test, it.fix, verdict, P.ok, P.fail, F.ok, F.fail, wid].join('\t') + '\n');
    console.log(`${it.code} → ${verdict} (${P.ok}/${P.fail} ↔ ${F.ok}/${F.fail}) [${wid}]`);
  }
}
await Promise.all(WTS.map((wt, i) => worker(wt, i)));
const all = fs.readFileSync(outFile, 'utf8').split('\n').filter(Boolean).length - 1;
console.log(`PROGRESS done=${all} left=${todo.length - Math.min(idx, todo.length)} elapsed=${Math.round((Date.now() - T0) / 1000)}s`);
