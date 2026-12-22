import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import ptBR from './locales/pt-BR.json'
import en from './locales/en.json'
import { getPreference, setPreference, subscribePreferences } from './lib/preferences'

export const languages = [
  { code: 'pt-BR', label: 'Português (Brasil)' },
  { code: 'en', label: 'English' },
] as const

export type Language = (typeof languages)[number]['code']

void i18n.use(initReactI18next).init({
  resources: { 'pt-BR': { translation: ptBR }, en: { translation: en } },
  lng: getPreference('language') ?? 'pt-BR',
  fallbackLng: 'pt-BR',
  interpolation: { escapeValue: false },
})

i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng
})

// O idioma é uma preferência da conta: chega do servidor ao entrar e muda por aqui.
subscribePreferences(() => {
  const language = getPreference('language') ?? 'pt-BR'
  if (language !== i18n.language) void i18n.changeLanguage(language)
})

export const chooseLanguage = (language: Language) => void setPreference('language', language)

export default i18n
