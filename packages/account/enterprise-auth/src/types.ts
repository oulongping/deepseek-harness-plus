/**
 * Shared values of the private-deployment OIDC integration. No token or secret
 * leaves the Host through these types.
 * @module @deepseek-ai/dsh-enterprise-auth/src/types
 */
import type { PeerScope } from '@deepseek-ai/dsh-typert-protocol'

/** Discovery-document fields this package reads from an OIDC issuer. */
export interface OidcDiscovery {
  /** Issuer identifier the document was published for. */
  readonly issuer: string
  /** Browser authorization endpoint. */
  readonly authorizationEndpoint: string
  /** Code and refresh-token endpoint. */
  readonly tokenEndpoint: string
  /** JSON Web Key Set endpoint. */
  readonly jwksUri: string
  /** Optional UserInfo endpoint used when the token response carries no ID token. */
  readonly userinfoEndpoint: string | undefined
  /** Optional token revocation endpoint. */
  readonly revocationEndpoint: string | undefined
  /** Optional federated logout endpoint. */
  readonly endSessionEndpoint: string | undefined
  /** Signing algorithms the issuer advertises, when it advertises any. */
  readonly signingAlgorithms: readonly string[] | undefined
}

/** One token-endpoint response, already validated as JSON. */
export interface OidcTokenSet {
  /** Bearer access token used for UserInfo and inference requests. */
  readonly accessToken: string
  /** Rotating refresh token, when the issuer returns one. */
  readonly refreshToken: string | undefined
  /** Signed ID token, when the issuer returns one. */
  readonly idToken: string | undefined
  /** Token type declared by the issuer. */
  readonly tokenType: string
  /** Access-token lifetime in seconds, when declared. */
  readonly expiresIn: number | undefined
  /** Granted scopes, when declared. */
  readonly scope: string | undefined
}

/** Claims this package reads from an ID token or a UserInfo response. */
export interface OidcClaims {
  /** Stable subject identifier of the signed-in user. */
  readonly sub: string
  /** Issuer that signed the ID token. */
  readonly iss: string | undefined
  /** Audience of the ID token: the configured client id, or an array containing it. */
  readonly aud: string | readonly string[] | undefined
  /** Expiry time in seconds since the Unix epoch. */
  readonly exp: number | undefined
  /** Issue time in seconds since the Unix epoch. */
  readonly iat: number | undefined
  /** Nonce this Host sent with the authorization request. */
  readonly nonce: string | undefined
  /** Optional email claim. */
  readonly email: string | undefined
  /** Optional display-name claim. */
  readonly name: string | undefined
  /** DSH instance this token was issued for; compared with the configured audience. */
  readonly dsh_instance: string | undefined
}

/** One browser sign-in this Host has started but not completed. */
export interface PendingSignIn {
  /** Random state value echoed by the authorization server. */
  readonly state: string
  /** Random nonce checked in the ID token. */
  readonly nonce: string
  /** PKCE verifier kept on the Host. */
  readonly verifier: string
  /** Same-origin path to open after a successful callback. */
  readonly returnTo: string
  /** Authority the sign-in was started for. */
  readonly authority: string
  /** Absolute expiry time in milliseconds. */
  readonly expiresAt: number
}

/** One authenticated browser session owned by this Host. */
export interface EnterpriseSession {
  /** Random opaque session id carried by the browser cookie. */
  readonly id: string
  /** Verified subject of the signed-in user. */
  readonly subject: string
  /** Optional email claim shown by the account page. */
  readonly email: string | undefined
  /** Optional display name shown by the account page. */
  readonly name: string | undefined
  /** Authority the session was created for. */
  readonly authority: string
  /** Creation time in milliseconds. */
  readonly issuedAt: number
  /** Absolute session expiry in milliseconds. */
  readonly expiresAt: number
  /** Current bearer access token. */
  accessToken: string
  /** Absolute access-token expiry in milliseconds. */
  accessTokenExpiresAt: number
  /** Current rotating refresh token. */
  refreshToken: string | undefined
  /** Current ID token, retained as the hint that ends the issuer's own session. */
  idToken: string | undefined
  /** Earliest time the Host should refresh the access token. */
  refreshAt: number
  /** Peer this session speaks for, created on first authenticated request. */
  peer: PeerScope | undefined
  /** In-flight refresh shared by concurrent requests. */
  refreshing: Promise<SessionRefreshOutcome> | undefined
}

/** Durable fields of one browser session, persisted across Host restarts. */
export interface PersistedEnterpriseSession {
  /** Random opaque session id carried by the browser cookie. */
  readonly id: string
  /** Verified subject of the signed-in user. */
  readonly subject: string
  /** Optional email claim shown by the account page. */
  readonly email?: string | undefined
  /** Optional display name shown by the account page. */
  readonly name?: string | undefined
  /** Authority the session was created for. */
  readonly authority: string
  /** Creation time in milliseconds. */
  readonly issuedAt: number
  /** Absolute session expiry in milliseconds. */
  readonly expiresAt: number
  /** Current bearer access token. */
  readonly accessToken: string
  /** Absolute access-token expiry in milliseconds. */
  readonly accessTokenExpiresAt: number
  /** Current rotating refresh token, when the issuer returned one. */
  readonly refreshToken?: string | undefined
  /** Current ID token, when the issuer returned one. */
  readonly idToken?: string | undefined
  /** Earliest time the Host should refresh the access token. */
  readonly refreshAt: number
}

/** Result of one access-token refresh attempt. */
export type SessionRefreshOutcome = 'refreshed' | 'expired' | 'failed'

/**
 * One signed-in browser session as Host tooling sees it. It carries the live
 * access token so a Host plugin can call the deployment's own API for the
 * signed-in user; a consumer must never log, persist, or publish it.
 */
export interface EnterpriseSessionView {
  /** Verified subject of the signed-in user. */
  readonly subject: string
  /** Optional display name. */
  readonly name: string | undefined
  /** Optional email claim. */
  readonly email: string | undefined
  /** Bearer token for the deployment API. */
  readonly accessToken: string
  /** Absolute access-token expiry in milliseconds. */
  readonly expiresAt: number
}

/** Deployment access for Host plugins that act for the signed-in browser. */
export interface EnterpriseSessions {
  /** Issuer identifier without a trailing slash, such as `https://auth.example.com`. */
  readonly issuer: string
  /**
   * Most recently issued session that is still live.
   * @returns the session, or undefined when no browser is signed in.
   */
  latest(): EnterpriseSessionView | undefined
}
