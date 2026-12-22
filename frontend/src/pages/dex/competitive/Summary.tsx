import { useTranslation } from 'react-i18next'
import { Icon, Segmented, Toggle } from '../../../components/ui'
import { spriteUrl } from '../../../lib/api'
import {
  abilityOf, battleForms, battleStats, chosenMoves, coverage, damagingMoves, defenseChart, defenseTypes, dynamaxHp, formById, moveType, reviewNotes,
  type BattleStats,
} from '../../../lib/competitive/analysis'
import { STATS, calcStats, natureEffect } from '../../../lib/competitive/stats'
import type { Build, Catalog, Form, Kit, Setup } from '../../../lib/competitive/types'
import { formatMultiplier } from '../../../lib/dex'
import { TypeBadge, TypeList, useTypeName } from '../TypeBadge'

/** Como olhar a montagem: na forma de batalha (Mega...) e com a Tera ativa. */
export interface View {
  battleForm: number | null
  tera: boolean
}

export const viewedForm = (kit: Kit, setup: Setup, view: View): Form =>
  battleForms(kit, setup).find((f) => f.formId === view.battleForm) ?? formById(kit, setup.formId)

export function BuildSprite({ kit, setup, view, className }: { kit: Kit; setup: Setup; view: View; className: string }) {
  const form = viewedForm(kit, setup, view)
  return <img src={spriteUrl(kit.speciesId, { shiny: setup.build.shiny, form: form.formId || undefined })} alt="" className={`shrink-0 [image-rendering:pixelated] ${className}`} />
}

/** Barra cheia = um atributo muito alto no formato (base 180 bem treinada). */
const scaleOf = (kit: Kit, build: Build) => {
  const { stats, pointsPerStat, ivMax } = kit.rules
  const six = (v: number) => Array<number>(6).fill(v)
  return calcStats(stats, six(180), { level: build.level, points: six(pointsPerStat), ivs: six(ivMax), nature: 'serious' })
}

export const barColor = (ratio: number) => (ratio >= 0.6 ? 'bg-ok' : ratio >= 0.38 ? 'bg-accent' : 'bg-warn')

function StatBars({ kit, build, stats }: { kit: Kit; build: Build; stats: BattleStats }) {
  const { t } = useTranslation()
  const scale = scaleOf(kit, build)
  const nature = kit.rules.natures ? natureEffect(build.nature) : null
  return (
    <div className="flex flex-col gap-1.5">
      {STATS.map((key, i) => {
        const ratio = Math.min(1, stats.final[i] / scale[i])
        const changed = stats.final[i] !== stats.raw[i]
        return (
          <div key={key} className="flex items-center gap-2 text-sm">
            <span className="w-26 shrink-0 text-[13px] font-semibold">
              {t(`dex.stats.${key}`)}
              {nature?.up === i && <span className="ml-1 text-ok" title={t('competitive.natureUp')}>▲</span>}
              {nature?.down === i && <span className="ml-1 text-bad" title={t('competitive.natureDown')}>▼</span>}
            </span>
            <span className="w-9 shrink-0 text-right font-mono font-bold">{stats.final[i]}</span>
            <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface2">
              <div className={`h-full rounded-full transition-[width] duration-200 ${barColor(ratio)}`} style={{ width: `${ratio * 100}%` }} />
            </div>
            {changed && <span className="shrink-0 text-[11.5px] text-muted">{t('competitive.without', { n: stats.raw[i] })}</span>}
          </div>
        )
      })}
    </div>
  )
}

/** Tipos agrupados pelo multiplicador. */
export function TypeRow({ label, types, empty }: { label: string; types: { type: string; title?: string; mark?: boolean }[]; empty?: string }) {
  return (
    <div className="flex items-start gap-2.5 text-sm">
      <span className="w-26 shrink-0 pt-0.5 text-[13px] font-semibold text-muted">{label}</span>
      <span className="flex min-w-0 flex-1 flex-wrap gap-1">
        {types.map((x) => (
          <span key={x.type} title={x.title} className="inline-flex items-center gap-0.5">
            <TypeBadge type={x.type} small />
            {x.mark && <span className="text-muted">*</span>}
          </span>
        ))}
        {types.length === 0 && <span className="text-muted">{empty ?? '—'}</span>}
      </span>
    </div>
  )
}

