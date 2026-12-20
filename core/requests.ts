import { createAccount } from './account.ts'
import type { Host } from './host.ts'
import type { Send } from './streetvoice.ts'

const ORIGIN = 'https://streetvoice.com'

/** Requests to StreetVoice, as the person who is signed in where that matters. */
export const createRequests = (host: Pick<Host, 'fetch' | 'run'>) => {
  const account = createAccount(host)
  let csrfToken: string | null = null

  const readCsrfToken = async () => {
    // A mod cannot see Set-Cookie; the sign-in form carries the same token.
    const { text } = await host.fetch(`${ORIGIN}/accounts/login/`, { method: 'GET', headers: {} })
    const token = /name="csrfmiddlewaretoken" value="(\w+)"/.exec(text)?.[1]
    if (token === undefined) throw new Error('街聲的登入頁改版了，拿不到防偽碼')
    return token
  }

  const send: Send = async (path, { method = 'GET', body, needsAccount = method === 'GET' }) => {
    const headers: Record<string, string> = {}
    const session = needsAccount ? await account.cookie() : null
    if (session !== null) headers.Cookie = session
    if (session !== null && method !== 'GET') {
      csrfToken ??= await readCsrfToken()
      headers.Cookie = `${session}; csrf-token=${csrfToken}`
      headers['X-CSRFToken'] = csrfToken
      headers.Referer = `${ORIGIN}/`
    }
    if (body !== undefined) headers['Content-Type'] = 'application/json'

    return host.fetch(`${ORIGIN}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  }

  return {
    send,
    isSignedIn: async () => (await account.cookie()) !== null,
    signOut: account.signOut,
    /** Reads the account again at the next request. */
    forget: () => {
      account.forget()
      csrfToken = null
    },
  }
}
