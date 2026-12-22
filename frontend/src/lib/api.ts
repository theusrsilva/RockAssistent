// Cliente da API. O cookie de sessão (HttpOnly) vai automaticamente; em dev o proxy do Vite injeta o token.
// Pela rede (modo servidor), toda alteração leva também o token anti-CSRF recebido no login.

let csrfToken: string | null = null

export const unauthorizedEvent = 'traderock:unauthorized'

export function setCsrfToken(token: string | null) {
  csrfToken = token
}

/** Cabeçalhos extras para requisições que alteram algo (POST/PUT/DELETE). */
export function csrfHeaders(): Record<string, string> {
  return csrfToken ? { 'X-TradeRock-CSRF': csrfToken } : {}
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string | null,
    public errors: string[],
    public detail: string | null = null,
    /** Motivo extra de alguns erros ({ error, reason }), como o save_wrong_game da tela Boxes. */
    public reason: string | null = null,
  ) {
    super(`HTTP ${status}${code ? ` (${code})` : ''}`)
  }
}

async function request<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const init: RequestInit = {
    method,
    credentials: 'same-origin',
    headers: { Accept: 'application/json', ...(method === 'GET' ? {} : csrfHeaders()) },
    signal,
  }
  if (body instanceof FormData) {
    init.body = body
  } else if (body !== undefined) {
    init.body = JSON.stringify(body)
    init.headers = { ...init.headers, 'Content-Type': 'application/json' }
  }

  const response = await fetch(path, init)
  if (!response.ok) {
    let code: string | null = null
    let errors: string[] = []
    let detail: string | null = null
    let reason: string | null = null
    try {
      const data = (await response.json()) as { error?: string; errors?: string[]; message?: string; reason?: string | null }
      code = data.error ?? null
      errors = data.errors ?? []
      detail = data.message ?? null
      reason = data.reason ?? null
    } catch {
      // corpo vazio ou não-JSON
    }
    // Pela rede, o login expirou ou caiu (senha trocada, modo servidor desligado): volta à tela de entrada.
    if (response.status === 401 && code === 'login_required') window.dispatchEvent(new Event(unauthorizedEvent))
    // Versão online: a sessão do Amigues acabou ou a permissão saiu. Recarregar mostra a página de entrada.
    if (response.status === 401 && code === 'online_login_required') window.location.reload()
    throw new ApiError(response.status, code, errors, detail, reason)
  }
  if (response.status === 204) return undefined as T
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown, signal?: AbortSignal) => request<T>('POST', path, body, signal),
  put: <T>(path: string, body: unknown) => request<T>('PUT', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
}

/**
 * Sprite embutido. <form> é o id do pokemon no PokeAPI (Mega, regionais...); o id da própria espécie é a forma padrão.
 * O backend cai no sprite da espécie quando falta o arquivo da forma ou o shiny.
 */
/** Sprite de treinador embutido (D43): o id de assets/data/trainer-sprites.json, como "nt/gs-falkner" ou "sd/youngster-gen2". */
export const trainerSpriteUrl = (id: string) => `/api/sprites/trainers/${id}`

export function spriteUrl(species: number, opts: { shiny?: boolean; form?: number | null; formIndex?: number | null } = {}) {
  const q = new URLSearchParams()
  if (opts.shiny) q.set('shiny', '1')
  if (opts.form && opts.form !== species) q.set('form', String(opts.form))
  // A forma pela posição dos nossos dados (encontros, chefes): o servidor acha o id dela.
  else if (opts.formIndex && opts.formIndex > 0) q.set('formIndex', String(opts.formIndex))
  const query = q.toString()
  return `/api/sprites/${species}${query ? `?${query}` : ''}`
}
