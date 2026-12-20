import type { App } from '../app.ts'
import { heartText, REPEAT_LABEL, TABS } from '../labels.ts'
import type { Player, Repeat, Song, Tab } from '../types.ts'
import type { Control, TabChoice } from './contract.ts'

type Playing = { song: Song | undefined; status: Player['status']; isLiked: boolean; repeat: Repeat }

export const controlsFor = (
  { music, toggleLike, changeRepeat }: Pick<App, 'music' | 'toggleLike' | 'changeRepeat'>,
  { song, status, isLiked, repeat }: Playing,
): Control[] => {
  const isBusy = status === 'playing' || status === 'loading'
  const plain = { isMain: false, isDim: false }
  return [
    { ...plain, key: 'previous', hotkey: 'j', label: '上一首', onPress: () => void music.skip(-1) },
    { ...plain, key: 'toggle', hotkey: 'k', label: isBusy ? '暫停' : '播放', isMain: true, onPress: () => void music.togglePause() },
    { ...plain, key: 'next', hotkey: 'l', label: '下一首', onPress: () => void music.skip(1) },
    ...(song === undefined
      ? []
      : [{ ...plain, key: 'heart', hotkey: 'h', label: heartText(isLiked), onPress: () => void toggleLike() } as const]),
    { ...plain, key: 'repeat', hotkey: 'r', label: REPEAT_LABEL[repeat], isDim: repeat === 'off', onPress: () => void changeRepeat() },
  ]
}

export const tabsFor = ({ openTab }: Pick<App, 'openTab'>, current: Tab): TabChoice[] =>
  TABS.map(({ id, label }, index) => ({
    id,
    label,
    hotkey: String(index + 1),
    isCurrent: id === current,
    onPress: () => void openTab(id),
  }))
