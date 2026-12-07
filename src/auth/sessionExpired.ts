/**
 * The event an app listens to so it can send a signed-out tab back to sign-in.
 *
 * Its own module so the OIDC client can raise it without importing the fetch
 * layer, which already imports the client.
 */
export const AUTH_SESSION_EXPIRED_EVENT = "auth:session-expired";

export function announceSessionExpired(): void {
  window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT));
}
