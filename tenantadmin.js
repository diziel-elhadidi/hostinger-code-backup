'use strict';
// tenantadmin.js — قارئ الشركات للمالك (قراءة فقط، مفيش كتابة ومفيش قاعدة بيانات)
//
// ده مصدر البيانات لشاشة «الشركات» عند محمد: كل شركة، دومينها، ترخيصها، مسار
// بياناتها، وهل المجلد موجود على السيرفر. القراءة من ملفات الشركات + نظام الملفات،
// ومفيش أي استعلام على قاعدة أي شركة — يعني مايقدرش يقرا بيانات شركة بالغلط.
//
// القاعدة: أي شركة بياناتها في مجلد مش موجود = تحذير صريح، مش صف «سليم».

const fs = require('node:fs');
const T = require('./tenant');
const TP = require('./tenantpaths');

function dirState(p) {
  if (!p) return 'no-path';
  try { return fs.statSync(p).isDirectory() ? 'ok' : 'not-dir'; } catch (e) { return 'missing'; }
}

function row(id) {
  const t = T.load(id);
  if (!t) return null;
  const L = T.licenceState({ tenant: t });
  const paths = TP.rootsFor(id) || {};
  const dataDir = (t.paths && t.paths.data_dir) || null;
  const issues = [];
  if (!L.ok) issues.push('licence-' + L.reason);
  if (!(t.brand.domains || []).length) issues.push('no-domain');
  if (!dataDir) issues.push('no-data-dir');
  if (dataDir && dirState(dataDir) === 'missing') issues.push('data-dir-missing');
  return {
    id: t.id,
    name_ar: t.brand.name_ar,
    name_en: t.brand.name_en,
    domains: t.brand.domains || [],
    licence: L,
    data_dir: dataDir,
    data_dir_state: dirState(dataDir),
    env_roots: paths,
    issues,
  };
}

function list() {
  return T.listTenants().map(row).filter(Boolean);
}

// ملخص للوحة: كام شركة · كام ترخيصها ساري · كام فيها تحذير
function summary(rows) {
  const r = rows || list();
  return {
    total: r.length,
    active: r.filter((x) => x.licence && x.licence.ok).length,
    with_issues: r.filter((x) => x.issues.length).length,
    ids: r.map((x) => x.id),
  };
}

module.exports = { list, row, summary, dirState };
