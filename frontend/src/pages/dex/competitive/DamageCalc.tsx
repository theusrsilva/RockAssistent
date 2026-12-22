import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Callout, Icon, Segmented, useIsMobile } from '../../../components/ui'
import { battleForms, chosenMoves, moveById } from '../../../lib/competitive/analysis'
import { loadKit, loadSpecies, useExtra, useKit } from '../../../lib/competitive/api'
import {
  PRESETS, applyPreset, conditionsIn, engineOf, formInBattle, freshSide, presetOf, readBattle, sideIn, suggestMoves, teraType, withAbility,
  type Battle, type Foe, type SideConditions,
} from '../../../lib/competitive/battle'
import { convertSetup } from '../../../lib/competitive/build'
import type { Fighter } from '../../../lib/competitive/damage'
import type { Kit, Move, Setup, SpeciesRow } from '../../../lib/competitive/types'
import { setPreference, usePreference } from '../../../lib/preferences'
import { useTypeName } from '../TypeBadge'
import { ActiveConditions, ConditionsPanel } from './Conditions'
import { FoePicker } from './FoePicker'
import { MoveList } from './MoveDamage'
import { StepEditor } from './StepEditor'
import { BuildSprite } from './Summary'
import type { StepProps } from './steps'

type Calculator = typeof import('../../../lib/competitive/damage')

/** A tabela da calculadora é grande: só baixa quando a pessoa abre "Calcular dano". */
function useCalculator(): { calculator: Calculator | null; failed: boolean } {
  const [calculator, setCalculator] = useState<Calculator | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true
    import('../../../lib/competitive/damage').then((m) => current && setCalculator(m), () => current && setFailed(true))
    return () => {
      current = false
    }
  }, [])
  return { calculator, failed }
}

function useSpeciesList(format: string): SpeciesRow[] | null {
  const [state, setState] = useState<{ format: string; list: SpeciesRow[] } | null>(null)
  useEffect(() => {
    let current = true
    loadSpecies(format).then((list) => current && setState({ format, list }), () => undefined)
    return () => {
      current = false
    }
  }, [format])
  return state?.format === format ? state.list : null
}

/**
 * O adversário guardado no formato de agora. Vindo de outro formato ele é convertido só para a conta: o guardado não muda
 * até a pessoa mexer nele, e voltar ao formato antigo traz tudo de volta.
 */
function useFoe(foe: Foe | null, format: string, list: SpeciesRow[] | null) {
  const exists = foe && list ? list.some((s) => s.speciesId === foe.speciesId) : null
  const kit = useKit(foe?.speciesId ?? 0, foe && exists ? format : null)
  const [from, setFrom] = useState<Kit | null>(null)
  const converted = !!foe && foe.format !== format
  useEffect(() => {
    if (!foe || !converted) return
    let current = true
    loadKit(foe.speciesId, foe.format).then((k) => current && setFrom(k), () => undefined)
    return () => {
      current = false
    }
  }, [foe, converted])
  const ready = !!foe && !!kit && (!converted || (from?.speciesId === foe.speciesId && from.format === foe.format))
  const setup = useMemo<Setup | null>(
    () => (!ready || !foe || !kit ? null : converted ? withAbility(kit, convertSetup(foe, from!.rules, kit).setup) : foe),
    [ready, converted, foe, from, kit],
  )
  return { kit: setup ? kit : null, setup, missing: exists === false, converted }
}

/** Golpes de ataque escolhidos; sem nenhum, os que ele provavelmente usaria. */
function useMoves(kit: Kit | null, setup: Setup | null, extra: Fighter['extra']): { moves: Move[]; suggested: boolean } {
  return useMemo(() => {
    if (!kit || !setup) return { moves: [], suggested: false }
    const moves = chosenMoves(kit, setup.build, extra).filter((m, i, all) => all.findIndex((x) => x.id === m.id) === i)
    if (moves.length > 0) return { moves, suggested: false }
    return { moves: suggestMoves(kit, setup).flatMap((id) => (id ? (moveById(kit, id) ?? []) : [])), suggested: true }
  }, [kit, setup, extra])
}

