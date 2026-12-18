// Service worker للرسائل. لازم يبقى في جذر البناء، ولو مش متسجل مش بيمنع التطبيق من الفتح.
/* eslint-disable no-undef */
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');
try {
  firebase.initializeApp({
    apiKey: self.FIREBASE_API_KEY || '',
    authDomain: self.FIREBASE_AUTH_DOMAIN || '',
    projectId: self.FIREBASE_PROJECT_ID || '',
    messagingSenderId: self.FIREBASE_SENDER_ID || '',
    appId: self.FIREBASE_APP_ID || '',
  });
  firebase.messaging();
} catch (e) {
  // مفيش إعدادات: نسيبها من غير ما نكسر حاجة.
}
