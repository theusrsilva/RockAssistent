import { useCloudStatus } from '../lib/cloud'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { useConnectionSummary } from '../components/Layout'
import { Badge, Button, Callout, Icon, inputClass } from '../components/ui'
import { api, spriteUrl } from '../lib/api'
import { canUsePc, useAuth, useOnline } from '../lib/auth'
import { connectionKeys, requiredKeys, useConnection } from '../lib/connection'
import { useApiGet } from '../lib/dex'
import { guideIndex } from '../lib/guides'
import { guideOfTheDay } from '../lib/home'
import { useSpeciesOptions, type Hunt } from '../lib/hunts'
import { HuntCard } from '../components/HuntCard'
import { RunCard } from '../components/RunCard'
import { isFinished, type RunSummary } from './nuzlocke/nuzlocke'
import type { Pokemon, TradeHistoryItem, TradeSession, VaultOverview } from '../lib/types'
import { stateLook } from './settings/ConnectionChecklist'
import { UpdateNotice } from './UpdateCard'

export default function HomePage() {
  const { t } = useTranslation()
  const { me } = useAuth()
  const remote = me?.local === false
  const pc = canUsePc(me)
  const online = useOnline()

  const tiles = [
    { icon: 'menu_book', to: '/pokedex', title: t('nav.dex'), sub: t('home.dexSub') },
    ...(online
      ? [
          { icon: 'skull', to: '/nuzlocke', title: t('nav.nuzlocke'), sub: t('home.nuzlockeSub') },
          { icon: 'auto_awesome', to: '/hunt', title: t('nav.hunt'), sub: t('home.huntSub') },
        ]
      : [
          { icon: 'inventory_2', to: '/boxes', title: t('nav.boxes'), sub: t('ui.home.vaultSub') },
          { icon: 'swap_horiz', to: '/trocas', title: t('nav.trades'), sub: t('ui.home.tradeSub') },
        ]),
    { icon: 'school', to: '/guias', title: t('nav.guides'), sub: t('home.guidesSub') },
  ]

  return (
    <div className="flex flex-col gap-[22px]">
      <div>
        <h1 className="font-display text-[23px] leading-tight font-bold md:text-[28px]">
          {remote && me?.username ? t('ui.home.helloUser', { name: me.username }) : t('ui.home.hello')}
        </h1>
        <p className="mt-1 text-muted">{t(online ? 'home.introOnline' : 'ui.home.intro')}</p>
      </div>

      {!online && <PcStatus />}

      <InProgress />

      <div className="grid gap-[18px] [grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr))]">
        <DexSearch />
        <GuideOfTheDay />
        {pc && (
          <Link to="/mystery-gift" className="flex items-start gap-3.5 rounded-xl border border-line bg-surface p-5 hover:border-accent">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Icon name="redeem" className="text-[26px]" />
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <span className="font-bold">{t('nav.gifts')}</span>
              <span className="text-sm text-muted">{t('home.giftSub')}</span>
            </span>
          </Link>
        )}
      </div>

      <div className="grid gap-3.5 [grid-template-columns:repeat(auto-fit,minmax(220px,1fr))]">
        {tiles.map((tile) => (
          <Link
            key={tile.to}
            to={tile.to}
            className="flex flex-col items-start gap-2.5 rounded-xl border border-line bg-surface p-5 text-left hover:border-accent"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-accent-soft text-accent">
              <Icon name={tile.icon} className="text-[26px]" />
            </span>
            <span className="font-display text-lg font-bold">{tile.title}</span>
            <span className="text-sm text-muted">{tile.sub}</span>
          </Link>
        ))}
      </div>
    </div>
  )
}

/** Uma run mudou no PC e online: a pessoa escolhe em Configurações → Sincronização. */
function SyncNotice() {
  const { t } = useTranslation()
  const conflicts = useCloudStatus()?.conflicts.length ?? 0
  if (conflicts === 0) return null
  return (
    <Callout tone="amber" icon="sync_problem">
      {t('sync.conflictNotice', { count: conflicts })}{' '}
      <Link to="/configuracoes?aba=sincronizacao" className="font-semibold text-accent underline">
        {t('sync.conflictOpen')}
      </Link>
    </Callout>
  )
}

