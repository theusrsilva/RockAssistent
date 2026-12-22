import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Field, Segmented, selectClass, useIsMobile } from '../../../components/ui'
import { abilityOf } from '../../../lib/competitive/analysis'
import {
  SUPREME_OVERLORD, battleOptions, formInBattle, hasSwitch, type Conditions, type SideConditions, type Status, type Terrain, type Weather,
} from '../../../lib/competitive/battle'
import type { Fighter } from '../../../lib/competitive/damage'
import { ATK, DEF, SPA, SPD, SPE, STATS } from '../../../lib/competitive/stats'
import { Chip } from './DamageCalc'

type Tab = 'field' | 'mine' | 'foe'

/** O que está ligado, junto do resultado: as condições ficam guardadas, e sem isto um Reflect esquecido passaria despercebido. */
export function ActiveConditions({ me, foe, names, field }: { me: Fighter; foe: Fighter; names: { mine: string; theirs: string }; field: Conditions }) {
  const { t } = useTranslation()
  const { special } = battleOptions(me.kit.format)
  const ofSide = ({ kit, setup, side }: Fighter) => {
    const ability = kit.rules.abilities ? abilityOf(setup.build, formInBattle(kit, setup, side)) : null
    return [
      side.hp < 1 && t('competitive.damage.hp', { n: Math.round(side.hp * 100) }),
      side.status && t(`competitive.damage.statuses.${side.status}`),
      ...[ATK, DEF, SPA, SPD, SPE].filter((i) => side.boosts[i] !== 0 && !(special && i === SPD)).map((i) =>
        `${special && i === SPA ? t('competitive.special') : t(`competitive.short.${STATS[i]}`)} ${side.boosts[i] > 0 ? '+' : '−'}${Math.abs(side.boosts[i])}`),
      ...(['reflect', 'lightScreen', 'auroraVeil', 'tailwind', 'helpingHand'] as const).filter((f) => side[f]).map((f) => t(`competitive.damage.flags.${f}`)),
      side.abilityOn && hasSwitch(ability, kit.format) && t('competitive.damage.abilityOn', { name: kit.abilities.find((a) => a.id === ability)?.name ?? '' }),
      ability === SUPREME_OVERLORD && side.fainted > 0 && `${t('competitive.damage.fainted')}: ${side.fainted}`,
    ].filter(Boolean).join(', ')
  }
  const inField = [
    field.weather && t(`competitive.damage.weathers.${field.weather.replace(' ', '')}`),
    field.terrain && `${t('competitive.damage.terrain')}: ${t(`competitive.damage.terrains.${field.terrain}`)}`,
    field.doubles && t('competitive.damage.doubles'),
    field.crit && t('competitive.damage.crit'),
  ].filter(Boolean)
  const [mine, theirs] = [ofSide(me), ofSide(foe)]
  const parts = [...inField, mine && `${names.mine}: ${mine}`, theirs && `${names.theirs}: ${theirs}`].filter(Boolean)
  if (parts.length === 0) return null
  return (
    <p className="text-[13px] text-warn">
      <b>{t('competitive.damage.active')}</b> {parts.join(' · ')}
    </p>
  )
}

