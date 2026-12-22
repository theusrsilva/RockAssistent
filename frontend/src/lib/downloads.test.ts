import { describe, expect, it } from 'vitest'
import { groupDownloads, systemOf, type DownloadList } from './downloads'

describe('página Baixar', () => {
  it('reconhece o computador, e celular e tablet não têm instalador', () => {
    expect(systemOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('windows')
    expect(systemOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('mac')
    expect(systemOf('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5)).toBeNull()
    expect(systemOf('Mozilla/5.0 (X11; Linux x86_64)')).toBe('linux')
    expect(systemOf('Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile')).toBeNull()
    expect(systemOf('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBeNull()
  })

  it('põe o sistema de quem abriu primeiro e junta os dois do Linux', () => {
    const file = (kind: DownloadList['files'][number]['kind']) => ({ kind, name: kind, url: '', size: 1 })
    const files = [file('windows_installer'), file('mac_app'), file('deb'), file('app_image')]
    expect(groupDownloads(files, null).map((g) => g.system)).toEqual(['windows', 'mac', 'linux'])
    const linux = groupDownloads(files, 'linux')
    expect(linux.map((g) => g.system)).toEqual(['linux', 'windows', 'mac'])
    expect(linux[0].files.map((f) => f.kind)).toEqual(['deb', 'app_image'])
    // O do Mac entra no Release alguns minutos depois.
    expect(groupDownloads([file('windows_installer')], 'mac').map((g) => g.system)).toEqual(['windows'])
  })
})
