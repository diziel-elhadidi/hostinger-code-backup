'use strict';
// test/permissions-single-source.test.js
// PERM-SINGLE-SOURCE (١ يناير ٢٠٢٧) — الجدول الواحد والدالة الواحدة.
//
// بيثبت أربع حاجات، كلها من غير أي تعديل على الكود اللي بيتراجع:
//   ١) السلوك ما اتغيّرش: ٢٥٠٠+ قرار صلاحية (حساب × صلاحية) مطابق بالحرف للقطة اتاخدت
//      من الكود **قبل** التوحيد (test/fixtures/permissions-baseline.json).
//   ٢) كل الأغلفة القديمة (perms · caps · itperms · finpermit · partyroles · teamroles · moneyroles)
//      بترجع نفس قرار الدالة الواحدة — يعني مفيش سياسة تانية ماشية بالعرض.
//   ٣) الجدول سليم: مفاتيح مكرّرة مفيش، وكل صف له عربي وإنجليزي ومصدر.
//   ٤) صفر شرط صلاحية جديد مكتوب بالإيد بره permissions.js (عدّاد بيسقّف نفسه).
//
//   node test/permissions-single-source.test.js
const fs = require('node:fs');
const path = require('node:path');

const PROBE = require('./_permprobe');

let pass = 0, fail = 0;
const ok = (cond, name, extra) => {
  if (cond) { pass++; console.log('✓ ' + name); }
  else { fail++; console.log('✗ ' + name + (extra === undefined ? '' : ' — ' + JSON.stringify(extra))); }
};

const B = PROBE.setup('permss');
const D = B.D;
const P = require('../permissions');
const M = require('../meta');

// ---- ١) مطابقة اللقطة ----
{
  const base = JSON.parse(fs.readFileSync(PROBE.SNAPSHOT, 'utf8'));
  const got = PROBE.probe();
  const diffs = [];
  const walk = (a, b, p) => {
    if (a && b && typeof a === 'object' && typeof b === 'object') { for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) walk(a[k], b[k], p ? p + '.' + k : k); return; }
    if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push({ at: p, before: a, after: b });
  };
  walk(base, got, '');
  const widened = diffs.filter((d) => (d.before === 0 || d.before === 'ERR:FIN_NO_APPROVAL' || d.before === 'ERR:FIN_ROLE') && (d.after === 1 || d.after === 'OK'));
  ok(diffs.length === 0, 'PERM-SNAPSHOT: كل قرارات الصلاحيات زي ما كانت قبل التوحيد (' + Object.keys(base.screens || {}).length + ' فحص)', diffs.slice(0, 6));
  ok(widened.length === 0, 'PERM-SNAPSHOT: مفيش صلاحية اتوسّعت لحد', widened.slice(0, 6));
}

