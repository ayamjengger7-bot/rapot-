import { useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  ClassGroup,
  ClassIdentity,
  CloudConfig,
  GeneratorSettings,
  GradebookState,
  RoundingMode,
  ScoreWeights,
  Student,
  SubjectData,
} from './types/gradebook';
import { createInitialGradebookState, makeDefaultColumns } from './data/seedData';
import {
  applyFairBoostToSubject,
  BoostTargetScope,
  computeOverallLedger,
  DEFAULT_SCORE_WEIGHTS,
  generateAllSubjectsByOverallRank,
  generateDailyColumnSubjectScores,
  generateRankedSubjectScores,
  generateRowSubjectScores,
  generateSpecialColumnScores,
  parseBulkStudentInput,
  roundColumnScores,
  roundRowSubjectScores,
  roundSpecialColumnScores,
} from './utils/gradeGenerator';
import {
  applyOverallTargetRank,
  applyStudentTargetRank,
  syncAllSubjectsToRankMap,
  toggleAllTableLocks,
  toggleColumnLocks,
  toggleRowLocks,
  toggleSpecialColumnLocks,
} from './utils/gradebookOps';
import {
  hasSavedLocalGradebook,
  loadGradebookFromLocal,
  loadLocalSyncMeta,
  saveGradebookToLocal,
  saveLocalSyncMeta,
  type StoredSyncMeta,
} from './utils/storage';
import {
  exportLegerToExcel,
  exportSubjectToCsv,
  exportSubjectToExcel,
} from './utils/exportUtils';
import { auth, googleProvider } from './firebase';
import {
  computeWorkspaceSignature,
  decideWorkspaceSyncAction,
  ensureUserProfile,
  fetchWorkspaceFromCloud,
  saveWorkspaceToCloud,
  subscribeWorkspace,
  syncActiveGroupSnapshot,
} from './utils/firebaseSync';
import {
  CloudSyncStatus,
  CloudUserSummary,
  IdentityBar,
  TopBar,
} from './components/TopBar';
import { SubjectTabs } from './components/SubjectTabs';
import { GeneratorControlPanel } from './components/GeneratorControlPanel';
import { GradeTable } from './components/GradeTable';
import { OverallLedgerView } from './components/OverallLedgerView';
import { BulkPasteModal } from './components/BulkPasteModal';
import { BoostScoreModal } from './components/BoostScoreModal';
import { SettingsModal } from './components/SettingsModal';
import { ClassGroupModal } from './components/ClassGroupModal';
import { PrintHeader, PrintSignature } from './components/PrintHeader';

