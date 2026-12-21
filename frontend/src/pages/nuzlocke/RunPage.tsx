import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import { Badge, Button, Callout, Card, Field, Modal, PageTitle, Segmented, inputClass } from '../../components/ui'
import { api, ApiError, spriteUrl } from '../../lib/api'
import { useApiGet } from '../../lib/dex'
import { useSpeciesOptions } from '../../lib/hunts'
import { BackLink } from '../dex/tabs/parts'
import AreaCard from './AreaCard'
import { runGameLabel, statusTone } from '../../components/RunCard'
import TeamCard from './TeamCard'
import BossStep, { OptionalFights } from './BossStep'
import StepBar from './StepBar'
import { formSprite, formatRules, isFinished, nuzlockeErrorMessage, runStats, useRun, type GameArea, type RunView } from './nuzlocke'
import { monName, type Mutate } from './parts'
import { StarterPicker, starterName, useStarters } from './StarterPicker'

type Tab = 'run' | 'graveyard' | 'stats'
type Confirm = 'champion' | 'wipe' | 'delete' | 'reopen'
const confirmKey: Record<Confirm, string> = { champion: 'Champion', wipe: 'Wipe', delete: 'Delete', reopen: 'Reopen' }

/** Tela da run: a faixa de etapas, a etapa aberta (área ou luta) e a equipe ao lado; abas de cemitério e estatísticas. */
export default function RunPage() {
  const { id = '' } = useParams()
  const { t } = useTranslation()
  const { view, mutate, error: loadError } = useRun(id)

  if (loadError)
    return (
      <div className="flex flex-col gap-4">
        <BackLink to="/nuzlocke">{t('nuzlocke.back')}</BackLink>
        <Callout tone="red" icon="error">
          {loadError instanceof ApiError && loadError.status === 404 ? t('nuzlocke.run.notFound') : t('nuzlocke.loadError')}
        </Callout>
      </div>
    )
  if (!view) return <p className="text-sm text-muted">{t('common.loading')}</p>
  return <Run view={view} mutate={mutate} />
}

