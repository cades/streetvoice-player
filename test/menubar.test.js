import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { test } from 'node:test'

import { installMenuBar, ownVersion, releaseUrl } from '../cli/menubar.ts'

const isMac = process.platform === 'darwin'

const scratch = (t, prefix) => {
  const folder = mkdtempSync(prefix)
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  return folder
}

/** A zip holding a fake StreetVoice.app whose marker file says which one it is. */
const fakeZip = (t, marker) => {
  const folder = scratch(t, '/tmp/sv-zip-')
  const contents = join(folder, 'StreetVoice.app', 'Contents')
  mkdirSync(contents, { recursive: true })
  writeFileSync(join(contents, 'marker'), marker)
  const zip = join(folder, 'StreetVoice.app.zip')
  execFileSync('ditto', ['-c', '-k', '--keepParent', join(folder, 'StreetVoice.app'), zip])
  return readFileSync(zip)
}

const serve = async (t, handler) => {
  const server = createServer(handler).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return `http://127.0.0.1:${server.address().port}/StreetVoice.app.zip`
}

const DONE = '選單列 app 裝好了，播放器在跑時選單列會出現圖示'

/** Running the tests must not quit the menu bar app the developer is using. */
const quit = async () => {}

test('the release address follows the version', () => {
  assert.equal(releaseUrl('3.1.0'), 'https://github.com/cades/streetvoice-player/releases/download/v3.1.0/StreetVoice.app.zip')
  assert.equal(ownVersion(), JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version)
})

test('only macOS has it', async () => {
  await assert.rejects(installMenuBar({ platform: 'linux' }), { message: '選單列 app 只有 macOS 版' })
})

test('a version without the app says so', { skip: !isMac }, async t => {
  const url = await serve(t, (_, response) => response.writeHead(404).end())
  const applications = scratch(t, '/tmp/sv-apps-')
  await assert.rejects(installMenuBar({ version: '9.9.9', url, applications, open: false, quit }), { message: '這個版本（v9.9.9）還沒有選單列 app' })
})

test('other download failures show the status', { skip: !isMac }, async t => {
  const url = await serve(t, (_, response) => response.writeHead(500).end())
  const applications = scratch(t, '/tmp/sv-apps-')
  await assert.rejects(installMenuBar({ url, applications, open: false, quit }), { message: '下載失敗：HTTP 500' })
})

test('replacesAnOlderApp', { skip: !isMac }, async t => {
  const applications = scratch(t, '/tmp/sv-apps-')
  const zip = fakeZip(t, 'new')
  const url = await serve(t, (_, response) => response.writeHead(200).end(zip))
  mkdirSync(join(applications, 'StreetVoice.app', 'Contents'), { recursive: true })
  writeFileSync(join(applications, 'StreetVoice.app', 'Contents', 'leftover'), 'old')
  assert.equal(await installMenuBar({ url, applications, open: false, quit }), DONE)
  assert.equal(readFileSync(join(applications, 'StreetVoice.app', 'Contents', 'marker'), 'utf8'), 'new')
  assert.equal(existsSync(join(applications, 'StreetVoice.app', 'Contents', 'leftover')), false)
})

test('installs into a folder that does not exist yet', { skip: !isMac }, async t => {
  const applications = join(scratch(t, '/tmp/sv-apps-'), 'Applications')
  const zip = fakeZip(t, 'fresh')
  const url = await serve(t, (_, response) => response.writeHead(200).end(zip))
  assert.equal(await installMenuBar({ url, applications, open: false, quit }), DONE)
  assert.equal(readFileSync(join(applications, 'StreetVoice.app', 'Contents', 'marker'), 'utf8'), 'fresh')
})

test('quits the running app before replacing it', { skip: !isMac }, async t => {
  const applications = scratch(t, '/tmp/sv-apps-')
  const zip = fakeZip(t, 'new')
  const url = await serve(t, (_, response) => response.writeHead(200).end(zip))
  let quits = 0
  await installMenuBar({ url, applications, open: false, quit: async () => { quits += 1 } })
  assert.equal(quits, 1)
})
