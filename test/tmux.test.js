import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { statusText } from '../server/status-lines.ts'

const PLUGIN = fileURLToPath(new URL('../streetvoice.tmux', import.meta.url))
const PANE_SCRIPT = fileURLToPath(new URL('../tmux/pane.sh', import.meta.url))
const hasTmux = spawnSync('tmux', ['-V']).status === 0

/** A tmux of its own, with `cat` in the place of the player. */
const startTmux = (t, { columns = 150 } = {}) => {
  const socket = `streetvoice-test-${process.pid}-${Math.random().toString(36).slice(2)}`
  const tmux = (...args) => execFileSync('tmux', ['-L', socket, '-f', '/dev/null', ...args], { encoding: 'utf8' }).trim()
  t.after(() => tmux('kill-server'))
  tmux('new-session', '-d', '-s', 'work', '-x', String(columns), '-y', '40', 'cat')
  tmux('set-option', '-g', '@streetvoice-command', 'cat')
  return {
    tmux,
    toggleFrom: pane => tmux('run-shell', `'${PANE_SCRIPT}' toggle ${pane}`),
    run: action => tmux('run-shell', `'${PANE_SCRIPT}' ${action}`),
    panes: () => tmux('list-panes', '-a', '-F', '#{session_name} #{pane_id} #{pane_width}').split('\n'),
  }
}

test('one key opens the player, brings it to another window, and closes it', { skip: !hasTmux }, t => {
  const { tmux, toggleFrom, panes } = startTmux(t)
  toggleFrom('%0')
  assert.deepEqual(panes(), ['work %0 93', 'work %1 56'])

  const other = tmux('new-window', '-t', 'work:', '-P', '-F', '#{pane_id}', 'cat')
  toggleFrom(other)
  assert.deepEqual(panes(), ['work %0 150', `work ${other} 93`, 'work %1 56'])
  toggleFrom('%1')
  assert.deepEqual(panes(), ['work %0 150', `work ${other} 150`])
})

test('closing the last pane leaves a shell, so that the session goes on', { skip: !hasTmux }, t => {
  const { tmux, toggleFrom, panes } = startTmux(t)
  toggleFrom('%0')
  tmux('kill-pane', '-t', '%0')
  toggleFrom('%1')
  assert.deepEqual(panes(), ['work %2 150'])
})

test('the other keys work without a pane', { skip: !hasTmux }, t => {
  const { tmux, run } = startTmux(t)
  const folder = mkdtempSync(join(tmpdir(), 'streetvoice-'))
  t.after(() => rmSync(folder, { recursive: true }))
  tmux('set-option', '-g', '@streetvoice-command', `sh -c 'echo $1 >> ${folder}/asked' player`)
  run('pause')
  run('next')
  assert.equal(readFileSync(join(folder, 'asked'), 'utf8'), 'pause\nnext\n')
})

test('a player that has gone is started again', { skip: !hasTmux }, t => {
  const { tmux, toggleFrom, panes } = startTmux(t)
  toggleFrom('%0')
  tmux('kill-pane', '-t', '%1')
  toggleFrom('%0')
  assert.deepEqual(panes(), ['work %0 93', 'work %2 56'])
})

test('a window without room keeps its width', { skip: !hasTmux }, t => {
  const { toggleFrom, panes } = startTmux(t, { columns: 70 })
  toggleFrom('%0')
  assert.deepEqual(panes(), ['work %0 70'])
})

test('the plugin binds its keys, and leaves out the ones set to none', { skip: !hasTmux }, t => {
  const { tmux } = startTmux(t)
  tmux('set-option', '-g', '@streetvoice-key', 'Y')
  tmux('set-option', '-g', '@streetvoice-next-key', 'none')
  tmux('run-shell', `'${PLUGIN}'`)
  const bound = tmux('list-keys', '-T', 'prefix').split('\n').filter(line => line.includes('pane.sh'))
  assert.deepEqual(bound.map(line => /-T prefix\s+(\S+)/.exec(line)[1]).sort(), ['P', 'Y'])
})

test('a song title cannot style the status line', { skip: !hasTmux }, t => {
  const { tmux } = startTmux(t)
  tmux('set-option', '-g', '@streetvoice-song', statusText('歌 #[fg=red]#1\n'))
  assert.equal(tmux('show-option', '-gv', '@streetvoice-song'), '歌 ##[fg=red]##1')
})
