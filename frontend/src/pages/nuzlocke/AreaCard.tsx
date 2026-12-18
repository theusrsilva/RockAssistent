import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { SearchSelect } from '../../components/SearchSelect'
import TrainerSprite from '../../components/TrainerSprite'
import { Badge, Button, Callout, Card, Field, Modal, Segmented, Toggle, inputClass, useToast } from '../../components/ui'
import { api, spriteUrl } from '../../lib/api'
import { speciesHref, titleCase, versionName } from '../../lib/dex'
import type { Option } from '../../lib/types'
import { BattleTeam, useBattleInfo } from './BattleTeam'
import { areaUsed, formSprite, nuzlockeErrorMessage, type MonInfo, type MonStatus, type RunView, type SpeciesEncounterOption } from './nuzlocke'
import { monName, type Mutate } from './parts'
import { UndoEncounterDialog } from './UndoEncounter'

type CatchStatus = Exclude<MonStatus, 'dead'>
const CATCH_STATUSES: CatchStatus[] = ['party', 'box', 'failed', 'missed']

/**
 * Etapa de área: o que aparece aqui (escolher a espécie abre o "Capturei"), outro Pokémon, sem encontro ou pular por
 * agora. Os treinadores comuns e as lutas opcionais da área ficam fechados embaixo.
 */
