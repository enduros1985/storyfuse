export interface DiscordProfile {
  id: string;
  username: string;
  displayName: string;
  avatar: string | null;
  source: 'oauth' | 'activity';
}

export interface DiscordStatus {
  configured: boolean;
  clientId: string | null;
}

export async function getDiscordStatus(): Promise<DiscordStatus> {
  try {
    const res = await fetch('/api/discord/status', { credentials: 'include' });
    if (!res.ok) return { configured: false, clientId: null };
    return (await res.json()) as DiscordStatus;
  } catch {
    return { configured: false, clientId: null };
  }
}

export function isRunningInDiscordActivity(): boolean {
  if (typeof window === 'undefined') return false;
  const params = new URLSearchParams(window.location.search);
  return params.has('frame_id') && params.has('instance_id');
}

export async function fetchDiscordOAuthUser(): Promise<DiscordProfile | null> {
  try {
    const res = await fetch('/api/discord/me', { credentials: 'include' });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.id) return null;
    return {
      id: String(data.id),
      username: String(data.username || data.displayName || 'Player'),
      displayName: String(data.displayName || data.username || 'Player'),
      avatar: data.avatar ? String(data.avatar) : null,
      source: 'oauth',
    };
  } catch {
    return null;
  }
}

export async function initDiscordActivityUser(clientId: string): Promise<DiscordProfile | null> {
  try {
    const { DiscordSDK } = await import('@discord/embedded-app-sdk');
    const sdk = new DiscordSDK(clientId);
    await sdk.ready();

    const { code } = await sdk.commands.authorize({
      client_id: clientId,
      response_type: 'code',
      state: '',
      prompt: 'none',
      scope: ['identify'],
    });

    const tokenRes = await fetch('/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ code }),
    });
    if (!tokenRes.ok) return null;
    const tokenData = await tokenRes.json();
    if (!tokenData?.access_token) return null;

    await sdk.commands.authenticate({ access_token: tokenData.access_token });
    const u = tokenData.user;
    if (!u?.id) return null;
    return {
      id: String(u.id),
      username: String(u.username || u.displayName || 'Player'),
      displayName: String(u.displayName || u.username || 'Player'),
      avatar: u.avatar ? String(u.avatar) : null,
      source: 'activity',
    };
  } catch {
    return null;
  }
}

export async function detectDiscordUser(status?: DiscordStatus): Promise<DiscordProfile | null> {
  const effectiveStatus = status ?? (await getDiscordStatus());

  // 1. Inside Discord Activity iframe: auto-populate directly from Discord client
  if (isRunningInDiscordActivity() && effectiveStatus.clientId) {
    const activityUser = await initDiscordActivityUser(effectiveStatus.clientId);
    if (activityUser) return activityUser;
  }

  // 2. Standard web browser: check existing Discord OAuth session cookie
  if (effectiveStatus.configured) {
    return fetchDiscordOAuthUser();
  }

  return null;
}

export function buildDiscordLoginUrl(returnTo?: string): string {
  const target = returnTo ?? (typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/');
  return `/auth/discord?returnTo=${encodeURIComponent(target)}`;
}

export async function logoutDiscordUser(): Promise<void> {
  await fetch('/api/discord/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
}