/** Meus golpes no adversário e os dele em mim, com as condições da luta. */
export function DamageCalc({ kit, setup, extra, formatName, onMoves, onPicked, onChampions }: Omit<StepProps, 'onChange'> & {
  formatName: (key: string) => string
  onMoves: () => void
  /** O adversário mudou: o resultado volta para a vista. */
  onPicked: () => void
  onChampions: (() => void) | null
}) {
  const { t } = useTranslation()
  const supported = engineOf(kit.format) !== null
  if (!supported)
    return (
      <Callout tone="amber" icon="info">
        <p className="font-bold">{t('competitive.damage.notCovered', { format: formatName(kit.format) })}</p>
        <p className="mt-1">{t(`competitive.damage.notCoveredWhy.${kit.format}`)}</p>
        {onChampions && (
          <Button size="md" variant="secondary" icon="trophy" className="mt-2.5" onClick={onChampions}>
            {t('competitive.tryChampions')}
          </Button>
        )}
      </Callout>
    )
  return <Calculation {...{ kit, setup, extra, formatName, onMoves, onPicked }} />
}

function Calculation({ kit, setup, extra, formatName, onMoves, onPicked }: Omit<StepProps, 'onChange'> & { formatName: (key: string) => string; onMoves: () => void; onPicked: () => void }) {
  const { t } = useTranslation()
  const mobile = useIsMobile()
  const { calculator, failed } = useCalculator()
  const stored = usePreference('dex.calc')
  const battle = useMemo(() => readBattle(stored, kit.speciesId), [stored, kit.speciesId])
  const list = useSpeciesList(kit.format)
  const foe = useFoe(battle.foe, kit.format, list)
  const foeExtra = useExtra(foe.kit, foe.setup)
  const [direction, setDirection] = useState<'mine' | 'theirs'>('mine')
  const [picking, setPicking] = useState(false)
  const [step, setStep] = useState<string | null>(null)

  const save = (next: Partial<Battle>) => void setPreference('dex.calc', { ...battle, ...next })
  const field = useMemo(() => conditionsIn(kit.format, battle.field), [kit.format, battle.field])
  const me = useMemo<Fighter>(() => ({ kit, setup, extra, side: sideIn(kit, battle.mine.side, field.doubles) }), [kit, setup, extra, battle.mine.side, field.doubles])
  const other = useMemo<Fighter | null>(
    () => (foe.kit && foe.setup ? { kit: foe.kit, setup: foe.setup, extra: foeExtra, side: sideIn(foe.kit, battle.foeSide, field.doubles) } : null),
    [foe.kit, foe.setup, foeExtra, battle.foeSide, field.doubles],
  )
  const mine = useMoves(kit, setup, extra)
  const theirs = useMoves(foe.kit, foe.setup, foeExtra)
  const result = useMemo(
    () =>
      calculator && other
        ? {
            mine: calculator.duel(me, other, mine.moves, field),
            theirs: calculator.duel(other, me, theirs.moves, field),
            speeds: calculator.speeds(me, other, field),
          }
        : null,
    [calculator, me, other, mine, theirs, field],
  )

  const pick = (next: Foe) => {
    save({ foe: next, foeSide: freshSide() })
    setPicking(false)
    setStep(null)
    onPicked()
  }
  const swap = () => {
    setPicking(true)
    onPicked()
  }
  const setMine = (side: Partial<SideConditions>) => save({ mine: { speciesId: kit.speciesId, side: { ...battle.mine.side, ...side } } })
  const setTheirs = (side: Partial<SideConditions>) => save({ foeSide: { ...battle.foeSide, ...side } })
  const editFoe = (next: Setup) => save({ foe: { ...next, speciesId: battle.foe!.speciesId, name: battle.foe!.name } })

  if (failed)
    return (
      <Callout tone="red" icon="error">
        {t('common.error')}
      </Callout>
    )
  const choosing = !battle.foe || foe.missing || picking
  if (choosing)
    return (
      <FoePicker
        list={list}
        format={kit.format}
        level={kit.rules.fixedLevel ?? setup.build.level}
        formatName={formatName}
        notice={foe.missing && !picking ? t('competitive.damage.foeMissing', { format: formatName(kit.format) }) : null}
        onPick={pick}
        onCancel={battle.foe && !foe.missing ? () => setPicking(false) : null}
      />
    )
  if (!result || !other || !foe.kit || !foe.setup) return <p className="text-sm text-muted">{t('common.loading')}</p>

  const names = { mine: formInBattle(kit, setup, me.side).name, theirs: formInBattle(foe.kit, foe.setup, other.side).name }
  const lists = {
    mine: (
      <MoveList
        key="mine"
        duel={result.mine}
        target={names.theirs}
        suggested={mine.suggested}
        onHits={(id, n) => save({ field: { ...battle.field, hits: { ...battle.field.hits, [id]: n } } })}
        onChoose={onMoves}
      />
    ),
    theirs: (
      <MoveList
        key="theirs"
        duel={result.theirs}
        target={names.mine}
        suggested={theirs.suggested}
        onHits={(id, n) => save({ field: { ...battle.field, hits: { ...battle.field.hits, [id]: n } } })}
        onChoose={() => {
          setStep('moves')
          document.getElementById('dano-adversario')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }}
      />
    ),
  }
  const preset = presetOf(foe.kit, foe.setup)

  return (
    <div className="flex flex-col gap-3.5">
      <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3 sm:p-5">
        <div className="grid grid-cols-2 gap-2 sm:gap-3.5">
          <Corner fighter={me} hp={result.theirs.hp} label={t('competitive.damage.you')} onChange={setMine} />
          <Corner fighter={other} hp={result.mine.hp} label={t('competitive.damage.foe')} onChange={setTheirs} onSwap={swap} />
        </div>
        <SpeedLine speeds={result.speeds} names={names} />
        <ActiveConditions me={me} foe={other} names={names} field={field} />
        {foe.converted && <p className="text-[12.5px] text-muted">{t('competitive.damage.converted', { format: formatName(battle.foe!.format) })}</p>}
        {mobile ? (
          <>
            <Segmented
              value={direction}
              onChange={setDirection}
              className="[&>button]:min-h-9"
              options={[
                { value: 'mine', label: t('competitive.damage.mine') },
                { value: 'theirs', label: t('competitive.damage.theirs') },
              ]}
            />
            {lists[direction]}
          </>
        ) : (
          <div className="grid gap-5 lg:grid-cols-2">
            {(['mine', 'theirs'] as const).map((d) => (
              <div key={d} className="flex min-w-0 flex-col gap-2">
                <h3 className="font-display text-[15px] font-bold">{t(d === 'mine' ? 'competitive.damage.mineOn' : 'competitive.damage.theirsOn', { name: names.theirs })}</h3>
                {lists[d]}
              </div>
            ))}
          </div>
        )}
      </section>

      <ConditionsPanel
        me={me}
        foe={other}
        names={names}
        field={field}
        onField={(f) => save({ field: { ...battle.field, ...f } })}
        onMine={setMine}
        onFoe={setTheirs}
        onReset={() => save({ field: { ...battle.field, weather: null, terrain: null, doubles: false, crit: false, hits: {} }, foeSide: freshSide(), mine: { speciesId: kit.speciesId, side: freshSide() } })}
      />

      <div id="dano-adversario" className="scroll-mt-16 min-[760px]:scroll-mt-2">
        <StepEditor
          kit={foe.kit}
          setup={foe.setup}
          extra={foeExtra}
          onChange={editFoe}
          step={step ?? 'points'}
          onStep={setStep}
          movesKey={`${foe.kit.speciesId} ${foe.kit.format}`}
          label={t('competitive.damage.foeSteps')}
        >
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="mr-auto min-w-0 font-display text-lg font-bold [overflow-wrap:anywhere]">
              {t('competitive.damage.foeBuild', { name: names.theirs })}
              {battle.foe?.name && <span className="ml-1.5 text-sm font-semibold text-muted">{battle.foe.name}</span>}
            </h3>
            <Button size="md" variant="secondary" icon="swap_horiz" onClick={swap}>
              {t('competitive.damage.swap')}
            </Button>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-bold">{t('competitive.damage.presets')}</span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={preset === p}
                  onClick={() => editFoe(applyPreset(foe.kit!, foe.setup!, p))}
                  className={`min-h-11 cursor-pointer rounded-lg border px-2.5 py-1.5 text-left text-[13px] font-semibold ${preset === p ? 'border-accent bg-accent-soft' : 'border-line bg-bg hover:bg-surface2'}`}
                >
                  {t(`competitive.damage.preset.${p}`)}
                </button>
              ))}
            </div>
          </div>
        </StepEditor>
      </div>
    </div>
  )
}

