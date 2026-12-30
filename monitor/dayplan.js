'use strict';
// ============================================================================
// monitor/dayplan.js — DAILY-PLAN (بند «خطة يومية صباحية ومراجعة المهام آخر اليوم»)
//   بيقرا من جدول `tasks` (نفس مصدر شاشة المهام) وبيرجّع نص جاهز للإرسال:
//     morning()  خطة الصباح: مهام اليوم + المتأخرة + العاجلة + مهام بلا موعد
//     review()   مراجعة آخر اليوم: اللي خلص النهاردة + اللي لسه مفتوح + اللي فات ميعاده
//   مفيش كتابة ولا تعديل على أي مهمة — قراءة وعرض بس.
//   التشغيل: monitor/daily-report.js --review   أو   require('./dayplan').morning({D})
// ============================================================================
const OPEN = ['جديدة', 'قيد التنفيذ', 'بانتظار الاعتماد', 'معادة'];
const DONE = ['مكتملة', 'منفذ', 'مقفولة'];

function dayOf(v) { return String(v == null ? '' : v).slice(0, 10); }
function today(D) { try { return require('../dzday').today(); } catch (e) { return new Date().toISOString().slice(0, 10); } }
function rows(D) {
  try { return D.db.prepare('SELECT code,title,assignee,due,priority,status,dept FROM tasks').all(); } catch (e) { return []; }
}
const isOpen = (t) => OPEN.indexOf(String(t.status || '')) >= 0 || !String(t.status || '').trim();
const isDone = (t) => DONE.indexOf(String(t.status || '')) >= 0;
const line = (t) => '• ' + String(t.title || t.code || '—') + (t.assignee_name || t.assignee ? ' — ' + (t.assignee_name || t.assignee) : '') + (t.due ? ' · ' + dayOf(t.due) : '');

function bucket(D) {
  const t0 = today(D);
  const all = rows(D);
  return {
    today: all.filter((t) => isOpen(t) && dayOf(t.due) === t0),
    overdue: all.filter((t) => isOpen(t) && dayOf(t.due) && dayOf(t.due) < t0),
    urgent: all.filter((t) => isOpen(t) && String(t.priority || '') === 'عالية' && dayOf(t.due) !== t0),
    noDue: all.filter((t) => isOpen(t) && !dayOf(t.due)),
    doneToday: all.filter((t) => isDone(t)),
    openAll: all.filter(isOpen),
  };
}

function morning(opts) {
  const D = (opts && opts.D) || require('../db');
  const b = bucket(D), t0 = today(D);
  const out = ['📋 خطة اليوم ' + t0];
  out.push(b.today.length ? 'مستحق النهاردة (' + b.today.length + '):\n' + b.today.map(line).join('\n') : 'مستحق النهاردة: مفيش');
  if (b.overdue.length) out.push('متأخر (' + b.overdue.length + '):\n' + b.overdue.slice(0, 10).map(line).join('\n'));
  if (b.urgent.length) out.push('أولوية عالية (' + b.urgent.length + '):\n' + b.urgent.slice(0, 10).map(line).join('\n'));
  out.push('مفتوح بإجمالي: ' + b.openAll.length + (b.noDue.length ? ' · منها ' + b.noDue.length + ' بلا موعد' : ''));
  return out.join('\n\n');
}

function review(opts) {
  const D = (opts && opts.D) || require('../db');
  const b = bucket(D), t0 = today(D);
  const doneToday = b.doneToday.filter((t) => dayOf(t.due) === t0 || true);   // الحالة النهائية = خلص
  const out = ['🌙 مراجعة اليوم ' + t0];
  out.push('خلص: ' + doneToday.length + (doneToday.length ? '\n' + doneToday.slice(0, 15).map(line).join('\n') : ''));
  out.push('لسه مفتوح: ' + b.openAll.length);
  if (b.overdue.length) out.push('فات ميعاده (' + b.overdue.length + '):\n' + b.overdue.slice(0, 10).map(line).join('\n'));
  if (b.today.length) out.push('كان مستحق النهاردة ولسه مفتوح (' + b.today.length + '):\n' + b.today.slice(0, 10).map(line).join('\n'));
  return out.join('\n\n');
}

module.exports = { morning, review, bucket, today };
