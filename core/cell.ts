import type { Cell } from './host.ts'

export type LocalCell<T> = Cell<T> & { now: () => T }

export const createCell = <T>(initial: T, onChange: () => void): LocalCell<T> => {
  let value = initial
  return {
    now: () => value,
    read: async () => value,
    update: async change => {
      value = change(value)
      onChange()
    },
  }
}
