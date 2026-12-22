import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, Button, Callout, Field, Icon, IconButton, inputClass, Modal, selectClass, useToast } from '../../../components/ui'
import { ApiError, spriteUrl } from '../../../lib/api'
import { formById } from '../../../lib/competitive/analysis'
import { useAppliedChanges } from '../../../lib/synced'
import { createBuild, deleteBuild, listBuilds, loadCatalog, loadFormats, loadKit, updateBuild, useExtra, useKit } from '../../../lib/competitive/api'
import { convertSetup, draftKey, newSetup, readDraft, sameSetup } from '../../../lib/competitive/build'
import { fromShowdown, toShowdown } from '../../../lib/competitive/showdown'
import type { Format, Kit, SavedBuild, Setup } from '../../../lib/competitive/types'
import { gameVersionByKey, gameVersionsByGeneration } from '../../../lib/gameVersions'
import { setPreference, usePreference } from '../../../lib/preferences'
import { Compare } from '../competitive/Compare'
import { AbilityStep, DetailsStep, ItemStep, MovesStep, PointsStep } from '../competitive/steps'
import { StickySummary, Summary, type View } from '../competitive/Summary'

const CHAMPIONS = 'champions'
const MAX_NAME = 40
const formatName = (key: string) => (key === CHAMPIONS ? 'Pokémon Champions' : (gameVersionByKey(key)?.name ?? key))

/** Montar uma versão competitiva deste Pokémon, por etapas, e ver se ela funciona. Só simulação. */
export function CompetitiveTab(props: { species: number; formId: number; game: string }) {
  return <Workbench key={props.species} {...props} />
}

type Dialog =
  | { kind: 'name'; mode: 'create' | 'rename' }
  | { kind: 'delete' }
  | { kind: 'import' }
  | { kind: 'text'; text: string }
  | { kind: 'discard'; next: () => void }

