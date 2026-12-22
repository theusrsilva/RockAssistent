import { useTranslation } from 'react-i18next'
import { useExtra, useKit } from '../../../lib/competitive/api'
import { abilityOf, battleForms, battleStats, chosenMoves, coverage, defenseChart } from '../../../lib/competitive/analysis'
import { STATS } from '../../../lib/competitive/stats'
import type { Catalog, Kit, SavedBuild, Setup } from '../../../lib/competitive/types'
import { formatMultiplier } from '../../../lib/dex'
import { IconButton, selectClass } from '../../../components/ui'
import { BuildSprite, TypeRow, viewedForm, type View } from './Summary'

interface Side {
  kit: Kit
  setup: Setup
  extra: Catalog | null
}

function describe({ kit, setup, extra }: Side, view: View) {
  const { build } = setup
  // A outra pode ter outra Mega: a mesma forma quando existe, senão a primeira dela.
  const forms = battleForms(kit, setup)
  const own: View = {
    tera: view.tera,
    battleForm: view.battleForm === null ? null : (forms.find((f) => f.formId === view.battleForm) ?? forms[0])?.formId ?? null,
  }
  const form = viewedForm(kit, setup, own)
  const ability = abilityOf(build, form)
  return {
    own,
    form,
    stats: battleStats(kit, build, form).final,
    item: kit.items.find((i) => i.id === build.item)?.name ?? '—',
    ability: [...kit.abilities, ...(extra?.abilities ?? [])].find((a) => a.id === ability)?.name ?? '—',
    nature: kit.rules.natures && build.nature ? build.nature.charAt(0).toUpperCase() + build.nature.slice(1) : '—',
    moves: chosenMoves(kit, build, extra).map((m) => m.name),
    cover: coverage(kit, build, view.tera && kit.rules.tera, extra),
    defense: defenseChart(kit, build, form, view.tera && kit.rules.tera),
  }
}

/** Duas montagens lado a lado: a da mesa e uma salva. Muda na hora com a da mesa. */
export function Compare({
  desk,
  deskName,
  saved,
  otherId,
  onOther,
  onClose,
  view,
  species,
}: {
  desk: Side
  deskName: string
  saved: SavedBuild[]
  otherId: string
  onOther: (id: string) => void
  onClose: () => void
  view: View
  species: number
}) {
  const { t } = useTranslation()
  const other = saved.find((b) => b.id === otherId) ?? null
  const kit = useKit(species, other?.format ?? null)
  const extra = useExtra(kit, other)
  const a = describe(desk, view)
  const b = other && kit ? describe({ kit, setup: other, extra }, view) : null
  const max = Math.max(...a.stats, ...(b?.stats ?? []))
  const strong = (s: typeof a) => s.cover.filter((c) => c.best > 1).map((c) => c.type)
  const weak = (s: typeof a) => s.defense.filter((d) => d.factor > 1).map((d) => d.type)
  const only = (mine: string[], theirs: string[]) => mine.filter((x) => !theirs.includes(x)).map((type) => ({ type }))

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3.5 sm:p-5">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 font-display text-lg font-bold">{t('competitive.compareTitle')}</h2>
        <IconButton name="close" label={t('common.close')} onClick={onClose} />
      </div>
      <div className="grid grid-cols-2 items-end gap-3">
        <div className="flex min-w-0 flex-col items-center gap-1">
          <BuildSprite kit={desk.kit} setup={desk.setup} view={a.own} className="h-16 w-16" />
          <span className="flex min-h-11 w-full items-center justify-center text-center text-sm font-bold [overflow-wrap:anywhere]">{deskName}</span>
        </div>
        <div className="flex min-w-0 flex-col items-center gap-1">
          {b && kit && other ? <BuildSprite kit={kit} setup={other} view={b.own} className="h-16 w-16" /> : <span className="h-16" />}
          <select aria-label={t('competitive.compareWith')} className={selectClass} value={other?.id ?? ''} onChange={(e) => onOther(e.target.value)}>
            {saved.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      {!b && <p className="text-sm text-muted">{t('common.loading')}</p>}
      {b && (
        <>
          <div className="flex flex-col gap-1.5">
            {STATS.map((key, i) => {
              const diff = a.stats[i] - b.stats[i]
              return (
                <div key={key} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
                  <div className="flex min-w-0 items-center justify-end gap-2">
                    <span className="w-9 shrink-0 text-right font-mono text-xs font-bold text-ok">{diff > 0 && `+${diff}`}</span>
                    <span className={`w-8 shrink-0 text-right font-mono ${diff >= 0 ? 'font-bold' : 'text-muted'}`}>{a.stats[i]}</span>
                    <Bar ratio={a.stats[i] / max} on={diff >= 0} reverse />
                  </div>
                  <span className="w-24 text-center text-[12.5px] font-semibold">{t(`dex.stats.${key}`)}</span>
                  <div className="flex min-w-0 items-center gap-2">
                    <Bar ratio={b.stats[i] / max} on={diff <= 0} />
                    <span className={`w-8 shrink-0 font-mono ${diff <= 0 ? 'font-bold' : 'text-muted'}`}>{b.stats[i]}</span>
                    <span className="w-9 shrink-0 font-mono text-xs font-bold text-ok">{diff < 0 && `+${-diff}`}</span>
                  </div>
                </div>
              )
            })}
          </div>
          <div className="flex flex-col divide-y divide-line border-y border-line text-sm">
            {(['item', 'ability', 'nature'] as const).map((key) => (
              <Row key={key} label={t(key === 'nature' ? 'competitive.nature' : `competitive.steps.${key}`)} a={a[key]} b={b[key]} same={a[key] === b[key]} />
            ))}
            <Row label={t('competitive.steps.moves')} a={a.moves.join(', ') || '—'} b={b.moves.join(', ') || '—'} same={[...a.moves].sort().join() === [...b.moves].sort().join()} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {([[deskName, a, b], [other!.name, b, a]] as const).map(([name, mine, theirs], i) => (
              <div key={i} className="flex min-w-0 flex-col gap-2">
                <h3 className="text-sm font-bold [overflow-wrap:anywhere]">{name}</h3>
                <TypeRow label={t('competitive.onlyHits')} types={only(strong(mine), strong(theirs))} empty={t('competitive.none')} />
                <TypeRow label={t('competitive.onlyWeak')} types={only(weak(mine), weak(theirs))} empty={t('competitive.none')} />
                <TypeRow label={t('competitive.noAnswer')} types={mine.cover.filter((c) => c.best < 1).map((c) => ({ type: c.type, title: formatMultiplier(c.best) }))} empty={t('competitive.none')} />
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}

function Bar({ ratio, on, reverse = false }: { ratio: number; on: boolean; reverse?: boolean }) {
  return (
    <span className={`hidden h-2.5 flex-1 overflow-hidden rounded-full bg-surface2 min-[480px]:flex ${reverse ? 'justify-end' : ''}`}>
      <span className={`h-full rounded-full ${on ? 'bg-ok' : 'bg-muted/40'}`} style={{ width: `${ratio * 100}%` }} />
    </span>
  )
}

function Row({ label, a, b, same }: { label: string; a: string; b: string; same: boolean }) {
  return (
    <div className={`grid grid-cols-[1fr_auto_1fr] gap-2 py-1.5 ${same ? 'text-muted' : 'font-semibold'}`}>
      <span className="text-right [overflow-wrap:anywhere]">{a}</span>
      <span className="w-24 text-center text-[12.5px] font-semibold text-muted">{label}</span>
      <span className="[overflow-wrap:anywhere]">{b}</span>
    </div>
  )
}
