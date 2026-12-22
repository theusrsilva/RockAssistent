import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { cloudErrorKey, ownerOf, refreshOnline, setCloudStatus, useCloudStatus, type CloudStatus } from '../lib/cloud'
import { accountBar } from '../lib/accountBar'
import { Icon, useToast } from './ui'

const SYNC_TAB = '/configuracoes?aba=sincronizacao'
/** Resposta rápida demais também mostra que o botão fez algo. */
const MIN_SPIN_MS = 600

/** A conta de quem usa, com sincronizar e sair: no rodapé do menu lateral ou no fim do "Mais" do celular. */
export function AccountBar({ sheet = false }: { sheet?: boolean }) {
  const { t, i18n } = useTranslation()
  const toast = useToast()
  const navigate = useNavigate()
  const { me, logout } = useAuth()
  const cloud = useCloudStatus()
  const [busy, setBusy] = useState(false)
  const bar = accountBar(me, cloud)
  if (!bar) return null

  async function sync() {
    if (bar?.sync === 'choose') return void navigate(SYNC_TAB)
    setBusy(true)
    const spin = new Promise((done) => setTimeout(done, MIN_SPIN_MS))
    try {
      if (bar?.sync === 'refresh') {
        await refreshOnline(ownerOf(me))
        await spin
        toast(t('account.refreshed'))
        return
      }
      const next = await api.post<CloudStatus>('/api/cloud/sync')
      setCloudStatus(next, ownerOf(me))
      await spin
      if (next.conflicts.length > 0) navigate(SYNC_TAB)
      else if (next.lastError) toast(t(cloudErrorKey(next.lastError)), 'cloud_off')
      else toast(t('sync.done'))
    } catch (e) {
      toast(t(bar?.sync === 'refresh' ? 'account.refreshFailed' : cloudErrorKey(e)), 'cloud_off')
    } finally {
      setBusy(false)
    }
  }

  const working = busy || (bar.sync !== 'refresh' && !!cloud?.syncing)
  const problem = !working && (bar.sync === 'choose' || bar.sync === 'retry')
  const label = bar.sync && t(working && bar.sync !== 'refresh' ? 'sync.syncing' : `account.${bar.sync}`)
  const last = bar.sync && bar.sync !== 'refresh' && cloud?.lastSyncAt
    ? `\n${t('sync.last', { when: new Date(cloud.lastSyncAt).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' }) })}`
    : ''
  const button = `flex shrink-0 cursor-pointer items-center justify-center rounded-lg disabled:cursor-default ${
    sheet ? 'h-11 w-11 text-ink' : 'h-9 w-9 text-side-ink hover:bg-side-active'
  }`
  const icon = sheet ? 'text-[23px]' : 'text-[20px]'

  return (
    <div className={sheet ? 'flex h-[58px] items-center gap-1 border-t border-line pt-1 pl-3' : 'flex items-center gap-0.5 border-t border-side-line pt-2.5 pl-2'}>
      {bar.name === null ? (
        <Link to={SYNC_TAB} className={`flex min-w-0 flex-1 items-center gap-2 font-semibold ${sheet ? 'h-11 text-base' : 'h-9 text-[13px] text-side-muted hover:text-side-ink'}`}>
          <Icon name="link" className={icon} />
          <span className="truncate">{t('account.connect')}</span>
        </Link>
      ) : (
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <Icon name="person" className={`${icon} ${sheet ? 'text-accent' : 'text-side-muted'}`} />
          <span className={`truncate font-semibold ${sheet ? 'text-base' : 'text-[13.5px]'}`} title={bar.name}>
            {bar.name}
          </span>
        </span>
      )}
      {bar.sync && (
        <button type="button" className={button} disabled={working} title={`${label}${last}`} aria-label={label ?? undefined} onClick={() => void sync()}>
          <Icon name={problem ? 'sync_problem' : 'sync'} className={`${icon} ${problem ? (sheet ? 'text-warn' : 'text-[#f5b84b]') : ''} ${working ? 'animate-spin [animation-direction:reverse]' : ''}`} />
        </button>
      )}
      {bar.logout && (
        <button type="button" className={button} title={t('login.logout')} aria-label={t('login.logout')} onClick={() => void logout()}>
          <Icon name="logout" className={icon} />
        </button>
      )}
    </div>
  )
}
