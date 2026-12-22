import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button, Callout, Icon, Modal, useToast } from '../../components/ui'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import {
  cloudErrorKey,
  ownerOf,
  setCloudStatus,
  useCloudStatus,
  type CloudConflict,
  type CloudPreview,
  type CloudRunSide,
  type CloudStatus,
  type SyncCounts,
} from '../../lib/cloud'

/** Configurações → Sincronização (D47): ligar com o código do Amigues, conferir a prévia, acompanhar e resolver conflitos. */
export function SyncCard() {
  const { t } = useTranslation()
  const toast = useToast()
  const { me } = useAuth()
  const local = me?.local !== false
  const owner = ownerOf(me)
  const status = useCloudStatus()
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  /** Um pedido que devolve o estado novo. */
  const run = useCallback(
    async (name: string, request: () => Promise<CloudStatus>) => {
      setBusy(name)
      setError(null)
      try {
        const next = await request()
        setCloudStatus(next, owner)
        return next
      } catch (e) {
        setError(t(cloudErrorKey(e)))
        return null
      } finally {
        setBusy(null)
      }
    },
    [owner, t],
  )
  const reload = useCallback(() => run('reload', () => api.get<CloudStatus>('/api/cloud')), [run])

  if (!status) return <p className="text-sm text-muted">{t('common.loading')}</p>
  const problem = error && (
    <Callout tone="amber" icon="cloud_off">
      {error}
    </Callout>
  )

  if (status.state === 'off')
    return (
      <Panel title={t('sync.offTitle')}>
        <p className="text-sm">{t('sync.offText', { url: host(status.url) })}</p>
        <p className="text-sm text-muted">{t('sync.offOptional')}</p>
        <Never />
        {problem}
        {local ? (
          <Button className="self-start" icon="link" disabled={!!busy} onClick={() => void run('pair', () => api.post<CloudStatus>('/api/cloud/pair'))}>
            {t(busy === 'pair' ? 'sync.connecting' : 'sync.connect')}
          </Button>
        ) : (
          <p className="text-[13px] text-muted">{t('sync.localOnly')}</p>
        )}
      </Panel>
    )

  if (status.state === 'pairing')
    return (
      <Pairing
        status={status}
        problem={problem}
        onDone={(message) => {
          void reload().then(() => message && setError(message))
        }}
        onCancel={() => void run('cancel', () => api.delete<CloudStatus>('/api/cloud/pair'))}
      />
    )

  if (status.state === 'preview')
    return (
      <Preview
        local={local}
        busy={!!busy}
        problem={problem}
        onConfirm={() => void run('confirm', () => api.post<CloudStatus>('/api/cloud/confirm'))}
        onCancel={() => void run('disconnect', () => api.delete<CloudStatus>('/api/cloud'))}
      />
    )

  return (
    <div className="flex flex-col gap-4">
      {status.conflicts.length > 0 && (
        <Panel title={t('sync.conflictsTitle')}>
          {status.conflicts.map((c) => (
            <Conflict
              key={c.id}
              conflict={c}
              disabled={!!busy}
              onChoose={(keep) =>
                void run('conflict', () =>
                  api.post<CloudStatus>(`/api/cloud/conflicts/${c.id}`, { keep, copySuffix: t('sync.copySuffix') }),
                ).then((s) => s && toast(t('sync.resolved')))
              }
            />
          ))}
        </Panel>
      )}
      <Connected
        status={status}
        local={local}
        busy={busy}
        problem={problem}
        onSync={() =>
          void run('sync', () => api.post<CloudStatus>('/api/cloud/sync')).then((s) => s && !s.lastError && s.conflicts.length === 0 && toast(t('sync.done')))
        }
        onDisconnect={() => run('disconnect', () => api.delete<CloudStatus>('/api/cloud'))}
      />
    </div>
  )
}

const host = (url: string) => url.replace(/^https?:\/\//, '')

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex max-w-[760px] flex-col gap-3 rounded-xl border border-line bg-surface px-4 py-[18px] sm:px-[22px]">
      <h2 className="font-bold">{title}</h2>
      {children}
    </section>
  )
}

function Never() {
  const { t } = useTranslation()
  return (
    <p className="flex gap-2 text-[13px] text-muted">
      <Icon name="lock" className="text-[18px]" />
      <span>{t('sync.never')}</span>
    </p>
  )
}

