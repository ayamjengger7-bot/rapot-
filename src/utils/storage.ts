import { CloudConfig, GradebookState } from '../types/gradebook';
import { createInitialGradebookState } from '../data/seedData';
import { normalizeUnifiedRanks } from './gradebookOps';

const STORAGE_KEY = 'rapor_otomatis_db_v1';
const SYNC_META_STORAGE_KEY = 'rapor_otomatis_sync_meta_v1';

export interface StoredSyncMeta {
  dirtyForCloud: boolean;
  localUpdatedAt: number;
  lastSyncedSignature: string | null;
  lastSyncedUid: string | null;
}

export function hasSavedLocalGradebook(): boolean {
  try {
    return Boolean(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return false;
  }
}

export function loadLocalSyncMeta(fallbackDirty: boolean): StoredSyncMeta {
  try {
    const raw = window.localStorage.getItem(SYNC_META_STORAGE_KEY);
    if (!raw) {
      return {
        dirtyForCloud: fallbackDirty,
        localUpdatedAt: fallbackDirty ? Date.now() : 0,
        lastSyncedSignature: null,
        lastSyncedUid: null,
      };
    }
    const parsed = JSON.parse(raw) as Partial<StoredSyncMeta>;
    return {
      dirtyForCloud: Boolean(parsed.dirtyForCloud),
      localUpdatedAt:
        typeof parsed.localUpdatedAt === 'number' && Number.isFinite(parsed.localUpdatedAt)
          ? parsed.localUpdatedAt
          : 0,
      lastSyncedSignature:
        typeof parsed.lastSyncedSignature === 'string' ? parsed.lastSyncedSignature : null,
      lastSyncedUid:
        typeof parsed.lastSyncedUid === 'string' ? parsed.lastSyncedUid : null,
    };
  } catch {
    return {
      dirtyForCloud: fallbackDirty,
      localUpdatedAt: fallbackDirty ? Date.now() : 0,
      lastSyncedSignature: null,
      lastSyncedUid: null,
    };
  }
}

export function saveLocalSyncMeta(meta: StoredSyncMeta): boolean {
  try {
    window.localStorage.setItem(SYNC_META_STORAGE_KEY, JSON.stringify(meta));
    return true;
  } catch {
    return false;
  }
}

export function loadGradebookFromLocal(): GradebookState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return createInitialGradebookState();
    }
    const parsed = JSON.parse(raw) as Partial<GradebookState>;
    if (!parsed || !Array.isArray(parsed.subjects) || !Array.isArray(parsed.students)) {
      return createInitialGradebookState();
    }
    const fallback = createInitialGradebookState();
    const identity = {
      ...fallback.identity,
      ...(parsed.identity ?? {}),
    };
    const subjects = parsed.subjects.length > 0 ? parsed.subjects : fallback.subjects;
    const students = parsed.students;
    const activeTabId = parsed.activeTabId ?? subjects[0]?.id ?? 'leger';
    const rawOverallTargetRanks: Record<string, number | null> =
      parsed.overallTargetRanks ??
      Object.fromEntries(students.map((s, idx) => [s.id, idx + 1]));
    const unified = normalizeUnifiedRanks(students, subjects, rawOverallTargetRanks);

    const rawActiveGroupId = parsed.activeGroupId ?? fallback.activeGroupId;
    const groups =
      Array.isArray(parsed.groups) && parsed.groups.length > 0
        ? parsed.groups.map((grp) => {
            const grpNorm = normalizeUnifiedRanks(
              grp.students ?? students,
              grp.subjects ?? unified.subjects,
              grp.overallTargetRanks ?? unified.overallTargetRanks
            );
            return {
              ...grp,
              identity: { ...grp.identity, syncRanksAcrossSubjects: true },
              subjects: grpNorm.subjects,
              overallTargetRanks: grpNorm.overallTargetRanks,
            };
          })
        : [
            {
              id: rawActiveGroupId,
              groupName: identity.classSemester || 'Grup Kelas 1',
              identity: { ...identity, syncRanksAcrossSubjects: true },
              students,
              subjects: unified.subjects,
              overallTargetRanks: unified.overallTargetRanks,
              activeTabId,
            },
          ];
    const activeGroupId = groups.some((g) => g.id === rawActiveGroupId)
      ? rawActiveGroupId
      : groups[0].id;

    return {
      version: parsed.version ?? 2,
      identity: { ...identity, syncRanksAcrossSubjects: true },
      students,
      subjects: unified.subjects,
      overallTargetRanks: unified.overallTargetRanks,
      activeTabId,
      activeGroupId,
      groups,
      cloudConfig: {
        ...fallback.cloudConfig,
        ...(parsed.cloudConfig ?? {}),
        firebase: {
          ...fallback.cloudConfig.firebase,
          ...(parsed.cloudConfig?.firebase ?? {}),
        },
        supabase: {
          ...fallback.cloudConfig.supabase,
          ...(parsed.cloudConfig?.supabase ?? {}),
        },
      },
    };
  } catch {
    return createInitialGradebookState();
  }
}

