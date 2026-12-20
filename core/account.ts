import type { Host } from './host.ts'

const KEYCHAIN_ITEM = ['-s', 'streetvoice-mod', '-a', 'session']

export const createAccount = ({ run }: Pick<Host, 'run'>) => {
  let saved: Promise<string | null> | null = null

  const readKeychain = async () => {
    const { exitCode, stdout } = await run(['security', 'find-generic-password', ...KEYCHAIN_ITEM, '-w'])
    return exitCode === 0 ? decodeURIComponent(stdout.trim()) : null
  }

  return {
    cookie: () => (saved ??= readKeychain()),

    forget: () => {
      saved = null
    },

    signOut: async () => {
      await run(['security', 'delete-generic-password', ...KEYCHAIN_ITEM])
      saved = null
    },
  }
}
