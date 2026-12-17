import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { spriteUrl } from '../lib/api'
import { speciesHref } from '../lib/dex'
import { gameVersionByKey } from '../lib/gameVersions'
import { MAX_PINS, usePins, type DexPin } from '../lib/pins'
import { Icon, useToast } from './ui'

/** Posição guardada neste aparelho (a tela do PC e a do celular têm tamanhos diferentes). */
interface Spot {
  /** Distância da borda direita e da de baixo, em px. */
  right: number
  bottom: number
}

const DOCK_KEY = 'traderock.pins.dock'
const BUBBLE_KEY = 'traderock.pins.bubble'
/** Altura da barra de menu de baixo no celular (h-16) e uma folga. */
const MOBILE_NAV = 64

function loadSpot(key: string, fallback: Spot): Spot {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<Spot> | null
    if (saved && typeof saved.right === 'number' && typeof saved.bottom === 'number') return { right: saved.right, bottom: saved.bottom }
  } catch {
    // sem posição guardada
  }
  return fallback
}

function saveSpot(key: string, spot: Spot) {
  try {
    localStorage.setItem(key, JSON.stringify(spot))
  } catch {
    // sem armazenamento: vale só nesta visita
  }
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max))

/** Nome do jogo para a dica e a lista. */
const gameName = (key: string) => {
  try {
    return gameVersionByKey(key).name
  } catch {
    return key
  }
}

/**
 * Arrastar: segue o ponteiro (mouse ou dedo) a partir de onde começou e só conta como arrasto depois de 6 px; antes
 * disso é um toque. A posição fica dentro da janela.
 */
function useDrag(
  key: string,
  fallback: Spot,
  limits: { minBottom: number },
  onDrop?: (spot: Spot, el: HTMLElement) => Spot,
) {
  const [spot, setSpot] = useState(() => loadSpot(key, fallback))
  const ref = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number; start: Spot; moved: boolean } | null>(null)

  // A janela encolheu: volta para dentro.
  useEffect(() => {
    const fit = () => {
      const el = ref.current
      if (!el) return
      setSpot((s) => ({
        right: clamp(s.right, 0, window.innerWidth - el.offsetWidth),
        bottom: clamp(s.bottom, limits.minBottom, window.innerHeight - el.offsetHeight),
      }))
    }
    fit()
    window.addEventListener('resize', fit)
    return () => window.removeEventListener('resize', fit)
  }, [limits.minBottom])

  const onPointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0) return
    drag.current = { x: e.clientX, y: e.clientY, start: spot, moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current
    const el = ref.current
    if (!d || !el) return
    const dx = e.clientX - d.x
    const dy = e.clientY - d.y
    if (!d.moved && Math.hypot(dx, dy) < 6) return
    d.moved = true
    setSpot({
      right: clamp(d.start.right - dx, 0, window.innerWidth - el.offsetWidth),
      bottom: clamp(d.start.bottom - dy, limits.minBottom, window.innerHeight - el.offsetHeight),
    })
  }
  /** Devolve true quando foi só um toque (sem arrastar). */
  const onPointerUp = (): boolean => {
    const d = drag.current
    drag.current = null
    if (!d) return false
    if (!d.moved) return true
    setSpot((s) => {
      const next = onDrop && ref.current ? onDrop(s, ref.current) : s
      saveSpot(key, next)
      return next
    })
    return false
  }
  return { spot, ref, onPointerDown, onPointerMove, onPointerUp }
}

/** Pokémon fixados: barra arrastável no PC; no celular, uma bolinha arrastável que abre a lista. */
export function PinnedPokemon({ mobile }: { mobile: boolean }) {
  const { pins, unpin } = usePins()
  const { t } = useTranslation()
  const toast = useToast()
  if (pins.length === 0) return null
  const remove = async (p: DexPin) => {
    if (!(await unpin(p))) toast(t('dex.pins.error'))
  }
  return mobile ? <PinBubble pins={pins} onRemove={remove} /> : <PinDock pins={pins} onRemove={remove} />
}

