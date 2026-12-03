const tokenReturningAuthPaths = new Set([
  '/api/auth/sign-in/email',
  '/api/auth/sign-in/username',
  '/api/auth/sign-up/email',
  '/api/auth/get-session',
  '/api/auth/change-password',
])

export async function redactSessionTokens(response: Response, pathname: string) {
  if (
    !tokenReturningAuthPaths.has(pathname) ||
    !response.headers.get('content-type')?.includes('application/json')
  ) return response

  const result = await response.json() as Record<string, unknown> | null
  if (result && typeof result === 'object') {
    delete result.token
    const session = result.session
    if (session && typeof session === 'object') {
      delete (session as Record<string, unknown>).token
    }
  }

  const headers = new Headers(response.headers)
  headers.delete('content-length')
  headers.delete('content-encoding')
  const cookies = response.headers.getSetCookie()
  if (cookies.length) {
    headers.delete('set-cookie')
    for (const cookie of cookies) headers.append('set-cookie', cookie)
  }
  if (pathname === '/api/auth/change-password' && response.ok) {
    return new Response(JSON.stringify({ changed: true }), {
      status: response.status,
      statusText: response.statusText,
      headers,
    })
  }
  return new Response(JSON.stringify(result), {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}