function Pairing({ status, problem, onDone, onCancel }: { status: CloudStatus; problem: ReactNode; onDone: (message?: string) => void; onCancel: () => void }) {
  const { t } = useTranslation()
  const [failure, setFailure] = useState<string | null>(null)
  const every = Math.max(3, status.interval ?? 5) * 1000
  const { userCode } = status

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    const check = async () => {
      try {
        const { status: answer } = await api.post<{ status: 'pending' | 'connected' | 'denied' | 'expired' }>('/api/cloud/pair/check')
        if (!alive) return
        setFailure(null)
        if (answer === 'connected') return onDone()
        if (answer !== 'pending') return onDone(t(answer === 'denied' ? 'sync.pairDenied' : 'sync.pairExpired'))
      } catch (e) {
        if (!alive) return
        setFailure(t(cloudErrorKey(e)))
      }
      timer = setTimeout(() => void check(), every)
    }
    timer = setTimeout(() => void check(), every)
    return () => {
      alive = false
      clearTimeout(timer)
    }
    // onDone muda a cada desenho; só o código decide se é outro pareamento
  }, [userCode, every, t])

  return (
    <Panel title={t('sync.pairTitle')}>
      <p className="text-sm">{t('sync.pairText')}</p>
      <div className="rounded-lg bg-surface2 px-4 py-3 text-center font-mono text-2xl font-bold tracking-[.12em] select-all">{userCode}</div>
      <div className="flex flex-wrap items-center gap-2">
        {status.pairUrl && (
          <a
            href={status.pairUrl}
            target="_blank"
            rel="noreferrer"
            className="touch-hit inline-flex h-10 items-center gap-2 rounded-lg bg-accent px-4 text-sm font-bold text-white"
          >
            <Icon name="open_in_new" className="text-[19px]" />
            {t('sync.pairOpen')}
          </a>
        )}
        <Button variant="secondary" onClick={onCancel}>
          {t('sync.cancel')}
        </Button>
      </div>
      <p className="text-[13px] break-all text-muted">{status.pairUrl}</p>
      <p className="text-[13px] text-muted">{t('sync.pairWaiting')}</p>
      {failure ? (
        <Callout tone="amber" icon="cloud_off">
          {failure}
        </Callout>
      ) : (
        problem
      )}
    </Panel>
  )
}

const rows: (keyof SyncCounts)[] = ['marks', 'pins', 'hunts', 'runs', 'builds', 'prefs']