// ---- ٢) الأغلفة القديمة = الدالة الواحدة ----
{
  const PERMS = require('../perms'), CAPS = require('../caps'), IT = require('../itperms');
  const FP = require('../finpermit'), PR = require('../partyroles'), MR = require('../moneyroles');
  const TR = require('../teamroles').create({ db: D.db, audit: () => { }, now: () => new Date('2026-01-01T00:00:00Z') });
  const names = B.ROLES.map(([n]) => n);
  const u = (n) => B.u(n);

  let bad = [];
  for (const n of names) for (const e of ['offers', 'ledger', 'parties', 'tasks']) for (const a of ['view', 'edit', 'approve']) {
    const a1 = !!PERMS.can(u(n), e, a), a2 = !!P.can(u(n), 'screen:' + e + ':' + a, { path: 'perms' });
    if (a1 !== a2) bad.push({ who: n, what: e + ':' + a, legacy: a1, single: a2 });
  }
  ok(bad.length === 0, 'perms.can = الدالة الواحدة (مسار perms)', bad.slice(0, 5));

  bad = [];
  for (const n of names) for (const cap of ['screen:leads:view', 'it:backup', 'fin:paylink', 'terms_edit']) {
    const a1 = !!CAPS.can(u(n), cap), a2 = !!P.can(u(n), cap, { path: 'cap' });
    if (a1 !== a2) bad.push({ who: n, cap, legacy: a1, single: a2 });
  }
  ok(bad.length === 0, 'caps.can = الدالة الواحدة (مسار cap)', bad.slice(0, 5));

  bad = [];
  for (const n of names) for (const s of Object.keys(IT.SECTIONS)) {
    const a1 = !!IT.has(u(n), s), a2 = !!P.can(u(n), 'it:' + s);
    if (a1 !== a2) bad.push({ who: n, s, legacy: a1, single: a2 });
  }
  ok(bad.length === 0, 'itperms.has = الدالة الواحدة', bad.slice(0, 5));

  bad = [];
  for (const n of names) for (const c of ['paylink', 'installments', 'custody', 'all']) {
    let a1; try { FP.check(u(n), c); a1 = 'OK'; } catch (e) { a1 = e.code; }
    const d = P.explain(u(n), 'fin:' + c); const a2 = d.ok ? 'OK' : d.code;
    if (a1 !== a2) bad.push({ who: n, c, legacy: a1, single: a2 });
  }
  ok(bad.length === 0, 'finpermit.check = الدالة الواحدة (نفس أكواد الرفض)', bad.slice(0, 5));

  bad = [];
  for (const r of ['client', 'owner', 'supplier', 'agent', 'broker', 'driver']) for (const k of ['fleet', 'accounts', 'trusted', 'owner', 'request']) {
    const a1 = !!PR.roleHas(r, k), a2 = !!P.can({ role: r }, 'party:' + k, { path: 'matrix', role: r });
    if (a1 !== a2) bad.push({ r, k, legacy: a1, single: a2 });
  }
  ok(bad.length === 0, 'partyroles.roleHas = الدالة الواحدة (مصفوفة)', bad.slice(0, 5));

  bad = [];
  for (const r of ['client', 'owner', 'supplier', 'agent', 'broker', 'driver']) for (const raw of [{}, { member: true }, { fleet: true, accounts: true }, { owner: false }]) {
    const a = JSON.stringify(PR.permsFor(r, raw)), b = JSON.stringify(P.partyPerms(r, raw));
    if (a !== b) bad.push({ r, raw, legacy: a, single: b });
  }
  ok(bad.length === 0, 'partyroles.permsFor = الدالة الواحدة (تركيب صلاحيات الحساب)', bad.slice(0, 3));

  bad = [];
  for (const r of TR.ROLES) for (const s of ['tasks', 'ledger', 'audit', 'followups']) {
    const a1 = !!TR.can(r, s), a2 = !!P.can({ role: r }, 'team:' + r + ':' + s, { path: 'team' });
    if (a1 !== a2) bad.push({ r, s, legacy: a1, single: a2 });
  }
  ok(bad.length === 0, 'teamroles.can = الدالة الواحدة', bad.slice(0, 5));

  ok(JSON.stringify(MR.APPROVE) === JSON.stringify(P.MONEY_LISTS.APPROVE) && JSON.stringify(MR.FINANCE) === JSON.stringify(P.MONEY_LISTS.FINANCE) && JSON.stringify(MR.MONEY_ENTITIES) === JSON.stringify(P.MONEY_ENTITIES),
    'moneyroles بتصدّر نفس القوايم من الجدول (نفس المحتوى ونفس الترتيب)');
}

