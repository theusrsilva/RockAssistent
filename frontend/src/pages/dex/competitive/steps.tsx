import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Callout, Field, Icon, inputClass, selectClass, Toggle } from '../../../components/ui'
import { battleStats, formById, moveById, moveType } from '../../../lib/competitive/analysis'
import { startIvs, startPoints, withForm, withItem } from '../../../lib/competitive/build'
import { ATK, NATURES, SPA, SPD, HP, STATS, isShinyByDvs, natureEffect, pointsLeft, setIv, setPoint, shinyDvs } from '../../../lib/competitive/stats'
import type { Build, Catalog, Kit, Move, Setup } from '../../../lib/competitive/types'
import { TypeBadge, useTypeName } from '../TypeBadge'
import { PickList } from './PickList'

export interface StepProps {
  kit: Kit
  setup: Setup
  extra: Catalog | null
  onChange: (setup: Setup) => void
}

const change = (setup: Setup, build: Partial<Build>): Setup => ({ ...setup, build: { ...setup.build, ...build } })

/** Os itens que mais aparecem nas batalhas, no começo da lista. */
const common = [
  'leftovers', 'lifeorb', 'choiceband', 'choicespecs', 'choicescarf', 'focussash', 'assaultvest', 'heavydutyboots', 'rockyhelmet',
  'sitrusberry', 'lumberry', 'eviolite', 'expertbelt', 'clearamulet', 'covertcloak', 'boosterenergy', 'loadeddice', 'airballoon',
  'weaknesspolicy', 'safetygoggles', 'blacksludge', 'mentalherb', 'whiteherb', 'flameorb', 'toxicorb', 'lightclay',
]