/** Atualização, troca em andamento, estado da conexão e última troca: só no app do PC. */
function PcStatus() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { me } = useAuth()
  // Conexão, atualização e Mystery Gift: janela do PC ou administradores pelo celular.
  const pc = canUsePc(me)
  const { items, readyCount } = useConnection()
  const status = useConnectionSummary()
  const [session, setSession] = useState<TradeSession | null>(null)
  const [last, setLast] = useState<TradeHistoryItem | null>(null)
  const [pokemon, setPokemon] = useState<Record<string, Pokemon>>({})
  const [vaultCount, setVaultCount] = useState<number | null>(null)

  useEffect(() => {
    api
      .get<TradeSession | undefined>('/api/trades/current')
      .then((s) => setSession(s ?? null))
      .catch(() => undefined)
    api
      .get<TradeHistoryItem[]>('/api/trades')
      .then((list) => {
        const done = [...list].sort((a, b) => b.startedAt.localeCompare(a.startedAt)).find((h) => h.entries.some((e) => e.receivedPokemonId))
        setLast(done ?? null)
      })
      .catch(() => undefined)
    api
      .get<VaultOverview>('/api/vault')
      .then((v) => setVaultCount(v.inboxCount + v.boxes.reduce((n, b) => n + b.count, 0)))
      .catch(() => undefined)
  }, [])

  const entry = last?.entries.find((e) => e.receivedPokemonId)

  // Um por um, como no Histórico: o Pokémon que foi embora na troca (ou para a lixeira) não está na lista do cofre.
  useEffect(() => {
    for (const id of [entry?.sentPokemonId, entry?.receivedPokemonId])
      if (id)
        api
          .get<Pokemon>(`/api/pokemon/${id}`)
          .then((p) => setPokemon((m) => ({ ...m, [id]: p })))
          .catch(() => undefined)
  }, [entry?.sentPokemonId, entry?.receivedPokemonId])
  const sent = entry ? pokemon[entry.sentPokemonId] : undefined
  const received = entry?.receivedPokemonId ? pokemon[entry.receivedPokemonId] : undefined
  const name = (p?: Pokemon) => (p ? (p.nickname || p.speciesName).toUpperCase() : '?')

  return (
    <>
      <SyncNotice />
      {pc && <UpdateNotice />}

      {session?.status === 'running' && (
        <Callout tone="sky" icon="sync">
          {t('home.running')}{' '}
          <Link to="/trocas/trocar" className="font-bold underline">
            {t('home.follow')}
          </Link>
        </Callout>
      )}

      <div className="grid gap-[18px] [grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr))]">
        <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface p-6">
          <div className="flex items-center gap-3.5">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${status.ready ? 'bg-ok-soft text-ok' : 'bg-warn-soft text-warn'}`}
            >
              <Icon name={status.ready ? 'check_circle' : 'build'} className="text-[28px]" />
            </div>
            <div className="flex-1">
              <div className="font-display text-[21px] leading-tight font-bold">
                {status.ready
                  ? t('ui.home.allReady')
                  : !pc
                    ? t('ui.status.demo')
                    : status.missing === 0
                      ? t('ui.home.activateTitle')
                      : t('ui.home.missing', { count: status.missing })}
              </div>
              <div className="text-sm text-muted">{status.ready ? t('ui.home.readySub') : status.missing === 0 && pc ? t('ui.conn.activateHelp') : t('ui.home.demoSub')}</div>
            </div>
          </div>
          {pc && (
            <>
              <div className="h-2 overflow-hidden rounded bg-surface2">
                <div className={`h-full rounded ${status.ready ? 'bg-ok' : 'bg-warn'}`} style={{ width: `${(readyCount / requiredKeys.length) * 100}%` }} />
              </div>
              <div className="flex flex-wrap gap-2">
                {connectionKeys.map((k) => {
                  const look = stateLook[items[k]]
                  return (
                    <span key={k} className={`inline-flex h-[30px] items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ${look.chip}`}>
                      <Icon name={look.icon} className="text-[17px]" />
                      {t(`ui.conn.short.${k}`)}
                    </span>
                  )
                })}
              </div>
            </>
          )}
          <div className="flex flex-wrap gap-2.5">
            {!status.ready && pc && (
              <Button size="lg" iconAfter="arrow_forward" onClick={() => navigate('/configuracoes?aba=conexao')}>
                {t('ui.home.fixNow')}
              </Button>
            )}
            <Button size="lg" variant="secondary" onClick={() => navigate('/trocas/trocar')}>
              {status.ready ? t('home.startTrade') : t('ui.home.tryDemo')}
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5">
          <div className="flex items-center justify-between">
            <div className="font-bold">{t('ui.home.lastTrade')}</div>
            <Link to="/historico" className="font-semibold text-accent">
              {t('ui.home.seeHistory')}
            </Link>
          </div>
          {entry && last ? (
            <div className="flex items-center gap-2.5 rounded-lg bg-surface2 p-3">
              {sent && <img src={spriteUrl(sent.species)} alt="" className="pixelated h-14 w-14" />}
              <Icon name="sync_alt" className="text-[22px] text-muted" />
              {received && <img src={spriteUrl(received.species)} alt="" className="pixelated h-14 w-14" />}
              <div className="min-w-0 flex-1 text-[13px] leading-snug [overflow-wrap:anywhere]">
                <div className="font-bold">
                  {name(sent)} → {name(received)}
                </div>
                <div className="text-muted">{new Date(last.startedAt).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' })}</div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted">{t('history.empty')}</p>
          )}
          {vaultCount !== null && <div className="text-[13px] text-muted">{t('ui.home.inVault', { count: vaultCount })}</div>}
        </div>
      </div>
    </>
  )
}

/** "Em andamento": hunts sem fim e runs ativas ou pausadas. Um pedido para cada lista; se der erro (ex.: 403), o cartão some. */
function InProgress() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const hunts = useApiGet<Hunt[]>('/api/hunts')
  const runs = useApiGet<RunSummary[]>('/api/nuzlocke')
  if (hunts.error && runs.error) return null
  const activeHunts = (hunts.data ?? []).filter((h) => !h.endedAt)
  const activeRuns = (runs.data ?? []).filter((r) => !isFinished(r.status))
  const loading = hunts.loading || runs.loading
  const empty = !loading && activeHunts.length === 0 && activeRuns.length === 0
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5">
      <div className="font-bold">{t('home.inProgress')}</div>
      {loading ? (
        <p className="text-sm text-muted">{t('common.loading')}</p>
      ) : empty ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">{t('home.inProgressEmpty')}</p>
          <div className="flex flex-wrap gap-2.5">
            {!hunts.error && (
              <Button variant="secondary" icon="add" onClick={() => navigate('/hunt/nova')}>
                {t('home.newHunt')}
              </Button>
            )}
            {!runs.error && (
              <Button variant="secondary" icon="add" onClick={() => navigate('/nuzlocke')}>
                {t('home.newRun')}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2 xl:grid-cols-3">
          {activeHunts.length > 0 && <ActiveHunts hunts={activeHunts} />}
          {activeRuns.map((r) => (
            <RunCard key={r.id} run={r} />
          ))}
        </div>
      )}
    </section>
  )
}

/** Separado para só buscar os nomes das espécies quando há hunt. */
function ActiveHunts({ hunts }: { hunts: Hunt[] }) {
  const species = useSpeciesOptions()
  const names = useMemo(() => new Map((species ?? []).map((s) => [s.value, s.text])), [species])
  return hunts.map((h) => <HuntCard key={h.id} hunt={h} name={names.get(h.species)} />)
}

/** Busca rápida: Enter abre a Pokédex já filtrada, em todos os jogos (o Pokémon pode não existir no último). */
function DexSearch() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const q = text.trim()
    navigate(q ? `/pokedex?${new URLSearchParams({ q, jogo: '' })}` : '/pokedex')
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5">
      <label htmlFor="home-dex-search" className="font-bold">
        {t('home.dexSearch')}
      </label>
      <div className="flex gap-2">
        <input
          id="home-dex-search"
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('home.dexSearchPlaceholder')}
          className={`${inputClass} min-w-0 flex-1`}
        />
        <Button type="submit" icon="search">
          {t('home.search')}
        </Button>
      </div>
    </form>
  )
}

/** Guia do dia: o mesmo o dia todo, escolhido pela data entre todos os guias do índice. */
function GuideOfTheDay() {
  const { t, i18n } = useTranslation()
  const pick = useMemo(() => guideOfTheDay(guideIndex(i18n.language), new Date()), [i18n.language])
  if (!pick) return null
  return (
    <Link to={pick.to} className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-5 hover:border-accent">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold">{t('home.guideOfTheDay')}</span>
        <Badge tone="accent">{t(`guides.sections.${pick.section}`)}</Badge>
      </div>
      <span className="font-display text-lg leading-tight font-bold">{pick.title}</span>
      {pick.description && <span className="line-clamp-2 text-sm text-muted">{pick.description}</span>}
      <span className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-accent">
        {t('home.readGuide')}
        <Icon name="arrow_forward" className="text-[18px]" />
      </span>
    </Link>
  )
}