// ---- ٣) سلامة الجدول ----
{
  const rows = P.all();
  const keys = rows.map((r) => r.key);
  const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  ok(dup.length === 0, 'الجدول: مفيش مفتاح مكرّر (' + rows.length + ' صف)', dup.slice(0, 5));
  ok(rows.every((r) => r.label_ar && r.label_en), 'الجدول: كل صف له اسم عربي وإنجليزي', rows.filter((r) => !r.label_ar || !r.label_en).map((r) => r.key).slice(0, 5));
  ok(rows.every((r) => !!r.src), 'الجدول: كل صف مكتوب جانبه دليله في الكود (src)', rows.filter((r) => !r.src).map((r) => r.key).slice(0, 5));
  ok(rows.every((r) => P.KINDS.includes(r.kind)), 'الجدول: كل صف نوعه من الأنواع المعروفة', rows.filter((r) => !P.KINDS.includes(r.kind)).map((r) => r.key).slice(0, 5));
  const badEnt = rows.filter((r) => r.kind === 'screen' && !M.entities[r.entity]).map((r) => r.key);
  ok(badEnt.length === 0, 'الجدول: كل شاشة ليها كيان حقيقي في meta', badEnt.slice(0, 5));
  // كل كيان في النظام له صف عرض — مفيش شاشة من غير صلاحية موثّقة
  const missing = Object.keys(M.entities).filter((e) => !P.get('screen:' + e + ':view'));
  ok(missing.length === 0, 'الجدول: كل كيانات النظام ليها صف صلاحية (' + Object.keys(M.entities).length + ')', missing);
  // مفتاح مش معروف = مرفوض (مش مفتوح)
  ok(P.can({ username: 'x', role: 'sales' }, 'nope:whatever') === false, 'مفتاح غير معروف = مرفوض (fail-closed)');
}

// ---- ٤) عدّاد الشروط المكتوبة بالإيد (راتشيت: ما يزيدش) ----
{
  const BASE_FILE = path.join(__dirname, 'fixtures', 'permissions-gate-baseline.json');
  const base = JSON.parse(fs.readFileSync(BASE_FILE, 'utf8'));
  const root = path.join(__dirname, '..');
  const SKIP = new Set(['permissions.js', 'roles.js', 'perms.js', 'caps.js', 'itperms.js', 'finpermit.js', 'partyroles.js', 'permdocs.js', '_permprobe.js', 'moneyroles.js', 'teamroles.js', 'vendorroles.js', 'compcaps.js']);
  const RE = /(\.role\s*(===|!==)\s*'|includes\(\s*u\.role\s*\)|includes\(\s*RL\.gateRole|\.includes\(String\(u\.role\))/;
  const hits = [];
  const walk = (dir) => {
    for (const f of fs.readdirSync(dir)) {
      if (['node_modules', 'test', 'public', '.git', 'tmp', 'vendor', 'pylibs', 'app-private', 'private', 'deploys'].includes(f)) continue;
      const full = path.join(dir, f);
      const st = fs.statSync(full);
      if (st.isDirectory()) { walk(full); continue; }
      if (!/\.(js|cjs)$/.test(f)) continue;
      const rel = path.relative(root, full);
      if (SKIP.has(path.basename(rel)) || SKIP.has(rel)) continue;
      let src = ''; try { src = fs.readFileSync(full, 'utf8'); } catch (e) { continue; }
      let n = 0;
      for (const line of src.split('\n')) if (RE.test(line)) n++;
      if (n) hits.push({ file: rel, n });
    }
  };
  walk(root);
  const total = hits.reduce((a, x) => a + x.n, 0);
  hits.sort((a, b) => b.n - a.n);
  ok(total <= base.count, 'بوابات مكتوبة بالإيد بره الجدول: ' + total + ' ≤ السقف ' + base.count + ' (ما بتزيدش)', { top: hits.slice(0, 6) });
  if (total < base.count) console.log('  ملاحظة: العدد نزل لـ' + total + ' — حدّث السقف في ' + path.relative(root, BASE_FILE) + ' بيد main.');
  if (total > base.count) console.log('  الملفات اللي زادت: ' + JSON.stringify(hits.slice(0, 8)));
}

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