export function ItemStep({ kit, setup, onChange, onDone }: StepProps & { onDone: () => void }) {
  const { t } = useTranslation()
  const items = useMemo(() => {
    // Dele = o que uma forma pede (pedra da Mega, prato...) ou o que o efeito diz ser para ele (Light Ball).
    const special = (effect: string) => /^(\(.*\) )?(If|Can only be) held by /.test(effect)
    const words = (text: string) => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `
    const own = new Set([
      ...kit.forms.flatMap((f) => f.items),
      ...kit.items.filter((i) => special(i.effect) && words(i.effect).includes(words(kit.speciesName))).map((i) => i.id),
    ])
    const rank = (id: string) => (own.has(id) ? -1 : common.includes(id) ? common.indexOf(id) : common.length)
    // Pedra de Mega e prato de outra espécie só fazem efeito nela: saem da lista.
    return kit.items
      .filter((i) => own.has(i.id) || !special(i.effect) || i.id === setup.build.item)
      .map((i) => ({ ...i, own: own.has(i.id) }))
      .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name))
  }, [kit, setup.build.item])

  return (
    <PickList
      items={items}
      selected={[setup.build.item]}
      searchLabel={t('competitive.searchItem')}
      searchText={(i) => `${i.name} ${i.effect}`}
      onPick={(id) => {
        const next = id === setup.build.item ? null : id
        onChange(withItem(kit, setup, next))
        if (next) onDone()
      }}
      renderRow={(i) => (
        <>
          <span className="flex flex-wrap items-center gap-1.5 font-semibold">
            {i.name}
            {i.own && <Badge tone="accent">{t('competitive.madeFor', { name: kit.speciesName })}</Badge>}
          </span>
          <span className="block text-[12.5px] text-muted">{i.effect}</span>
        </>
      )}
    />
  )
}

export function AbilityStep({ kit, setup, extra, onChange, onDone }: StepProps & { onDone: () => void }) {
  const { t } = useTranslation()
  const form = formById(kit, setup.formId)
  const text = (id: number) => [...kit.abilities, ...(extra?.abilities ?? [])].find((a) => a.id === id)
  const own = form.abilities
  const foreign = setup.build.ability !== null && !own.some((a) => a.id === setup.build.ability) ? [{ id: setup.build.ability, hidden: false }] : []
  return (
    <div className="flex flex-col gap-2">
      {[...own, ...foreign].map((a) => {
        const on = setup.build.ability === a.id
        return (
          <button
            key={a.id}
            type="button"
            aria-pressed={on}
            onClick={() => {
              onChange(change(setup, { ability: on ? null : a.id }))
              if (!on) onDone()
            }}
            className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm ${on ? 'border-accent bg-accent-soft' : 'border-line bg-bg hover:bg-surface2'}`}
          >
            <Icon name={on ? 'check_circle' : 'radio_button_unchecked'} filled={on} className={`text-[18px] ${on ? 'text-accent' : 'text-line'}`} />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-1.5 font-semibold">
                {text(a.id)?.name ?? `#${a.id}`}
                {a.hidden && <Badge tone="violet">{t('dex.ability.hidden')}</Badge>}
                {foreign.some((f) => f.id === a.id) && <Badge tone="amber">{t('competitive.unusual')}</Badge>}
              </span>
              <span className="block text-[12.5px] text-muted">{text(a.id)?.effect}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

type MoveSort = 'power' | 'name' | 'type'

export function MovesStep({ kit, setup, extra, onChange, onDone }: StepProps & { onDone: () => void }) {
  const { t } = useTranslation()
  const typeName = useTypeName()
  const { build } = setup
  const form = formById(kit, setup.formId)
  const firstEmpty = build.moves.indexOf(0)
  const [slot, setSlot] = useState(firstEmpty < 0 ? 0 : firstEmpty)
  const [cls, setCls] = useState('')
  const [sort, setSort] = useState<MoveSort>('power')
  const moves = useMemo(() => {
    const learned = new Set([...form.moves, ...form.olderMoves])
    const stab = (m: Move) => (form.types.includes(m.type) ? 1 : 0)
    return kit.moves
      .filter((m) => learned.has(m.id) && (!cls || (cls === 'stab' ? m.class !== 'status' && stab(m) : m.class === cls)))
      .sort((a, b) =>
        sort === 'power'
          ? (b.power ?? 0) - (a.power ?? 0) || a.name.localeCompare(b.name)
          : sort === 'type'
            ? a.type.localeCompare(b.type) || (b.power ?? 0) - (a.power ?? 0)
            : a.name.localeCompare(b.name),
      )
  }, [kit, form, cls, sort])
  const className = (m: Move) => t(`dex.class.${m.class}`, { defaultValue: m.class })

  const pick = (id: number) => {
    const at = build.moves.indexOf(id)
    const next = [...build.moves]
    if (at >= 0) {
      next[at] = 0
      setSlot(at)
      return onChange(change(setup, { moves: next }))
    }
    next[slot] = id
    onChange(change(setup, { moves: next }))
    const empty = next.indexOf(0)
    if (empty >= 0) setSlot(empty)
    else if (build.moves.includes(0)) onDone()
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2" role="radiogroup" aria-label={t('competitive.slots')}>
        {build.moves.map((id, i) => {
          const m = id ? moveById(kit, id, extra) : undefined
          return (
            <div key={i} className={`flex min-w-0 items-center rounded-lg border ${slot === i ? 'border-accent bg-accent-soft' : 'border-line bg-bg'}`}>
              <button
                type="button"
                role="radio"
                aria-checked={slot === i}
                onClick={() => setSlot(i)}
                className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-2 px-2.5 py-1.5 text-left text-sm"
              >
                <span className="font-mono text-xs text-muted">{i + 1}</span>
                <span className={`min-w-0 flex-1 truncate ${m ? 'font-semibold' : 'text-muted'}`}>{id ? (m?.name ?? `#${id}`) : t('competitive.emptySlot')}</span>
                {m && <TypeBadge type={moveType(kit, build, m)} small />}
              </button>
              {id > 0 && (
                <button
                  type="button"
                  aria-label={t('competitive.removeMove', { move: m?.name ?? id })}
                  onClick={() => pick(id)}
                  className="touch-hit flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center text-muted hover:text-ink"
                >
                  <Icon name="close" className="text-[18px]" />
                </button>
              )}
            </div>
          )
        })}
      </div>
      <PickList
        items={moves}
        selected={build.moves}
        searchLabel={t('competitive.searchMove')}
        searchText={(m) => `${m.name} ${typeName(m.type)} ${m.type} ${className(m)} ${m.effect}`}
        onPick={pick}
        toolbar={
          <div className="flex w-full gap-2 sm:w-auto">
            <select aria-label={t('competitive.moveFilter')} className={`${selectClass} sm:w-36!`} value={cls} onChange={(e) => setCls(e.target.value)}>
              <option value="">{t('competitive.allMoves')}</option>
              <option value="stab">{t('competitive.stabMoves')}</option>
              {['physical', 'special', 'status'].map((c) => (
                <option key={c} value={c}>
                  {t(`dex.class.${c}`)}
                </option>
              ))}
            </select>
            <select aria-label={t('competitive.moveSort')} className={`${selectClass} sm:w-36!`} value={sort} onChange={(e) => setSort(e.target.value as MoveSort)}>
              {(['power', 'name', 'type'] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`competitive.sort.${s}`)}
                </option>
              ))}
            </select>
          </div>
        }
        renderRow={(m) => (
          <>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold">{m.name}</span>
              <TypeBadge type={m.type} small />
              {form.olderMoves.includes(m.id) && <Badge tone="sky">{t('competitive.older')}</Badge>}
              <span className="text-xs text-muted">
                {className(m)}
                {m.class !== 'status' && ` · ${t('competitive.power')} ${m.power ?? '—'}`}
                {` · ${m.accuracy ? `${m.accuracy}%` : t('competitive.neverMisses')}`}
                {kit.rules.pp && m.pp ? ` · ${m.pp} PP` : ''}
                {m.priority !== 0 && ` · ${t('competitive.priority')} ${m.priority > 0 ? '+' : ''}${m.priority}`}
              </span>
            </span>
            <span className="block text-[12.5px] text-muted">{m.effect}</span>
          </>
        )}
      />
    </div>
  )
}

