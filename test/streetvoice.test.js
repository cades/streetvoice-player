import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createStreetVoice } from '../core/streetvoice.ts'

test('a name cannot carry commands for the terminal', async () => {
  const hostile = {
    type: 'song',
    id: 1,
    name: '歌\x1b]0;hacked\x07\x9b2J',
    length: 200,
    user: { profile: { nickname: '樂\n團' } },
  }
  const streetVoice = createStreetVoice(async () => ({
    status: 200,
    ok: true,
    text: JSON.stringify({ next: null, results: [hostile] }),
  }))
  const [found] = await streetVoice.search('歌')
  assert.equal(found.title, '歌 ]0;hacked  2J')
  assert.equal(found.artist, '樂 團')
})
