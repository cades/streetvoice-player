import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { readTheme, saveTheme } from '../cli/settings.ts'

test('the theme is remembered, and a broken file falls back to the first one', t => {
  const before = process.env.XDG_CONFIG_HOME
  const folder = mkdtempSync(join(tmpdir(), 'streetvoice-'))
  process.env.XDG_CONFIG_HOME = folder
  t.after(() => {
    if (before === undefined) delete process.env.XDG_CONFIG_HOME
    else process.env.XDG_CONFIG_HOME = before
    rmSync(folder, { recursive: true })
  })

  assert.equal(readTheme(), 'synthwave')
  saveTheme('record-shop')
  assert.equal(readTheme(), 'record-shop')
  writeFileSync(join(folder, 'streetvoice-cli', 'settings.json'), '{"theme":"gone"}')
  assert.equal(readTheme(), 'synthwave')
})
