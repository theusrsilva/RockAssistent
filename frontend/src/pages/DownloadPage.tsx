import { useCallback, useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { useTranslation } from 'react-i18next'
import { Button, Callout, Card, Icon, PageTitle } from '../components/ui'
import { api } from '../lib/api'
import { groupDownloads, systemOf, type DownloadList, type System } from '../lib/downloads'
import { RELEASES_URL } from './AboutPage'

const icons: Record<System, string> = { windows: 'desktop_windows', mac: 'laptop_mac', linux: 'terminal' }

/** Baixar o app do PC (D50), só na versão online: os arquivos são os do último Release do GitHub. */
export default function DownloadPage() {
  const { t, i18n } = useTranslation()
  const [list, setList] = useState<DownloadList | null>(null)
  const [failed, setFailed] = useState(false)
  const load = useCallback(() => {
    setFailed(false)
    api.get<DownloadList>('/api/downloads').then(setList, () => setFailed(true))
  }, [])
  useEffect(load, [load])

  const mine = systemOf(navigator.userAgent, navigator.maxTouchPoints)
  const groups = list ? groupDownloads(list.files, mine) : []
  const size = (bytes: number) => `${Math.round(bytes / 1e6).toLocaleString(i18n.language)} MB`
  const date = list?.publishedAt && new Date(list.publishedAt).toLocaleDateString(i18n.language, { dateStyle: 'long' })

  return (
    <div className="flex max-w-[820px] flex-col gap-4">
      <PageTitle>{t('downloads.title')}</PageTitle>
      <p className="text-[15px] text-muted">{t('downloads.intro')}</p>
      {!mine && <Callout tone="slate">{t('downloads.onPhone')}</Callout>}

      {failed && (
        <Callout tone="amber">
          <div className="flex flex-col items-start gap-3">
            <span>
              {t('downloads.failed')}{' '}
              <a href={`${RELEASES_URL}/latest`} target="_blank" rel="noreferrer" className="font-semibold underline">
                {t('downloads.openGithub')}
              </a>
            </span>
            <Button variant="secondary" size="sm" onClick={load}>
              {t('downloads.retry')}
            </Button>
          </div>
        </Callout>
      )}
      {!list && !failed && <p className="text-muted">{t('common.loading')}</p>}

      {list && (
        <>
          <p className="text-sm font-semibold">
            {t('downloads.version', { version: list.version })}
            {date && <span className="font-normal text-muted"> · {date}</span>}
          </p>
          {groups.map(({ system, files }) => (
            <Card key={system} className={`flex flex-col gap-3 ${system === mine ? 'border-accent!' : ''}`}>
              <div className="flex items-center gap-3">
                <Icon name={icons[system]} className="text-[28px] text-accent" />
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-extrabold">{t(`downloads.${system}.name`)}</h2>
                  <p className="text-[13.5px] text-muted">{t(`downloads.${system}.needs`)}</p>
                </div>
              </div>
              <div className="flex flex-col gap-2.5">
                {files.map((f) => (
                  <a
                    key={f.name}
                    href={f.url}
                    rel="noreferrer"
                    className={`flex min-h-12 items-center gap-3 rounded-lg px-4 py-2 font-bold ${system === mine && f === files[0] ? 'bg-accent text-accent-ink' : 'border border-line bg-surface2'}`}
                  >
                    <Icon name="download" className="text-[22px]" />
                    <span className="min-w-0 flex-1">{t(`downloads.files.${f.kind}`)}</span>
                    <span className="text-[13px] font-semibold whitespace-nowrap">{size(f.size)}</span>
                  </a>
                ))}
              </div>
              <p className="text-[13.5px]">{t(`downloads.${system}.how`)}</p>
            </Card>
          ))}
          {!list.files.some((f) => f.kind === 'mac_app') && <p className="text-[13.5px] text-muted">{t('downloads.macLater')}</p>}

          <Card className="flex flex-col gap-1.5">
            <h2 className="text-base font-extrabold">{t('downloads.syncTitle')}</h2>
            <p className="text-sm">{t('downloads.syncText')}</p>
          </Card>
          {list.news && (
            <Card>
              <h2 className="mb-2 text-base font-extrabold">{t('downloads.news')}</h2>
              <div className="flex flex-col gap-2 text-sm [&_a]:break-all [&_a]:text-accent [&_a]:underline [&_ul]:list-disc [&_ul]:pl-5">
                <ReactMarkdown>{list.news}</ReactMarkdown>
              </div>
            </Card>
          )}
          <a href={list.pageUrl} target="_blank" rel="noreferrer" className="self-start text-sm font-semibold text-accent underline">
            {t('downloads.release')}
          </a>
        </>
      )}
    </div>
  )
}
