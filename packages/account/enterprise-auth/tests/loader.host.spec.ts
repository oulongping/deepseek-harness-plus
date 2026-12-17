/** Real Loader composition: WebServer, Connection, and enterprise-auth on one Host. */
import { createServer } from 'node:net'
import { once } from 'node:events'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import * as Connection from '@deepseek-ai/dsh-client-connection'
import WebServer from '@deepseek-ai/dsh-host-webserver'
import { expect, it, onTestFinished } from 'vitest'
import * as EnterpriseAuth from '../src/index.ts'
import { MockIssuer } from './support/oidc-issuer.ts'
import { TestCredentials } from './support/credentials.ts'

/** Reserve one loopback port, then release it for the Host listener. */
async function freePort(): Promise<number> {
  const server = createServer()
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const address = server.address()
  if (address === null || typeof address === 'string') throw new Error('port reservation did not bind')
  const port = address.port
  server.close()
  await once(server, 'close')
  return port
}

/** One cookie from a Fetch response, by name. */
function cookieOf(response: Response, name: string): string | undefined {
  for (const value of response.headers.getSetCookie()) {
    const pair = value.split(';', 1)[0]
    if (pair?.startsWith(`${name}=`)) return pair
  }
  return undefined
}

it('boots through the Loader and authenticates a required page from an OIDC session', async () => {
  const issuer = await MockIssuer.start()
  onTestFinished(async () => { await issuer.close() })
  const port = await freePort()
  const origin = `http://127.0.0.1:${String(port)}`
  const root = await mkdtemp(join(tmpdir(), 'dsh-enterprise-auth-'))
  const ctx = new Context()
  new TestCredentials(ctx)
  onTestFinished(async () => {
    await ctx.fiber.dispose()
    if (!isAbsolute(root) || dirname(root) !== resolve(tmpdir()) || !basename(root).startsWith('dsh-enterprise-auth-')) {
      throw new Error(`refusing unexpected fixture cleanup path: ${root}`)
    }
    await rm(root, { recursive: true, force: true })
  })
  const path = join(root, 'cordis.yml')
  await writeFile(path, [
    { name: 'cordis:webserver', config: { host: '127.0.0.1', port } },
    { name: 'cordis:connection' },
    {
      id: 'enterprise-auth',
      name: 'cordis:enterprise-auth',
      config: {
        issuer: issuer.origin,
        clientId: 'dsh-client',
        clientSecret: 'secret',
        redirectUri: `${origin}/auth/callback`,
        allowLoopbackHttp: true,
        cookieName: 'dsh_session',
        expectedSubject: 'user-1',
        audience: 'dsh:instance-1',
      },
    },
  ].map(row => `- ${JSON.stringify(row)}`).join('\n') + '\n')
  ctx.baseUrl = pathToFileURL(root).href + '/'
  await ctx.plugin(Loader)
  Object.assign(ctx.loader.builtins, {
    include: Include, webserver: WebServer, connection: Connection, 'enterprise-auth': EnterpriseAuth,
  })
  await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(path).href } })
  await ctx.loader.await()
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: '/page.html',
    auth: 'required',
    resource: async (_request, peer) => Response.json({ id: peer?.id }),
  }), 'loader fixture: required page')

  const rootPage = await fetch(`${origin}/`, { redirect: 'manual' })
  expect(rootPage.status).toBe(302)
  expect(rootPage.headers.get('location')).toBe('/auth/login?returnTo=%2F')

  const login = await fetch(`${origin}/auth/login`, { redirect: 'manual' })
  expect(login.status).toBe(302)
  const authorize = new URL(String(login.headers.get('location')))
  expect(authorize.origin).toBe(issuer.origin)
  const pending = cookieOf(login, 'dsh_session.state')
  expect(pending).toBeDefined()
  issuer.claims = {
    sub: 'user-1',
    nonce: authorize.searchParams.get('nonce') ?? '',
    dsh_instance: 'dsh:instance-1',
    email: 'alice@example.com',
  }
  const callback = await fetch(
    `${origin}/auth/callback?code=good-code&state=${authorize.searchParams.get('state') ?? ''}`,
    { redirect: 'manual', headers: { cookie: pending ?? '' } },
  )
  expect(callback.status).toBe(302)
  const session = cookieOf(callback, 'dsh_session')
  expect(session).toBeDefined()

  const denied = await fetch(`${origin}/page.html`)
  expect(denied.status).toBe(401)
  const page = await fetch(`${origin}/page.html`, { headers: { cookie: session ?? '' } })
  expect(page.status).toBe(200)
  const body: unknown = await page.json()
  if (typeof body !== 'object' || body === null || !('id' in body) || typeof body.id !== 'string') {
    throw new Error('required page did not return a peer id')
  }
  expect(body.id.length).toBeGreaterThan(0)
})
