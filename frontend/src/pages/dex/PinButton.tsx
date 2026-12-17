import { useTranslation } from 'react-i18next'
import { Icon, useToast } from '../../components/ui'
import type { SpeciesForm } from '../../lib/dex'
import { usePins } from '../../lib/pins'

/** Nome que aparece nos fixados: a espécie e, numa forma, o nome dela ("Grimer · Alolan Form"). */
export const pinName = (species: string, form: SpeciesForm) => (form.isDefault ? species : `${species} · ${form.name}`)

/** "Fixar" / "Fixado" da ficha: a espécie na forma e no jogo vistos (até 12, na conta). */
export function PinButton({ speciesId, formId, game, name }: { speciesId: number; formId: number | null; game: string; name: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const { isPinned, full, pin, unpin } = usePins()
  const pinned = isPinned({ species: speciesId, formId })
  const blocked = !pinned && full
  const toggle = async () => {
    const ok = pinned ? await unpin({ species: speciesId, formId }) : await pin({ species: speciesId, formId, game, name })
    if (!ok) toast(t('dex.pins.error'))
  }
  return (
    <button
      type="button"
      aria-pressed={pinned}
      disabled={blocked}
      title={blocked ? t('dex.pins.full') : pinned ? t('dex.pins.unpinHint') : t('dex.pins.pinHint')}
      onClick={() => void toggle()}
      className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${
        pinned ? 'bg-accent text-white' : 'bg-surface2 text-muted hover:text-ink'
      }`}
    >
      <Icon name="push_pin" className="text-[14px]" filled={pinned} />
      {pinned ? t('dex.pins.pinned') : t('dex.pins.pin')}
    </button>
  )
}