/** Clima, terreno, estágios, status... No celular uma parte por vez; no PC, as três lado a lado. */
export function ConditionsPanel({ me, foe, names, field, onField, onMine, onFoe, onReset }: {
  me: Fighter
  foe: Fighter
  names: { mine: string; theirs: string }
  field: Conditions
  onField: (field: Partial<Conditions>) => void
  onMine: (side: Partial<SideConditions>) => void
  onFoe: (side: Partial<SideConditions>) => void
  onReset: () => void
}) {
  const { t } = useTranslation()
  const mobile = useIsMobile()
  const [tab, setTab] = useState<Tab>('field')
  const parts: Record<Tab, ReactNode> = {
    field: <FieldPart format={me.kit.format} field={field} onChange={onField} />,
    mine: <SidePart fighter={me} doubles={field.doubles} onChange={onMine} />,
    foe: <SidePart fighter={foe} doubles={field.doubles} onChange={onFoe} />,
  }
  const labels: Record<Tab, string> = { field: t('competitive.damage.field'), mine: names.mine, foe: names.theirs }
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3.5 sm:p-5">
      <div className="flex items-center gap-2">
        <h3 className="mr-auto font-display text-lg font-bold">{t('competitive.damage.conditions')}</h3>
        <Button size="sm" variant="ghost" icon="restart_alt" onClick={onReset}>
          {t('common.clear')}
        </Button>
      </div>
      {mobile ? (
        <>
          <Segmented
            value={tab}
            onChange={setTab}
            className="[&>button]:min-h-9 [&>button]:min-w-0 [&>button]:truncate [&>button]:px-1.5"
            options={[
              { value: 'field', label: labels.field },
              { value: 'mine', label: t('competitive.damage.you') },
              { value: 'foe', label: t('competitive.damage.foe') },
            ]}
          />
          {parts[tab]}
        </>
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          {(['field', 'mine', 'foe'] as const).map((k) => (
            <div key={k} className="flex min-w-0 flex-col gap-2.5">
              <h4 className="text-sm font-bold text-muted">{labels[k]}</h4>
              {parts[k]}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function FieldPart({ format, field, onChange }: { format: string; field: Conditions; onChange: (field: Partial<Conditions>) => void }) {
  const { t } = useTranslation()
  const options = battleOptions(format)
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5 empty:hidden">
        {options.weathers.length > 0 && (
          <Field label={t('competitive.damage.weather')}>
            <select className={selectClass} value={field.weather ?? ''} onChange={(e) => onChange({ weather: (e.target.value || null) as Weather | null })}>
              <option value="">{t('competitive.damage.none')}</option>
              {options.weathers.map((w) => (
                <option key={w} value={w}>
                  {t(`competitive.damage.weathers.${w.replace(' ', '')}`)}
                </option>
              ))}
            </select>
          </Field>
        )}
        {options.terrains.length > 0 && (
          <Field label={t('competitive.damage.terrain')}>
            <select className={selectClass} value={field.terrain ?? ''} onChange={(e) => onChange({ terrain: (e.target.value || null) as Terrain | null })}>
              <option value="">{t('competitive.damage.none')}</option>
              {options.terrains.map((w) => (
                <option key={w} value={w}>
                  {t(`competitive.damage.terrains.${w}`)}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {options.doubles && (
          <Chip on={field.doubles} onClick={() => onChange({ doubles: !field.doubles })}>
            {t('competitive.damage.doubles')}
          </Chip>
        )}
        <Chip on={field.crit} onClick={() => onChange({ crit: !field.crit })}>
          {t('competitive.damage.crit')}
        </Chip>
      </div>
      {field.doubles && <p className="text-[12.5px] text-muted">{t('competitive.damage.doublesHelp')}</p>}
    </div>
  )
}

function SidePart({ fighter: { kit, setup, side }, doubles, onChange }: { fighter: Fighter; doubles: boolean; onChange: (side: Partial<SideConditions>) => void }) {
  const { t } = useTranslation()
  const options = battleOptions(kit.format)
  const ability = kit.rules.abilities ? abilityOf(setup.build, formInBattle(kit, setup, side)) : null
  const abilityName = kit.abilities.find((a) => a.id === ability)?.name ?? ''
  const boost = (stat: number, by: number) => onChange({ boosts: side.boosts.map((b, i) => (i === stat ? Math.max(-6, Math.min(6, b + by)) : b)) })
  const flags = [
    'reflect', 'lightScreen', ...(options.auroraVeil ? ['auroraVeil'] : []), ...(options.tailwind ? ['tailwind'] : []), ...(doubles ? ['helpingHand'] : []),
  ] as ('reflect' | 'lightScreen' | 'auroraVeil' | 'tailwind' | 'helpingHand')[]
  const percent = Math.max(1, Math.round(side.hp * 100))
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2.5">
        <Field label={t('competitive.damage.hp', { n: percent })}>
          <input
            type="range"
            min={1}
            max={100}
            value={percent}
            onChange={(e) => onChange({ hp: Number(e.target.value) / 100 })}
            className="h-11 w-full min-w-0 accent-(--tr-accent)"
          />
        </Field>
        <Field label={t('competitive.damage.status')}>
          <select className={selectClass} value={side.status ?? ''} onChange={(e) => onChange({ status: (e.target.value || null) as Status | null })}>
            <option value="">{t('competitive.damage.healthy')}</option>
            {options.statuses.map((s) => (
              <option key={s} value={s}>
                {t(`competitive.damage.statuses.${s}`)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="flex flex-col gap-1">
        <span className="text-sm font-bold">{t('competitive.damage.stages')}</span>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))] gap-1.5">
          {[ATK, DEF, SPA, SPD, SPE]
            .filter((i) => !(options.special && i === SPD))
            .map((i) => {
              const name = options.special && i === SPA ? t('competitive.special') : t(`competitive.short.${STATS[i]}`)
              const b = side.boosts[i]
              return (
                <div key={i} className="flex items-center rounded-lg border border-line bg-bg" role="group" aria-label={name}>
                  <StageButton label={t('competitive.damage.lower', { stat: name })} disabled={b <= -6} onClick={() => boost(i, -1)}>
                    −
                  </StageButton>
                  <span className="min-w-0 flex-1 truncate text-center text-[13px]">
                    {name} <span className={`font-mono font-bold ${b > 0 ? 'text-ok' : b < 0 ? 'text-bad' : ''}`}>{b > 0 ? `+${b}` : b}</span>
                  </span>
                  <StageButton label={t('competitive.damage.raise', { stat: name })} disabled={b >= 6} onClick={() => boost(i, 1)}>
                    +
                  </StageButton>
                </div>
              )
            })}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {flags.map((f) => (
          <Chip key={f} on={side[f]} onClick={() => onChange({ [f]: !side[f] })}>
            {t(`competitive.damage.flags.${f}`)}
          </Chip>
        ))}
        {hasSwitch(ability, kit.format) && (
          <Chip on={side.abilityOn} onClick={() => onChange({ abilityOn: !side.abilityOn })}>
            {t('competitive.damage.abilityOn', { name: abilityName })}
          </Chip>
        )}
      </div>
      {ability === SUPREME_OVERLORD && (
        <Field label={t('competitive.damage.fainted')}>
          <select className={selectClass} value={side.fainted} onChange={(e) => onChange({ fainted: Number(e.target.value) })}>
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </Field>
      )}
    </div>
  )
}

function StageButton({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} disabled={disabled} onClick={onClick} className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center text-lg font-bold text-ink hover:bg-surface2 disabled:cursor-default disabled:opacity-35">
      {children}
    </button>
  )
}
