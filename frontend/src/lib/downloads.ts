import type { InstallKind } from '../pages/UpdateCard'

export interface DownloadList {
  version: string
  publishedAt: string | null
  pageUrl: string
  news: string
  files: { kind: InstallKind; name: string; url: string; size: number }[]
}

export type System = 'windows' | 'mac' | 'linux'

/** O computador de quem abriu a página; null no celular e no tablet, onde nenhum instalador serve. */
export function systemOf(userAgent: string, touchPoints = 0): System | null {
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(userAgent)) return null
  if (/Windows/i.test(userAgent)) return 'windows'
  // O iPad se apresenta como Mac; o Mac não tem tela de toque.
  if (/Macintosh|Mac OS X/i.test(userAgent)) return touchPoints > 1 ? null : 'mac'
  if (/Linux|X11/i.test(userAgent)) return 'linux'
  return null
}

const systems: Partial<Record<InstallKind, System>> = { windows_installer: 'windows', mac_app: 'mac', deb: 'linux', app_image: 'linux' }

/** Os arquivos por sistema, com o de quem abriu primeiro. */
export function groupDownloads(files: DownloadList['files'], mine: System | null) {
  const order: System[] = ['windows', 'mac', 'linux']
  if (mine) order.sort((a, b) => Number(b === mine) - Number(a === mine))
  return order.map((system) => ({ system, files: files.filter((f) => systems[f.kind] === system) })).filter((g) => g.files.length > 0)
}