/** "Este Pokémon funciona?": como ele fica, o que aguenta, contra quem bate forte e o que vale conferir. */
export function Summary({ kit, setup, extra, view, onView }: { kit: Kit; setup: Setup; extra: Catalog | null; view: View; onView: (view: View) => void }) {
  const { t } = useTranslation()
  const typeName = useTypeName()
  const { build } = setup
  const { rules } = kit
  const form = viewedForm(kit, setup, view)
  const others = battleForms(kit, setup)
  const tera = view.tera && rules.tera
  const stats = battleStats(kit, build, form)
  const moves = chosenMoves(kit, build, extra)
  const ability = abilityOf(build, form)
  const abilityText = [...kit.abilities, ...(extra?.abilities ?? [])].find((a) => a.id === ability)
  const item = kit.items.find((i) => i.id === build.item)
  const defense = defenseChart(kit, build, form, tera)
  const cover = coverage(kit, build, tera, extra)
  const notes = reviewNotes(kit, setup, extra)
  const gender = form.genders.length === 1 ? form.genders[0] : build.gender
  const groups = [...new Set(defense.map((d) => d.factor))].filter((f) => f !== 1).sort((a, b) => b - a)
  const source = (s: 'item' | 'ability') => (s === 'item' ? item?.name : abilityText?.name) ?? ''
  const noteParams = (params?: Record<string, string | number>) =>
    params && 'stat' in params ? { ...params, stat: t(`dex.stats.${STATS[Number(params.stat)]}`) } : params

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <BuildSprite kit={kit} setup={setup} view={view} className="h-24 w-24" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="font-display text-xl leading-tight font-bold [overflow-wrap:anywhere]">
            {build.nickname?.trim() || form.name}
            {rules.genders && gender && <span className="ml-1.5 text-base text-muted" title={t(`competitive.${gender}`)}>{gender === 'male' ? '♂' : '♀'}</span>}
            {build.shiny && <Icon name="auto_awesome" filled className="ml-1 text-[17px] text-warn" />}
          </div>
          <div className="text-[13px] text-muted">
            {build.nickname?.trim() && `${form.name} · `}
            {t('competitive.levelN', { n: build.level })}
          </div>
          <TypeList types={defenseTypes(form, build, tera)} small />
          {rules.tera && build.tera && !tera && <div className="text-[12.5px] text-muted">Tera: {typeName(build.tera)}</div>}
        </div>
      </div>

      {others.length > 0 && (
        <Segmented
          value={String(form.from.length > 0 ? form.formId : '')}
          onChange={(v) => onView({ ...view, battleForm: v ? Number(v) : null })}
          className="scroll-x"
          options={[
            { value: '', label: t('dex.sprite.normal') },
            ...others.map((f) => ({ value: String(f.formId), label: f.name.replace(`${kit.speciesName}-`, '').replace(/-/g, ' ') })),
          ]}
        />
      )}
      {rules.tera && build.tera && <Toggle small on={view.tera} onChange={(on) => onView({ ...view, tera: on })} label={t('competitive.teraOn')} />}

      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        {rules.items && (
          <>
            <dt className="text-muted">{t('competitive.steps.item')}</dt>
            <dd className="font-semibold">{item?.name ?? '—'}</dd>
          </>
        )}
        {rules.abilities && (
          <>
            <dt className="text-muted">{t('competitive.steps.ability')}</dt>
            <dd className="font-semibold">{abilityText?.name ?? '—'}</dd>
          </>
        )}
      </dl>
      {moves.length > 0 && (
        <ul className="grid gap-1.5 min-[420px]:grid-cols-2">
          {moves.map((m, i) => (
            <li key={`${m.id}-${i}`} className="flex min-w-0 items-center gap-2 rounded-lg bg-surface2 px-2.5 py-1.5 text-sm">
              <span className="min-w-0 flex-1 truncate font-semibold">{m.name}</span>
              <TypeBadge type={moveType(kit, build, m, tera)} small />
            </li>
          ))}
        </ul>
      )}

      <Part title={t('competitive.finalStats')}>
        <StatBars kit={kit} build={build} stats={stats} />
        {stats.effects.length > 0 && (
          <p className="text-[12.5px] text-muted">
            {stats.effects.map((e) => t('competitive.effect', { source: source(e.source), stat: t(`dex.stats.${STATS[e.stat]}`), factor: formatMultiplier(e.factor) })).join(' · ')}
          </p>
        )}
        {rules.dynamax && <p className="text-[12.5px] text-muted">{t('competitive.dynamaxHp', { n: dynamaxHp(stats.final[0], build.dynamaxLevel ?? 10) })}</p>}
      </Part>

      <Part title={t('competitive.defense')}>
        {groups.map((g) => (
          <TypeRow
            key={g}
            label={g === 0 ? t('competitive.immune') : t(g > 1 ? 'competitive.takes' : 'competitive.resists', { n: formatMultiplier(g) })}
            types={defense.filter((d) => d.factor === g).map((d) => ({ type: d.type, mark: d.changed }))}
          />
        ))}
        {defense.some((d) => d.changed) && <p className="text-[12.5px] text-muted">* {t('competitive.changedBy')}</p>}
      </Part>

      <Part title={t('competitive.coverage')}>
        {damagingMoves(kit, build, extra).length === 0 ? (
          <p className="text-sm text-muted">{t('competitive.noAttacksYet')}</p>
        ) : (
          <>
            <TypeRow
              label={t('competitive.hitsHard')}
              types={cover.filter((c) => c.best > 1).map((c) => ({ type: c.type, title: c.by.join(', ') }))}
              empty={t('competitive.none')}
            />
            <TypeRow label={t('competitive.noAnswer')} types={cover.filter((c) => c.best < 1).map((c) => ({ type: c.type }))} empty={t('competitive.none')} />
            <p className="text-[12.5px] text-muted">{t('competitive.coverageHelp')}</p>
          </>
        )}
      </Part>

      {notes.length > 0 && (
        <Part title={t('competitive.review')}>
          <ul className="flex flex-col gap-1.5">
            {notes.map((n) => (
              <li key={n.key + JSON.stringify(n.params)} className="flex items-start gap-2 text-[13.5px]">
                <Icon name={n.tone === 'warn' ? 'warning' : 'lightbulb'} className={`mt-px text-[17px] ${n.tone === 'warn' ? 'text-warn' : 'text-info'}`} />
                <span className="min-w-0 flex-1">{t(`competitive.notes.${n.key}`, noteParams(n.params))}</span>
              </li>
            ))}
          </ul>
        </Part>
      )}
    </div>
  )
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2 border-t border-line pt-3">
      <h3 className="font-display text-[15px] font-bold">{title}</h3>
      {children}
    </section>
  )
}

