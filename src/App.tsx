import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Camera, Archive } from 'lucide-react';
import { CompactHeader } from './components/CompactHeader';
import { UnifiedCapture, UnifiedCaptureHandle } from './components/UnifiedCapture';
import { UnifiedVault } from './components/UnifiedVault';
import { RecoveredRecordingBanner } from './components/RecoveredRecordingBanner';
import { SettingsModal } from './components/SettingsModal';
import { AndroidDownloadModal } from './components/AndroidDownloadModal';
import { HomeScreenShortcutsModal } from './components/HomeScreenShortcutsModal';
import {
  ActiveTabType,
  AppSettings,
  AudioSource,
  BatteryState,
  TranscriptEntry,
} from './types';
import {
  getAllOfflineMemories,
  saveOfflineMemory,
  deleteOfflineMemory,
  getOfflineMediaBlob,
  updateOfflineMemoryAnalysis,
} from './utils/offlineDb';
import { clientTranscribe } from './utils/clientGemini';
import { screenWakeLock } from './utils/wakeLock';
import {
  User,
  onCloudAuthChange,
  signInWithGoogleCloud,
  signOutFromCloud,
  subscribeToUserForensicSessions,
  subscribeToSessionObservations,
  deleteCloudForensicSession,
  CloudForensicSession,
  CloudForensicObservation,
} from './utils/firebaseCloud';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = (reader.result as string) || '';
      const idx = res.indexOf(';base64,');
      resolve(idx !== -1 ? res.substring(idx + 8) : res);
    };
    reader.readAsDataURL(blob);
  });
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTabType>(() => {
    if (typeof window !== 'undefined') {
      const tab = new URLSearchParams(window.location.search).get('tab');
      if (tab === 'vault' || tab === 'system') return 'vault';
    }
    return 'capture';
  });

  const [settings, setSettings] = useState<AppSettings>(() => {
    try {
      const saved = localStorage.getItem('mindhive_app_settings_v2');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      autoConservationOnLowBattery: true,
      androidFrameMode: false,
      theme: 'dark',
      sampleRate: 16000,
      keepScreenAwake: true,
      autoSaveToMindHiveDownloads: true,
      lockScreenKeepAlive: true,
      carBluetoothSafeMode: false,
    };
  });

  useEffect(() => {
    try {
      localStorage.setItem('mindhive_app_settings_v2', JSON.stringify(settings));
    } catch {}
  }, [settings]);

  const [batteryState, setBatteryState] = useState<BatteryState>({
    level: 100,
    isCharging: false,
    isConservationActive: false,
    estimatedHoursRemaining: 8,
    cpuThrottled: false,
  });

  const [isWakeLockActive, setIsWakeLockActive] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);
  const [isShortcutsModalOpen, setIsShortcutsModalOpen] = useState(false);
  const [installPromptEvent, setInstallPromptEvent] = useState<any>(null);

  // Live Capture Status for CompactHeader
  const [captureStatus, setCaptureStatus] = useState({
    isRecording: false,
    isEmergency: false,
    recordingSeconds: 0,
    isMicLive: false,
    hasGpsLock: false,
    isSyncingCloud: false,
  });

  // Shared Transcript Entries & Local Vault Memories
  const [entries, setEntries] = useState<TranscriptEntry[]>(() => {
    try {
      const saved = localStorage.getItem('transcript_app_entries');
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });
  const [memories, setMemories] = useState<AudioSource[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [globalNotice, setGlobalNotice] = useState<string | null>(null);

  // Firebase Cloud Auth & Sessions
  const [cloudUser, setCloudUser] = useState<User | null>(null);
  const [cloudSessions, setCloudSessions] = useState<CloudForensicSession[]>([]);
  const [selectedCloudSessionId, setSelectedCloudSessionId] = useState<string | null>(null);
  const [cloudObservations, setCloudObservations] = useState<CloudForensicObservation[]>([]);

  const captureRef = useRef<UnifiedCaptureHandle | null>(null);

  // Load IndexedDB memories on boot
  useEffect(() => {
    getAllOfflineMemories()
      .then((list) => {
        setMemories(list.sort((a, b) => (b.id > a.id ? 1 : -1)));
      })
      .catch(() => {});
  }, []);

  // Persist entries to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('transcript_app_entries', JSON.stringify(entries.slice(-150)));
    } catch {}
  }, [entries]);

  // Real Battery Status API
  useEffect(() => {
    if ('getBattery' in navigator) {
      (navigator as any)
        .getBattery()
        .then((bat: any) => {
          const update = () => {
            const lvl = Math.round(bat.level * 100);
            setBatteryState({
              level: lvl,
              isCharging: bat.charging,
              isConservationActive: settings.autoConservationOnLowBattery && lvl <= 20 && !bat.charging,
              estimatedHoursRemaining: Math.round((lvl / 12) * 10) / 10,
              cpuThrottled: lvl <= 20 && !bat.charging,
            });
          };
          update();
          bat.addEventListener('levelchange', update);
          bat.addEventListener('chargingchange', update);
        })
        .catch(() => {});
    }
  }, [settings.autoConservationOnLowBattery]);

  // Screen Wake Lock
  useEffect(() => {
    if (settings.keepScreenAwake) {
      screenWakeLock.acquire('mindhive_active').then((ok) => setIsWakeLockActive(ok));
    } else {
      screenWakeLock.release('mindhive_active');
      setIsWakeLockActive(false);
    }
    return () => {
      screenWakeLock.release('mindhive_active');
    };
  }, [settings.keepScreenAwake]);

  // PWA install prompt + deep links + MediaSession triggers
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    const onInstalled = () => setInstallPromptEvent(null);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const mode = params.get('mode');
    const autostart = params.get('autostart') === '1' || params.get('autostart') === 'true';

    if (params.get('install') === 'true' || action === 'install') setIsInstallModalOpen(true);
    if (action === 'shortcuts') setIsShortcutsModalOpen(true);
    if (mode === 'audio_only') {
      setTimeout(() => captureRef.current?.setAudioOnly(true), 200);
    }
    if (autostart || action === 'drive' || action === 'instant_record') {
      setTimeout(() => captureRef.current?.startRecording(action === 'emergency'), 600);
    }

    if ('mediaSession' in navigator && !settings.carBluetoothSafeMode) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: 'MindHive Evidence Recorder',
          artist: 'Fritbjörn Labs',
        });
        navigator.mediaSession.setActionHandler('play', () => captureRef.current?.startRecording(false));
        navigator.mediaSession.setActionHandler('pause', () => captureRef.current?.stopRecording());
      } catch {}
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, [settings.carBluetoothSafeMode]);

  // Firebase Auth & Cloud Sessions subscriptions
  useEffect(() => {
    return onCloudAuthChange((user) => setCloudUser(user));
  }, []);

  useEffect(() => {
    if (!cloudUser) {
      setCloudSessions([]);
      setSelectedCloudSessionId(null);
      return;
    }
    return subscribeToUserForensicSessions(cloudUser.uid, (list) => setCloudSessions(list));
  }, [cloudUser]);

  useEffect(() => {
    if (!cloudUser || !selectedCloudSessionId) {
      setCloudObservations([]);
      return;
    }
    return subscribeToSessionObservations(selectedCloudSessionId, cloudUser.uid, (obs) =>
      setCloudObservations(obs)
    );
  }, [cloudUser, selectedCloudSessionId]);

  const handleConnectCloud = async () => {
    setGlobalNotice(null);
    try {
      await signInWithGoogleCloud();
      setGlobalNotice('Connected to Google Cloud Backup.');
      setTimeout(() => setGlobalNotice(null), 3500);
    } catch (err: any) {
      setGlobalNotice(`Cloud sign-in: ${err?.message || 'Cancelled or blocked'}`);
    }
  };

  const handleAddEntry = useCallback((entry: TranscriptEntry) => {
    setEntries((prev) => [...prev, entry]);
  }, []);

  const handleSaveMemory = useCallback((mem: AudioSource) => {
    setMemories((prev) => [mem, ...prev.filter((m) => m.id !== mem.id)]);
  }, []);

  const handleDeleteLocal = async (id: string) => {
    await deleteOfflineMemory(id);
    setMemories((prev) => prev.filter((m) => m.id !== id));
  };

  const handleDeleteCloud = async (id: string) => {
    await deleteCloudForensicSession(id);
    if (selectedCloudSessionId === id) setSelectedCloudSessionId(null);
  };

  const handleAnalyzeLocalMemory = async (mem: AudioSource) => {
    setGlobalNotice(null);
    try {
      const blob = await getOfflineMediaBlob(mem.id);
      let b64 = '';
      let mime = mem.mimeType || 'audio/webm';
      if (blob) {
        b64 = await blobToBase64(blob);
        mime = blob.type || mime;
      } else if (mem.mediaUrl?.startsWith('data:')) {
        const idx = mem.mediaUrl.indexOf(';base64,');
        b64 = idx !== -1 ? mem.mediaUrl.substring(idx + 8) : '';
        mime = mem.mediaUrl.slice(5, mem.mediaUrl.indexOf(';')) || 'image/jpeg';
      }
      if (!b64) {
        setGlobalNotice('No stored media file available to analyze for this entry.');
        return;
      }

      const data = await clientTranscribe({
        mediaBase64: b64,
        mimeType: mime,
        fileName: mem.name,
      });

      const updated: AudioSource = {
        ...mem,
        rawText: data.rawTranscript || mem.rawText,
        transcript: data.entries?.length ? data.entries : mem.transcript,
        visualSummary: data.visualSummary || mem.visualSummary,
        ocrText: data.ocrText || mem.ocrText,
        vehiclesObserved: data.vehiclesObserved || mem.vehiclesObserved,
        tags: Array.from(new Set([...(mem.tags || []), ...(data.tags || [])])),
        analysisStatus: 'analyzed',
      };

      await updateOfflineMemoryAnalysis(mem.id, updated);
      setMemories((prev) => prev.map((m) => (m.id === mem.id ? updated : m)));
      setGlobalNotice('AI analysis complete.');
      setTimeout(() => setGlobalNotice(null), 3000);
    } catch (err: any) {
      setGlobalNotice(`AI analysis error: ${err?.message || 'Check Gemini API key in Settings.'}`);
    }
  };

  const handleImportFile = async (file: File) => {
    setIsImporting(true);
    setGlobalNotice(null);
    try {
      const isVideo = file.type.startsWith('video/');
      const isImage = file.type.startsWith('image/');
      const b64 = await blobToBase64(file);
      const mime = file.type || (isVideo ? 'video/mp4' : isImage ? 'image/jpeg' : 'audio/webm');

      const data = await clientTranscribe({
        mediaBase64: b64,
        mimeType: mime,
        fileName: file.name,
      });

      const mem: AudioSource = {
        id: `imp-${Date.now()}`,
        name: file.name,
        duration: isImage ? 'Image' : 'Imported',
        dateAdded: new Date().toLocaleString(),
        type: 'upload',
        mediaType: isVideo ? 'video' : isImage ? 'image' : 'audio',
        mimeType: mime,
        mediaUrl: URL.createObjectURL(file),
        rawText: data.rawTranscript || '',
        transcript: data.entries || [],
        visualSummary: data.visualSummary,
        ocrText: data.ocrText,
        vehiclesObserved: data.vehiclesObserved || [],
        tags: data.tags || ['imported'],
        analysisStatus: 'analyzed',
        isOfflineSaved: true,
      };

      await saveOfflineMemory(mem, file);
      handleSaveMemory(mem);
      setGlobalNotice(`Imported & analyzed "${file.name}".`);
      setTimeout(() => setGlobalNotice(null), 3500);
    } catch (err: any) {
      setGlobalNotice(`Import error: ${err?.message || 'Failed to analyze file.'}`);
    } finally {
      setIsImporting(false);
    }
  };

  const themeClass =
    settings.theme === 'amoled'
      ? 'bg-black text-amber-50'
      : settings.theme === 'light'
      ? 'bg-slate-100 text-slate-900'
      : 'bg-slate-950 text-slate-100';

  const totalVaultCount = memories.length + cloudSessions.length;

  return (
    <div className={`min-h-screen ${themeClass} flex flex-col`}>
      <CompactHeader
        settings={settings}
        onUpdateSettings={(partial) => setSettings((prev) => ({ ...prev, ...partial }))}
        batteryState={batteryState}
        isRecording={captureStatus.isRecording}
        isEmergency={captureStatus.isEmergency}
        recordingSeconds={captureStatus.recordingSeconds}
        isMicLive={captureStatus.isMicLive}
        hasGpsLock={captureStatus.hasGpsLock}
        cloudUser={cloudUser}
        isSyncingCloud={captureStatus.isSyncingCloud}
        onConnectCloud={handleConnectCloud}
        onDisconnectCloud={() => signOutFromCloud()}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      <main className="flex-1 w-full max-w-5xl mx-auto px-3 sm:px-4 py-3 pb-20 space-y-3">
        <RecoveredRecordingBanner onMemoryAdded={handleSaveMemory} />

        {globalNotice && (
          <div className="px-3.5 py-2 rounded-xl bg-slate-900 border border-cyan-700/60 text-xs text-cyan-200 flex items-center justify-between gap-2">
            <span>{globalNotice}</span>
            <button onClick={() => setGlobalNotice(null)} className="text-slate-400 hover:text-white">
              ✕
            </button>
          </div>
        )}

        {/* Keep UnifiedCapture mounted so cameras/mics/recording never drop when checking Vault */}
        <div className={activeTab === 'capture' ? 'block' : 'hidden'}>
          <UnifiedCapture
            settings={settings}
            cloudUser={cloudUser}
            entries={entries}
            onAddTranscriptEntry={handleAddEntry}
            onSaveMemory={handleSaveMemory}
            onStatusChange={setCaptureStatus}
            controlRef={captureRef}
          />
        </div>

        {activeTab === 'vault' && (
          <UnifiedVault
            localMemories={memories}
            cloudUser={cloudUser}
            cloudSessions={cloudSessions}
            selectedCloudSessionId={selectedCloudSessionId}
            cloudObservations={cloudObservations}
            onSelectCloudSession={setSelectedCloudSessionId}
            onDeleteLocalMemory={handleDeleteLocal}
            onDeleteCloudSession={handleDeleteCloud}
            onAnalyzeLocalMemory={handleAnalyzeLocalMemory}
            onImportFile={handleImportFile}
            isImporting={isImporting}
            onConnectCloud={handleConnectCloud}
          />
        )}
      </main>

      {/* Clean 2-Tab Bottom Bar */}
      <nav className="fixed bottom-0 inset-x-0 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 z-30">
        <div className="max-w-md mx-auto grid grid-cols-2 gap-2 px-4 py-1.5">
          <button
            onClick={() => setActiveTab('capture')}
            className={`flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition-all ${
              activeTab === 'capture'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Camera className="w-4 h-4" />
            <span>Capture</span>
          </button>

          <button
            onClick={() => setActiveTab('vault')}
            className={`flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-mono font-bold uppercase tracking-wider transition-all ${
              activeTab === 'vault'
                ? 'bg-indigo-600 text-white shadow'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Archive className="w-4 h-4" />
            <span>Vault</span>
            {totalVaultCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-slate-900/80 text-[10px] font-mono">
                {totalVaultCount}
              </span>
            )}
          </button>
        </div>
      </nav>

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={(partial) => setSettings((prev) => ({ ...prev, ...partial }))}
        batteryState={batteryState}
        isWakeLockActive={isWakeLockActive}
        onClearCurrentTranscript={() => setEntries([])}
        onClearAllHistory={() => {
          setEntries([]);
          localStorage.removeItem('transcript_app_entries');
        }}
        entryCount={entries.length}
        onOpenAndroidDownload={() => setIsInstallModalOpen(true)}
        onOpenHomescreenShortcuts={() => setIsShortcutsModalOpen(true)}
      />

      <HomeScreenShortcutsModal
        isOpen={isShortcutsModalOpen}
        onClose={() => setIsShortcutsModalOpen(false)}
        installPromptEvent={installPromptEvent}
        onTriggerQuickRecord={(mode) => {
          setActiveTab('capture');
          captureRef.current?.setAudioOnly(mode === 'audio_only');
          setTimeout(() => captureRef.current?.startRecording(false), 200);
        }}
      />

      <AndroidDownloadModal
        isOpen={isInstallModalOpen}
        onClose={() => setIsInstallModalOpen(false)}
        installPromptEvent={installPromptEvent}
      />
    </div>
  );
}
