import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import ar from './locales/ar.json';
import en from './locales/en.json';

const STORAGE_KEY = 'vendora_lang';

const saved = localStorage.getItem(STORAGE_KEY);
const defaultLang = (saved === 'en' || saved === 'ar') ? saved : 'ar';

i18n
    .use(initReactI18next)
    .init({
        resources: {
            ar: { translation: ar },
            en: { translation: en },
        },
        lng: defaultLang,
        fallbackLng: 'ar',
        supportedLngs: ['ar', 'en'],
        interpolation: {
            escapeValue: false,
        },
    });

// Persist language choice and sync document direction / lang attribute
function applyLang(lang: string) {
    const normalized = lang === 'en' ? 'en' : 'ar';
    const dir = normalized === 'ar' ? 'rtl' : 'ltr';

    localStorage.setItem(STORAGE_KEY, normalized);
    document.documentElement.lang = normalized;
    document.documentElement.dir = dir;
    document.body.setAttribute('dir', dir);
}

applyLang(defaultLang);

i18n.on('languageChanged', (lang) => applyLang(lang));

export default i18n;