/** Celular: a faixa que acompanha a rolagem, com o essencial de cada escolha. */
export function StickySummary({ kit, setup, view, onOpen }: { kit: Kit; setup: Setup; view: View; onOpen: () => void }) {
  const { t } = useTranslation()
  const form = viewedForm(kit, setup, view)
  const stats = battleStats(kit, setup.build, form)
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={t('competitive.seeSummary')}
      className="sticky top-14 z-20 min-[760px]:top-0 -mx-1 flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-surface px-2 py-1 text-left shadow-md lg:hidden"
    >
      <BuildSprite kit={kit} setup={setup} view={view} className="h-11 w-11" />
      <span className="grid min-w-0 flex-1 grid-cols-6 gap-1 text-center">
        {STATS.map((key, i) => (
          <span key={key} className="flex min-w-0 flex-col">
            <span className="truncate text-[10.5px] font-semibold text-muted">{t(`competitive.short.${key}`)}</span>
            <span className={`font-mono text-[13px] font-bold ${stats.final[i] > stats.raw[i] ? 'text-ok' : stats.final[i] < stats.raw[i] ? 'text-bad' : ''}`}>{stats.final[i]}</span>
          </span>
        ))}
      </span>
      <Icon name="expand_more" className="text-[20px] text-muted" />
    </button>
  )
}
