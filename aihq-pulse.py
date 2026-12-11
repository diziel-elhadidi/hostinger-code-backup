import io, sys, shutil, time, subprocess
p = sys.argv[1]
s = io.open(p, encoding='utf-8').read()

o2 = """      current_task: r && !d.stale ? (r.current_task || '') : (r ? '' : 'مفيش heartbeat'),
      last_heartbeat: r ? r.last_heartbeat : null,"""
n2 = """      current_task: r && !d.stale ? (r.current_task || '') : (r ? '' : 'مفيش heartbeat'),
      has_pulse: !!(r && !d.stale),
      pulse_label: (r && !d.stale) ? 'نبض حديث' : 'لا يوجد نبض',
      last_heartbeat: r ? r.last_heartbeat : null,"""
o3 = """  for (const r of rows) {
    if (seen.has(r.agent_key)) continue;
    const d = deriveState(r, nowMs);
    agents.push({"""
n3 = """  let hidden_stale = 0;
  for (const r of rows) {
    if (seen.has(r.agent_key)) continue;
    const d = deriveState(r, nowMs);
    // صفوف مش في اللّايوت ومفيهاش نبض حديث = بيانات قديمة، مش وكلاء على الشاشة
    if (d.stale) { hidden_stale++; continue; }
    agents.push({"""
o4 = """      current_task: d.stale ? '' : (r.current_task || ''), last_heartbeat: r.last_heartbeat,"""
n4 = """      current_task: r.current_task || '', has_pulse: true, pulse_label: 'نبض حديث', last_heartbeat: r.last_heartbeat,"""
o5 = """    live_agents: live.length,"""
n5 = """    live_agents: live.length,
    hidden_stale,"""

for i, (old, new) in enumerate([(o2, n2), (o3, n3), (o4, n4), (o5, n5)], 1):
    n = s.count(old)
    if n != 1:
        sys.exit('STOP edit %d: %d occurrences (expected 1) - nothing written' % (i, n))
    s = s.replace(old, new, 1)
bak = p + '.bak-pulse-' + time.strftime('%Y%m%d-%H%M')
shutil.copy2(p, bak)
io.open(p, 'w', encoding='utf-8').write(s)
print('backup:', bak)
r = subprocess.run(['node', '--check', p], capture_output=True, text=True)
print('node --check:', 'OK' if r.returncode == 0 else 'FAILED ' + r.stderr)
if r.returncode != 0:
    shutil.copy2(bak, p); sys.exit('reverted')
