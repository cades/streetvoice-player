import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)

const APP = 'StreetVoice.app'
const BUNDLE_ID = 'tw.cades.streetvoice-menubar'

export const releaseUrl = (version: string) =>
  `https://github.com/cades/streetvoice-player/releases/download/v${version}/${APP}.zip`

export const ownVersion = (): string => {
  let folder = dirname(fileURLToPath(import.meta.url))
  while (true) {
    const file = join(folder, 'package.json')
    if (existsSync(file)) {
      const manifest = JSON.parse(readFileSync(file, 'utf8'))
      if (manifest.name === 'streetvoice-cli') return manifest.version
    }
    const parent = dirname(folder)
    if (parent === folder) throw new Error('找不到 streetvoice-cli 的 package.json')
    folder = parent
  }
}

const download = async (url: string, version: string) => {
  const response = await fetch(url)
  if (response.status === 404) throw new Error(`這個版本（v${version}）還沒有選單列 app`)
  if (!response.ok) throw new Error(`下載失敗：HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

const quitRunningApp = () => run('osascript', ['-e', `quit app id "${BUNDLE_ID}"`]).catch(() => {})

export const installMenuBar = async ({
  version = ownVersion(),
  platform = process.platform,
  url = releaseUrl(version),
  applications = join(homedir(), 'Applications'),
  open = true,
  quit = quitRunningApp,
}: { version?: string; platform?: NodeJS.Platform; url?: string; applications?: string; open?: boolean; quit?: () => Promise<unknown> } = {}) => {
  if (platform !== 'darwin') throw new Error('選單列 app 只有 macOS 版')
  const zip = await download(url, version)
  const staging = await mkdtemp(join(tmpdir(), 'streetvoice-menubar-'))
  try {
    const zipFile = join(staging, `${APP}.zip`)
    await writeFile(zipFile, zip)
    await run('ditto', ['-x', '-k', zipFile, staging])
    await quit()
    const target = join(applications, APP)
    await mkdir(applications, { recursive: true })
    await rm(target, { recursive: true, force: true })
    await run('mv', [join(staging, APP), target])
    if (open) await run('open', [target])
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
  return '選單列 app 裝好了，播放器在跑時選單列會出現圖示'
}