function Workbench({ species, formId, game }: { species: number; formId: number; game: string }) {
  const { t } = useTranslation()
  const toast = useToast()
  const [formats, setFormats] = useState<Format[] | null>(null)
  const [saved, setSaved] = useState<SavedBuild[]>([])
  const [failed, setFailed] = useState(false)
  // null = mesa limpa, que segue o jogo e a forma da ficha.
  const stored = readDraft(usePreference(draftKey(species)))
  const [picked, setPicked] = useState<{ format: string; game: string } | null>(null)
  const [view, setView] = useState<View>({ battleForm: null, tera: false })
  const [step, setStep] = useState<string | null>(null)
  const [comparing, setComparing] = useState<string | null>(null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [busy, setBusy] = useState(false)
  const summaryRef = useRef<HTMLDivElement>(null)
  const lastFormat = useRef('')

  useEffect(() => {
    let current = true
    loadFormats(species).then((f) => current && setFormats(f), () => current && setFailed(true))
    return () => {
      current = false
    }
  }, [species])

  // De novo quando chega algo da sincronização (D47).
  const applied = useAppliedChanges()
  useEffect(() => {
    let current = true
    listBuilds(species).then((b) => current && setSaved(b), () => current && setFailed(true))
    return () => {
      current = false
    }
  }, [species, applied])

  const has = (key: string) => !!formats?.some((f) => f.key === key && f.available)
  const draft = stored && has(stored.format) ? stored : null
  // O primeiro jogo em que ele existe; o Champions, só se não houver nenhum.
  const available = formats?.filter((f) => f.available) ?? []
  const initial = has(game) ? game : ((available.find((f) => f.key !== CHAMPIONS) ?? available[0])?.key ?? null)
  const format = draft?.format ?? (picked?.game === game ? picked.format : initial)
  const kit = useKit(species, format)
  const fresh = useMemo(() => {
    if (!kit) return null
    // Mega e companhia na ficha: monta a forma de onde ela sai.
    const seen = kit.forms.find((f) => f.formId === formId)
    return newSetup(kit, seen?.from[0] ?? formId)
  }, [kit, formId])
  const setup: Setup | null = draft ?? fresh
  const extra = useExtra(kit, setup)
  const openBuild = saved.find((b) => b.id === draft?.savedId) ?? null
  const dirty = !!draft && !!fresh && !(openBuild ? sameSetup(openBuild, draft) : sameSetup(fresh, draft))

  const put = (next: Setup, savedId = openBuild?.id ?? null) => {
    void setPreference(draftKey(species), { format: next.format, formId: next.formId, build: next.build, savedId })
  }
  const clear = () => {
    void setPreference(draftKey(species), null)
    setView({ battleForm: null, tera: false })
    setStep(null)
  }
  /** Abre outra coisa na mesa; com mudanças não salvas, pergunta antes. */
  const leave = (next: () => void) => (dirty ? setDialog({ kind: 'discard', next }) : next())
  const open = (build: SavedBuild) =>
    leave(() => {
      put(build, build.id)
      setView({ battleForm: null, tera: false })
      if (comparing === build.id) setComparing(null)
    })

  const changeFormat = async (key: string) => {
    lastFormat.current = key
    if (!draft || !kit) return setPicked({ format: key, game })
    try {
      const next = await loadKit(species, key)
      if (lastFormat.current !== key) return
      // Uma montagem salva continua sendo ela: salvar guarda no formato novo.
      const { setup: converted, dropped } = convertSetup(draft, kit.rules, next)
      put(converted)
      setView({ battleForm: null, tera: false })
      if (dropped.length > 0) toast(t('competitive.dropped', { list: dropped.map((d) => t(`competitive.droppedItem.${d}`)).join(', ') }))
    } catch {
      toast(t('common.error'))
    }
  }

  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    try {
      await work()
      setDialog(null)
    } catch (e) {
      const code = e instanceof ApiError ? e.code : null
      toast(t(`competitive.errors.${code}`, { defaultValue: t('common.error') }))
    } finally {
      setBusy(false)
    }
  }
  const keep = (build: SavedBuild) => setSaved((list) => (list.some((b) => b.id === build.id) ? list.map((b) => (b.id === build.id ? build : b)) : [...list, build]))
  const create = (name: string, current: Setup) =>
    run(async () => {
      const build = await createBuild(species, name, current)
      keep(build)
      put(build, build.id)
      toast(t('common.saved'))
    })
  const update = (name: string, current: Setup) =>
    run(async () => {
      if (!openBuild) return
      keep(await updateBuild(openBuild.id, name, current))
      toast(t('common.saved'))
    })
  /** A cópia vai para a mesa, já ao lado da original. */
  const duplicate = (current: Setup) =>
    run(async () => {
      if (!openBuild) return
      const copy = await createBuild(species, copyName(openBuild.name, saved, t('competitive.copy')), current)
      keep(copy)
      put(copy, copy.id)
      setComparing(openBuild.id)
      toast(t('competitive.duplicated'))
    })
  const remove = () =>
    run(async () => {
      if (!openBuild) return
      await deleteBuild(openBuild.id)
      setSaved((list) => list.filter((b) => b.id !== openBuild.id))
      if (comparing === openBuild.id) setComparing(null)
      clear()
    })
  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast(t('competitive.copied'))
    } catch {
      setDialog({ kind: 'text', text }) // sem acesso à área de transferência (celular no HTTP): mostra para copiar à mão
    }
  }

  if (failed)
    return (
      <Callout tone="red" icon="error">
        {t('dex.error')}
      </Callout>
    )
  if (formats && !format)
    return (
      <Callout tone="amber" icon="info">
        {t('competitive.nowhere')}
      </Callout>
    )
  if (!formats || !kit || !setup) return <p className="text-sm text-muted">{t('common.loading')}</p>

  const steps = [
    ...(kit.rules.items ? ['item'] : []),
    ...(kit.rules.abilities ? ['ability'] : []),
    'moves',
    'points',
    'details',
  ]
  const current = step && steps.includes(step) ? step : steps[0]
  const goNext = () => setStep(steps[Math.min(steps.length - 1, steps.indexOf(current) + 1)])
  const props = { kit, setup, extra, onChange: put }
  const deskName = openBuild ? openBuild.name + (dirty ? ' *' : '') : t('competitive.desk')
  const other = saved.find((b) => b.id === comparing) ?? null
  const formMissing = !draft && formId !== 0 && !kit.forms.some((f) => f.formId === formId)

  return (
    <div className="flex flex-col gap-3.5">
      <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-3.5 sm:p-5">
        <div className="flex flex-wrap items-end gap-2.5">
          <div className="min-w-56 flex-1 sm:max-w-sm">
            <Field label={t('competitive.format')}>
              <select className={selectClass} value={format ?? ''} onChange={(e) => void changeFormat(e.target.value)}>
                <option value={CHAMPIONS} disabled={!has(CHAMPIONS)}>
                  {formatName(CHAMPIONS)}
                  {!has(CHAMPIONS) && ` (${t('competitive.notThere')})`}
                </option>
                {gameVersionsByGeneration().map(({ generation, games }) => (
                  <optgroup key={generation} label={t('dex.generation', { n: generation })}>
                    {games.map((g) => (
                      <option key={g.key} value={g.key} disabled={!has(g.key)}>
                        {g.name}
                        {!has(g.key) && ` (${t('competitive.notThere')})`}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </Field>
          </div>
          {format !== CHAMPIONS && has(CHAMPIONS) && (
            <Button variant="secondary" icon="trophy" onClick={() => void changeFormat(CHAMPIONS)}>
              {t('competitive.tryChampions')}
            </Button>
          )}
          {format === CHAMPIONS && has(game) && game !== CHAMPIONS && (
            <Button variant="ghost" onClick={() => void changeFormat(game)}>
              {t('competitive.backTo', { game: formatName(game) })}
            </Button>
          )}
        </div>
        {!draft && !has(game) && format === initial && (
          <Callout tone="amber" icon="info">
            {t('competitive.openedIn', { name: kit.speciesName, game: formatName(game), format: formatName(kit.format) })}
          </Callout>
        )}
        {formMissing && (
          <Callout tone="amber" icon="info">
            {t('competitive.formMissing', { format: formatName(kit.format), form: formById(kit, setup.formId).name })}
          </Callout>
        )}
        {saved.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-bold">{t('competitive.savedBuilds')}</span>
            <ul className="flex flex-wrap gap-2">
              {saved.map((b) => (
                <li key={b.id} className="max-w-full">
                  <button
                    type="button"
                    aria-pressed={openBuild?.id === b.id}
                    onClick={() => openBuild?.id !== b.id && open(b)}
                    className={`flex max-w-full cursor-pointer items-center gap-2 rounded-lg border py-1 pr-3 pl-1.5 text-left text-sm ${openBuild?.id === b.id ? 'border-accent bg-accent-soft' : 'border-line bg-bg hover:bg-surface2'}`}
                  >
                    <img src={spriteUrl(species, { shiny: b.build.shiny, form: b.formId || undefined })} alt="" className="h-9 w-9 shrink-0 [image-rendering:pixelated]" />
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{b.name}</span>
                      <span className="block truncate text-xs text-muted">{formatName(b.format)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <span className="mr-auto flex min-w-0 items-center gap-1.5">
            <span className="min-w-0 font-bold [overflow-wrap:anywhere]">{openBuild?.name ?? t('competitive.desk')}</span>
            {openBuild && <IconButton name="edit" label={t('competitive.rename')} onClick={() => setDialog({ kind: 'name', mode: 'rename' })} />}
            {dirty && <Badge tone="amber">{t('competitive.unsaved')}</Badge>}
          </span>
          <Button
            size="sm"
            icon="save"
            disabled={busy || (!!openBuild && !dirty)}
            onClick={() => (openBuild ? void update(openBuild.name, setup) : setDialog({ kind: 'name', mode: 'create' }))}
          >
            {t('common.save')}
          </Button>
          {openBuild && (
            <Button size="sm" variant="secondary" icon="content_copy" disabled={busy} onClick={() => void duplicate(setup)}>
              {t('competitive.duplicate')}
            </Button>
          )}
          {saved.length > 0 && !other && (
            <Button
              size="sm"
              variant="secondary"
              icon="compare_arrows"
              onClick={() => setComparing((saved.find((b) => b.id !== openBuild?.id) ?? saved[0]).id)}
            >
              {t('competitive.compare')}
            </Button>
          )}
          <Button size="sm" variant="ghost" icon="upload" onClick={() => setDialog({ kind: 'import' })}>
            {t('competitive.import')}
          </Button>
          <Button size="sm" variant="ghost" icon="assignment" onClick={() => void copyText(toShowdown(kit, setup, extra))}>
            {t('competitive.copyText')}
          </Button>
          {draft && (
            <Button size="sm" variant="ghost" icon="add" onClick={() => leave(clear)}>
              {t('competitive.startOver')}
            </Button>
          )}
          {openBuild && <IconButton name="delete" label={t('common.delete')} onClick={() => setDialog({ kind: 'delete' })} />}
        </div>
      </section>

      {other && (
        <Compare
          desk={{ kit, setup, extra }}
          deskName={deskName}
          saved={saved}
          otherId={other.id}
          onOther={setComparing}
          onClose={() => setComparing(null)}
          view={view}
          species={species}
        />
      )}

      <StickySummary kit={kit} setup={setup} view={view} onOpen={() => summaryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />

      <div className="grid items-start gap-3.5 lg:grid-cols-[minmax(0,1fr)_minmax(340px,420px)]">
        <section className="flex min-w-0 flex-col gap-3.5 rounded-xl border border-line bg-surface p-3.5 sm:p-5">
          <div className="flex gap-1.5 scroll-x pb-1" role="tablist" aria-label={t('competitive.stepsLabel')}>
            {steps.map((s, i) => (
              <button
                key={s}
                type="button"
                role="tab"
                aria-selected={current === s}
                ref={current === s ? showInStrip : undefined}
                onClick={() => setStep(s)}
                className={`flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold ${current === s ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-bg text-ink hover:bg-surface2'}`}
              >
                {isDone(s, setup, kit) ? <Icon name="check" className="text-[17px]" /> : <span className="font-mono text-xs opacity-70">{i + 1}</span>}
                {t(`competitive.steps.${s}`)}
              </button>
            ))}
          </div>
          {current === 'item' && <ItemStep {...props} onDone={goNext} />}
          {current === 'ability' && <AbilityStep {...props} onDone={goNext} />}
          {current === 'moves' && <MovesStep key={`${kit.format} ${openBuild?.id}`} {...props} onDone={goNext} />}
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
        <div ref={summaryRef} className="min-w-0 scroll-mt-32 rounded-xl border border-line bg-surface p-3.5 sm:p-5 lg:sticky lg:top-2 lg:max-h-[calc(100dvh-1rem)] lg:overflow-y-auto">
          <Summary kit={kit} setup={setup} extra={extra} view={view} onView={setView} />
        </div>
      </div>
      <p className="text-[12.5px] text-muted">{t('competitive.about')}</p>

      {dialog?.kind === 'name' && (
        <NameDialog
          title={t(dialog.mode === 'create' ? 'competitive.saveAs' : 'competitive.rename')}
          initial={dialog.mode === 'rename' ? (openBuild?.name ?? '') : ''}
          placeholder={kit.items.find((i) => i.id === setup.build.item)?.name ?? kit.speciesName}
          busy={busy}
          onCancel={() => setDialog(null)}
          // Renomear não salva as mudanças da mesa.
          onSave={(name) => void (dialog.mode === 'create' ? create(name, setup) : openBuild && update(name, openBuild))}
        />
      )}
      {dialog?.kind === 'delete' && openBuild && (
        <Modal
          title={t('competitive.deleteTitle', { name: openBuild.name })}
          actions={
            <>
              <Button variant="ghost" onClick={() => setDialog(null)}>
                {t('common.cancel')}
              </Button>
              <Button variant="danger" disabled={busy} onClick={() => void remove()}>
                {t('common.delete')}
              </Button>
            </>
          }
        >
          {t('competitive.deleteText')}
        </Modal>
      )}
      {dialog?.kind === 'discard' && (
        <Modal
          title={t('competitive.discardTitle')}
          actions={
            <>
              <Button variant="ghost" onClick={() => setDialog(null)}>
                {t('common.cancel')}
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setDialog(null)
                  dialog.next()
                }}
              >
                {t('competitive.discard')}
              </Button>
            </>
          }
        >
          {t('competitive.discardText')}
        </Modal>
      )}
      {dialog?.kind === 'text' && (
        <Modal title={t('competitive.showdownText')} actions={<Button onClick={() => setDialog(null)}>{t('common.close')}</Button>}>
          <p className="mb-2 text-muted">{t('competitive.copyByHand')}</p>
          <textarea readOnly rows={12} className={`${inputClass} h-auto! py-2 font-mono text-[13px]!`} value={dialog.text} onFocus={(e) => e.target.select()} />
        </Modal>
      )}
      {dialog?.kind === 'import' && (
        <ImportDialog
          kit={kit}
          warnDiscard={dirty}
          onCancel={() => setDialog(null)}
          onImported={(next) => {
            put(next, null)
            setView({ battleForm: null, tera: false })
          }}
          onDone={() => setDialog(null)}
        />
      )}
    </div>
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

function copyName(name: string, saved: SavedBuild[], suffix: string): string {
  const base = name.replace(new RegExp(`\\s\\(${suffix}( \\d+)?\\)$`), '')
  for (let n = 1; ; n++) {
    const end = ` (${suffix}${n > 1 ? ` ${n}` : ''})`
    const next = base.slice(0, MAX_NAME - end.length) + end
    if (!saved.some((b) => b.name === next)) return next
  }
}

function NameDialog({ title, initial, placeholder, busy, onCancel, onSave }: { title: string; initial: string; placeholder: string; busy: boolean; onCancel: () => void; onSave: (name: string) => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState(initial)
  const save = () => onSave((name.trim() || placeholder).slice(0, MAX_NAME))
  return (
    <Modal
      title={title}
      actions={
        <>
          <Button variant="ghost" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button disabled={busy} onClick={save}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy) save()
        }}
      >
        <Field label={t('competitive.buildName')}>
          <input autoFocus className={inputClass} maxLength={MAX_NAME} placeholder={placeholder} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      </form>
    </Modal>
  )
}

function ImportDialog({ kit, warnDiscard, onCancel, onImported, onDone }: { kit: Kit; warnDiscard: boolean; onCancel: () => void; onImported: (setup: Setup) => void; onDone: () => void }) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [skipped, setSkipped] = useState<string[] | null>(null)
  const submit = async () => {
    try {
      const result = fromShowdown(text, kit, await loadCatalog(kit.format))
      if (!result.ok) return setMessage(t(`competitive.importErrors.${result.error}`, { name: result.name, species: kit.speciesName }))
      onImported(result.setup)
      if (result.skipped.length === 0) return onDone()
      setSkipped(result.skipped.map((s) => t(`competitive.skipped.${s.kind}`, { text: s.text })))
    } catch {
      setMessage(t('common.error'))
    }
  }
  if (skipped)
    return (
      <Modal title={t('competitive.importedWith')} actions={<Button onClick={onDone}>{t('common.close')}</Button>}>
        <p className="mb-2">{t('competitive.skippedText', { format: formatName(kit.format) })}</p>
        <ul className="list-disc pl-5 [overflow-wrap:anywhere]">
          {skipped.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      </Modal>
    )
  return (
    <Modal
      title={t('competitive.import')}
      actions={
        <>
          <Button variant="ghost" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
          <Button disabled={!text.trim()} onClick={() => void submit()}>
            {t('competitive.importNow')}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2.5">
        <p className="text-muted">{t('competitive.importHelp', { name: kit.speciesName, format: formatName(kit.format) })}</p>
        <textarea
          autoFocus
          rows={11}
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
        {warnDiscard && (
          <Callout tone="amber" icon="warning">
            {t('competitive.importDiscards')}
          </Callout>
        )}
      </div>
    </Modal>
  )
}
