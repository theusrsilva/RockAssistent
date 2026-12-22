import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { api, setCsrfToken, unauthorizedEvent } from './api'
import { disableMiniWindow } from './miniWindow'
import type { Me } from './types'
import { resetPins } from './pins'
import { loadPreferences, resetPreferences } from './preferences'

interface AuthState {
  me: Me | null
  reload: () => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthState>({ me: null, reload: async () => undefined, logout: async () => undefined })

/**
 * Quem está usando: a janela local (dono do PC) ou uma conta que entrou pela rede (modo servidor).
 * Pela rede, sem login, a tela de entrada aparece no lugar do app.
 */
export function AuthProvider({ children, fallback }: { children: ReactNode; fallback: (reload: () => Promise<void>) => ReactNode }) {
  const [me, setMe] = useState<Me | null>(null)
  const [loaded, setLoaded] = useState(false)

  const reload = useCallback(async () => {
    try {
      const result = await api.get<Me>('/api/auth/me')
      setCsrfToken(result.csrf)
      if (result.online) disableMiniWindow()
      // Antes de mostrar o app: as telas já abrem com o último jogo, o tema e o idioma da conta.
      if (result.authenticated) await loadPreferences(result.id ?? 'local')
      setMe(result)
    } catch {
      setMe(null)
    } finally {
      setLoaded(true)
    }
  }, [])

  const logout = useCallback(async () => {
    if (me?.online) {
      window.location.assign(me.online.logoutUrl)
      return
    }
    try {
      await api.post('/api/auth/logout')
    } finally {
      setCsrfToken(null)
      resetPins()
      resetPreferences()
      await reload()
    }
  }, [reload, me])

  useEffect(() => {
    void reload()
    const onUnauthorized = () => void reload()
    window.addEventListener(unauthorizedEvent, onUnauthorized)
    return () => window.removeEventListener(unauthorizedEvent, onUnauthorized)
  }, [reload])

  if (!loaded) return null
  if (me && !me.authenticated) return <>{fallback(reload)}</>
  return <AuthContext.Provider value={{ me, reload, logout }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}

/** Versão online (D47): Boxes, trocas, Mystery Gift, conexão e atualização não existem aqui. */
export function useOnline() {
  return !!useAuth().me?.online
}

/** Pela rede (não é a janela local do PC). */
export function useIsRemote() {
  return useAuth().me?.local === false
}

/**
 * Pode mexer no PC: a janela local ou, pelo celular, um administrador (conexão, atividades, Boxes, logs, atualização...).
 * O que não pode passar pela rede (prod.keys) ou pede a senha do PC continua só na janela: veja `useIsRemote`.
 */
export function usePcAccess() {
  return canUsePc(useAuth().me)
}

export function canUsePc(me: Me | null) {
  return me?.local !== false || me?.role === 'admin'
}