export function saveGradebookToLocal(state: GradebookState): boolean {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function validateImportedGradebook(raw: unknown): GradebookState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<GradebookState>;
  if (!obj.identity || !Array.isArray(obj.students) || !Array.isArray(obj.subjects)) {
    return null;
  }
  if (obj.subjects.length === 0) return null;
  const fallback = createInitialGradebookState();
  const rawClientUpdatedAt = Number(obj.identity.clientUpdatedAt ?? 0);
  const identity = {
    schoolName: String(obj.identity.schoolName ?? fallback.identity.schoolName),
    teacherName: String(obj.identity.teacherName ?? fallback.identity.teacherName),
    teacherNip: String(obj.identity.teacherNip ?? ''),
    principalName: String(obj.identity.principalName ?? ''),
    principalNip: String(obj.identity.principalNip ?? ''),
    classSemester: String(obj.identity.classSemester ?? fallback.identity.classSemester),
    academicYear: String(obj.identity.academicYear ?? fallback.identity.academicYear),
    syncRanksAcrossSubjects: Boolean(obj.identity.syncRanksAcrossSubjects ?? true),
    ...(Number.isFinite(rawClientUpdatedAt) && rawClientUpdatedAt > 0
      ? { clientUpdatedAt: Math.round(rawClientUpdatedAt) }
      : {}),
  };
  const students = obj.students.map((s, idx) => ({
    id: String(s.id ?? `stu_imp_${idx + 1}`),
    name: String(s.name ?? `Siswa ${idx + 1}`),
  }));
  const overallTargetRanks: Record<string, number | null> =
    obj.overallTargetRanks ??
    Object.fromEntries(students.map((s, idx) => [s.id, idx + 1]));
  const activeTabId = obj.activeTabId ?? obj.subjects[0].id;
  const rawActiveGroupId = obj.activeGroupId ?? fallback.activeGroupId;
  const groups =
    Array.isArray(obj.groups) && obj.groups.length > 0
      ? obj.groups
      : [
          {
            id: rawActiveGroupId,
            groupName: identity.classSemester || 'Grup Kelas 1',
            identity,
            students,
            subjects: obj.subjects,
            overallTargetRanks,
            activeTabId,
          },
        ];
  const activeGroupId = groups.some((g) => g.id === rawActiveGroupId)
    ? rawActiveGroupId
    : groups[0].id;

  return {
    version: obj.version ?? 2,
    identity,
    students,
    subjects: obj.subjects,
    overallTargetRanks,
    activeTabId,
    activeGroupId,
    groups,
    cloudConfig: obj.cloudConfig
      ? {
          ...fallback.cloudConfig,
          ...obj.cloudConfig,
          firebase: { ...fallback.cloudConfig.firebase, ...(obj.cloudConfig.firebase ?? {}) },
          supabase: { ...fallback.cloudConfig.supabase, ...(obj.cloudConfig.supabase ?? {}) },
        }
      : fallback.cloudConfig,
  };
}

/**
 * Helper to parse either JSON or a pasted Firebase JS snippet (`const firebaseConfig = { apiKey: "...", projectId: "..." }`)
 */
export function parseFirebaseConfigSnippet(snippet: string): { apiKey?: string; projectId?: string } {
  try {
    const parsed = JSON.parse(snippet);
    return {
      apiKey: parsed.apiKey,
      projectId: parsed.projectId,
    };
  } catch {
    const apiKeyMatch = snippet.match(/apiKey\s*:\s*['"]([^'"]+)['"]/);
    const projectIdMatch = snippet.match(/projectId\s*:\s*['"]([^'"]+)['"]/);
    return {
      apiKey: apiKeyMatch?.[1],
      projectId: projectIdMatch?.[1],
    };
  }
}

