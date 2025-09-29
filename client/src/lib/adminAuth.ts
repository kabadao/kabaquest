export function getStoredUserId(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem('passkeyUserId');
}

export function withAdminAuth(init: RequestInit = {}): RequestInit {
  const userId = getStoredUserId();
  const headers = new Headers(init.headers as HeadersInit);
  if (userId) {
    headers.set('Authorization', `Bearer ${userId}`);
  }
  return { ...init, headers };
}

