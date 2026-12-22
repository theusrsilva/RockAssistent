import { useEffect, useSyncExternalStore } from 'react'
import { setPreference, usePreference } from './lib/preferences'

export type ThemeChoice = 'system' | 'light' | 'dark'

export function resolveTheme(choice: ThemeChoice, systemPrefersDark: boolean): 'light' | 'dark' {
  if (choice === 'system') return systemPrefersDark ? 'dark' : 'light'
  return choice
}

/** A escolha é uma preferência da conta (lib/preferences.ts), a mesma no menu e em Configurações → Preferências. */
const setChoice = (choice: ThemeChoice) => void setPreference('theme', choice)

const media = () => window.matchMedia('(prefers-color-scheme: dark)')

function subscribeSystem(listener: () => void) {
  const m = media()
  m.addEventListener('change', listener)
  return () => m.removeEventListener('change', listener)
}

/** Tema escolhido, o tema em uso (claro/escuro) e a função para trocar. Aplica a classe `dark` no <html>. */
export function useTheme() {
  const choice = usePreference('theme') ?? 'system'
  const systemDark = useSyncExternalStore(subscribeSystem, () => media().matches, () => false)
  const theme = resolveTheme(choice, systemDark)

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.documentElement.style.colorScheme = theme
  }, [theme])

  return [choice, setChoice, theme] as const
}