function Preview({ local, busy, problem, onConfirm, onCancel }: { local: boolean; busy: boolean; problem: ReactNode; onConfirm: () => void; onCancel: () => void }) {
  const { t } = useTranslation()
  const [preview, setPreview] = useState<CloudPreview | null>(null)
  const [failure, setFailure] = useState<string | null>(null)

  const load = useCallback(() => {
    setFailure(null)
    api
      .post<CloudPreview>('/api/cloud/preview')
      .then(setPreview)
      .catch((e: unknown) => setFailure(t(cloudErrorKey(e))))
  }, [t])
  useEffect(() => {
    if (local) load()
  }, [load, local])

  if (!local)
    return (
      <Panel title={t('sync.previewTitle')}>
        <p className="text-sm text-muted">{t('sync.localOnly')}</p>
      </Panel>
    )
  return (
    <Panel title={t('sync.previewTitle')}>
      {preview && (
        <>
          <p className="text-sm">{t('sync.previewText', { name: preview.account ?? '?' })}</p>
          <table className="w-full max-w-[460px] text-sm">
            <thead>
              <tr className="text-left text-[12.5px] text-muted">
                <th className="py-1 pr-2 font-semibold">{t('sync.item')}</th>
                <th className="py-1 pr-2 text-right font-semibold">{t('sync.pc')}</th>
                <th className="py-1 text-right font-semibold">{t('sync.online')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((key) => (
                <tr key={key} className="border-t border-line">
                  <td className="py-1.5 pr-2">{t(`sync.${key}`)}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">{preview.pc[key]}</td>
                  <td className="py-1.5 text-right tabular-nums">{preview.online[key]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[13px] text-muted">{t('sync.previewBackup')}</p>
        </>
      )}
      {!preview && !failure && <p className="text-sm text-muted">{t('common.loading')}</p>}
      {failure && (
        <Callout tone="amber" icon="cloud_off">
          {failure}
        </Callout>
      )}
      {problem}
      <div className="flex flex-wrap gap-2">
        {preview ? (
          <Button icon="merge" disabled={busy} onClick={onConfirm}>
            {t(busy ? 'sync.confirming' : 'sync.confirm')}
          </Button>
        ) : (
          failure && (
            <Button variant="secondary" icon="refresh" onClick={load}>
              {t('sync.retry')}
            </Button>
          )
        )}
        <Button variant="secondary" disabled={busy} onClick={onCancel}>
          {t('sync.cancel')}
        </Button>
      </div>
    </Panel>
  )
}

function Connected({ status, local, busy, problem, onSync, onDisconnect }: { status: CloudStatus; local: boolean; busy: string | null; problem: ReactNode; onSync: () => void; onDisconnect: () => Promise<unknown> }) {
  const { t, i18n } = useTranslation()
  const [asking, setAsking] = useState(false)
  const working = busy === 'sync' || status.syncing
  return (
    <Panel title={t('sync.onTitle', { name: status.account ?? '?' })}>
      <p className="text-sm">{t('sync.onText')}</p>
      <p className="text-[13px] text-muted">
        {status.lastSyncAt ? t('sync.last', { when: when(status.lastSyncAt, i18n.language) }) : t('sync.never2')}
      </p>
      {problem ||
        (status.lastError && (
          <Callout tone="amber" icon="cloud_off">
            {t(cloudErrorKey(status.lastError))}
          </Callout>
        ))}
      {status.skipped > 0 && <p className="text-[13px] text-muted">{t('sync.skipped', { count: status.skipped })}</p>}
      <div className="flex flex-wrap gap-2">
        <Button icon="sync" disabled={!!busy || working} onClick={onSync}>
          {t(working ? 'sync.syncing' : 'sync.now')}
        </Button>
        {local && (
          <Button variant="secondary" icon="link_off" disabled={!!busy} onClick={() => setAsking(true)}>
            {t('sync.disconnect')}
          </Button>
        )}
      </div>
      <a href={status.url} target="_blank" rel="noreferrer" className="self-start text-sm font-semibold text-accent underline">
        {t('sync.openOnline')}
      </a>
      <Never />
      {asking && (
        <Modal
          title={t('sync.disconnectTitle')}
          actions={
            <>
              <Button variant="secondary" onClick={() => setAsking(false)}>
                {t('sync.cancel')}
              </Button>
              <Button disabled={!!busy} onClick={() => void onDisconnect().then(() => setAsking(false))}>
                {t('sync.disconnect')}
              </Button>
            </>
          }
        >
          <p className="text-sm">{t('sync.disconnectText')}</p>
        </Modal>
      )}
    </Panel>
  )
}

function Conflict({ conflict, disabled, onChoose }: { conflict: CloudConflict; disabled: boolean; onChoose: (keep: 'pc' | 'online') => void }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-sm">{t('sync.conflictText', { name: conflict.name })}</p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        <Side title={t('sync.pc')} side={conflict.pc} action={t('sync.keepPc')} disabled={disabled} onChoose={() => onChoose('pc')} />
        <Side title={t('sync.online')} side={conflict.online} action={t('sync.keepOnline')} disabled={disabled} onChoose={() => onChoose('online')} />
      </div>
    </div>
  )
}

function Side({ title, side, action, disabled, onChoose }: { title: string; side: CloudRunSide; action: string; disabled: boolean; onChoose: () => void }) {
  const { t, i18n } = useTranslation()
  return (
    <div className="flex min-w-0 flex-col gap-1 rounded-lg bg-surface2 px-3.5 py-3">
      <div className="text-[12.5px] font-semibold text-muted">{title}</div>
      <div className="font-bold break-words">{side.name}</div>
      <div className="text-[13px]">{t('sync.side', { caught: side.caught, dead: side.dead })}</div>
      {side.lastEventAt && <div className="text-[13px] text-muted">{t('sync.lastEvent', { when: when(side.lastEventAt, i18n.language) })}</div>}
      <Button variant="secondary" size="sm" className="mt-1.5 self-start" disabled={disabled} onClick={onChoose}>
        {action}
      </Button>
    </div>
  )
}

const when = (iso: string, lang: string) => new Date(iso).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' })
