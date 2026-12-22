import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router'
import { Button, HelpTip, Icon } from '../../components/ui'
import { spriteUrl } from '../../lib/api'
import { speciesHref, type EvolutionStep } from '../../lib/dex'
import { describeWay, type EvolutionWay } from '../../lib/evolution'
import { evolutionView, gameNames } from './evolutionView'
import { useTypeName } from './TypeBadge'
import { WaySentence } from './WaySentence'

/**
 * Cadeia de evolução em estágios (colunas), só com o que vale no jogo escolhido e na forma da linha vista (Muk de
 * Alola). O que só acontece em outros jogos fica atrás de um botão, com o nome dos jogos (D44).
 */
export function EvolutionChain({ chain, current, game }: { chain: EvolutionStep[]; current: number; game?: string }) {
  const { t } = useTranslation()
  // No endereço, para a lista continuar aberta (e a rolagem servir) ao voltar da ficha de um item.
  const [params, setParams] = useSearchParams()
  const showOthers = params.get('outros') === '1'
  const toggleOthers = () =>
    setParams(
      (p) => {
        const n = new URLSearchParams(p)
        if (showOthers) n.delete('outros')
        else n.set('outros', '1')
        return n
      },
      { replace: true },
    )
  const { stages, others, hasEvolution } = evolutionView(chain, current)
  if (chain.length <= 1) return <p className="text-sm text-muted">{t('dex.general.noEvolution')}</p>

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col items-stretch gap-2 lg:flex-row lg:items-center">
        {stages.map((stage, i) => (
          <div key={i} className={`flex flex-col items-center gap-2 lg:flex-row ${stage.length > 1 ? 'min-w-0' : 'lg:shrink-0'}`}>
            {i > 0 && <Icon name="arrow_forward" className="shrink-0 rotate-90 text-muted lg:rotate-0" />}
            <div className="flex flex-wrap justify-center gap-2">
              {stage.map((s) => (
                <StepCard key={`${s.speciesId}-${s.formId ?? 0}`} step={s} current={s.speciesId === current} game={game} />
              ))}
            </div>
          </div>
        ))}
      </div>
      {!hasEvolution && <p className="text-sm text-muted">{t('evolution.noneHere')}</p>}

      {others.length > 0 && (
        <div className="flex flex-col items-start gap-2">
          <Button size="sm" variant="ghost" icon={showOthers ? 'expand_less' : 'expand_more'} aria-expanded={showOthers} onClick={toggleOthers}>
            {showOthers ? t('evolution.hideOthers') : t('evolution.showOthers', { count: others.length })}
          </Button>
          {showOthers && (
            <ul className="flex w-full flex-col gap-2">
              {others.map(({ step, from }) => (
                <OtherGames key={`${step.speciesId}-${step.formId ?? 0}`} step={step} from={from} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}

function StepCard({ step: s, current, game }: { step: EvolutionStep; current: boolean; game?: string }) {
  const { t } = useTranslation()
  return (
    <div className={`flex w-40 flex-col items-center gap-0.5 rounded-lg border p-2 text-center ${current ? 'border-accent bg-accent-soft' : 'border-line'}`}>
      <Link to={speciesHref(s.speciesId, game, { formId: s.formId })} className="flex flex-col items-center hover:text-accent hover:underline">
        <img src={spriteUrl(s.speciesId, { form: s.formId })} alt="" className="h-14 w-14 [image-rendering:pixelated]" loading="lazy" />
        <span className="text-sm font-semibold">{s.name}</span>
      </Link>
      <Ways ways={s.ways} game={game} />
      {s.status === 'blocked' && s.reason && <span className="text-[12px] leading-snug text-warn">{t(`evolution.reason.${s.reason}`)}</span>}
      {s.status === 'elsewhere' && <span className="text-[12px] leading-snug text-muted">{t('evolution.notHere')}</span>}
    </div>
  )
}

/** Um jeito por linha, com "ou" entre eles; números e explicações no "i". */
function Ways({ ways, game }: { ways: EvolutionWay[]; game?: string }) {
  const { t } = useTranslation()
  const typeName = useTypeName()
  return ways.map((w, i) => {
    const way = describeWay(w, t, typeName)
    return (
      <span key={i} className="text-[12px] leading-snug text-muted">
        {i > 0 && <span className="block font-semibold">{t('evolution.or')}</span>}
        <WaySentence way={way} game={game} />
        {way.info && (
          <span className="ml-1">
            <HelpTip label={t('evolution.details')} mark="i">
              {way.info}
            </HelpTip>
          </span>
        )}
      </span>
    )
  })
}

/** Uma evolução que não dá para fazer neste jogo: em quais dá e como. O link abre a ficha no primeiro deles. */
function OtherGames({ step, from }: { step: EvolutionStep; from: EvolutionStep }) {
  const game = step.others[0].games[0]
  return (
    <li className="flex flex-col gap-1.5 rounded-lg border border-dashed border-line p-2.5">
      <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
        <img src={spriteUrl(from.speciesId, { form: from.formId })} alt="" className="h-9 w-9 [image-rendering:pixelated]" loading="lazy" />
        <span>{from.name}</span>
        <Icon name="arrow_forward" className="text-muted" />
        <Link to={speciesHref(step.speciesId, game, { formId: step.formId })} className="flex items-center gap-1.5 hover:text-accent hover:underline">
          <img src={spriteUrl(step.speciesId, { form: step.formId })} alt="" className="h-9 w-9 [image-rendering:pixelated]" loading="lazy" />
          {step.name}
        </Link>
      </div>
      {step.others.map((o) => (
        <div key={o.games.join()} className="flex flex-col gap-0.5 text-[12.5px]">
          <span className="font-semibold">{gameNames(o.games)}</span>
          <Ways ways={o.ways} game={o.games[0]} />
        </div>
      ))}
    </li>
  )
}
