import { useInput } from 'ink'
import type { Key } from 'ink'

import type { Cells } from './state.ts'

/** What the keys do wherever the cursor is. */
export type Commands = {
  openTabAt: (index: number) => void
  skip: (step: 1 | -1) => void
  togglePause: () => void
  seek: (direction: 1 | -1) => void
  toggleLike: () => void
  changeRepeat: () => void
  changeStyle: (step: 1 | -1) => void
  changeTheme: () => void
  search: (keyword: string) => void
  goBack: () => void
  attempt: (task: () => Promise<unknown>) => void
  leave: () => void
  quit: () => void
}

type List = {
  draft: Cells['draft']
  isSearching: () => boolean
  rowsPerPage: number
  move: (step: number) => void
  open: () => Promise<void>
}

const withoutControlCharacters = (text: string) => text.replace(/\p{Cc}/gu, '')

export const useKeys = (commands: Commands, { draft, isSearching, rowsPerPage, move, open }: List) => {
  const typeInto = (typed: string, input: string, key: Key) => {
    if (key.escape) void draft.update(() => null)
    else if (key.return) {
      void draft.update(() => null)
      commands.search(typed.trim())
    } else if (key.backspace || key.delete) void draft.update(now => [...(now ?? '')].slice(0, -1).join(''))
    else void draft.update(now => (now ?? '') + withoutControlCharacters(input))
  }

  const pressNamed = (key: Key) => {
    if (key.upArrow) move(-1)
    else if (key.downArrow) move(1)
    else if (key.pageUp) move(-rowsPerPage)
    else if (key.pageDown) move(rowsPerPage)
    else if (key.home) move(-Infinity)
    else if (key.end) move(Infinity)
    else if (key.return) commands.attempt(open)
    else if (key.leftArrow) commands.seek(-1)
    else if (key.rightArrow) commands.seek(1)
    else if (key.tab) commands.changeStyle(key.shift ? -1 : 1)
    else if (key.backspace || key.escape) commands.goBack()
    else return false
    return true
  }

  const pressTransport = (character: string) => {
    if (character === 'j') commands.skip(-1)
    else if (character === 'k') commands.togglePause()
    else if (character === 'l') commands.skip(1)
    else return false
    return true
  }

  const pressCharacter = (character: string) => {
    if (pressTransport(character)) return
    if (/^[1-5]$/.test(character)) commands.openTabAt(Number(character) - 1)
    else if (character === ' ') commands.togglePause()
    else if (character === 'h') commands.toggleLike()
    else if (character === 'r') commands.changeRepeat()
    else if (character === 't') commands.changeTheme()
    else if (character === '/') commands.search('')
    else if (character === 'b') commands.goBack()
    else if (character === 'q') commands.leave()
  }

  useInput((input, key) => {
    const typed = isSearching() ? draft.now() : null
    if (key.ctrl && input === 'c') commands.quit()
    // The tmux plugin sends these, and they must not end up in the search box.
    else if (key.meta && !key.escape) pressTransport(input)
    else if (key.ctrl) return
    else if (typed !== null) typeInto(typed, input, key)
    // Keys that arrive together come as one input.
    else if (!pressNamed(key)) for (const character of input) pressCharacter(character)
  })
}