function formatTimeHHMMSS(date: Date): string {
  return date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function getNextColumnLabel(existingColumns: Array<{ label: string }>): string {
  let maxNum = 0;
  for (const col of existingColumns) {
    const match = col.label.match(/^Nilai\s+(\d+)$/i);
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `Nilai ${Math.max(existingColumns.length + 1, maxNum + 1)}`;
}

export default function App() {
  const [state, setState] = useState<GradebookState>(() => loadGradebookFromLocal());
  const [lastSavedText, setLastSavedText] = useState<string>(() =>
    formatTimeHHMMSS(new Date())
  );
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileReadyUid, setProfileReadyUid] = useState<string | null>(null);
  const [isAuthBusy, setIsAuthBusy] = useState(false);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>('offline');
  const [cloudLastSyncedText, setCloudLastSyncedText] = useState<string | null>(null);
  const [cloudErrorMessage, setCloudErrorMessage] = useState<string | null>(null);
  const [isBulkPasteOpen, setIsBulkPasteOpen] = useState(false);
  const [isBoostModalOpen, setIsBoostModalOpen] = useState(false);
  const [boostInitialScope, setBoostInitialScope] =
    useState<BoostTargetScope>('all_components');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const latestStateRef = useRef<GradebookState>(state);
  const cloudUserRef = useRef<User | null>(cloudUser);
  const isApplyingRemoteRef = useRef(false);
  const lastCloudSignatureRef = useRef<string | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const isSyncingCloudRef = useRef(false);
  const queuedSyncAfterCurrentRef = useRef(false);
  const pendingWriteSignatureRef = useRef<string | null>(null);
  const initialHandshakeDoneRef = useRef(false);
  const hasMountedSyncEffectRef = useRef(false);
  const prevLocalSigRef = useRef<string>(computeWorkspaceSignature(syncActiveGroupSnapshot(state)));
  const syncMetaRef = useRef<StoredSyncMeta>(
    loadLocalSyncMeta(
      hasSavedLocalGradebook() &&
        computeWorkspaceSignature(state) !==
          computeWorkspaceSignature(createInitialGradebookState())
    )
  );

  latestStateRef.current = state;
  cloudUserRef.current = cloudUser;

  const flushCloudSync = async (uid: string, throwOnError = false): Promise<void> => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }

    if (isSyncingCloudRef.current) {
      queuedSyncAfterCurrentRef.current = true;
      return;
    }

    isSyncingCloudRef.current = true;
    setCloudSyncStatus('syncing');

    try {
      do {
        queuedSyncAfterCurrentRef.current = false;
        const snapshot = syncActiveGroupSnapshot(latestStateRef.current);
        const sig = computeWorkspaceSignature(snapshot);
        const editTimestamp = syncMetaRef.current.localUpdatedAt || Date.now();
        pendingWriteSignatureRef.current = sig;

        await saveWorkspaceToCloud(uid, snapshot, editTimestamp);

        lastCloudSignatureRef.current = sig;
        const latestSigAfterWrite = computeWorkspaceSignature(
          syncActiveGroupSnapshot(latestStateRef.current)
        );
        const stillHasNewerLocalEdits = latestSigAfterWrite !== sig;

        const nextMeta: StoredSyncMeta = {
          dirtyForCloud: stillHasNewerLocalEdits,
          localUpdatedAt: stillHasNewerLocalEdits
            ? syncMetaRef.current.localUpdatedAt || Date.now()
            : editTimestamp,
          lastSyncedSignature: sig,
          lastSyncedUid: uid,
        };
        syncMetaRef.current = nextMeta;
        saveLocalSyncMeta(nextMeta);

        if (stillHasNewerLocalEdits) {
          queuedSyncAfterCurrentRef.current = true;
        }
      } while (
        queuedSyncAfterCurrentRef.current &&
        cloudUserRef.current?.uid === uid &&
        cloudUserRef.current?.emailVerified
      );

      pendingWriteSignatureRef.current = null;
      setCloudErrorMessage(null);
      setCloudSyncStatus('synced');
      setCloudLastSyncedText(formatTimeHHMMSS(new Date()));
    } catch (err) {
      pendingWriteSignatureRef.current = null;
      const msg = err instanceof Error ? err.message : 'Gagal menyinkronkan ke Cloud.';
      setCloudErrorMessage(msg);
      setCloudSyncStatus('error');
      if (throwOnError) {
        throw err;
      }
      setToastMessage('Gagal sync ke Cloud (data tetap tersimpan lokal).');
    } finally {
      isSyncingCloudRef.current = false;
    }
  };

  const flushCloudSyncRef = useRef(flushCloudSync);
  flushCloudSyncRef.current = flushCloudSync;

  // Listen to Firebase Auth state and attach real-time workspace subscription when signed in
  useEffect(() => {
    let unsubscribeWorkspace: (() => void) | null = null;
    let cancelled = false;

    const unsubscribeAuth = onAuthStateChanged(auth, (nextUser) => {
      if (unsubscribeWorkspace) {
        unsubscribeWorkspace();
        unsubscribeWorkspace = null;
      }
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = null;
      }

      initialHandshakeDoneRef.current = false;
      pendingWriteSignatureRef.current = null;
      setProfileReadyUid(null);
      setCloudUser(nextUser);

      if (!nextUser) {
        lastCloudSignatureRef.current = null;
        setAuthReady(true);
        setCloudErrorMessage(null);
        setCloudSyncStatus('offline');
        setCloudLastSyncedText(null);
        return;
      }

      if (!nextUser.emailVerified) {
        setAuthReady(true);
        setCloudSyncStatus('error');
        setCloudErrorMessage('Email akun Google belum terverifikasi untuk sinkronisasi cloud.');
        setToastMessage('Email akun Google belum terverifikasi untuk sinkronisasi cloud.');
        return;
      }

      setAuthReady(false);
      setCloudErrorMessage(null);
      setCloudSyncStatus('syncing');

      void (async () => {
        try {
          await ensureUserProfile(nextUser);
          if (cancelled) return;
          setProfileReadyUid(nextUser.uid);
          setAuthReady(true);

          unsubscribeWorkspace = subscribeWorkspace(
            nextUser.uid,
            () => latestStateRef.current.cloudConfig,
            {
              onRemoteState: (remoteState, remoteClientUpdatedAt) => {
                const remoteSig = computeWorkspaceSignature(remoteState);
                const hasPendingWrite =
                  isSyncingCloudRef.current ||
                  queuedSyncAfterCurrentRef.current ||
                  syncTimerRef.current !== null;

                const decision = decideWorkspaceSyncAction({
                  localState: latestStateRef.current,
                  remoteState,
                  remoteClientUpdatedAt,
                  syncMeta: syncMetaRef.current,
                  currentUid: nextUser.uid,
                  hasInFlightOrQueuedWrite: hasPendingWrite,
                  pendingWriteSignature: pendingWriteSignatureRef.current,
                });

                const wasInitialHandshake = !initialHandshakeDoneRef.current;
                initialHandshakeDoneRef.current = true;

                if (decision === 'ignore-remote') {
                  return;
                }

                if (decision === 'push-local') {
                  void flushCloudSyncRef.current(nextUser.uid);
                  return;
                }

                if (decision === 'mark-synced') {
                  lastCloudSignatureRef.current = remoteSig;
                  const nextMeta: StoredSyncMeta = {
                    dirtyForCloud: false,
                    localUpdatedAt: Math.max(
                      syncMetaRef.current.localUpdatedAt,
                      remoteClientUpdatedAt
                    ),
                    lastSyncedSignature: remoteSig,
                    lastSyncedUid: nextUser.uid,
                  };
                  syncMetaRef.current = nextMeta;
                  saveLocalSyncMeta(nextMeta);
                  setCloudErrorMessage(null);
                  setCloudSyncStatus('synced');
                  setCloudLastSyncedText(formatTimeHHMMSS(new Date()));
                  return;
                }

                // decision === 'apply-remote'
                lastCloudSignatureRef.current = remoteSig;
                const nextMeta: StoredSyncMeta = {
                  dirtyForCloud: false,
                  localUpdatedAt: remoteClientUpdatedAt || Date.now(),
                  lastSyncedSignature: remoteSig,
                  lastSyncedUid: nextUser.uid,
                };
                syncMetaRef.current = nextMeta;
                saveLocalSyncMeta(nextMeta);
                isApplyingRemoteRef.current = true;
                setState(remoteState);
                setCloudErrorMessage(null);
                setCloudLastSyncedText(formatTimeHHMMSS(new Date()));
                setCloudSyncStatus('synced');
                setToastMessage(
                  wasInitialHandshake
                    ? 'Data kelas berhasil disinkronkan dari Cloud.'
                    : 'Pembaruan nilai dari perangkat lain diterima.'
                );
              },
              onMissingRemote: () => {
                initialHandshakeDoneRef.current = true;
                void flushCloudSyncRef.current(nextUser.uid);
              },
              onError: (err) => {
                initialHandshakeDoneRef.current = true;
                setCloudErrorMessage(err.message);
                setCloudSyncStatus('error');
                setToastMessage('Sinkronisasi Cloud terganggu. Perubahan tetap tersimpan lokal.');
              },
            }
          );
        } catch (err) {
          if (!cancelled) {
            setAuthReady(true);
            setCloudErrorMessage(err instanceof Error ? err.message : String(err));
            setCloudSyncStatus('error');
            setToastMessage('Gagal menghubungkan sinkronisasi Cloud. Data tetap aman secara lokal.');
          }
        }
      })();
    });

    return () => {
      cancelled = true;
      unsubscribeAuth();
      if (unsubscribeWorkspace) {
        unsubscribeWorkspace();
      }
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  // Flush pending cloud edits when tab hides / closes or browser comes back online
  useEffect(() => {
    const triggerFlushIfNeeded = () => {
      const user = cloudUserRef.current;
      if (
        !user ||
        !user.emailVerified ||
        profileReadyUid !== user.uid ||
        !initialHandshakeDoneRef.current
      ) {
        return;
      }
      if (syncTimerRef.current !== null || syncMetaRef.current.dirtyForCloud) {
        void flushCloudSyncRef.current(user.uid);
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        triggerFlushIfNeeded();
      }
    };

    window.addEventListener('pagehide', triggerFlushIfNeeded);
    window.addEventListener('online', triggerFlushIfNeeded);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.removeEventListener('pagehide', triggerFlushIfNeeded);
      window.removeEventListener('online', triggerFlushIfNeeded);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [profileReadyUid]);

  // Sync active group snapshot & auto-save every state change to localStorage + serialized Firestore
  useEffect(() => {
    const syncedState = syncActiveGroupSnapshot(state);
    const ok = saveGradebookToLocal(syncedState);
    if (ok) {
      setLastSavedText(formatTimeHHMMSS(new Date()));
    }

    const nextSig = computeWorkspaceSignature(syncedState);

    if (isApplyingRemoteRef.current) {
      isApplyingRemoteRef.current = false;
      prevLocalSigRef.current = nextSig;
      lastCloudSignatureRef.current = nextSig;
      return;
    }

    if (!hasMountedSyncEffectRef.current) {
      hasMountedSyncEffectRef.current = true;
      prevLocalSigRef.current = nextSig;
    } else if (nextSig !== prevLocalSigRef.current) {
      prevLocalSigRef.current = nextSig;
      if (nextSig !== syncMetaRef.current.lastSyncedSignature) {
        const nextMeta: StoredSyncMeta = {
          ...syncMetaRef.current,
          dirtyForCloud: true,
          localUpdatedAt: Date.now(),
        };
        syncMetaRef.current = nextMeta;
        saveLocalSyncMeta(nextMeta);
      }
    }

    if (
      !authReady ||
      !cloudUser ||
      !cloudUser.emailVerified ||
      profileReadyUid !== cloudUser.uid ||
      !initialHandshakeDoneRef.current
    ) {
      return;
    }

    if (nextSig === lastCloudSignatureRef.current && !syncMetaRef.current.dirtyForCloud) {
      return;
    }

    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
    }

    setCloudSyncStatus('syncing');
    syncTimerRef.current = window.setTimeout(() => {
      syncTimerRef.current = null;
      void flushCloudSyncRef.current(cloudUser.uid);
    }, 350);
  }, [state, cloudUser, authReady, profileReadyUid]);

  // Ephemeral non-blocking toast timer
  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const activeSubject: SubjectData | undefined = useMemo(
    () => state.subjects.find((s) => s.id === state.activeTabId),
    [state.subjects, state.activeTabId]
  );

  const isLegerView = state.activeTabId === 'leger' || !activeSubject;

  // Identity handler
  const handleChangeIdentity = (field: keyof ClassIdentity, value: string) => {
    setState((prev) => ({
      ...prev,
      identity: {
        ...prev.identity,
        [field]: value,
      },
    }));
  };

  // Subject tab handlers
  const handleSelectTab = (tabId: string) => {
    setState((prev) => ({ ...prev, activeTabId: tabId }));
  };

  const handleAddSubject = (name: string) => {
    const newId = `mapel_${Date.now().toString(36)}`;
    const columns = makeDefaultColumns(5);
    const targetRanks: Record<string, number | null> = {};
    state.students.forEach((stu, idx) => {
      targetRanks[stu.id] = state.overallTargetRanks[stu.id] ?? idx + 1;
    });

    const baseSettings = state.subjects[0]?.generatorSettings ?? {
      minScore: 76,
      maxScore: 95,
      variance: 5,
      roundingMode: 'integer' as const,
      weights: { ...DEFAULT_SCORE_WEIGHTS },
    };

    const newSubject: SubjectData = {
      id: newId,
      name,
      columns,
      targetRanks,
      scores: {},
      utsScores: {},
      uasScores: {},
      lockedCells: {},
      lockedUts: {},
      lockedUas: {},
      generatorSettings: {
        ...baseSettings,
        weights: baseSettings.weights
          ? { ...baseSettings.weights }
          : { ...DEFAULT_SCORE_WEIGHTS },
      },
    };

    setState((prev) => ({
      ...prev,
      subjects: [...prev.subjects, newSubject],
      activeTabId: newId,
    }));
    setToastMessage(`Mata pelajaran "${name}" ditambahkan.`);
  };

  const handleRenameSubject = (subjectId: string, newName: string) => {
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((sub) =>
        sub.id === subjectId ? { ...sub, name: newName } : sub
      ),
    }));
  };

  const handleDeleteSubject = (subjectId: string) => {
    setState((prev) => {
      if (prev.subjects.length <= 1) return prev;
      const remaining = prev.subjects.filter((s) => s.id !== subjectId);
      const nextActive =
        prev.activeTabId === subjectId ? remaining[0].id : prev.activeTabId;
      return {
        ...prev,
        subjects: remaining,
        activeTabId: nextActive,
      };
    });
  };

  // Helper to update active subject immutably
  const updateActiveSubject = (updater: (sub: SubjectData) => SubjectData) => {
    if (!activeSubject) return;
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((sub) =>
        sub.id === activeSubject.id ? updater(sub) : sub
      ),
    }));
  };

  // Generator controls
  const handleUpdateGeneratorSettings = (partial: Partial<GeneratorSettings>) => {
    updateActiveSubject((sub) => ({
      ...sub,
      generatorSettings: {
        ...sub.generatorSettings,
        ...partial,
      },
    }));
  };

  const handleApplyWeightsToAllSubjects = (weights: ScoreWeights) => {
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((sub) => ({
        ...sub,
        generatorSettings: {
          ...sub.generatorSettings,
          weights: { ...weights },
        },
      })),
    }));
    setToastMessage(
      `Bobot ${weights.daily}% Harian · ${weights.uts}% UTS · ${weights.uas}% UAS diterapkan ke semua mata pelajaran.`
    );
  };

  const handleGenerateGrades = () => {
    if (!activeSubject) return;
    const generated = generateRankedSubjectScores(
      state.students,
      activeSubject,
      state.overallTargetRanks
    );

    updateActiveSubject((sub) => ({
      ...sub,
      targetRanks: { ...state.overallTargetRanks },
      scores: generated.scores,
      utsScores: generated.utsScores,
      uasScores: generated.uasScores,
    }));
    setToastMessage(
      `Nilai Harian, UTS & UAS ${activeSubject.name} berhasil di-generate sesuai target ranking.`
    );
  };

  const handleGenerateRow = (studentId: string, stepOverride?: 1 | 2 | 5) => {
    if (!activeSubject) return;
    const studentName =
      state.students.find((s) => s.id === studentId)?.name ?? 'Siswa';
    const settingsOverride =
      stepOverride !== undefined
        ? {
            componentStep: stepOverride,
            snapComponents: stepOverride > 1,
          }
        : undefined;
    const nextRow = generateRowSubjectScores(
      studentId,
      state.students,
      activeSubject,
      state.overallTargetRanks,
      settingsOverride
    );
    updateActiveSubject((sub) => ({
      ...sub,
      scores: {
        ...sub.scores,
        [studentId]: nextRow.dailyRow,
      },
      utsScores: {
        ...(sub.utsScores ?? {}),
        [studentId]: nextRow.utsScore,
      },
      uasScores: {
        ...(sub.uasScores ?? {}),
        [studentId]: nextRow.uasScore,
      },
    }));
    const stepLabel =
      stepOverride === 2
        ? ' (genap ×2)'
        : stepOverride === 5
        ? ' (kelipatan 5)'
        : '';
    setToastMessage(`Nilai baris ${studentName} berhasil diacak${stepLabel}.`);
  };

  const handleGenerateColumn = (colId: string, stepOverride?: 1 | 2 | 5) => {
    if (!activeSubject) return;
    const colLabel =
      activeSubject.columns.find((c) => c.id === colId)?.label ?? 'Kolom';
    const settingsOverride =
      stepOverride !== undefined
        ? {
            componentStep: stepOverride,
            snapComponents: stepOverride > 1,
          }
        : undefined;
    const nextScores = generateDailyColumnSubjectScores(
      colId,
      state.students,
      activeSubject,
      state.overallTargetRanks,
      settingsOverride
    );
    updateActiveSubject((sub) => ({
      ...sub,
      scores: nextScores,
    }));
    const stepLabel =
      stepOverride === 2
        ? ' (genap ×2)'
        : stepOverride === 5
        ? ' (kelipatan 5)'
        : '';
    setToastMessage(`Nilai kolom ${colLabel} berhasil diacak${stepLabel}.`);
  };

  const handleGenerateSpecialColumn = (
    kind: 'uts' | 'uas',
    stepOverride?: 1 | 2 | 5
  ) => {
    if (!activeSubject) return;
    const label = kind === 'uts' ? 'UTS' : 'UAS';
    const settingsOverride =
      stepOverride !== undefined
        ? {
            componentStep: stepOverride,
            snapComponents: stepOverride > 1,
          }
        : undefined;
    const nextSpecial = generateSpecialColumnScores(
      kind,
      state.students,
      activeSubject,
      state.overallTargetRanks,
      settingsOverride
    );
    updateActiveSubject((sub) => ({
      ...sub,
      ...(kind === 'uts' ? { utsScores: nextSpecial } : { uasScores: nextSpecial }),
    }));
    const stepLabel =
      stepOverride === 2
        ? ' (genap ×2)'
        : stepOverride === 5
        ? ' (kelipatan 5)'
        : '';
    setToastMessage(`Nilai kolom ${label} berhasil diacak${stepLabel}.`);
  };

  const handleRoundRow = (studentId: string, step: 2 | 5) => {
    if (!activeSubject) return;
    const studentName =
      state.students.find((s) => s.id === studentId)?.name ?? 'Siswa';
    const nextRow = roundRowSubjectScores(studentId, activeSubject, step);
    updateActiveSubject((sub) => ({
      ...sub,
      scores: {
        ...sub.scores,
        [studentId]: nextRow.dailyRow,
      },
      utsScores: {
        ...(sub.utsScores ?? {}),
        [studentId]: nextRow.utsScore,
      },
      uasScores: {
        ...(sub.uasScores ?? {}),
        [studentId]: nextRow.uasScore,
      },
    }));
    setToastMessage(
      `Nilai baris ${studentName} dibulatkan ke ${step === 2 ? 'kelipatan 2 (genap)' : 'kelipatan 5'}.`
    );
  };

  const handleRoundColumn = (colId: string, step: 2 | 5) => {
    if (!activeSubject) return;
    const colLabel =
      activeSubject.columns.find((c) => c.id === colId)?.label ?? 'Kolom';
    const nextScores = roundColumnScores(
      colId,
      state.students,
      activeSubject.scores,
      activeSubject.lockedCells,
      step,
      activeSubject.generatorSettings.minScore,
      activeSubject.generatorSettings.maxScore
    );
    updateActiveSubject((sub) => ({
      ...sub,
      scores: nextScores,
    }));
    setToastMessage(
      `Nilai kolom ${colLabel} dibulatkan ke ${step === 2 ? 'kelipatan 2 (genap)' : 'kelipatan 5'}.`
    );
  };

  const handleRoundSpecialColumn = (kind: 'uts' | 'uas', step: 2 | 5) => {
    if (!activeSubject) return;
    const label = kind === 'uts' ? 'UTS' : 'UAS';
    const nextSpecial = roundSpecialColumnScores(
      state.students,
      kind === 'uts' ? activeSubject.utsScores : activeSubject.uasScores,
      kind === 'uts' ? activeSubject.lockedUts : activeSubject.lockedUas,
      step,
      activeSubject.generatorSettings.minScore,
      activeSubject.generatorSettings.maxScore
    );
    updateActiveSubject((sub) => ({
      ...sub,
      ...(kind === 'uts' ? { utsScores: nextSpecial } : { uasScores: nextSpecial }),
    }));
    setToastMessage(
      `Nilai kolom ${label} dibulatkan ke ${step === 2 ? 'kelipatan 2 (genap)' : 'kelipatan 5'}.`
    );
  };

  const handleApplyBoost = (params: {
    scope: BoostTargetScope;
    targetMin: number;
    targetMax: number;
    step: 1 | 2 | 5;
  }) => {
    if (!activeSubject) return;
    const result = applyFairBoostToSubject(
      state.students,
      activeSubject,
      params.scope,
      params.targetMin,
      params.targetMax,
      params.step
    );
    if (result.affectedCount === 0) {
      setToastMessage('Tidak ada nilai terbuka yang dapat didongkrak pada target tersebut.');
      return;
    }
    updateActiveSubject(() => result.updated);
    const scopeLabel =
      params.scope === 'all_components'
        ? 'semua komponen'
        : params.scope === 'uts'
        ? 'UTS'
        : params.scope === 'uas'
        ? 'UAS'
        : activeSubject.columns.find((c) => c.id === params.scope)?.label ?? 'kolom';
    setToastMessage(
      `Dongkrak adil ${scopeLabel}: ${result.actualMin}–${result.actualMax} → ${params.targetMin}–${params.targetMax} (${result.affectedCount} nilai).`
    );
  };

  // Column handlers
  const handleAddColumn = () => {
    updateActiveSubject((sub) => {
      const label = getNextColumnLabel(sub.columns);
      const newColId = `col_${Date.now().toString(36)}_${Math.random()
        .toString(36)
        .slice(2, 5)}`;
      return {
        ...sub,
        columns: [...sub.columns, { id: newColId, label }],
      };
    });
  };

  const handleRenameColumn = (colId: string, newLabel: string) => {
    updateActiveSubject((sub) => ({
      ...sub,
      columns: sub.columns.map((c) =>
        c.id === colId ? { ...c, label: newLabel } : c
      ),
    }));
  };

  const handleDeleteColumn = (colId: string) => {
    updateActiveSubject((sub) => {
      if (sub.columns.length <= 1) return sub;
      const nextCols = sub.columns.filter((c) => c.id !== colId);
      const nextScores: Record<string, Record<string, number | null>> = {};
      const nextLocks: Record<string, Record<string, boolean>> = {};

      for (const [sid, sMap] of Object.entries(sub.scores)) {
        const copy = { ...sMap };
        delete copy[colId];
        nextScores[sid] = copy;
      }
      for (const [sid, lMap] of Object.entries(sub.lockedCells)) {
        const copy = { ...lMap };
        delete copy[colId];
        nextLocks[sid] = copy;
      }

      return {
        ...sub,
        columns: nextCols,
        scores: nextScores,
        lockedCells: nextLocks,
      };
    });
  };

  // Student handlers
  const handleAddStudent = () => {
    const nextIdx = state.students.length + 1;
    const newId = `stu_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 5)}`;
    const newStudent: Student = {
      id: newId,
      name: `Siswa Baru ${nextIdx}`,
    };

    setState((prev) => ({
      ...prev,
      students: [...prev.students, newStudent],
      overallTargetRanks: {
        ...prev.overallTargetRanks,
        [newId]: nextIdx,
      },
      subjects: prev.subjects.map((sub) => ({
        ...sub,
        targetRanks: {
          ...sub.targetRanks,
          [newId]: nextIdx,
        },
      })),
    }));
  };

  const handleBulkImportStudents = (
    entries: Array<{ name: string; targetRank?: number }>,
    mode: 'append' | 'replace'
  ) => {
    const createdStudents: Student[] = entries.map((entry, idx) => ({
      id: `stu_${Date.now().toString(36)}_${idx}_${Math.random()
        .toString(36)
        .slice(2, 5)}`,
      name: entry.name,
    }));

    setState((prev) => {
      const nextStudents =
        mode === 'replace'
          ? createdStudents
          : [...prev.students, ...createdStudents];

      const baseOffset = mode === 'replace' ? 0 : prev.students.length;
      const nextOverallRanks: Record<string, number | null> =
        mode === 'replace' ? {} : { ...prev.overallTargetRanks };

      createdStudents.forEach((stu, idx) => {
        const suppliedRank = entries[idx]?.targetRank;
        nextOverallRanks[stu.id] = suppliedRank ?? baseOffset + idx + 1;
      });

      const nextSubjects = prev.subjects.map((sub) => {
        const nextRanks: Record<string, number | null> =
          mode === 'replace' ? {} : { ...sub.targetRanks };
        const nextScores = mode === 'replace' ? {} : { ...sub.scores };
        const nextLocks = mode === 'replace' ? {} : { ...sub.lockedCells };
        const nextUtsScores = mode === 'replace' ? {} : { ...(sub.utsScores ?? {}) };
        const nextUasScores = mode === 'replace' ? {} : { ...(sub.uasScores ?? {}) };
        const nextLockedUts = mode === 'replace' ? {} : { ...(sub.lockedUts ?? {}) };
        const nextLockedUas = mode === 'replace' ? {} : { ...(sub.lockedUas ?? {}) };

        createdStudents.forEach((stu, idx) => {
          const suppliedRank = entries[idx]?.targetRank;
          nextRanks[stu.id] = suppliedRank ?? baseOffset + idx + 1;
        });

        return {
          ...sub,
          targetRanks: nextRanks,
          scores: nextScores,
          utsScores: nextUtsScores,
          uasScores: nextUasScores,
          lockedCells: nextLocks,
          lockedUts: nextLockedUts,
          lockedUas: nextLockedUas,
        };
      });

      return {
        ...prev,
        students: nextStudents,
        overallTargetRanks: nextOverallRanks,
        subjects: nextSubjects,
      };
    });

    setToastMessage(`${entries.length} siswa berhasil ditambahkan ke daftar kelas.`);
  };

  const handleUpdateStudentName = (studentId: string, name: string) => {
    setState((prev) => ({
      ...prev,
      students: prev.students.map((s) =>
        s.id === studentId ? { ...s, name } : s
      ),
    }));
  };

  const handleDeleteStudent = (studentId: string) => {
    setState((prev) => {
      const nextOverall = { ...prev.overallTargetRanks };
      delete nextOverall[studentId];
      return {
        ...prev,
        students: prev.students.filter((s) => s.id !== studentId),
        overallTargetRanks: nextOverall,
        subjects: prev.subjects.map((sub) => {
          const nextRanks = { ...sub.targetRanks };
          const nextScores = { ...sub.scores };
          const nextLocks = { ...sub.lockedCells };
          const nextUtsScores = { ...(sub.utsScores ?? {}) };
          const nextUasScores = { ...(sub.uasScores ?? {}) };
          const nextLockedUts = { ...(sub.lockedUts ?? {}) };
          const nextLockedUas = { ...(sub.lockedUas ?? {}) };
          delete nextRanks[studentId];
          delete nextScores[studentId];
          delete nextLocks[studentId];
          delete nextUtsScores[studentId];
          delete nextUasScores[studentId];
          delete nextLockedUts[studentId];
          delete nextLockedUas[studentId];
          return {
            ...sub,
            targetRanks: nextRanks,
            scores: nextScores,
            utsScores: nextUtsScores,
            uasScores: nextUasScores,
            lockedCells: nextLocks,
            lockedUts: nextLockedUts,
            lockedUas: nextLockedUas,
          };
        }),
      };
    });
  };

  // Unified Ranking utilities (1 Ranking berlaku untuk semua mapel dan Leger)
  const handleUpdateTargetRank = (studentId: string, rank: number | null) => {
    if (!activeSubject) return;
    setState((prev) => {
      const updated = applyStudentTargetRank(
        prev.subjects,
        prev.overallTargetRanks,
        activeSubject.id,
        studentId,
        rank,
        true
      );
      return {
        ...prev,
        subjects: updated.subjects,
        overallTargetRanks: updated.overallTargetRanks,
      };
    });
  };

  const handleAutoFillRanks = () => {
    setState((prev) => {
      const nextRanks: Record<string, number | null> = {};
      prev.students.forEach((s, idx) => {
        nextRanks[s.id] = idx + 1;
      });
      const synced = syncAllSubjectsToRankMap(prev.subjects, nextRanks);
      return {
        ...prev,
        subjects: synced.subjects,
        overallTargetRanks: synced.overallTargetRanks,
      };
    });
  };

  const handleShuffleRanks = () => {
    const ranks = Array.from({ length: state.students.length }, (_, i) => i + 1);
    for (let i = ranks.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ranks[i], ranks[j]] = [ranks[j], ranks[i]];
    }
    setState((prev) => {
      const nextRanks: Record<string, number | null> = {};
      prev.students.forEach((s, idx) => {
        nextRanks[s.id] = ranks[idx];
      });
      const synced = syncAllSubjectsToRankMap(prev.subjects, nextRanks);
      return {
        ...prev,
        subjects: synced.subjects,
        overallTargetRanks: synced.overallTargetRanks,
      };
    });
  };

  const handleSortStudentsByTargetRank = () => {
    setState((prev) => {
      const sorted = [...prev.students].sort((a, b) => {
        const ra = prev.overallTargetRanks[a.id] ?? Number.MAX_SAFE_INTEGER;
        const rb = prev.overallTargetRanks[b.id] ?? Number.MAX_SAFE_INTEGER;
        if (ra !== rb) return ra - rb;
        return a.name.localeCompare(b.name, 'id');
      });
      return { ...prev, students: sorted };
    });
  };

  // Ranking utilities (Leger Keseluruhan - unified with all subjects)
  const handleUpdateOverallTargetRank = (studentId: string, rank: number | null) => {
    setState((prev) => {
      const updated = applyOverallTargetRank(
        prev.subjects,
        prev.overallTargetRanks,
        studentId,
        rank,
        true
      );
      return {
        ...prev,
        subjects: updated.subjects,
        overallTargetRanks: updated.overallTargetRanks,
      };
    });
  };

  const handleAutoFillOverallRanks = () => {
    handleAutoFillRanks();
  };

  const handleShuffleOverallRanks = () => {
    handleShuffleRanks();
  };

  const handleUpdateAllGeneratorSettings = (partial: Partial<GeneratorSettings>) => {
    setState((prev) => ({
      ...prev,
      subjects: prev.subjects.map((sub) => ({
        ...sub,
        generatorSettings: {
          ...sub.generatorSettings,
          ...partial,
        },
      })),
    }));
  };

  const handleGenerateAllByOverallRank = (params: {
    minScore: number;
    maxScore: number;
    variance: number;
    roundingMode: RoundingMode;
    componentStep?: 1 | 2 | 5;
    snapComponents?: boolean;
  }) => {
    const nextSubjects = generateAllSubjectsByOverallRank(
      state.students,
      state.subjects,
      state.overallTargetRanks,
      params
    );
    const ledger = computeOverallLedger(state.students, nextSubjects);
    const rankedTotal = state.students.filter(
      (s) => typeof state.overallTargetRanks[s.id] === 'number'
    ).length;
    const syncedCount = ledger.filter((row) => {
      const target = state.overallTargetRanks[row.student.id];
      return typeof target === 'number' && row.overallRank === target;
    }).length;

    setState((prev) => ({
      ...prev,
      subjects: nextSubjects,
    }));
    setToastMessage(
      `Nilai ${nextSubjects.length} mapel untuk ${state.students.length} siswa di-generate sesuai ranking (${syncedCount}/${rankedTotal} sinkron).`
    );
  };

  const handleGenerateAllFromActiveSubject = () => {
    if (!activeSubject) return;
    handleGenerateAllByOverallRank(activeSubject.generatorSettings);
  };

  // Class Group handlers
  const handleSelectGroup = (groupId: string) => {
    setState((prev) => {
      if (groupId === prev.activeGroupId) return prev;
      const updatedGroups = prev.groups.map((grp) =>
        grp.id === prev.activeGroupId
          ? {
              ...grp,
              identity: prev.identity,
              students: prev.students,
              subjects: prev.subjects,
              overallTargetRanks: prev.overallTargetRanks,
              activeTabId: prev.activeTabId,
            }
          : grp
      );
      const target = updatedGroups.find((g) => g.id === groupId);
      if (!target) return prev;
      return {
        ...prev,
        activeGroupId: groupId,
        groups: updatedGroups,
        identity: target.identity,
        students: target.students,
        subjects: target.subjects,
        overallTargetRanks: target.overallTargetRanks,
        activeTabId: target.activeTabId,
      };
    });
  };

  const handleCreateGroup = (payload: {
    groupName: string;
    identity: ClassIdentity;
    rawStudentsText: string;
    copySubjectsFromCurrent: boolean;
  }) => {
    const parsedEntries = parseBulkStudentInput(payload.rawStudentsText);
    const createdStudents: Student[] = parsedEntries.map((entry, idx) => ({
      id: `stu_${Date.now().toString(36)}_${idx}_${Math.random()
        .toString(36)
        .slice(2, 5)}`,
      name: entry.name,
    }));

    const overallTargetRanks: Record<string, number | null> = {};
    createdStudents.forEach((s, idx) => {
      overallTargetRanks[s.id] = parsedEntries[idx]?.targetRank ?? idx + 1;
    });

    const baseSubjects: SubjectData[] = payload.copySubjectsFromCurrent
      ? state.subjects.map((sub, sIdx) => ({
          id: `mapel_${Date.now().toString(36)}_${sIdx}`,
          name: sub.name,
          columns: sub.columns.map((c, cIdx) => ({
            id: `col_${Date.now().toString(36)}_${sIdx}_${cIdx}`,
            label: c.label,
          })),
          targetRanks: { ...overallTargetRanks },
          scores: {},
          utsScores: {},
          uasScores: {},
          lockedCells: {},
          lockedUts: {},
          lockedUas: {},
          generatorSettings: {
            ...sub.generatorSettings,
            weights: sub.generatorSettings.weights
              ? { ...sub.generatorSettings.weights }
              : { ...DEFAULT_SCORE_WEIGHTS },
          },
        }))
      : [
          {
            id: `mapel_${Date.now().toString(36)}_0`,
            name: 'Matematika',
            columns: makeDefaultColumns(5),
            targetRanks: { ...overallTargetRanks },
            scores: {},
            utsScores: {},
            uasScores: {},
            lockedCells: {},
            lockedUts: {},
            lockedUas: {},
            generatorSettings: {
              minScore: 76,
              maxScore: 95,
              variance: 5,
              roundingMode: 'integer',
              weights: { ...DEFAULT_SCORE_WEIGHTS },
            },
          },
        ];

    const newGroupId = `grup_${Date.now().toString(36)}`;
    const newGroup: ClassGroup = {
      id: newGroupId,
      groupName: payload.groupName,
      identity: payload.identity,
      students: createdStudents,
      subjects: baseSubjects,
      overallTargetRanks,
      activeTabId: baseSubjects[0].id,
    };

    setState((prev) => {
      const syncedGroups = prev.groups.map((grp) =>
        grp.id === prev.activeGroupId
          ? {
              ...grp,
              identity: prev.identity,
              students: prev.students,
              subjects: prev.subjects,
              overallTargetRanks: prev.overallTargetRanks,
              activeTabId: prev.activeTabId,
            }
          : grp
      );
      return {
        ...prev,
        activeGroupId: newGroupId,
        groups: [...syncedGroups, newGroup],
        identity: newGroup.identity,
        students: newGroup.students,
        subjects: newGroup.subjects,
        overallTargetRanks: newGroup.overallTargetRanks,
        activeTabId: newGroup.activeTabId,
      };
    });
    setToastMessage(`Grup kelas "${payload.groupName}" dibuat (${createdStudents.length} siswa).`);
  };

  const handleUpdateActiveGroupIdentity = (
    groupName: string,
    identity: ClassIdentity
  ) => {
    setState((prev) => ({
      ...prev,
      identity,
      groups: prev.groups.map((grp) =>
        grp.id === prev.activeGroupId ? { ...grp, groupName, identity } : grp
      ),
    }));
    setToastMessage('Identitas grup kelas diperbarui.');
  };

  const handleDeleteGroup = (groupId: string) => {
    setState((prev) => {
      if (prev.groups.length <= 1) return prev;
      const remaining = prev.groups.filter((g) => g.id !== groupId);
      const nextActive =
        prev.activeGroupId === groupId ? remaining[0] : remaining.find((g) => g.id === prev.activeGroupId) ?? remaining[0];
      return {
        ...prev,
        groups: remaining,
        activeGroupId: nextActive.id,
        identity: nextActive.identity,
        students: nextActive.students,
        subjects: nextActive.subjects,
        overallTargetRanks: nextActive.overallTargetRanks,
        activeTabId: nextActive.activeTabId,
      };
    });
  };

  // Score & Lock handlers
  const handleUpdateScore = (
    studentId: string,
    colId: string,
    score: number | null
  ) => {
    updateActiveSubject((sub) => ({
      ...sub,
      scores: {
        ...sub.scores,
        [studentId]: {
          ...(sub.scores[studentId] ?? {}),
          [colId]: score,
        },
      },
    }));
  };

  const handleUpdateSpecialScore = (
    kind: 'uts' | 'uas',
    studentId: string,
    score: number | null
  ) => {
    updateActiveSubject((sub) => {
      const prevMap = kind === 'uts' ? sub.utsScores ?? {} : sub.uasScores ?? {};
      const nextMap = { ...prevMap, [studentId]: score };
      return kind === 'uts'
        ? { ...sub, utsScores: nextMap }
        : { ...sub, uasScores: nextMap };
    });
  };

  const handleToggleLockCell = (studentId: string, colId: string) => {
    updateActiveSubject((sub) => {
      const current = Boolean(sub.lockedCells[studentId]?.[colId]);
      return {
        ...sub,
        lockedCells: {
          ...sub.lockedCells,
          [studentId]: {
            ...(sub.lockedCells[studentId] ?? {}),
            [colId]: !current,
          },
        },
      };
    });
  };

  const handleToggleLockSpecialCell = (
    kind: 'uts' | 'uas',
    studentId: string
  ) => {
    updateActiveSubject((sub) => {
      const prevMap = kind === 'uts' ? sub.lockedUts ?? {} : sub.lockedUas ?? {};
      const nextMap = { ...prevMap, [studentId]: !prevMap[studentId] };
      return kind === 'uts'
        ? { ...sub, lockedUts: nextMap }
        : { ...sub, lockedUas: nextMap };
    });
  };

  const handleToggleLockRow = (studentId: string) => {
    if (!activeSubject) return;
    const studentName =
      state.students.find((s) => s.id === studentId)?.name ?? 'Siswa';
    const result = toggleRowLocks(
      activeSubject.lockedCells,
      activeSubject.columns,
      studentId,
      {
        lockedUts: activeSubject.lockedUts,
        lockedUas: activeSubject.lockedUas,
      }
    );
    updateActiveSubject((sub) => ({
      ...sub,
      lockedCells: result.lockedCells,
      lockedUts: result.lockedUts ?? sub.lockedUts,
      lockedUas: result.lockedUas ?? sub.lockedUas,
    }));
    setToastMessage(
      result.locked
        ? `Satu deret nilai baris ${studentName} dikunci.`
        : `Kunci satu deret nilai baris ${studentName} dibuka.`
    );
  };

  const handleToggleLockColumn = (colId: string) => {
    if (!activeSubject) return;
    const colLabel =
      activeSubject.columns.find((c) => c.id === colId)?.label ?? 'Kolom';
    const result = toggleColumnLocks(
      activeSubject.lockedCells,
      state.students,
      colId
    );
    updateActiveSubject((sub) => ({
      ...sub,
      lockedCells: result.lockedCells,
    }));
    setToastMessage(
      result.locked
        ? `Satu deret nilai kolom ${colLabel} dikunci.`
        : `Kunci satu deret nilai kolom ${colLabel} dibuka.`
    );
  };

  const handleToggleLockSpecialColumn = (kind: 'uts' | 'uas') => {
    if (!activeSubject) return;
    const label = kind === 'uts' ? 'UTS' : 'UAS';
    const prevMap =
      kind === 'uts' ? activeSubject.lockedUts : activeSubject.lockedUas;
    const result = toggleSpecialColumnLocks(prevMap, state.students);
    updateActiveSubject((sub) => ({
      ...sub,
      ...(kind === 'uts'
        ? { lockedUts: result.lockedMap }
        : { lockedUas: result.lockedMap }),
    }));
    setToastMessage(
      result.locked
        ? `Satu deret nilai kolom ${label} dikunci.`
        : `Kunci satu deret nilai kolom ${label} dibuka.`
    );
  };

  const handleToggleLockAll = () => {
    if (!activeSubject) return;
    const result = toggleAllTableLocks(
      activeSubject.lockedCells,
      state.students,
      activeSubject.columns,
      {
        lockedUts: activeSubject.lockedUts,
        lockedUas: activeSubject.lockedUas,
      }
    );
    updateActiveSubject((sub) => ({
      ...sub,
      lockedCells: result.lockedCells,
      lockedUts: result.lockedUts ?? sub.lockedUts,
      lockedUas: result.lockedUas ?? sub.lockedUas,
    }));
    setToastMessage(
      result.locked
        ? `Seluruh nilai ${activeSubject.name} dikunci.`
        : `Semua kunci nilai ${activeSubject.name} dibuka.`
    );
  };

  // Export & Print handlers
  const handleExportPrimaryExcel = () => {
    if (isLegerView || !activeSubject) {
      exportLegerToExcel(state);
      setToastMessage('File Excel Leger Keseluruhan berhasil diunduh.');
    } else {
      exportSubjectToExcel(state.identity, state.students, activeSubject);
      setToastMessage(`File Excel nilai ${activeSubject.name} berhasil diunduh.`);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  // Settings / Cloud / Restore handlers
  const handleUpdateCloudConfig = (cloudConfig: CloudConfig) => {
    setState((prev) => ({ ...prev, cloudConfig }));
  };

  const handleRestoreState = (newState: GradebookState) => {
    setState(newState);
  };

  const handleResetToDefault = () => {
    setState(createInitialGradebookState());
  };

  // Google Auth & Cloud Sync handlers
  const handleGoogleSignIn = async () => {
    setIsAuthBusy(true);
    try {
      await signInWithPopup(auth, googleProvider);
      setToastMessage('Berhasil masuk Google. Data kelas otomatis tersinkron lintas perangkat.');
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        // User closed popup intentionally
      } else if (code === 'auth/popup-blocked') {
        setToastMessage('Popup login diblokir browser. Izinkan popup lalu coba lagi.');
      } else {
        setToastMessage('Gagal masuk dengan akun Google. Silakan coba lagi.');
      }
    } finally {
      setIsAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      await signOut(auth);
      setToastMessage('Berhasil keluar dari akun Google. Data tetap tersimpan lokal.');
    } catch {
      setToastMessage('Gagal keluar akun. Silakan coba lagi.');
    }
  };

  const handleForceCloudPush = async () => {
    if (!cloudUser) return;
    if (!cloudUser.emailVerified) {
      throw new Error('Email akun Google belum terverifikasi.');
    }
    if (profileReadyUid !== cloudUser.uid) {
      await ensureUserProfile(cloudUser);
      setProfileReadyUid(cloudUser.uid);
    }
    initialHandshakeDoneRef.current = true;
    await flushCloudSyncRef.current(cloudUser.uid, true);
  };

  const handleForceCloudPull = async () => {
    if (!cloudUser) return;
    setCloudSyncStatus('syncing');
    const remote = await fetchWorkspaceFromCloud(
      cloudUser.uid,
      latestStateRef.current.cloudConfig
    );
    if (!remote) {
      throw new Error('Belum ada data tersimpan di Cloud untuk akun ini.');
    }
    const remoteSig = computeWorkspaceSignature(remote);
    lastCloudSignatureRef.current = remoteSig;
    const nextMeta: StoredSyncMeta = {
      dirtyForCloud: false,
      localUpdatedAt: remote.identity.clientUpdatedAt ?? Date.now(),
      lastSyncedSignature: remoteSig,
      lastSyncedUid: cloudUser.uid,
    };
    syncMetaRef.current = nextMeta;
    saveLocalSyncMeta(nextMeta);
    isApplyingRemoteRef.current = true;
    setState(remote);
    setCloudErrorMessage(null);
    setCloudSyncStatus('synced');
    setCloudLastSyncedText(formatTimeHHMMSS(new Date()));
  };

  const cloudUserSummary: CloudUserSummary | null = cloudUser
    ? {
        uid: cloudUser.uid,
        displayName: cloudUser.displayName,
        email: cloudUser.email,
        photoURL: cloudUser.photoURL,
      }
    : null;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeView={isLegerView ? 'leger' : 'subject'}
        onSelectSubjectView={() =>
          handleSelectTab(state.subjects[0]?.id ?? 'leger')
        }
        onSelectLegerView={() => handleSelectTab('leger')}
        onExportExcel={handleExportPrimaryExcel}
        onPrint={handlePrint}
        onOpenSettings={() => setIsSettingsOpen(true)}
        lastSavedText={lastSavedText}
        cloudUser={cloudUserSummary}
        cloudSyncStatus={cloudSyncStatus}
        isAuthBusy={isAuthBusy}
        onGoogleSignIn={() => {
          void handleGoogleSignIn();
        }}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5 flex flex-col gap-4">
        <IdentityBar
          schoolName={state.identity.schoolName}
          teacherName={state.identity.teacherName}
          classSemester={state.identity.classSemester}
          academicYear={state.identity.academicYear}
          lastSavedText={lastSavedText}
          groups={state.groups}
          activeGroupId={state.activeGroupId}
          onSelectGroup={handleSelectGroup}
          onOpenGroupModal={() => setIsGroupModalOpen(true)}
          onChangeIdentity={handleChangeIdentity}
          cloudUserEmail={cloudUserSummary?.email}
          cloudSyncStatus={cloudSyncStatus}
          cloudLastSyncedText={cloudLastSyncedText}
          onGoogleSignIn={() => {
            void handleGoogleSignIn();
          }}
          onRetryCloudSync={() => {
            if (cloudUser) {
              void flushCloudSyncRef.current(cloudUser.uid);
            }
          }}
        />

        <SubjectTabs
          subjects={state.subjects}
          activeTabId={state.activeTabId}
          onSelectTab={handleSelectTab}
          onAddSubject={handleAddSubject}
          onRenameSubject={handleRenameSubject}
          onDeleteSubject={handleDeleteSubject}
        />

        {/* Formal Print Header (visible only when printing) */}
        <PrintHeader
          identity={state.identity}
          reportTitle={
            isLegerView
              ? 'REKAP LEGER NILAI RAPOR KESELURUHAN'
              : `DAFTAR NILAI RAPOR — ${activeSubject?.name.toUpperCase() ?? ''}`
          }
        />

        {isLegerView ? (
          <OverallLedgerView
            students={state.students}
            subjects={state.subjects}
            overallTargetRanks={state.overallTargetRanks}
            onUpdateOverallTargetRank={handleUpdateOverallTargetRank}
            onAutoFillOverallRanks={handleAutoFillOverallRanks}
            onShuffleOverallRanks={handleShuffleOverallRanks}
            onGenerateAllByOverallRank={handleGenerateAllByOverallRank}
            onUpdateAllGeneratorSettings={handleUpdateAllGeneratorSettings}
            onExportLegerExcel={() => {
              exportLegerToExcel(state);
              setToastMessage('File Excel Leger Keseluruhan berhasil diunduh.');
            }}
            onPrint={handlePrint}
            onSelectSubjectTab={handleSelectTab}
          />
        ) : (
          activeSubject && (
            <>
              <GeneratorControlPanel
                subjectName={activeSubject.name}
                settings={activeSubject.generatorSettings}
                onUpdateSettings={handleUpdateGeneratorSettings}
                onApplyWeightsToAllSubjects={handleApplyWeightsToAllSubjects}
                onGenerateGrades={handleGenerateGrades}
                onGenerateAllSubjects={handleGenerateAllFromActiveSubject}
                onAddStudent={handleAddStudent}
                onOpenBulkPaste={() => setIsBulkPasteOpen(true)}
                onAutoFillRanks={handleAutoFillRanks}
                onShuffleRanks={handleShuffleRanks}
                onSortByTargetRank={handleSortStudentsByTargetRank}
                studentCount={state.students.length}
              />

              <GradeTable
                subject={activeSubject}
                students={state.students}
                unifiedRanks={state.overallTargetRanks}
                onAddColumn={handleAddColumn}
                onRenameColumn={handleRenameColumn}
                onDeleteColumn={handleDeleteColumn}
                onUpdateStudentName={handleUpdateStudentName}
                onDeleteStudent={handleDeleteStudent}
                onUpdateTargetRank={handleUpdateTargetRank}
                onUpdateScore={handleUpdateScore}
                onUpdateSpecialScore={handleUpdateSpecialScore}
                onToggleLockCell={handleToggleLockCell}
                onToggleLockSpecialCell={handleToggleLockSpecialCell}
                onToggleLockRow={handleToggleLockRow}
                onToggleLockColumn={handleToggleLockColumn}
                onToggleLockSpecialColumn={handleToggleLockSpecialColumn}
                onToggleLockAll={handleToggleLockAll}
                onGenerateRow={handleGenerateRow}
                onGenerateColumn={handleGenerateColumn}
                onGenerateSpecialColumn={handleGenerateSpecialColumn}
                onRoundRow={handleRoundRow}
                onRoundColumn={handleRoundColumn}
                onRoundSpecialColumn={handleRoundSpecialColumn}
                onOpenBoostModal={(initialScope = 'all_components') => {
                  setBoostInitialScope(initialScope);
                  setIsBoostModalOpen(true);
                }}
                onAddStudent={handleAddStudent}
                onOpenBulkPaste={() => setIsBulkPasteOpen(true)}
                onExportCsv={() => {
                  exportSubjectToCsv(state.identity, state.students, activeSubject);
                  setToastMessage(`File CSV ${activeSubject.name} berhasil diunduh.`);
                }}
              />
            </>
          )
        )}

        <PrintSignature identity={state.identity} />
      </main>

      {/* Quiet Footer */}
      <footer className="no-print border-t border-slate-200 bg-white mt-auto">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            {state.identity.schoolName} · {state.identity.classSemester} · Tahun Pelajaran {state.identity.academicYear}
          </span>
          <span>
            {cloudUserSummary
              ? `Tersinkron real-time ke akun ${cloudUserSummary.email ?? 'Google'} & siap ekspor (.xlsx)`
              : 'Data tersimpan lokal di browser & mendukung sinkronisasi Cloud lintas perangkat'}
          </span>
        </div>
      </footer>

      {/* Ephemeral notification */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 left-1/2 -translate-x-1/2 z-40 px-4 py-2.5 bg-slate-900 text-white text-xs sm:text-sm font-medium rounded-lg shadow-lg border border-slate-700 max-w-[90vw] text-center"
        >
          {toastMessage}
        </div>
      )}

      <BulkPasteModal
        isOpen={isBulkPasteOpen}
        onClose={() => setIsBulkPasteOpen(false)}
        onConfirmImport={handleBulkImportStudents}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        state={state}
        onUpdateCloudConfig={handleUpdateCloudConfig}
        onRestoreState={handleRestoreState}
        onResetToDefault={handleResetToDefault}
        cloudUser={cloudUserSummary}
        cloudSyncStatus={cloudSyncStatus}
        cloudLastSyncedText={cloudLastSyncedText}
        cloudErrorMessage={cloudErrorMessage}
        isAuthBusy={isAuthBusy}
        onGoogleSignIn={() => {
          void handleGoogleSignIn();
        }}
        onGoogleSignOut={() => {
          void handleGoogleSignOut();
        }}
        onForceCloudPush={handleForceCloudPush}
        onForceCloudPull={handleForceCloudPull}
      />

      {activeSubject && (
        <BoostScoreModal
          isOpen={isBoostModalOpen}
          onClose={() => setIsBoostModalOpen(false)}
          subject={activeSubject}
          students={state.students}
          initialScope={boostInitialScope}
          onApplyBoost={handleApplyBoost}
        />
      )}

      <ClassGroupModal
        isOpen={isGroupModalOpen}
        onClose={() => setIsGroupModalOpen(false)}
        groups={state.groups}
        activeGroupId={state.activeGroupId}
        currentIdentity={state.identity}
        onSelectGroup={handleSelectGroup}
        onCreateGroup={handleCreateGroup}
        onUpdateActiveGroupIdentity={handleUpdateActiveGroupIdentity}
        onDeleteGroup={handleDeleteGroup}
      />
    </div>
  );
}