function Run({ view, mutate }: { view: RunView; mutate: Mutate }) {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>('run')
  const [confirm, setConfirm] = useState<Confirm | null>(null)
  const [pickStarter, setPickStarter] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = view.run
  const readOnly = isFinished(run.status)

  const speciesOptions = useSpeciesOptions()
  const names = useMemo(() => new Map((speciesOptions ?? []).map((s) => [s.value, s.text])), [speciesOptions])
  const areasData = useApiGet<GameArea[]>(`/api/data/${run.gameKey}/areas`)
  const areaName = useMemo(() => new Map((areasData.data ?? []).map((a) => [a.id, a.name])), [areasData.data])
  const starters = useStarters(run.gameKey)
  const starter = starters.find((s) => s.id === run.starter)

  /** Ação simples do cabeçalho ou do chefe: o erro aparece no topo. */
  const act = async (request: () => Promise<RunView>) => {
    setError(null)
    try {
      await mutate(request())
    } catch (e) {
      setError(nuzlockeErrorMessage(t, e))
    }
  }

  const goTo = (stepId: string) => {
    if (stepId !== view.currentStep) void act(() => api.put<RunView>(`/api/nuzlocke/${run.id}/step`, { stepId }))
  }
  const stepIndex = view.steps.findIndex((s) => s.id === view.currentStep)
  const nextStep = stepIndex >= 0 ? (view.steps[stepIndex + 1] ?? null) : null
  const onNext = readOnly || !nextStep ? null : () => goTo(nextStep.id)
  const defeat = (bossId: string) => void act(() => api.post<RunView>(`/api/nuzlocke/${run.id}/boss/${bossId}/defeated`))
  const undo = (bossId: string) => void act(() => api.delete<RunView>(`/api/nuzlocke/${run.id}/boss/${bossId}/defeated`))

  async function confirmAction(kind: Confirm) {
    setConfirm(null)
    if (kind === 'delete') {
      try {
        await api.delete(`/api/nuzlocke/${run.id}`)
        navigate('/nuzlocke', { replace: true })
      } catch (e) {
        setError(nuzlockeErrorMessage(t, e))
      }
      return
    }
    if (kind === 'reopen') {
      await act(() => api.post<RunView>(`/api/nuzlocke/${run.id}/reopen`))
      return
    }
    await act(() => api.post<RunView>(`/api/nuzlocke/${run.id}/finish`, { status: kind }))
  }

  const date = (iso: string) => new Date(iso).toLocaleDateString(i18n.language)

  return (
    <div className="flex flex-col gap-4">
      <BackLink to="/nuzlocke">{t('nuzlocke.back')}</BackLink>
      <PageTitle
        actions={
          <div className="flex flex-wrap gap-2">
            {!readOnly && (
              <>
                {run.status === 'paused' ? (
                  <Button variant="secondary" icon="play_arrow" onClick={() => void act(() => api.put<RunView>(`/api/nuzlocke/${run.id}`, { status: 'active' }))}>
                    {t('nuzlocke.run.resume')}
                  </Button>
                ) : (
                  <Button variant="secondary" icon="pause" onClick={() => void act(() => api.put<RunView>(`/api/nuzlocke/${run.id}`, { status: 'paused' }))}>
                    {t('nuzlocke.run.pause')}
                  </Button>
                )}
                <Button icon="emoji_events" onClick={() => setConfirm('champion')}>
                  {t('nuzlocke.run.champion')}
                </Button>
                <Button variant="outlineDanger" icon="heart_broken" onClick={() => setConfirm('wipe')}>
                  {t('nuzlocke.run.wipe')}
                </Button>
              </>
            )}
            {run.endedAt && (
              <Button variant="secondary" icon="replay" onClick={() => setConfirm('reopen')}>
                {t('nuzlocke.run.reopen')}
              </Button>
            )}
            <Button variant="ghost" icon="delete" onClick={() => setConfirm('delete')}>
              {t('nuzlocke.run.delete')}
            </Button>
          </div>
        }
      >
        {run.name}
      </PageTitle>
      <div className="-mt-2 flex flex-wrap items-center gap-1.5 text-sm text-muted">
        <span>{runGameLabel(run.gameKey, run.version)}</span>
        <Badge tone={statusTone[run.status]}>{t(`nuzlocke.status.${run.status}`)}</Badge>
        {run.endedAt && <span>{t('nuzlocke.run.finishedOn', { date: date(run.endedAt) })}</span>}
        {starters.length > 1 && (
          <span className="flex items-center gap-1">
            <span>·</span>
            {starter && <img src={spriteUrl(starter.species)} alt="" className="pixelated -my-2 h-8 w-8" />}
            <span>{starter ? t('nuzlocke.starter.yours', { name: starterName(starter, names) }) : t('nuzlocke.starter.unknown')}</span>
            {!readOnly && (
              <Button variant="ghost" size="sm" icon="edit" onClick={() => setPickStarter(true)}>
                {t('nuzlocke.starter.change')}
              </Button>
            )}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
        <span className="font-semibold text-muted">{t('nuzlocke.rules.title')}:</span>
        {formatRules(t, run.rules).map((r, i) => (
          <Badge key={i}>{r}</Badge>
        ))}
      </div>

      {run.status === 'paused' && (
        <Callout tone="amber" icon="pause_circle">
          {t('nuzlocke.run.pausedNote')}
        </Callout>
      )}
      {error && (
        <Callout tone="red" icon="error">
          {error}
        </Callout>
      )}

      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'run', label: t('nuzlocke.run.tabs.run') },
          { value: 'graveyard', label: `${t('nuzlocke.run.tabs.graveyard')} (${view.graveyard.length})` },
          { value: 'stats', label: t('nuzlocke.run.tabs.stats') },
        ]}
        className="w-full sm:w-fit"
      />

      {tab === 'run' && (
        <>
          <StepBar steps={view.steps} current={view.currentStep} readOnly={readOnly} onSelect={goTo} />
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
            <div className="flex flex-col gap-4 lg:col-span-2">
              {view.stepBoss ? (
                <BossStep view={view} boss={view.stepBoss} names={names} readOnly={readOnly} onDefeat={() => defeat(view.stepBoss!.id)} onUndo={() => undo(view.stepBoss!.id)} onSkip={onNext} />
              ) : view.currentArea ? (
                <AreaCard view={view} names={names} speciesOptions={speciesOptions ?? []} readOnly={readOnly} mutate={mutate} onNext={onNext}>
                  <OptionalFights view={view} bosses={view.optionalBosses} names={names} readOnly={readOnly} onDefeat={defeat} onUndo={undo} />
                </AreaCard>
              ) : (
                <Card>
                  <p className="text-sm text-muted">{t('nuzlocke.area.noAreas')}</p>
                </Card>
              )}
            </div>
            <div className="flex flex-col gap-4">
              <TeamCard view={view} names={names} speciesOptions={speciesOptions ?? []} readOnly={readOnly} mutate={mutate} />
            </div>
          </div>
        </>
      )}

      {tab === 'graveyard' && (
        <Card className="flex flex-col gap-2">
          {view.graveyard.length === 0 ? (
            <p className="text-sm text-muted">{t('nuzlocke.graveyard.empty')}</p>
          ) : (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {view.graveyard.map((m) => (
                <li key={m.id} className="flex items-center gap-3 rounded-lg bg-surface2 px-3 py-2">
                  <img src={formSprite(m)} alt="" className="pixelated h-12 w-12 grayscale" loading="lazy" />
                  <div className="min-w-0 flex-1 text-[12.5px]">
                    <div className="text-sm font-bold">
                      {monName(m, names)} <span className="font-normal text-muted">{t('nuzlocke.boss.level', { level: m.level })}</span>
                    </div>
                    <div className={m.deathCause ? 'text-ink' : 'text-muted'}>{m.deathCause || t('nuzlocke.graveyard.noCause')}</div>
                    <div className="text-muted">
                      {m.diedAt && t('nuzlocke.graveyard.died', { date: date(m.diedAt) })}
                      {m.diedAt && ' · '}
                      {t('nuzlocke.graveyard.area', { area: areaName.get(m.areaId) ?? m.areaId })}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === 'stats' && <Stats view={view} />}

      {pickStarter && <StarterDialog view={view} names={names} mutate={mutate} onClose={() => setPickStarter(false)} />}

      {confirm && (
        <Modal
          title={t(`nuzlocke.run.confirm${confirmKey[confirm]}`)}
          actions={
            <>
              <Button variant="secondary" onClick={() => setConfirm(null)}>
                {t('common.cancel')}
              </Button>
              <Button variant={confirm === 'champion' || confirm === 'reopen' ? 'primary' : 'danger'} onClick={() => void confirmAction(confirm)}>
                {t(confirm === 'delete' ? 'common.delete' : `nuzlocke.run.${confirm}`)}
              </Button>
            </>
          }
        >
          {t(`nuzlocke.run.confirm${confirmKey[confirm]}Text`)}
        </Modal>
      )}
    </div>
  )
}

function Stats({ view }: { view: RunView }) {
  const { t } = useTranslation()
  const s = runStats(view)
  const tiles: [string, number, string][] = [
    ['caught', s.caught, 'radio_button_checked'],
    ['deaths', s.deaths, 'skull'],
    ['bosses', s.bosses, 'emoji_events'],
    ['areas', s.areas, 'map'],
    ['shinies', s.shinies, 'auto_awesome'],
    ['lost', s.lost, 'block'],
  ]
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
      {tiles.map(([key, value, icon]) => (
        <Card key={key} className="flex flex-col gap-1 p-4!">
          <span className="flex items-center gap-1.5 text-[12.5px] font-semibold text-muted">
            <span aria-hidden className="icon text-[17px]">
              {icon}
            </span>
            {t(`nuzlocke.stats.${key}`)}
          </span>
          <span className="font-display text-3xl leading-none font-extrabold tabular-nums">{value}</span>
        </Card>
      ))}
    </div>
  )
}

/**
 * Trocar o inicial. Run que ainda não tem inicial: o escolhido entra na equipe agora, então pede o apelido (obrigatório se
 * a regra pede). Run que já tem: troca na hora (o Pokémon automático muda junto enquanto não foi mexido).
 */
function StarterDialog({ view, names, mutate, onClose }: { view: RunView; names: Map<number, string>; mutate: Mutate; onClose: () => void }) {
  const { t } = useTranslation()
  const run = view.run
  const starters = useStarters(run.gameKey)
  const first = run.starter == null
  const [chosen, setChosen] = useState<string | null>(run.starter)
  const [nickname, setNickname] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(starter: string | null) {
    if (first && starter && run.rules.nicknameRequired && !nickname.trim()) {
      setError(t('nuzlocke.starter.nicknameRequired'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      await mutate(api.put<RunView>(`/api/nuzlocke/${run.id}`, { starter: starter ?? '', starterNickname: first && starter ? nickname.trim() || null : null }))
      onClose()
    } catch (e) {
      setError(nuzlockeErrorMessage(t, e))
      setBusy(false)
    }
  }

  return (
    <Modal
      title={t('nuzlocke.starter.label')}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          {first && (
            <Button icon="check" disabled={busy || !chosen} onClick={() => void save(chosen)}>
              {t('nuzlocke.starter.save')}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-2 text-sm">
        <StarterPicker
          starters={starters}
          value={chosen}
          names={names}
          allowNone={!first}
          onChange={(s) => {
            setChosen(s)
            if (!first) void save(s)
          }}
        />
        <span className="text-[12.5px] text-muted">{t('nuzlocke.starter.help')}</span>
        {first && chosen && (
          <Field
            label={run.rules.nicknameRequired ? t('nuzlocke.starter.nickname') : `${t('nuzlocke.starter.nickname')} (${t('common.optional')})`}
            help={t('nuzlocke.starter.nicknameHelp')}
          >
            <input className={inputClass} value={nickname} maxLength={12} onChange={(e) => setNickname(e.target.value)} />
          </Field>
        )}
        {error && (
          <Callout tone="red" icon="error">
            {error}
          </Callout>
        )}
      </div>
    </Modal>
  )
}