function PinDock({ pins, onRemove }: { pins: DexPin[]; onRemove: (p: DexPin) => void }) {
  const { t } = useTranslation()
  const drag = useDrag(DOCK_KEY, { right: 20, bottom: 20 }, { minBottom: 0 })
  return (
    <div
      ref={drag.ref}
      style={{ right: drag.spot.right, bottom: drag.spot.bottom }}
      className="fixed z-40 flex items-center gap-1 rounded-full border border-line bg-surface py-1.5 pr-2 pl-1 shadow-lg"
      role="toolbar"
      aria-label={t('dex.pins.title')}
    >
      <button
        type="button"
        title={t('dex.pins.move')}
        aria-label={t('dex.pins.move')}
        onPointerDown={drag.onPointerDown}
        onPointerMove={drag.onPointerMove}
        onPointerUp={drag.onPointerUp}
        className="flex h-11 w-6 cursor-grab touch-none items-center justify-center text-muted active:cursor-grabbing"
      >
        <Icon name="drag_indicator" className="text-[20px]" />
      </button>
      {pins.map((p) => (
        <div key={`${p.species}-${p.formId ?? 0}`} className="group relative">
          <Link
            to={speciesHref(p.species, p.game, { formId: p.formId })}
            aria-label={`${p.name} · ${gameName(p.game)}`}
            className="flex h-11 w-11 items-center justify-center rounded-full border-2 border-line bg-surface hover:border-accent"
          >
            <img src={spriteUrl(p.species, { form: p.formId })} alt="" className="h-10 w-10 [image-rendering:pixelated]" loading="lazy" />
          </Link>
          <span className="pointer-events-none absolute bottom-full left-1/2 mb-2 hidden -translate-x-1/2 rounded-lg bg-ink px-2.5 py-1 text-[12.5px] whitespace-nowrap text-bg group-hover:block group-focus-within:block">
            {p.name} · {gameName(p.game)}
          </span>
          <button
            type="button"
            aria-label={t('dex.pins.remove', { name: p.name })}
            onClick={() => onRemove(p)}
            className="absolute -top-1.5 -right-1.5 hidden h-5 w-5 cursor-pointer items-center justify-center rounded-full bg-ink text-bg group-hover:flex group-focus-within:flex"
          >
            <Icon name="close" className="text-[14px]" />
          </button>
        </div>
      ))}
    </div>
  )
}

function PinBubble({ pins, onRemove }: { pins: DexPin[]; onRemove: (p: DexPin) => void }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  // Solta: gruda na borda mais perto (esquerda ou direita).
  const drag = useDrag(BUBBLE_KEY, { right: 14, bottom: MOBILE_NAV + 16 }, { minBottom: MOBILE_NAV + 8 }, (s, el) => ({
    ...s,
    right: s.right + el.offsetWidth / 2 > window.innerWidth / 2 ? window.innerWidth - el.offsetWidth - 14 : 14,
  }))
  const last = pins[pins.length - 1]
  return (
    <>
      <div ref={drag.ref} style={{ right: drag.spot.right, bottom: drag.spot.bottom }} className="fixed z-40">
        <button
          type="button"
          aria-label={t('dex.pins.open', { count: pins.length })}
          aria-expanded={open}
          onPointerDown={drag.onPointerDown}
          onPointerMove={drag.onPointerMove}
          onPointerUp={() => {
            if (drag.onPointerUp()) setOpen(true)
          }}
          className="relative flex h-14 w-14 cursor-pointer touch-none items-center justify-center rounded-full border-2 border-line bg-surface shadow-lg"
        >
          <img src={spriteUrl(last.species, { form: last.formId })} alt="" className="h-12 w-12 [image-rendering:pixelated]" draggable={false} />
          <span className="absolute -top-1 -right-1 flex h-[22px] min-w-[22px] items-center justify-center rounded-full border-2 border-surface bg-accent px-1 text-[12px] font-extrabold text-white">
            {pins.length}
          </span>
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-45 flex items-end bg-black/40" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-label={t('dex.pins.title')}
            className="flex max-h-[80vh] w-full flex-col rounded-t-[18px] bg-surface px-3 pt-2.5 pb-[calc(18px+env(safe-area-inset-bottom))]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mt-0.5 mb-2.5 h-1 w-10 shrink-0 rounded-sm bg-line" />
            <div className="flex items-baseline justify-between px-2 pb-1.5 font-bold">
              <span>{t('dex.pins.title')}</span>
              <span className="text-sm font-semibold text-muted">
                {pins.length}/{MAX_PINS}
              </span>
            </div>
            <ul className="flex flex-col overflow-y-auto">
              {pins.map((p) => (
                <li key={`${p.species}-${p.formId ?? 0}`} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false)
                      navigate(speciesHref(p.species, p.game, { formId: p.formId }))
                    }}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-surface2"
                  >
                    <img src={spriteUrl(p.species, { form: p.formId })} alt="" className="h-11 w-11 shrink-0 [image-rendering:pixelated]" loading="lazy" />
                    <span className="flex min-w-0 flex-col leading-tight">
                      <span className="truncate font-bold">{p.name}</span>
                      <span className="truncate text-[12.5px] text-muted">{gameName(p.game)}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={t('dex.pins.remove', { name: p.name })}
                    onClick={() => onRemove(p)}
                    className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-line text-muted"
                  >
                    <Icon name="close" className="text-[19px]" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  )
}
