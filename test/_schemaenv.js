'use strict';
// stub لـenvguard/adminwatch عشان اختبار الحارس يقدر يقلع سيرفر على مجلد بيانات مؤقت
try { const e = require('../envguard'); e.assertBoot = () => {}; e.copyCheck = () => {}; e.assertNotProdWrite = () => {}; } catch (_) {}
try { const a = require('../adminwatch'); a.precheck = () => {}; a.onLogin = () => {}; } catch (_) {}