export default function AreaCard({
  view,
  names,
  speciesOptions,
  readOnly,
  mutate,
  onNext,
  children,
}: {
  view: RunView
  names: Map<number, string>
  speciesOptions: Option[]
  readOnly: boolean
  mutate: Mutate
  /** Vai para a próxima etapa sem decidir esta (null na última). */
  onNext: (() => void) | null
  /** Partes fechadas da área (lutas opcionais). */
  children?: React.ReactNode
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const [catching, setCatching] = useState<{ species: number | null; form?: number; formId?: number | null; level: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [confirmNone, setConfirmNone] = useState(false)
  const [undoing, setUndoing] = useState<MonInfo | null>(null)
  const area = view.currentArea
  const lostHere = area ? view.lost.filter((m) => m.areaId === area.id) : []
  const runId = view.run.id

  /** "Capturei afinal": o encontro perdido vira captura (o servidor confere as cláusulas de novo). */
  async function recover(mon: MonInfo, status: 'party' | 'box') {
    setError(null)
    try {
      await mutate(api.put<RunView>(`/api/nuzlocke/${runId}/mon/${mon.id}`, { status }))
      toast(t('nuzlocke.area.saved'))
    } catch (e) {
      setError(nuzlockeErrorMessage(t, e))
    }
  }
  const used = area ? areaUsed(view, area) : false
  // Pela regra do primeiro encontro, área usada não pede mais "Capturei" (o inicial já vem capturado na área dele).
  const closed = used && view.run.rules.firstEncounterOnly
  // O inicial dado fora de uma cidade não conta como o encontro da área (igual ao areaUsed).
  const here = area ? [...view.party, ...view.box, ...view.graveyard].filter((m) => m.areaId === area.id && !(m.isStarter && area.kind !== 'city')) : []
  const caughtHere = new Set(here.map((m) => m.species))
  const pickOptions = useMemo(() => view.areaEncounters.map((e, i) => ({ value: i, text: e.name })), [view.areaEncounters])

  async function noEncounter() {
    setConfirmNone(false)
    if (!area) return
    setError(null)
    try {
      await mutate(api.post<RunView>(`/api/nuzlocke/${runId}/encounter`, { areaId: area.id, species: 0, form: 0, level: 0, status: 'failed', shiny: false }))
      toast(t('nuzlocke.area.noEncounterDone'))
    } catch (e) {
      setError(nuzlockeErrorMessage(t, e))
    }
  }

  if (!area) return null
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[12px] font-bold tracking-wide text-muted uppercase">
            <span aria-hidden className="icon text-[17px]">
              location_on
            </span>
            {t('nuzlocke.steps.areaStep')}
          </div>
          <h2 className="font-display text-xl font-bold">{area.name}</h2>
        </div>
        {used && (
          <Badge tone="amber" icon="flag">
            {t('nuzlocke.area.used')}
          </Badge>
        )}
        {view.levelCap != null && (
          <div className="rounded-lg bg-accent-soft px-3 py-1.5 text-center">
            <div className="text-[11px] font-bold tracking-wide text-muted uppercase">{t('nuzlocke.boss.cap')}</div>
            <div className="font-display text-2xl leading-none font-extrabold tabular-nums">{view.levelCap}</div>
          </div>
        )}
      </div>
      {error && (
        <Callout tone="red" icon="error">
          {error}
        </Callout>
      )}

      {here.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-muted">{t('nuzlocke.steps.caughtHere')}:</span>
          {here.map((m) => (
            <span key={m.id} className="flex items-center gap-1 rounded-full bg-surface2 py-0.5 pr-2.5 pl-1">
              <img src={formSprite(m)} alt="" className={`pixelated h-7 w-7 ${m.status === 'dead' ? 'grayscale' : ''}`} loading="lazy" />
              <span className="font-semibold">{monName(m, names)}</span>
              {!readOnly && (
                <button
                  type="button"
                  title={t('nuzlocke.undo.action')}
                  aria-label={`${t('nuzlocke.undo.action')}: ${monName(m, names)}`}
                  onClick={() => setUndoing(m)}
                  className="touch-hit -mr-1 ml-0.5 flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-surface hover:text-ink"
                >
                  <span aria-hidden className="icon text-[16px]">
                    undo
                  </span>
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {view.areaEncounters.length === 0 ? (
        <p className="text-sm text-muted">{t('nuzlocke.area.noEncounters')}</p>
      ) : (
        !readOnly &&
        !closed && (
          <Field label={t('nuzlocke.steps.whichAppeared')}>
            <SearchSelect
              options={pickOptions}
              value={null}
              onChange={(i) => {
                const e = i == null ? null : view.areaEncounters[i]
                if (e) setCatching({ species: e.species, form: e.form, formId: e.formId, level: e.minLevel })
              }}
              placeholder={t('nuzlocke.steps.pickSpecies')}
              renderIcon={(i) => <img src={formSprite(view.areaEncounters[i])} alt="" className="pixelated h-8 w-8" loading="lazy" />}
            />
          </Field>
        )
      )}
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          <Button className="touch-hit" variant="secondary" size="sm" icon="add" disabled={closed} onClick={() => setCatching({ species: null, level: 5 })}>
            {t('nuzlocke.area.other')}
          </Button>
          <Button className="touch-hit" variant="ghost" size="sm" icon="block" disabled={closed} onClick={() => setConfirmNone(true)}>
            {t('nuzlocke.area.noEncounter')}
          </Button>
          {onNext && (
            <Button className="touch-hit" variant="ghost" size="sm" icon="skip_next" onClick={onNext}>
              {used || view.areaEncounters.length === 0 ? t('nuzlocke.steps.continue') : t('nuzlocke.steps.skip')}
            </Button>
          )}
        </div>
      )}

      {view.areaEncounters.length > 0 && (
        <Section title={t('nuzlocke.steps.available', { count: view.areaEncounters.length })} icon="grass">
          <ul className="flex flex-col gap-1.5">
            {view.areaEncounters.map((e) => (
              <EncounterRow
                key={`${e.species}-${e.form}`}
                e={e}
                game={view.run.gameKey}
                showVersions={!view.run.version}
                readOnly={readOnly}
                caught={caughtHere.has(e.species)}
                closed={closed}
                onCatch={() => setCatching({ species: e.species, form: e.form, formId: e.formId, level: e.minLevel })}
              />
            ))}
          </ul>
        </Section>
      )}

      {lostHere.length > 0 && (
        <Section title={t('nuzlocke.area.lostTitle', { count: lostHere.length })} icon="block">
          <ul className="flex flex-col gap-1.5 text-sm">
            {lostHere.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2">
                {m.species > 0 ? (
                  <img src={formSprite(m)} alt="" className="pixelated h-9 w-9 opacity-70" loading="lazy" />
                ) : (
                  <span aria-hidden className="icon flex h-9 w-9 items-center justify-center text-muted">
                    block
                  </span>
                )}
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-semibold">{m.species > 0 ? monName(m, names) : t('nuzlocke.area.noEncounter')}</span>{' '}
                  <span className="text-muted">· {t(`nuzlocke.area.form.statuses.${m.status}`)}</span>
                </span>
                {!readOnly && (
                  <Button className="touch-hit" size="sm" variant="ghost" icon="undo" onClick={() => setUndoing(m)}>
                    {t('nuzlocke.undo.action')}
                  </Button>
                )}
                {!readOnly && m.species > 0 && (
                  <span className="flex items-center gap-1">
                    <span className="text-[12px] text-muted">{t('nuzlocke.area.caughtAfterAll')}:</span>
                    <Button className="touch-hit" size="sm" variant="secondary" disabled={view.party.length >= 6} onClick={() => void recover(m, 'party')}>
                      {t('nuzlocke.area.toParty')}
                    </Button>
                    <Button className="touch-hit" size="sm" variant="secondary" onClick={() => void recover(m, 'box')}>
                      {t('nuzlocke.area.toBox')}
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {view.trainersAvailable && view.areaTrainers.length > 0 && (
        <Section title={t('nuzlocke.steps.trainers', { count: view.areaTrainers.length })} icon="groups">
          <AreaTrainers view={view} names={names} />
        </Section>
      )}
      {children}

      {undoing && <UndoEncounterDialog view={view} mon={undoing} names={names} mutate={mutate} onClose={() => setUndoing(null)} />}
      {confirmNone && (
        <Modal
          title={t('nuzlocke.area.noEncounterConfirm')}
          actions={
            <>
              <Button variant="secondary" onClick={() => setConfirmNone(false)}>
                {t('common.cancel')}
              </Button>
              <Button icon="block" onClick={() => void noEncounter()}>
                {t('nuzlocke.area.noEncounter')}
              </Button>
            </>
          }
        >
          {t('nuzlocke.area.noEncounterConfirmText')}
        </Modal>
      )}

      {catching && (
        <CatchDialog
          view={view}
          areaId={area.id}
          initial={catching}
          names={names}
          speciesOptions={speciesOptions}
          mutate={mutate}
          onClose={() => setCatching(null)}
        />
      )}
    </Card>
  )
}

/** Parte fechada da etapa (abre ao clicar). */
export function Section({ title, icon, children }: { title: string; icon: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-xl border border-line">
      <summary className="flex cursor-pointer items-center gap-1.5 px-3 py-2 text-sm font-semibold">
        <span aria-hidden className="icon text-[18px] text-muted transition group-open:rotate-90">
          chevron_right
        </span>
        <span aria-hidden className="icon text-[18px] text-muted">
          {icon}
        </span>
        {title}
      </summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  )
}

/** Treinadores comuns da área, com os times em cartões compactos. */
function AreaTrainers({ view, names }: { view: RunView; names: Map<number, string> }) {
  const { t } = useTranslation()
  const info = useBattleInfo(
    view.run.gameKey,
    view.areaTrainers.map((tr) => tr.party),
  )
  return (
    <div className="flex flex-col gap-3">
      {view.areaTrainers.map((tr) => (
        <div key={tr.id} className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5 text-sm">
            <TrainerSprite sprite={tr.sprite} size={36} />
            <span className="text-muted">{tr.class}</span>
            <span className="font-bold">{tr.name}</span>
            {!tr.verified && <Badge>{t('nuzlocke.boss.notVerified')}</Badge>}
          </div>
          <BattleTeam party={tr.party} names={names} game={view.run.gameKey} info={info} compact />
        </div>
      ))}
    </div>
  )
}

function EncounterRow({
  e,
  game,
  showVersions,
  readOnly,
  caught,
  closed,
  onCatch,
}: {
  e: SpeciesEncounterOption
  game: string
  showVersions: boolean
  readOnly: boolean
  /** Já capturado nesta área (ex.: o inicial). */
  caught: boolean
  /** Área já usada pela regra do primeiro encontro: sem "Capturei". */
  closed: boolean
  onCatch: () => void
}) {
  const { t } = useTranslation()
  const method = (m: string) => t(`dex.method.${m}`, { defaultValue: titleCase(m) })
  return (
    <li className="flex items-center gap-2 rounded-lg bg-surface2 px-2 py-1.5">
      <Link to={speciesHref(e.species, game, { formId: e.formId, formIndex: e.form })} className="shrink-0">
        <img src={formSprite(e)} alt="" className="pixelated h-11 w-11" loading="lazy" />
      </Link>
      <div className="min-w-0 flex-1 text-[12.5px]">
        <div className="font-bold text-ink">{e.name}</div>
        <div className="text-muted">
          {e.minLevel === e.maxLevel ? t('dex.encounters.level', { level: e.minLevel }) : t('dex.encounters.levels', { min: e.minLevel, max: e.maxLevel })}
          {' · '}
          {e.methods.map(method).join(', ')}
        </div>
        {showVersions && e.versions.length > 0 && (
          <div className="mt-0.5 flex flex-wrap gap-1">
            {e.versions.map((v) => (
              <Badge key={v}>{versionName(v)}</Badge>
            ))}
          </div>
        )}
      </div>
      {caught ? (
        <Badge tone="emerald" icon="check">
          {t('nuzlocke.area.caughtHere')}
        </Badge>
      ) : (
        !readOnly &&
        !closed && (
          <Button className="touch-hit" size="sm" icon="radio_button_checked" onClick={onCatch}>
            {t('nuzlocke.area.caught')}
          </Button>
        )
      )}
    </li>
  )
}

/** Mini formulário do encontro: espécie (quando não veio da lista), apelido, nível, shiny e o que aconteceu. */
function CatchDialog({
  view,
  areaId,
  initial,
  names,
  speciesOptions,
  mutate,
  onClose,
}: {
  view: RunView
  areaId: string
  /** Da lista de encontros: espécie e forma (regionais) já escolhidas. */
  initial: { species: number | null; form?: number; formId?: number | null; level: number }
  names: Map<number, string>
  speciesOptions: Option[]
  mutate: Mutate
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const [species, setSpecies] = useState<number | null>(initial.species)
  const [nickname, setNickname] = useState('')
  const [level, setLevel] = useState(String(initial.level || 5))
  const [shiny, setShiny] = useState(false)
  const [status, setStatus] = useState<CatchStatus>(view.party.length >= 6 ? 'box' : 'party')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const caught = status === 'party' || status === 'box'
  const options = useMemo(() => speciesOptions.map((s) => ({ value: s.value, text: `#${s.value} ${s.text}` })), [speciesOptions])

  async function save() {
    if (!species) return
    setBusy(true)
    setError(null)
    try {
      await mutate(
        api.post<RunView>(`/api/nuzlocke/${view.run.id}/encounter`, {
          areaId,
          species,
          form: species === initial.species ? (initial.form ?? 0) : 0,
          nickname: nickname.trim() || null,
          level: Number(level) || 0,
          status,
          shiny,
        }),
      )
      toast(t('nuzlocke.area.saved'))
      onClose()
    } catch (e) {
      setError(nuzlockeErrorMessage(t, e))
      setBusy(false)
    }
  }

  return (
    <Modal
      title={t('nuzlocke.area.form.title')}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button icon="check" disabled={busy || !species} onClick={() => void save()}>
            {t('nuzlocke.area.form.save')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {initial.species ? (
          <div className="flex items-center gap-2">
            <img src={formSprite({ species: initial.species, formId: initial.formId, shiny })} alt="" className="pixelated h-14 w-14" />
            <span className="font-bold">{names.get(initial.species) ?? `#${initial.species}`}</span>
          </div>
        ) : (
          <Field label={t('nuzlocke.area.form.species')}>
            <SearchSelect
              options={options}
              value={species}
              onChange={setSpecies}
              placeholder={t('nuzlocke.area.form.searchSpecies')}
              renderIcon={(v) => <img src={spriteUrl(v)} alt="" className="pixelated h-8 w-8" loading="lazy" />}
            />
          </Field>
        )}
        <div className="flex flex-col gap-1.5 text-sm">
          <span className="font-bold">{t('nuzlocke.area.form.status')}</span>
          <Segmented
            value={status}
            onChange={setStatus}
            options={CATCH_STATUSES.map((s) => ({ value: s, label: t(`nuzlocke.area.form.statuses.${s}`) }))}
            className="w-full flex-wrap"
          />
          <span className="text-[12.5px] text-muted">{t(`nuzlocke.area.form.statusHelp.${status}`)}</span>
        </div>
        {caught && (
          <Field label={view.run.rules.nicknameRequired ? t('nuzlocke.area.form.nickname') : `${t('nuzlocke.area.form.nickname')} (${t('common.optional')})`}>
            <input className={inputClass} value={nickname} maxLength={12} onChange={(e) => setNickname(e.target.value)} />
          </Field>
        )}
        <Field label={t('nuzlocke.area.form.level')}>
          <input className={inputClass} type="number" min={1} max={100} value={level} onChange={(e) => setLevel(e.target.value)} />
        </Field>
        <Toggle small on={shiny} onChange={setShiny} label={t('nuzlocke.area.form.shiny')} />
        {error && (
          <Callout tone="red" icon="error">
            {error}
          </Callout>
        )}
      </div>
    </Modal>
  )
}
