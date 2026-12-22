import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Callout, inputClass, useToast } from '../../../components/ui'
import { spriteUrl } from '../../../lib/api'
import { listFormatBuilds, loadCatalog, loadKit } from '../../../lib/competitive/api'
import { withAbility, type Foe } from '../../../lib/competitive/battle'
import { newSetup } from '../../../lib/competitive/build'
import { fromShowdown, speciesOf } from '../../../lib/competitive/showdown'
import type { SavedBuild, SpeciesRow } from '../../../lib/competitive/types'
import { PickList } from './PickList'

/** Contra quem: uma montagem salva, o texto do Showdown ou qualquer Pokémon do formato. */
export function FoePicker({ list, format, level, formatName, notice, onPick, onCancel }: {
  list: SpeciesRow[] | null
  format: string
  level: number
  formatName: (key: string) => string
  notice: string | null
  onPick: (foe: Foe) => void
  onCancel: (() => void) | null
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const [saved, setSaved] = useState<SavedBuild[]>([])
  const [pasting, setPasting] = useState(false)
  const [text, setText] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const items = useMemo(() => (list ?? []).map((s) => ({ ...s, id: s.key })), [list])

  useEffect(() => {
    let current = true
    listFormatBuilds(format).then((b) => current && setSaved(b), () => undefined)
    return () => {
      current = false
    }
  }, [format])

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    try {
      await work()
    } catch {
      toast(t('common.error'))
    } finally {
      setBusy(false)
    }
  }
  const choose = (row: SpeciesRow) =>
    run(async () => {
      const kit = await loadKit(row.speciesId, format)
      const setup = withAbility(kit, newSetup(kit, row.formId))
      onPick({ ...setup, build: { ...setup.build, level: kit.rules.fixedLevel ?? level }, speciesId: row.speciesId, name: null })
    })
  const paste = () =>
    run(async () => {
      const { row, name } = speciesOf(text, list ?? [])
      if (!row) return setMessage(t(name ? 'competitive.damage.pasteUnknown' : 'competitive.importErrors.empty', { name, format: formatName(format) }))
      const kit = await loadKit(row.speciesId, format)
      const result = fromShowdown(text, kit, await loadCatalog(format))
      if (!result.ok) return setMessage(t('competitive.damage.pasteUnknown', { name, format: formatName(format) }))
      if (result.skipped.length > 0) toast(t('competitive.damage.pasteSkipped', { list: result.skipped.map((s) => s.text).join(', ') }))
      onPick({ ...withAbility(kit, result.setup), speciesId: row.speciesId, name: null })
    })

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3.5 sm:p-5" aria-busy={busy}>
      <div className="flex items-center gap-2">
        <h3 className="mr-auto font-display text-lg font-bold">{t('competitive.damage.against')}</h3>
        {onCancel && (
          <Button variant="ghost" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        )}
      </div>
      {notice && (
        <Callout tone="amber" icon="info">
          {notice}
        </Callout>
      )}
      {saved.length > 0 && !pasting && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-bold">{t('competitive.damage.savedFoes')}</span>
          <ul className="flex gap-2 scroll-x pb-1">
            {saved.map((b) => (
              <li key={b.id} className="shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onPick({ speciesId: b.speciesId, name: b.name, format: b.format, formId: b.formId, build: b.build })}
                  className="flex max-w-56 cursor-pointer items-center gap-2 rounded-lg border border-line bg-bg py-1 pr-3 pl-1.5 text-left text-sm hover:bg-surface2"
                >
                  <img src={spriteUrl(b.speciesId, { shiny: b.build.shiny, form: b.formId || undefined })} alt="" className="h-9 w-9 shrink-0 [image-rendering:pixelated]" />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{b.name}</span>
                    <span className="block truncate text-xs text-muted">{list?.find((s) => s.speciesId === b.speciesId && s.formId === b.formId)?.name}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {pasting ? (
        <div className="flex flex-col gap-2.5">
          <p className="text-sm text-muted">{t('competitive.damage.pasteHelp', { format: formatName(format) })}</p>
          <textarea
            autoFocus
            rows={9}
            aria-label={t('competitive.showdownText')}
            className={`${inputClass} h-auto! py-2 font-mono text-[13px]!`}
            value={text}
            onChange={(e) => {
              setText(e.target.value)
              setMessage(null)
            }}
          />
          {message && (
            <Callout tone="red" icon="error">
              {message}
            </Callout>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setPasting(false)}>
              {t('common.back')}
            </Button>
            <Button disabled={busy || !list || !text.trim()} onClick={() => void paste()}>
              {t('competitive.damage.usePaste')}
            </Button>
          </div>
        </div>
      ) : list ? (
        <PickList
          items={items}
          selected={[]}
          searchLabel={t('competitive.damage.searchFoe')}
          searchText={(s) => s.name}
          onPick={(key) => void choose(items.find((s) => s.id === key)!)}
          toolbar={
            <Button variant="secondary" icon="content_paste" className="h-11 w-full sm:w-auto" onClick={() => setPasting(true)}>
              {t('competitive.damage.paste')}
            </Button>
          }
          renderRow={(s) => (
            <span className="flex items-center gap-2">
              <img src={spriteUrl(s.speciesId, { form: s.formId || undefined })} alt="" loading="lazy" className="h-9 w-9 shrink-0 [image-rendering:pixelated]" />
              <span className="font-semibold">{s.name}</span>
            </span>
          )}
        />
      ) : (
        <p className="text-sm text-muted">{t('common.loading')}</p>
      )}
    </section>
  )
}
