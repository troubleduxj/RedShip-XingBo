import type { DirectorSnapshot, WorldState } from '@/types';
import { DIRECTOR_INIT } from '@/data/mock';

/* ============================================================
   HTTP API 客户端（预留 FastAPI 契约）
   GET /api/world  → WorldState
   GET /api/story  → DirectorSnapshot

   后端不可达时自动回退 Mock，保证原型可独立演示。
   可通过 VITE_API_BASE 覆盖前缀。
   ============================================================ */

const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) ?? '/api';

export interface ApiResult<T> {
  data: T;
  source: 'live' | 'mock';
}

async function getJson<T>(path: string, timeoutMs = 2500): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()) as T;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function fetchWorld(): Promise<ApiResult<WorldState>> {
  try {
    return { data: await getJson<WorldState>('/world'), source: 'live' };
  } catch {
    // 延迟加载 mock，避免循环依赖
    const { createInitialWorld } = await import('@/sim/engine');
    return { data: createInitialWorld(), source: 'mock' };
  }
}

export interface CrewRosterEntry {
  id: string;
  name: string;
  role: string;
  stress: number;
  emotion: string;
  thought: string;
  hiddenMotivation: string;
}

export async function fetchCrew(): Promise<ApiResult<CrewRosterEntry[]>> {
  try {
    return { data: await getJson<CrewRosterEntry[]>('/crew'), source: 'live' };
  } catch {
    const { createInitialWorld } = await import('@/sim/engine');
    const world = createInitialWorld();
    return {
      data: world.characters.map((c) => ({
        id: c.id,
        name: c.name,
        role: c.role,
        stress: c.stress,
        emotion: c.emotion.label,
        thought: c.thought,
        hiddenMotivation: c.hiddenMotivation,
      })),
      source: 'mock',
    };
  }
}

export async function fetchStory(): Promise<ApiResult<DirectorSnapshot>> {
  try {
    return { data: await getJson<DirectorSnapshot>('/story'), source: 'live' };
  } catch {
    return { data: DIRECTOR_INIT, source: 'mock' };
  }
}