export function PointsStep({ kit, setup, onChange }: StepProps) {
  const { t } = useTranslation()
  const { rules } = kit
  const { build } = setup
  const form = formById(kit, setup.formId)
  const { raw } = battleStats(kit, build, form)
  const left = pointsLeft(rules, build.points)
  const effect = rules.natures ? natureEffect(build.nature) : null
  const classic = rules.stats === 'classic'
  const step = rules.stats === 'modern' ? 4 : 1
  const statName = (i: number) => (classic && i === SPA ? t('competitive.special') : t(`dex.stats.${STATS[i]}`))
  const rows = STATS.map((_, i) => i).filter((i) => !(classic && i === SPD))

  return (
    <div className="flex flex-col gap-4">
      <p className="text-[13px] text-muted">{t(`competitive.system.${rules.stats}`)}</p>
      {rules.natures && (
        <Field label={t('competitive.nature')}>
          <select className={`${selectClass} sm:max-w-md`} value={build.nature ?? 'serious'} onChange={(e) => onChange(change(setup, { nature: e.target.value }))}>
            {[...NATURES]
              .sort((a, b) => a.localeCompare(b))
              .map((n) => {
                const e = natureEffect(n)
                return (
                  <option key={n} value={n}>
                    {n.charAt(0).toUpperCase() + n.slice(1)}{' '}
                    {e ? `(+${t(`dex.stats.${STATS[e.up]}`)}, −${t(`dex.stats.${STATS[e.down]}`)})` : `(${t('competitive.neutral')})`}
                  </option>
                )
              })}
          </select>
        </Field>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-bold">{t(`competitive.pointsName.${rules.stats}`)}</span>
        {left !== null && (
          <Badge tone={left < 0 ? 'red' : left === 0 ? 'emerald' : 'slate'}>
            {left < 0 ? t('competitive.overBy', { n: -left }) : left === 0 ? t('competitive.allSpent') : t('competitive.left', { n: left, total: rules.pointsTotal })}
          </Badge>
        )}
        <span className="flex-1" />
        <Button size="sm" variant="ghost" icon="restart_alt" onClick={() => onChange(change(setup, { points: startPoints(rules), ivs: startIvs(rules) }))}>
          {t('competitive.resetPoints')}
        </Button>
      </div>
      <div className="flex flex-col gap-3.5">
        {rows.map((i) => (
          <div key={i} className="flex flex-col gap-1">
            <div className="flex items-baseline gap-2 text-sm">
              <span className="flex-1 font-semibold">
                {statName(i)}
                {effect?.up === i && <span className="ml-1.5 text-ok">▲ {t('competitive.nature')}</span>}
                {effect?.down === i && <span className="ml-1.5 text-bad">▼ {t('competitive.nature')}</span>}
              </span>
              <span className="text-xs text-muted">{t('competitive.base')} {form.stats[i]}</span>
              <span className="w-10 text-right font-mono font-bold">{raw[i]}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <input
                type="range"
                aria-label={`${statName(i)}: ${t(`competitive.pointsName.${rules.stats}`)}`}
                min={0}
                max={rules.pointsPerStat}
                step={step}
                value={build.points[i]}
                onChange={(e) => onChange(change(setup, { points: setPoint(rules, build.points, i, Number(e.target.value)) }))}
                className="h-9 min-w-0 flex-1 accent-(--tr-accent)"
              />
              <NumberBox
                label={`${statName(i)}: ${t(`competitive.pointsName.${rules.stats}`)}`}
                max={rules.pointsPerStat}
                value={build.points[i]}
                wide={classic}
                onChange={(v) => onChange(change(setup, { points: setPoint(rules, build.points, i, v) }))}
              />
              {rules.ivMax > 0 && (
                <label className="flex items-center gap-1 text-xs font-semibold text-muted">
                  {classic ? 'DV' : 'IV'}
                  <NumberBox
                    label={`${statName(i)}: ${classic ? 'DV' : 'IV'}`}
                    max={rules.ivMax}
                    value={build.ivs[i]}
                    disabled={classic && i === HP}
                    onChange={(v) => onChange(change(setup, withDvs(kit, build, setIv(rules, build.ivs, i, v))))}
                  />
                </label>
              )}
            </div>
          </div>
        ))}
      </div>
      {rules.ivMax > 0 && !classic && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" onClick={() => onChange(change(setup, { ivs: setIv(rules, build.ivs, ATK, build.ivs[ATK] === 0 ? 31 : 0) }))}>
            {build.ivs[ATK] === 0 ? t('competitive.atkIvBack') : t('competitive.atkIvZero')}
          </Button>
        </div>
      )}
    </div>
  )
}

/** Gen 2: o shiny acompanha os DVs. */
const withDvs = (kit: Kit, build: Build, ivs: number[]): Partial<Build> =>
  kit.rules.stats === 'classic' ? { ivs, shiny: kit.rules.shiny && isShinyByDvs(ivs) } : { ivs, shiny: build.shiny }

function NumberBox({ label, value, max, onChange, wide = false, disabled = false }: { label: string; value: number; max: number; onChange: (v: number) => void; wide?: boolean; disabled?: boolean }) {
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={label}
      min={0}
      max={max}
      disabled={disabled}
      value={String(value)}
      onFocus={(e) => e.target.select()}
      onChange={(e) => onChange(Number(e.target.value))}
      className={`${inputClass} ${wide ? 'w-[76px]!' : 'w-[58px]!'} h-9! px-1.5! text-center font-mono text-sm! [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none`}
    />
  )
}