/** Um dos dois lados: quem é, quanto tem de PS e em que forma está. */
function Corner({ fighter, hp, label, onChange, onSwap }: { fighter: Fighter; hp: { current: number; max: number }; label: string; onChange: (side: Partial<SideConditions>) => void; onSwap?: () => void }) {
  const { t } = useTranslation()
  const typeName = useTypeName()
  const { kit, setup, side } = fighter
  const form = formInBattle(kit, setup, side)
  const forms = battleForms(kit, setup).filter((f) => !['aegislashblade', 'terapagosstellar'].includes(f.key))
  const item = kit.items.find((i) => i.id === setup.build.item)?.name
  const ability = kit.rules.abilities && setup.build.ability === null && form.from.length === 0
  const head = (
    <>
      <BuildSprite kit={kit} setup={setup} view={{ battleForm: form.formId || null, tera: side.tera }} className="h-14 w-14 sm:h-20 sm:w-20" />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-[11.5px] font-semibold text-muted">
          {label}
          {onSwap && <Icon name="swap_horiz" className="text-[16px]" />}
        </span>
        <span className="block text-[14.5px] leading-tight font-bold [overflow-wrap:anywhere] sm:text-base">{form.name}</span>
        <span className="block truncate text-[12px] text-muted">
          {hp.current === hp.max ? hp.max : `${hp.current}/${hp.max}`} {t('competitive.short.hp')}
          {item && ` · ${item}`}
        </span>
      </span>
    </>
  )
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-lg bg-surface2 p-1.5 sm:p-2.5">
      {onSwap ? (
        <button type="button" onClick={onSwap} aria-label={t('competitive.damage.swapNamed', { name: form.name })} className="flex min-w-0 cursor-pointer items-center gap-1.5 text-left">
          {head}
        </button>
      ) : (
        <div className="flex min-w-0 items-center gap-1.5">{head}</div>
      )}
      {(forms.length > 0 || kit.rules.tera || kit.rules.dynamax) && (
        <div className="flex flex-wrap gap-1.5">
          {forms.map((f) => (
            <Chip key={f.formId} on={side.form === f.formId} onClick={() => onChange({ form: side.form === f.formId ? null : f.formId })}>
              {f.name.replace(`${kit.speciesName}-`, '').replace(/-/g, ' ')}
            </Chip>
          ))}
          {kit.rules.tera && setup.build.tera && (
            <Chip on={side.tera} onClick={() => onChange({ tera: !side.tera })}>
              Tera {typeName(teraType(kit, setup))}
            </Chip>
          )}
          {kit.rules.dynamax && (
            <Chip on={side.dynamax} onClick={() => onChange({ dynamax: !side.dynamax })}>
              {setup.build.gigantamax ? 'Gigantamax' : 'Dynamax'}
            </Chip>
          )}
        </div>
      )}
      {ability && <span className="text-[12px] text-warn">{t('competitive.damage.noAbility')}</span>}
    </div>
  )
}

export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`touch-hit min-h-8 cursor-pointer rounded-lg border px-2.5 text-[13px] font-semibold ${on ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-bg text-ink hover:bg-surface'}`}
    >
      {children}
    </button>
  )
}

function SpeedLine({ speeds: [mine, theirs], names }: { speeds: [number, number]; names: { mine: string; theirs: string } }) {
  const { t } = useTranslation()
  const key = mine > theirs ? 'youFirst' : mine < theirs ? 'foeFirst' : 'sameSpeed'
  return (
    <p className="flex items-center gap-1.5 text-[13.5px]">
      <Icon name="speed" className={`text-[19px] ${mine > theirs ? 'text-ok' : mine < theirs ? 'text-bad' : 'text-muted'}`} />
      <span className="min-w-0 flex-1">
        <span className="font-bold">{t(`competitive.damage.${key}`, { name: names.theirs })}</span>{' '}
        <span className="text-muted">{t('competitive.damage.speeds', { mine, theirs })}</span>
      </span>
    </p>
  )
}
