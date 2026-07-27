import type { DigestDto, DigestListEntry } from './types';

async function json<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.message ?? `${res.status} ${res.statusText}`);
  }
  return res.json();
}

export const api = {
  latest: () => fetch('/v1/digests/latest').then((r) => json<DigestDto>(r)),
  byDate: (date: string) => fetch(`/v1/digests/${date}`).then((r) => json<DigestDto>(r)),
  list: (limit = 30) => fetch(`/v1/digests?limit=${limit}`).then((r) => json<DigestListEntry[]>(r)),
  run: () => fetch('/v1/digests/run', { method: 'POST' }).then((r) => json<{ date: string; status: string; topics: number }>(r)),
};
