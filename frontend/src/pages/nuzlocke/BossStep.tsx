import { useTranslation } from 'react-i18next'
import TrainerSprite from '../../components/TrainerSprite'
import { Badge, Button, Card } from '../../components/ui'
import { BattleTeam, useBattleInfo } from './BattleTeam'
import type { BossBattle, RunView } from './nuzlocke'

/**
 * Etapa de luta: quem é, onde, o level cap em destaque e o time em cartões. "Venci!" passa para a próxima etapa;
 * "Desfazer vitória" volta atrás quando marcou errado.
 */
export default function BossStep({
  view,
  boss,
  names,
  readOnly,
  onDefeat,
  onUndo,
  onSkip,
}: {
  view: RunView
  boss: BossBattle
  names: Map<number, string>
  readOnly: boolean
  onDefeat: () => void
  onUndo: () => void
  onSkip: (() => void) | null
}) {
  const { t } = useTranslation()
  const info = useBattleInfo(view.run.gameKey, [boss.party])
  const defeated = view.defeatedBosses.includes(boss.id)

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <TrainerSprite sprite={boss.sprite} species={boss.party[0]?.species} size={64} className="-my-1" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[12px] font-bold tracking-wide text-muted uppercase">
            <span aria-hidden className="icon text-[17px]">
              swords
            </span>
            {t(boss.cap === false ? 'nuzlocke.steps.storyStep' : 'nuzlocke.steps.bossStep')}
          </div>
          <h2 className="font-display text-xl font-bold">{boss.name}</h2>
          <div className="text-[12.5px] text-muted">{[boss.title, boss.location].filter(Boolean).join(' · ')}</div>
          <div className="mt-1 flex flex-wrap gap-1">
            {boss.badge && (
              <Badge tone="amber" icon="military_tech">
                {boss.badge}
              </Badge>
            )}
            {defeated && (
              <Badge tone="emerald" icon="check">
                {t('nuzlocke.boss.defeated')}
              </Badge>
            )}
            {!boss.verified && <Badge>{t('nuzlocke.boss.notVerified')}</Badge>}
            {boss.cap === false && (
              <span title={t('nuzlocke.boss.noCapHint')}>
                <Badge icon="info">{t('nuzlocke.boss.noCap')}</Badge>
              </span>
            )}
          </div>
        </div>
        {/* Luta que não dá cap: vale o cap da próxima que dá. */}
        {(boss.cap === false ? view.levelCap : boss.levelCap) != null && (
          <div className="rounded-lg bg-accent-soft px-3 py-1.5 text-center">
            <div className="text-[11px] font-bold tracking-wide text-muted uppercase">{t('nuzlocke.boss.cap')}</div>
            <div className="font-display text-2xl leading-none font-extrabold tabular-nums">{boss.cap === false ? view.levelCap : boss.levelCap}</div>
          </div>
        )}
      </div>
      <BattleTeam party={boss.party} names={names} game={view.run.gameKey} info={info} />
      {boss.variants && boss.variants.length > 0 && <p className="text-[12.5px] text-muted">{t('nuzlocke.starter.bossHint')}</p>}
      {boss.notes && <p className="text-[12.5px] text-muted">{boss.notes}</p>}
      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          {defeated ? (
            <Button variant="secondary" icon="undo" onClick={onUndo}>
              {t('nuzlocke.boss.undo')}
            </Button>
          ) : (
            <Button icon="emoji_events" onClick={onDefeat}>
              {t('nuzlocke.boss.defeat')}
            </Button>
          )}
          {onSkip && (
            <Button variant="ghost" icon="skip_next" onClick={onSkip}>
              {defeated ? t('nuzlocke.steps.continue') : t('nuzlocke.steps.skip')}
            </Button>
          )}
        </div>
      )}
    </Card>
  )
}

/** Lutas opcionais da área (revanches, pós-jogo, lutas extras): fechadas; abrir mostra o time e o "Venci!". */
export function OptionalFights({ view, bosses, names, readOnly, onDefeat, onUndo }: { view: RunView; bosses: BossBattle[]; names: Map<number, string>; readOnly: boolean; onDefeat: (id: string) => void; onUndo: (id: string) => void }) {
  const { t } = useTranslation()
  if (bosses.length === 0) return null
  return (
    <details className="group rounded-xl border border-line">
      <summary className="flex cursor-pointer items-center gap-1.5 px-3 py-2 text-sm font-semibold">
        <span aria-hidden className="icon text-[18px] text-muted transition group-open:rotate-90">
          chevron_right
        </span>
        {t('nuzlocke.steps.optional', { count: bosses.length })}
      </summary>
      <div className="flex flex-col gap-3 px-3 pb-3">
        <p className="text-[12.5px] text-muted">{t('nuzlocke.steps.optionalHelp')}</p>
        {bosses.map((b) => (
          <OptionalFight key={b.id} view={view} boss={b} names={names} readOnly={readOnly} onDefeat={onDefeat} onUndo={onUndo} />
        ))}
      </div>
    </details>
  )
}

function OptionalFight({ view, boss, names, readOnly, onDefeat, onUndo }: { view: RunView; boss: BossBattle; names: Map<number, string>; readOnly: boolean; onDefeat: (id: string) => void; onUndo: (id: string) => void }) {
  const { t } = useTranslation()
  const info = useBattleInfo(view.run.gameKey, [boss.party])
  const defeated = view.defeatedBosses.includes(boss.id)
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-1.5 text-sm">
        <TrainerSprite sprite={boss.sprite} species={boss.party[0]?.species} size={36} />
        <span className="font-bold">{boss.name}</span>
        {boss.title && <span className="text-muted">· {boss.title}</span>}
        <span className="text-[12px] text-muted">{t('nuzlocke.steps.cap', { cap: boss.levelCap })}</span>
        {defeated && (
          <Badge tone="emerald" icon="check">
            {t('nuzlocke.boss.defeated')}
          </Badge>
        )}
        {!readOnly &&
          (defeated ? (
            <Button className="touch-hit" size="sm" variant="ghost" icon="undo" onClick={() => onUndo(boss.id)}>
              {t('nuzlocke.boss.undo')}
            </Button>
          ) : (
            <Button className="touch-hit" size="sm" variant="secondary" icon="emoji_events" onClick={() => onDefeat(boss.id)}>
              {t('nuzlocke.boss.defeat')}
            </Button>
          ))}
      </div>
      <BattleTeam party={boss.party} names={names} game={view.run.gameKey} info={info} compact />
    </div>
  )
}
