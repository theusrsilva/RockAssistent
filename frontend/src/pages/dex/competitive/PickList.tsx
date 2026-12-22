import { useMemo, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Icon, inputClass } from '../../../components/ui'

const PAGE = 50

/** Lista de escolha com busca: o que está marcado fica destacado, e tocar de novo tira. Mostra 50 por vez ao rolar. */
export function PickList<T extends { id: string | number; name: string }>({
  items,
  selected,
  onPick,
  searchText,
  searchLabel,
  renderRow,
  toolbar,
}: {
  items: T[]
  selected: (T['id'] | null)[]
  onPick: (id: T['id']) => void
  /** O texto em que a busca procura (nome, efeito, tipo...). */
  searchText: (item: T) => string
  searchLabel: string
  renderRow: (item: T) => ReactNode
  toolbar?: ReactNode
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const found = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    if (words.length === 0) return items
    const matches = items.filter((i) => {
      const text = searchText(i).toLowerCase()
      return words.every((w) => text.includes(w))
    })
    // Quem tem a busca no nome vem antes de quem só a tem no efeito.
    const inName = (i: T) => (i.name.toLowerCase().includes(query.trim().toLowerCase()) ? 0 : 1)
    return matches.sort((a, b) => inName(a) - inName(b))
  }, [items, query, searchText])

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-44 flex-1">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[19px] text-muted" />
          <input
            type="search"
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(PAGE)
            }}
            className={`${inputClass} pl-9.5!`}
          />
        </div>
        {toolbar}
      </div>
      <ul
        className="flex max-h-[min(58vh,30rem)] flex-col divide-y divide-line overflow-y-auto overscroll-contain rounded-lg border border-line bg-bg"
        onScroll={(e) => {
          const el = e.currentTarget
          if (limit < found.length && el.scrollTop + el.clientHeight >= el.scrollHeight - 200) setLimit((l) => l + PAGE)
        }}
      >
        {found.slice(0, limit).map((item) => {
          const on = selected.includes(item.id)
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onPick(item.id)}
                className={`flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left text-sm ${on ? 'bg-accent-soft' : 'hover:bg-surface2'}`}
              >
                <Icon name={on ? 'check_circle' : 'radio_button_unchecked'} filled={on} className={`text-[18px] ${on ? 'text-accent' : 'text-line'}`} />
                <span className="min-w-0 flex-1">{renderRow(item)}</span>
              </button>
            </li>
          )
        })}
        {found.length === 0 && <li className="px-3 py-4 text-sm text-muted">{t('competitive.nothingFound')}</li>}
      </ul>
    </div>
  )
}
