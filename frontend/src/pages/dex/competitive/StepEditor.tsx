import { type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Icon } from '../../../components/ui'
import type { Kit, Setup } from '../../../lib/competitive/types'
import { AbilityStep, DetailsStep, ItemStep, MovesStep, PointsStep, type StepProps } from './steps'

/** As etapas de uma montagem, uma por vez: a da mesa e a do adversário da calculadora de dano. */
export function StepEditor({ step, onStep, movesKey, label, children, ...props }: StepProps & {
  step: string | null
  onStep: (step: string) => void
  /** Muda quando os golpes passam a ser de outra montagem: a vaga escolhida volta ao começo. */
  movesKey: string
  label: string
  /** Acima das etapas. */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const { kit, setup } = props
  const steps = [
    ...(kit.rules.items ? ['item'] : []),
    ...(kit.rules.abilities ? ['ability'] : []),
    'moves',
    'points',
    'details',
  ]
  const current = step && steps.includes(step) ? step : steps[0]
  const goNext = () => onStep(steps[Math.min(steps.length - 1, steps.indexOf(current) + 1)])
  return (
    <section className="flex min-w-0 flex-col gap-3.5 rounded-xl border border-line bg-surface p-3.5 sm:p-5">
      {children}
      <div className="flex gap-1.5 scroll-x pb-1" role="tablist" aria-label={label}>
        {steps.map((s, i) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={current === s}
            ref={current === s ? showInStrip : undefined}
            onClick={() => onStep(s)}
            className={`flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold ${current === s ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-bg text-ink hover:bg-surface2'}`}
          >
            {isDone(s, setup, kit) ? <Icon name="check" className="text-[17px]" /> : <span className="font-mono text-xs opacity-70">{i + 1}</span>}
            {t(`competitive.steps.${s}`)}
          </button>
        ))}
      </div>
      {current === 'item' && <ItemStep {...props} onDone={goNext} />}
      {current === 'ability' && <AbilityStep {...props} onDone={goNext} />}
      {current === 'moves' && <MovesStep key={movesKey} {...props} onDone={goNext} />}
      {current === 'points' && <PointsStep {...props} />}
      {current === 'details' && <DetailsStep {...props} />}
      {steps.indexOf(current) < steps.length - 1 && (
        <div className="flex justify-end">
          <Button variant="ghost" iconAfter="arrow_forward" onClick={goNext}>
            {t('competitive.nextStep')}
          </Button>
        </div>
      )}
    </section>
  )
}

/** Celular: rola só a faixa das etapas, para a etapa aberta ficar inteira à vista. */
function showInStrip(pill: HTMLElement | null) {
  const strip = pill?.parentElement
  if (!pill || !strip) return
  const a = pill.getBoundingClientRect()
  const b = strip.getBoundingClientRect()
  if (a.left < b.left) strip.scrollLeft += a.left - b.left
  else if (a.right > b.right) strip.scrollLeft += a.right - b.right
}

/** Etapa com alguma escolha feita. */
function isDone(step: string, { build }: Setup, kit: Kit): boolean {
  switch (step) {
    case 'item':
      return build.item !== null
    case 'ability':
      return build.ability !== null
    case 'moves':
      return build.moves.every((m) => m > 0)
    case 'points':
      return kit.rules.stats !== 'classic' && build.points.some((p) => p > 0)
    default:
      return false
  }
}
