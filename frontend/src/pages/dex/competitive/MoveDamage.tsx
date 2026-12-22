import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Icon } from '../../../components/ui'
import { chancePercent, damagePercent, koSummary } from '../../../lib/competitive/battle'
import type { Duel, MoveResult } from '../../../lib/competitive/damage'
import { TypeBadge } from '../TypeBadge'

/** Os golpes de um lado: quanto tiram, em quantos usos derrubam e, ao tocar, a conta inteira. */
export function MoveList({ duel, target, suggested, onHits, onChoose }: {
  duel: Duel
  target: string
  /** Ninguém escolheu golpes: são os mais prováveis. */
  suggested: boolean
  onHits: (move: number, hits: number) => void
  onChoose: () => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<number | null>(null)
  if (duel.results.length === 0)
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
        <span className="min-w-0 flex-1">{t('competitive.damage.noMoves')}</span>
        <Button variant="secondary" onClick={onChoose}>
          {t('competitive.damage.chooseMoves')}
        </Button>
      </div>
    )
  return (
    <div className="flex flex-col gap-1.5">
      <ul className="flex flex-col gap-1">
        {duel.results.map((r) => (
          <MoveRow
            key={r.move.id}
            result={r}
            hp={duel.hp}
            target={target}
            open={open === r.move.id}
            onToggle={() => setOpen(open === r.move.id ? null : r.move.id)}
            onHits={(n) => onHits(r.move.id, n)}
          />
        ))}
      </ul>
      {suggested && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-muted">
          <span className="min-w-0 flex-1">{t('competitive.damage.suggested')}</span>
          <Button size="sm" variant="secondary" onClick={onChoose}>
            {t('competitive.damage.chooseMoves')}
          </Button>
        </div>
      )}
    </div>
  )
}

function useNumber() {
  const { i18n } = useTranslation()
  const format = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 })
  return (n: number) => format.format(n)
}

function MoveRow({ result, hp, target, open, onToggle, onHits }: { result: MoveResult; hp: Duel['hp']; target: string; open: boolean; onToggle: () => void; onHits: (n: number) => void }) {
  const { t } = useTranslation()
  const number = useNumber()
  const { damage, move } = result
  const ko = damage?.ko ? koSummary(damage.ko.chances) : null
  const [min, max] = damage ? [damagePercent(damage.min, hp.max), damagePercent(damage.max, hp.max)] : [0, 0]
  const range = min === max ? `${number(max)}%` : t('competitive.damage.range', { min: number(min), max: number(max) })
  const tone = !damage || !ko ? 'text-muted' : ko.uses === 1 ? 'text-bad' : ko.uses === 2 ? 'text-warn' : 'text-muted'

  const verdict = () => {
    if (result.reason) return t(`competitive.damage.reason.${result.reason}`)
    if (!damage) return result.blockedBy ? t('competitive.damage.blocked', { name: result.blockedBy }) : t('competitive.damage.noEffect')
    if (!damage.ko) return t(result.notes.includes('absorbed') ? 'competitive.damage.note.absorbed' : 'competitive.damage.byHp')
    if (!ko) return damage.ko.chances.length === 1 ? t('competitive.damage.notOnce') : t('competitive.damage.never', { count: damage.ko.chances.length })
    if (ko.chance >= 0.99999) return t('competitive.damage.sure', { count: ko.uses })
    const chance = t('competitive.damage.chance', { count: ko.uses, chance: number(chancePercent(ko.chance)) })
    return ko.sure ? t('competitive.damage.chanceThen', { chance, sure: ko.sure }) : chance
  }

  return (
    <li className="rounded-lg border border-line bg-bg">
      <button type="button" aria-expanded={open} disabled={!damage} onClick={onToggle} className="flex w-full cursor-pointer flex-col gap-0.5 px-2.5 py-1 text-left disabled:cursor-default">
        <span className="flex w-full items-center gap-2">
          <span className="min-w-0 truncate text-[14.5px] font-bold">{result.name}</span>
          <TypeBadge type={result.type} small />
          <span className="ml-auto shrink-0 font-mono text-[13.5px] font-bold">{damage ? range : result.reason ? t(result.reason === 'status' ? 'competitive.damage.dash' : 'competitive.damage.notCalculated') : '0%'}</span>
          {damage && <Icon name={open ? 'expand_less' : 'expand_more'} className="-ml-1 text-[18px] text-muted" />}
        </span>
        {damage && (
          <span className="relative block h-1.5 w-full overflow-hidden rounded-full bg-surface2" aria-hidden>
            <span className="absolute inset-y-0 left-0 bg-accent opacity-45" style={{ width: `${Math.min(100, max)}%` }} />
            <span className="absolute inset-y-0 left-0 bg-accent" style={{ width: `${Math.min(100, min)}%` }} />
          </span>
        )}
        <span className={`text-[12.5px] ${tone} ${ko && ko.uses <= 2 ? 'font-semibold' : ''}`}>{verdict()}</span>
      </button>
      {result.hitOptions && damage && (
        <label className="flex items-center gap-2 px-2.5 pb-2 text-[12.5px] font-semibold text-muted">
          {t('competitive.damage.hits')}
          <select className="h-9 rounded-lg border border-line bg-surface px-2 text-sm text-ink" value={result.hits} onChange={(e) => onHits(Number(e.target.value))}>
            {result.hitOptions.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      )}
      {open && damage && (
        <div className="flex flex-col gap-2 border-t border-line px-2.5 py-2 text-[13px]">
          <p>{t('competitive.damage.points', { min: damage.min, max: damage.max, name: target, hp: hp.current === hp.max ? hp.max : `${hp.current}/${hp.max}` })}</p>
          {damage.ko && damage.ko.chances.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {damage.ko.chances.slice(0, 6).map((c, i) => (
                <li key={i} className="rounded-md bg-surface2 px-2 py-1">
                  {t('competitive.damage.inUses', { count: i + 1 })} <span className="font-mono font-bold">{number(chancePercent(c))}%</span>
                </li>
              ))}
            </ul>
          )}
          {damage.rolls.some((r) => r.length > 1) && (
            <div>
              <p className="font-semibold text-muted">{t('competitive.damage.rolls')}</p>
              {damage.rolls.map((r, i) => (
                <p key={i} className="font-mono text-[12px] leading-relaxed [overflow-wrap:anywhere]">
                  {damage.rolls.length > 1 && <span className="font-sans text-muted">{t('competitive.damage.hitN', { n: i + 1 })} </span>}
                  {r.join(' ')}
                </p>
              ))}
            </div>
          )}
          {!!damage.ko?.after.length && <p className="text-muted">{t('competitive.damage.counting', { list: damage.ko.after.map((k) => t(`competitive.damage.after.${k}`)).join(', ') })}</p>}
          {move.priority !== 0 && result.name === move.name && <p className="text-muted">{t('competitive.damage.priority', { n: `${move.priority > 0 ? '+' : ''}${move.priority}` })}</p>}
          {move.accuracy !== null && move.accuracy < 100 && result.name === move.name && <p className="text-muted">{t('competitive.damage.accuracy', { n: move.accuracy })}</p>}
        </div>
      )}
      {result.notes.filter((n) => n !== 'absorbed').length > 0 && damage && (
        <ul className="flex flex-col gap-0.5 px-2.5 pb-1.5 text-[12px] text-info">
          {result.notes.filter((n) => n !== 'absorbed').map((n) => (
            <li key={n}>{t(`competitive.damage.note.${n}`)}</li>
          ))}
        </ul>
      )}
    </li>
  )
}