export function DetailsStep({ kit, setup, onChange }: StepProps) {
  const { t } = useTranslation()
  const typeName = useTypeName()
  const { rules } = kit
  const { build } = setup
  const form = formById(kit, setup.formId)
  const own = kit.forms.filter((f) => f.from.length === 0)
  const classic = rules.stats === 'classic'
  const [level, setLevel] = useState<string | null>(null)

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3.5 sm:grid-cols-2">
        {own.length > 1 && (
          <Field label={t('competitive.form')}>
            <select className={selectClass} value={form.formId} onChange={(e) => onChange(withForm(kit, setup, Number(e.target.value)))}>
              {own.map((f) => (
                <option key={f.formId} value={f.formId}>
                  {f.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={t('competitive.nickname')}>
          <input className={inputClass} maxLength={12} placeholder={kit.speciesName} value={build.nickname ?? ''} onChange={(e) => onChange(change(setup, { nickname: e.target.value || null }))} />
        </Field>
        <Field label={t('competitive.level')} help={rules.fixedLevel ? t('competitive.levelFixed', { n: rules.fixedLevel }) : undefined}>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={100}
            className={inputClass}
            disabled={rules.fixedLevel !== null}
            value={level ?? String(build.level)}
            onChange={(e) => {
              setLevel(e.target.value)
              const n = Math.floor(Number(e.target.value))
              if (n >= 1 && n <= 100) onChange(change(setup, { level: n }))
            }}
            onBlur={() => setLevel(null)}
          />
        </Field>
        {rules.genders && (
          <Field label={t('competitive.gender')}>
            {form.genders.length === 0 ? (
              <span className="flex h-11 items-center text-muted">{t('competitive.genderless')}</span>
            ) : (
              <select
                className={selectClass}
                value={form.genders.length === 1 ? form.genders[0] : (build.gender ?? '')}
                disabled={form.genders.length === 1}
                onChange={(e) => onChange(change(setup, { gender: (e.target.value || null) as Build['gender'] }))}
              >
                {form.genders.length > 1 && <option value="">{t('competitive.anyGender')}</option>}
                {form.genders.map((g) => (
                  <option key={g} value={g}>
                    {t(`competitive.${g}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        {rules.tera && (
          <Field label={t('competitive.tera')}>
            <select className={selectClass} value={build.tera ?? form.types[0]} onChange={(e) => onChange(change(setup, { tera: e.target.value }))}>
              {[...kit.types, 'stellar'].map((x) => (
                <option key={x} value={x}>
                  {typeName(x)}
                </option>
              ))}
            </select>
          </Field>
        )}
        {rules.dynamax && (
          <Field label={t('competitive.dynamaxLevel')}>
            <select className={selectClass} value={build.dynamaxLevel ?? 10} onChange={(e) => onChange(change(setup, { dynamaxLevel: Number(e.target.value) }))}>
              {Array.from({ length: 11 }, (_, n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {rules.shiny && (
        <Toggle
          on={build.shiny}
          label={t('competitive.shiny')}
          onChange={(on) => onChange(change(setup, classic ? { shiny: on, ivs: shinyDvs(on) } : { shiny: on }))}
        />
      )}
      {rules.dynamax && form.gigantamax && (
        <Toggle on={build.gigantamax} label={t('competitive.gigantamax')} onChange={(on) => onChange(change(setup, { gigantamax: on }))} />
      )}
      {classic && rules.shiny && <Callout icon="info">{t('competitive.gen2Dvs')}</Callout>}
    </div>
  )
}