export async function uploadToCloudDatabase(
  state: GradebookState,
  config: CloudConfig
): Promise<{ syncedAt: string }> {
  const syncedAt = new Date().toISOString();
  const payloadToStore: GradebookState = {
    ...state,
    cloudConfig: {
      ...config,
      lastSyncedAt: syncedAt,
    },
  };

  if (config.provider === 'firebase') {
    const { apiKey, projectId, collection, documentId } = config.firebase;
    if (!projectId.trim()) {
      throw new Error('Project ID Firebase wajib diisi.');
    }
    const col = collection.trim() || 'rapor_otomatis';
    const docId = documentId.trim() || 'kelas_default';
    const keyParam = apiKey.trim() ? `?key=${encodeURIComponent(apiKey.trim())}` : '';
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId.trim()
    )}/databases/(default)/documents/${encodeURIComponent(col)}/${encodeURIComponent(
      docId
    )}${keyParam}`;

    const res = await fetch(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          payload: { stringValue: JSON.stringify(payloadToStore) },
          updatedAt: { stringValue: syncedAt },
          schoolName: { stringValue: state.identity.schoolName },
        },
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gagal sync ke Firebase (${res.status}): ${errText.slice(0, 140)}`);
    }
    return { syncedAt };
  }

  // Supabase REST API
  const { url, anonKey, tableName, recordId } = config.supabase;
  if (!url.trim() || !anonKey.trim()) {
    throw new Error('Supabase URL dan Anon Key wajib diisi.');
  }
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const table = tableName.trim() || 'rapor_backups';
  const id = recordId.trim() || 'kelas_default';

  const res = await fetch(`${cleanUrl}/rest/v1/${encodeURIComponent(table)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: anonKey.trim(),
      Authorization: `Bearer ${anonKey.trim()}`,
      Prefer: 'resolution=merge-duplicates',
    },
    body: JSON.stringify({
      id,
      data: payloadToStore,
      updated_at: syncedAt,
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal sync ke Supabase (${res.status}): ${errText.slice(0, 140)}`);
  }
  return { syncedAt };
}

export async function downloadFromCloudDatabase(config: CloudConfig): Promise<GradebookState> {
  if (config.provider === 'firebase') {
    const { apiKey, projectId, collection, documentId } = config.firebase;
    if (!projectId.trim()) {
      throw new Error('Project ID Firebase wajib diisi.');
    }
    const col = collection.trim() || 'rapor_otomatis';
    const docId = documentId.trim() || 'kelas_default';
    const keyParam = apiKey.trim() ? `?key=${encodeURIComponent(apiKey.trim())}` : '';
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      projectId.trim()
    )}/databases/(default)/documents/${encodeURIComponent(col)}/${encodeURIComponent(
      docId
    )}${keyParam}`;

    const res = await fetch(endpoint, { method: 'GET' });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Gagal mengambil data Firebase (${res.status}): ${errText.slice(0, 140)}`);
    }
    const json = (await res.json()) as { fields?: { payload?: { stringValue?: string } } };
    const rawPayload = json.fields?.payload?.stringValue;
    if (!rawPayload) {
      throw new Error('Dokumen ditemukan tetapi belum berisi data rapor.');
    }
    const validated = validateImportedGradebook(JSON.parse(rawPayload));
    if (!validated) {
      throw new Error('Format data di Firebase tidak valid.');
    }
    return validated;
  }

  // Supabase REST API
  const { url, anonKey, tableName, recordId } = config.supabase;
  if (!url.trim() || !anonKey.trim()) {
    throw new Error('Supabase URL dan Anon Key wajib diisi.');
  }
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const table = tableName.trim() || 'rapor_backups';
  const id = recordId.trim() || 'kelas_default';

  const res = await fetch(
    `${cleanUrl}/rest/v1/${encodeURIComponent(table)}?id=eq.${encodeURIComponent(id)}&select=data`,
    {
      method: 'GET',
      headers: {
        apikey: anonKey.trim(),
        Authorization: `Bearer ${anonKey.trim()}`,
      },
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Gagal mengambil data Supabase (${res.status}): ${errText.slice(0, 140)}`);
  }
  const rows = (await res.json()) as Array<{ data?: unknown }>;
  if (!Array.isArray(rows) || rows.length === 0 || !rows[0].data) {
    throw new Error(`Data dengan ID "${id}" tidak ditemukan di tabel ${table}.`);
  }
  const validated = validateImportedGradebook(rows[0].data);
  if (!validated) {
    throw new Error('Format data di Supabase tidak valid.');
  }
  return validated;
}
