'use strict';
// test/docacl-isolation.test.js — عزل المستندات والرخص (٢٢ ديسمبر ٢٠٢٦): رخصة عربية أو سواق
// ما توصلش لغير صاحبها أو المسؤول عنها. الطرف التاني = مرفوض.
// التشغيل: node test/docacl-isolation.test.js
const H = require('./_evharness').boot('docacliso');
const DA = require('../docacl');

const U = (role, extra) => Object.assign({ id: 900 + Math.floor(Math.random() * 99), username: 'u-' + role + '-' + Math.random().toString(36).slice(2, 6), role, party: null }, extra || {});

(async () => {
  H.ins('parties', { code: 'SU-1', name: 'مالك العربية', type: 'مالك فرد', phone: '01000000201' });
  H.ins('parties', { code: 'SU-2', name: 'مالك تاني', type: 'مالك فرد', phone: '01000000202' });
  H.ins('parties', { code: 'CL-1', name: 'عميل', type: 'عميل مباشر', phone: '01000000203' });
  H.ins('trucks', { code: 'TR-1', head_plate: 'أ ب ج 111', type: 'قلاب', owner1: 'SU-1' });
  H.ins('trucks', { code: 'TR-2', head_plate: 'د ه و 222', type: 'قلاب', owner1: 'SU-2' });
  H.ins('drivers', { code: 'DR-1', name: 'سواق العربية', phone: '01000000204', status: 'نشط', approval: 'معتمد', supplier: 'SU-1' });
  H.ins('drivers', { code: 'DR-2', name: 'سواق تاني', phone: '01000000205', status: 'نشط', approval: 'معتمد', supplier: 'SU-2' });

  const licTR1 = { entity: 'trucks', ref_code: 'TR-1', kind: 'رخصة عربية', filename: 'lic.pdf' };
  const licDR1 = { entity: 'drivers', ref_code: 'DR-1', kind: 'رخصة قيادة', filename: 'dl.pdf' };

  // ١) المالك صاحب الرخصة → مسموح
  H.ok('المالك بيشوف رخصة عربيته', DA.canViewDoc(licTR1, U('portal', { party: 'SU-1' })).ok === true);
  // ٢) مالك تاني على نفس النوع → مرفوض
  H.ok('مالك تاني ما بيشوفش رخصة عربية مش بتاعته', DA.canViewDoc(licTR1, U('portal', { party: 'SU-2' })).ok === false);
  // ٣) عميل مش على نقلة → مرفوض
  H.ok('عميل مش على نقلة ما بيشوفش الرخصة', DA.canViewDoc(licTR1, U('portal', { party: 'CL-1' })).ok === false);
  // ٤) سواق تاني → مرفوض
  H.ok('سواق عربية تانية ما بيشوفش الرخصة', DA.canViewDoc(licTR1, U('driver', { party: 'DR-2' })).ok === false);
  // ٥) رخصة السواق: صاحبها مسموح، سواق تاني مرفوض
  H.ok('السواق بيشوف رخصة قيادته', DA.canViewDoc(licDR1, U('driver', { party: 'DR-1' })).ok === true);
  H.ok('سواق تاني ما بيشوفش رخصة قيادة غيره', DA.canViewDoc(licDR1, U('driver', { party: 'DR-2' })).ok === false);
  // ٦) الموظف المسؤول → مسموح
  H.ok('الأوبريشن بيشوف الرخصة', DA.canViewDoc(licTR1, U('operations')).ok === true);
  // ٧) بدون حساب → مرفوض
  H.ok('بدون حساب → مرفوض', DA.canViewDoc(licTR1, null).ok === false);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
