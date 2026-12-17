import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import TrainerSprite from '../../components/TrainerSprite'
import { Button, Card, IconButton, Modal, Segmented, inputClass } from '../../components/ui'
import type { RunStep } from './nuzlocke'

type Filter = 'all' | 'pending' | 'bosses'

/** Ícone do estado de uma etapa: feita, aberta ou ainda por fazer (luta ou área). */
function StepIcon({ step, current }: { step: RunStep; current: boolean }) {
  const icon = step.done ? 'check_circle' : current ? 'radio_button_checked' : step.kind === 'boss' ? 'swords' : 'location_on'
  const color = step.done ? 'text-ok' : current ? 'text-accent' : 'text-muted'
  return (
    <span aria-hidden className={`icon text-[18px] ${color}`}>
      {icon}
    </span>
  )
}

/**
 * Faixa de progresso da run: a etapa aberta no meio, as vizinhas dos lados, setas para andar uma etapa e a lista de
 * todas as etapas (para voltar e corrigir). Run terminada: só mostra.
 */
export default function StepBar({ steps, current, readOnly, onSelect }: { steps: RunStep[]; current: string | null; readOnly: boolean; onSelect: (stepId: string) => void }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const index = steps.findIndex((s) => s.id === current)
  const step = index >= 0 ? steps[index] : null
  const prev = index > 0 ? steps[index - 1] : null
  const next = index >= 0 && index + 1 < steps.length ? steps[index + 1] : null
  const done = steps.filter((s) => s.done).length

  if (steps.length === 0) return null
  return (
    <Card className="flex flex-col gap-2 p-3! sm:p-4!">
      <div className="flex items-center gap-2">
        <IconButton
          name="chevron_left"
          label={prev ? t('nuzlocke.steps.prev', { name: prev.name }) : t('nuzlocke.steps.first')}
          className="h-10 w-10"
          disabled={!prev || readOnly}
          onClick={() => prev && onSelect(prev.id)}
        />
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2 text-sm">
          {prev && <span className="hidden truncate text-muted md:inline">{prev.name}</span>}
          {prev && (
            <span aria-hidden className="icon hidden text-[16px] text-muted md:inline">
              arrow_forward
            </span>
          )}
          {step && (
            <span className="flex min-w-0 items-center gap-1.5 rounded-full bg-accent-soft px-3 py-1 font-bold">
              <StepIcon step={step} current />
              <span className="truncate">{step.name}</span>
              {step.levelCap != null && <span className="shrink-0 text-[12px] font-semibold text-muted">{t('nuzlocke.steps.cap', { cap: step.levelCap })}</span>}
            </span>
          )}
          {next && (
            <span aria-hidden className="icon hidden text-[16px] text-muted md:inline">
              arrow_forward
            </span>
          )}
          {next && <span className="hidden truncate text-muted md:inline">{next.name}</span>}
        </div>
        <IconButton
          name="chevron_right"
          label={next ? t('nuzlocke.steps.next', { name: next.name }) : t('nuzlocke.steps.last')}
          className="h-10 w-10"
          disabled={!next || readOnly}
          onClick={() => next && onSelect(next.id)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="h-1.5 min-w-24 flex-1 rounded-full bg-surface2">
          <div className="h-1.5 rounded-full bg-accent" style={{ width: `${(done / steps.length) * 100}%` }} />
        </div>
        <span className="text-[12px] text-muted tabular-nums">{t('nuzlocke.steps.progress', { done, total: steps.length })}</span>
        <Button variant="secondary" size="sm" icon="list" onClick={() => setOpen(true)}>
          {t('nuzlocke.steps.all')}
        </Button>
      </div>
      {open && (
        <StepList
          steps={steps}
          current={current}
          readOnly={readOnly}
          onClose={() => setOpen(false)}
          onSelect={(id) => {
            setOpen(false)
            onSelect(id)
          }}
        />
      )}
    </Card>
  )
}

/** Todas as etapas, com busca e filtro; escolher uma abre ela (para corrigir o que foi marcado). */
function StepList({ steps, current, readOnly, onClose, onSelect }: { steps: RunStep[]; current: string | null; readOnly: boolean; onClose: () => void; onSelect: (id: string) => void }) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const q = query.trim().toLowerCase()
  const shown = steps.filter(
    (s) =>
      (filter === 'all' || (filter === 'pending' && !s.done) || (filter === 'bosses' && s.kind === 'boss')) &&
      (!q || s.name.toLowerCase().includes(q) || (s.location ?? '').toLowerCase().includes(q)),
  )
  return (
    <Modal
      title={t('nuzlocke.steps.all')}
      wide
      actions={
        <Button variant="secondary" onClick={onClose}>
          {t('common.close')}
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <input className={`${inputClass} min-w-40 flex-1`} placeholder={t('nuzlocke.steps.search')} value={query} onChange={(e) => setQuery(e.target.value)} />
          <Segmented
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: t('nuzlocke.steps.filter.all') },
              { value: 'pending', label: t('nuzlocke.steps.filter.pending') },
              { value: 'bosses', label: t('nuzlocke.steps.filter.bosses') },
            ]}
          />
        </div>
        <ol className="flex max-h-[60vh] flex-col gap-1 overflow-y-auto">
          {shown.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => onSelect(s.id)}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-surface2 disabled:cursor-default ${s.id === current ? 'bg-accent-soft' : ''}`}
              >
                <StepIcon step={s} current={s.id === current} />
                {s.kind === 'boss' && <TrainerSprite sprite={s.sprite} species={s.species} size={32} className="-my-1" />}
                <span className="min-w-0 flex-1">
                  <span className={s.kind === 'boss' ? 'font-bold' : ''}>{s.name}</span>
                  {s.location && <span className="text-[12px] text-muted"> · {s.location}</span>}
                </span>
                {s.levelCap != null && <span className="shrink-0 text-[12px] font-semibold text-muted tabular-nums">{t('nuzlocke.steps.cap', { cap: s.levelCap })}</span>}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="px-2.5 py-1.5 text-sm text-muted">{t('nuzlocke.steps.none')}</li>}
        </ol>
      </div>
    </Modal>
  )
}
