import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Callout, Modal, useToast } from '../../components/ui'
import { api } from '../../lib/api'
import { nuzlockeErrorMessage, type MonInfo, type RunView } from './nuzlocke'
import { monName, type Mutate } from './parts'

/**
 * Confirmação de "Desfazer registro": o Pokémon sai da run (com golpes, nível e apelido) e a área volta a ficar livre.
 * A etapa aberta não muda.
 */
export function UndoEncounterDialog({
  view,
  mon,
  names,
  mutate,
  onClose,
  onDone,
}: {
  view: RunView
  mon: MonInfo
  names: Map<number, string>
  mutate: Mutate
  onClose: () => void
  /** Depois de desfeito (ex.: fechar o diálogo de editar também). */
  onDone?: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const area = view.steps.find((s) => s.kind === 'area' && s.refId === mon.areaId)?.name ?? mon.areaId
  const name = mon.species > 0 ? monName(mon, names) : t('nuzlocke.area.noEncounter')

  async function undo() {
    setBusy(true)
    setError(null)
    try {
      await mutate(api.delete<RunView>(`/api/nuzlocke/${view.run.id}/mon/${mon.id}`))
      toast(t('nuzlocke.undo.done'))
      onClose()
      onDone?.()
    } catch (e) {
      setError(nuzlockeErrorMessage(t, e))
      setBusy(false)
    }
  }

  return (
    <Modal
      title={t('nuzlocke.undo.title', { name, area })}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button icon="undo" disabled={busy} onClick={() => void undo()}>
            {t('nuzlocke.undo.confirm')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <p>{t('nuzlocke.undo.text')}</p>
        {error && (
          <Callout tone="red" icon="error">
            {error}
          </Callout>
        )}
      </div>
    </Modal>
  )
}
