import React, { useState } from 'react';
import { AppSettings, BatteryState } from '../types';
import { testGeminiConnection, DEFAULT_GEMINI_MODEL } from '../utils/clientGemini';
import { activeFirebaseProjectId } from '../utils/firebaseCloud';
import { getStoredLegalAgreement, revokeLegalAgreement } from './LegalAgreementGate';
import {
  Settings,
  X,
  Sun,
  Moon,
  Zap,
  Shield,
  Trash2,
  AlertTriangle,
  Monitor,
  CheckCircle2,
  Lock,
  Unlock,
  Eye,
  EyeOff,
  Key,
  FolderDown,
  Smartphone,
  Archive,
  Radio,
  Cloud,
  RefreshCw,
} from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: AppSettings;
  onUpdateSettings: (newSettings: Partial<AppSettings>) => void;
  batteryState: BatteryState;
  isWakeLockActive: boolean;
  onClearCurrentTranscript: () => void;
  onClearAllHistory: () => void;
  entryCount: number;
  onOpenAndroidDownload?: () => void;
  onOpenHomescreenShortcuts?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  batteryState,
  isWakeLockActive,
  onClearCurrentTranscript,
  onClearAllHistory,
  entryCount,
  onOpenAndroidDownload,
  onOpenHomescreenShortcuts,
}) => {
  const [confirmClearActive, setConfirmClearActive] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [apiKey, setApiKey] = useState(() => localStorage.getItem('user_gemini_api_key') || '');
  const [showApiKey, setShowApiKey] = useState(false);
  const [aiTestStatus, setAiTestStatus] = useState<string | null>(null);
  const [isTestingAi, setIsTestingAi] = useState(false);
  const [googleClientId, setGoogleClientId] = useState(
    () => localStorage.getItem('user_google_oauth_client_id') || ''
  );
  const [firebaseJson, setFirebaseJson] = useState(
    () => localStorage.getItem('user_firebase_config') || ''
  );
  const [cloudConfigMsg, setCloudConfigMsg] = useState<string | null>(null);

  const handleSaveApiKey = (val: string) => {
    setApiKey(val);
    localStorage.setItem('user_gemini_api_key', val.trim());
  };

  const handleTestAiKey = async () => {
    setIsTestingAi(true);
    setAiTestStatus(null);
    const res = await testGeminiConnection();
    setIsTestingAi(false);
    setAiTestStatus(
      res.ok ? `✓ Connected (${res.model})` : `Error: ${res.error}`
    );
  };

  const handleSaveCloudConfig = () => {
    localStorage.setItem('user_google_oauth_client_id', googleClientId.trim());
    const trimmedFb = firebaseJson.trim();
    if (!trimmedFb) {
      localStorage.removeItem('user_firebase_config');
      setCloudConfigMsg('Saved. Reloading to apply...');
      setTimeout(() => window.location.reload(), 400);
      return;
    }
    try {
      const parsed = JSON.parse(trimmedFb);
      if (!parsed.apiKey || !parsed.projectId) {
        setCloudConfigMsg('Firebase JSON must include at least "apiKey" and "projectId".');
        return;
      }
      localStorage.setItem('user_firebase_config', JSON.stringify(parsed));
      setCloudConfigMsg('Saved custom Firebase config. Reloading...');
      setTimeout(() => window.location.reload(), 400);
    } catch {
      setCloudConfigMsg('Invalid JSON format for Firebase config.');
    }
  };

  const handleForceRefreshCache = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch {}
    window.location.reload();
  };

  if (!isOpen) return null;

  const handleConfirmClearActive = () => {
    onClearCurrentTranscript();
    setConfirmClearActive(false);
  };

  const handleConfirmClearAll = () => {
    onClearAllHistory();
    setConfirmClearAll(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fadeIn">
      <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="px-6 py-4 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2 bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 rounded-lg">
              <Settings className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white uppercase tracking-tight">
                MindHive Settings & Android Engine
              </h2>
              <p className="text-xs text-slate-400">Manage MindHive downloads, lock-screen keep-alive, and history</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white bg-slate-800 rounded-lg border border-slate-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-sm">
          {/* Section 0: Personal Gemini API Key (BYOK) */}
          <div className="p-4 bg-slate-950/70 rounded-xl border border-cyan-900/40 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <Key className="w-5 h-5 text-cyan-400" />
                <div>
                  <h3 className="font-bold text-slate-100 uppercase text-xs tracking-wider">
                    Personal Gemini API Key
                  </h3>
                  <p className="text-xs text-slate-400">
                    Stored locally on your device to power live AI vision and transcription
                  </p>
                </div>
              </div>

              <div className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border ${
                apiKey.trim().length > 0
                  ? 'bg-emerald-950 text-emerald-300 border-emerald-700/60'
                  : 'bg-amber-950 text-amber-300 border-amber-700/60'
              }`}>
                {apiKey.trim().length > 0 ? 'KEY SAVED' : 'REQUIRED'}
              </div>
            </div>

            <div className="relative flex items-center">
              <input
                type={showApiKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => handleSaveApiKey(e.target.value)}
                placeholder="Paste your AIzaSy... Gemini API key"
                className="w-full pr-10 pl-3 py-2 bg-slate-900 border border-slate-700 focus:border-cyan-500 focus:outline-none rounded-lg text-xs text-white font-mono"
              />
              <button
                type="button"
                onClick={() => setShowApiKey((prev) => !prev)}
                className="absolute right-2.5 text-slate-400 hover:text-slate-200"
                title={showApiKey ? 'Hide API Key' : 'Show API Key'}
              >
                {showApiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 pt-1 gap-2 flex-wrap">
              <span>
                Model: <span className="font-mono text-cyan-300">{DEFAULT_GEMINI_MODEL}</span> (Build v7)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleTestAiKey}
                  disabled={isTestingAi}
                  className="px-2.5 py-1 bg-cyan-950 hover:bg-cyan-900 text-cyan-200 border border-cyan-700/70 rounded-md font-mono text-[10px] font-bold uppercase disabled:opacity-50"
                >
                  {isTestingAi ? 'Testing...' : 'Test AI Key'}
                </button>
                <button
                  type="button"
                  onClick={handleForceRefreshCache}
                  className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 rounded-md font-mono text-[10px] flex items-center gap-1"
                  title="Clear offline cache and reload latest version"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Refresh App</span>
                </button>
              </div>
            </div>
            {aiTestStatus && (
              <div
                className={`text-[11px] font-mono p-2 rounded-lg border ${
                  aiTestStatus.startsWith('✓')
                    ? 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300'
                    : 'bg-red-950/60 border-red-700/60 text-red-300'
                }`}
              >
                {aiTestStatus}
              </div>
            )}
          </div>

          {/* Section 0B: Google Cloud / Firebase Backup Storage Config */}
          <div className="p-4 bg-slate-950/70 rounded-xl border border-indigo-900/40 space-y-2.5">
            <div className="flex items-center space-x-2.5">
              <Cloud className="w-5 h-5 text-indigo-400" />
              <div>
                <h3 className="font-bold text-slate-100 uppercase text-xs tracking-wider">
                  Google Cloud &amp; Firebase Backup Config
                </h3>
                <p className="text-xs text-slate-400">
                  Active Firebase project: <code className="text-indigo-300">{activeFirebaseProjectId}</code>. Ensure{' '}
                  <code className="text-indigo-300">{typeof window !== 'undefined' ? window.location.hostname : 'fritbjornlabs.com'}</code>{' '}
                  is added to Firebase Auth Authorized Domains, or paste your own Firebase config below.
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                value={googleClientId}
                onChange={(e) => setGoogleClientId(e.target.value)}
                placeholder="Optional: Google Drive/Docs Web OAuth Client ID (...apps.googleusercontent.com)"
                className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 focus:border-indigo-500 focus:outline-none rounded-lg text-[11px] text-white font-mono"
              />
              <textarea
                rows={3}
                value={firebaseJson}
                onChange={(e) => setFirebaseJson(e.target.value)}
                placeholder='Optional: Custom Firebase Web Config JSON ({"apiKey":"...","authDomain":"...","projectId":"..."})'
                className="w-full px-3 py-1.5 bg-slate-900 border border-slate-700 focus:border-indigo-500 focus:outline-none rounded-lg text-[11px] text-white font-mono"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400 font-mono truncate">
                  {cloudConfigMsg || 'Stored locally in this browser only'}
                </span>
                <button
                  type="button"
                  onClick={handleSaveCloudConfig}
                  className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded-md text-[11px] font-bold font-mono uppercase shrink-0"
                >
                  Save &amp; Reload
                </button>
              </div>
            </div>
          </div>

          {/* Section 1: MindHive Folder Storage Engine */}
          <div className="p-4 bg-slate-950/70 rounded-xl border border-indigo-900/40 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <FolderDown className="w-5 h-5 text-indigo-400" />
                <div>
                  <h3 className="font-bold text-slate-100 uppercase text-xs tracking-wider">
                    MindHive Downloads Storage
                  </h3>
                  <p className="text-xs text-slate-400">
                    Stores all audio (.webm) and verbatim log recordings (.txt/.json) in <code className="text-indigo-300">Download/MindHive/</code>
                  </p>
                </div>
              </div>

              <div className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-emerald-950 text-emerald-300 border border-emerald-700/60">
                ACTIVE
              </div>
            </div>

            <div className="pt-2 border-t border-slate-900 flex items-center justify-between">
              <span className="text-xs text-slate-300">Auto-Export on Recording Finish</span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoSaveToMindHiveDownloads !== false}
                  onChange={(e) => onUpdateSettings({ autoSaveToMindHiveDownloads: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
              </label>
            </div>
          </div>

          {/* Section 2: Screen Wake Lock & Lock-Screen Audio Keep-Alive */}
          <div className="p-4 bg-slate-950/70 rounded-xl border border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                {isWakeLockActive ? (
                  <Lock className="w-5 h-5 text-emerald-400" />
                ) : (
                  <Unlock className="w-5 h-5 text-slate-400" />
                )}
                <div>
                  <h3 className="font-bold text-slate-100 uppercase text-xs tracking-wider">
                    Lock-Screen Background Keep-Alive
                  </h3>
                  <p className="text-xs text-slate-400">
                    Keeps recording audio and running clock when screen locks or turns off
                  </p>
                </div>
              </div>

              {/* Status Badge */}
              <div className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border ${
                isWakeLockActive
                  ? 'bg-emerald-950 text-emerald-300 border-emerald-700/60'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}>
                {isWakeLockActive ? 'Lock-Screen Protected' : 'Standby'}
              </div>
            </div>

            <div className="pt-2 border-t border-slate-900 flex items-center justify-between">
              <span className="text-xs text-slate-300">Keep Screen Awake & Run In Background</span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.keepScreenAwake}
                  onChange={(e) => onUpdateSettings({ keepScreenAwake: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600"></div>
              </label>
            </div>
          </div>

          {/* Section: Car Bluetooth & Audio Protection (Video-Only Mode) */}
          <div className="p-4 bg-slate-950/70 rounded-xl border border-emerald-900/40 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <Radio className="w-5 h-5 text-emerald-400" />
                <div>
                  <h3 className="font-bold text-slate-100 uppercase text-xs tracking-wider flex items-center gap-2">
                    Car Radio & Bluetooth Protection
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800">
                      VIDEO ONLY
                    </span>
                  </h3>
                  <p className="text-xs text-slate-400">
                    Disables mic capture & audio keep-alive to protect car radio/music
                  </p>
                </div>
              </div>

              <div className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border ${
                settings.carBluetoothSafeMode
                  ? 'bg-emerald-950 text-emerald-300 border-emerald-700/60'
                  : 'bg-slate-800 text-slate-400 border-slate-700'
              }`}>
                {settings.carBluetoothSafeMode ? 'Car Safe: ON' : 'Audio Active'}
              </div>
            </div>

            <p className="text-xs text-slate-400 bg-slate-900/80 p-2.5 rounded-lg border border-slate-800 leading-relaxed">
              When listening to music on your car radio via Bluetooth, mobile browser audio tracks and mic streams can downgrade your car stereo from high-quality stereo music (A2DP) to phone-call audio (SCO) or pause music. Enabling this mode runs recording in <strong className="text-emerald-300">Video-Only mode</strong> and stops background audio keep-alive so your car audio plays without interruption.
            </p>

            <div className="pt-2 border-t border-slate-900 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                Disable Audio Interference (Video-Only Mode)
              </span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!settings.carBluetoothSafeMode}
                  onChange={(e) => onUpdateSettings({ carBluetoothSafeMode: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>
          </div>

          {/* Section 3: Android App Installation & Package */}
          {onOpenAndroidDownload && (
            <div className="p-4 bg-slate-950/70 rounded-xl border border-slate-800 flex items-center justify-between">
              <div className="flex items-center space-x-2.5">
                <Smartphone className="w-5 h-5 text-indigo-400" />
                <div>
                  <h3 className="font-bold text-slate-100 uppercase text-xs tracking-wider">
                    Android Installation & Package
                  </h3>
                  <p className="text-xs text-slate-400">Install native WebAPK or download packaging bundle</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {onOpenHomescreenShortcuts && (
                  <button
                    onClick={() => {
                      onClose();
                      onOpenHomescreenShortcuts();
                    }}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg text-xs font-bold font-mono uppercase tracking-wider transition-colors"
                  >
                    Shortcuts
                  </button>
                )}
                <button
                  onClick={() => {
                    onClose();
                    onOpenAndroidDownload();
                  }}
                  className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold font-mono uppercase tracking-wider transition-colors"
                >
                  Open Installer
                </button>
              </div>
            </div>
          )}

          {/* Section 4: Clear Historical Text Options */}
          <div className="p-4 bg-slate-950/70 rounded-xl border border-red-900/30 space-y-4">
            <div className="flex items-center space-x-2.5 text-red-400">
              <Trash2 className="w-5 h-5" />
              <h3 className="font-bold text-slate-100 uppercase text-xs tracking-wider">
                Transcript History Management
              </h3>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              All live speech-to-text input is appended continuously to ensure a complete, unabridged record.
            </p>

            <div className="space-y-3 pt-2">
              {/* Option A: Clear Active Session Text */}
              <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-200">Clear Current Active Session Text</div>
                  <div className="text-[11px] text-slate-500 font-mono">Currently holding {entryCount} transcript entries</div>
                </div>

                {confirmClearActive ? (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleConfirmClearActive}
                      className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white text-xs font-bold uppercase rounded border border-red-400"
                    >
                      Confirm Clear
                    </button>
                    <button
                      onClick={() => setConfirmClearActive(false)}
                      className="px-2 py-1 bg-slate-800 text-slate-300 text-xs rounded border border-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmClearActive(true)}
                    disabled={entryCount === 0}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-red-950/60 hover:text-red-300 text-slate-300 rounded text-xs font-bold uppercase tracking-wider border border-slate-700 transition-colors disabled:opacity-40"
                  >
                    Clear Active Text
                  </button>
                )}
              </div>

              {/* Option B: Clear All Vault History */}
              <div className="p-3 bg-slate-900 rounded-lg border border-slate-800 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold text-slate-200">Clear All Stored Audio & Transcript History</div>
                  <div className="text-[11px] text-slate-500">Wipes all saved transcript history and cache</div>
                </div>

                {confirmClearAll ? (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleConfirmClearAll}
                      className="px-3 py-1 bg-red-600 hover:bg-red-500 text-white text-xs font-bold uppercase rounded border border-red-400"
                    >
                      Confirm Clear All
                    </button>
                    <button
                      onClick={() => setConfirmClearAll(false)}
                      className="px-2 py-1 bg-slate-800 text-slate-300 text-xs rounded border border-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setConfirmClearAll(true)}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-red-950/60 hover:text-red-300 text-slate-300 rounded text-xs font-bold uppercase tracking-wider border border-slate-700 transition-colors"
                  >
                    Clear All History
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Section 5: Power & Theme Settings */}
          <div className="p-4 bg-slate-950/70 rounded-xl border border-slate-800 space-y-3">
            <h3 className="font-bold text-slate-100 uppercase text-xs tracking-wider">
              Power & Display Preferences
            </h3>

            <div className="flex items-center justify-between py-1">
              <span className="text-xs text-slate-300">Auto Low-Battery Conservation (&le; 20%)</span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.autoConservationOnLowBattery}
                  onChange={(e) => onUpdateSettings({ autoConservationOnLowBattery: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>

            <div className="pt-2 border-t border-slate-900 flex items-center justify-between">
              <span className="text-xs text-slate-300">Application Color Theme</span>
              <div className="flex gap-1.5">
                <button
                  onClick={() => onUpdateSettings({ theme: 'dark' })}
                  className={`px-2.5 py-1 text-xs rounded border ${
                    settings.theme === 'dark' ? 'bg-indigo-600 text-white border-indigo-400 font-bold' : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  Dark Slate
                </button>
                <button
                  onClick={() => onUpdateSettings({ theme: 'amoled' })}
                  className={`px-2.5 py-1 text-xs rounded border ${
                    settings.theme === 'amoled' ? 'bg-amber-600 text-white border-amber-400 font-bold' : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  OLED Black
                </button>
                <button
                  onClick={() => onUpdateSettings({ theme: 'light' })}
                  className={`px-2.5 py-1 text-xs rounded border ${
                    settings.theme === 'light' ? 'bg-slate-200 text-slate-900 border-slate-300 font-bold' : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}
                >
                  Light
                </button>
              </div>
            </div>
          </div>

          {/* Section 6: Third-Party Non-Affiliation & Disclaimer */}
          <div className="p-4 bg-slate-950/70 rounded-xl border border-slate-800 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-slate-100 uppercase text-xs tracking-wider">
                Third-Party Non-Affiliation &amp; Legal Agreement
              </h3>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  revokeLegalAgreement();
                }}
                className="px-2.5 py-1 rounded-md bg-slate-900 hover:bg-amber-950/60 hover:text-amber-200 text-slate-300 border border-slate-700 text-[10px] font-mono uppercase tracking-wider transition-colors"
              >
                Review / Revoke Agreement
              </button>
            </div>
            {(() => {
              const rec = getStoredLegalAgreement();
              return rec ? (
                <div className="text-[10px] font-mono text-emerald-400/90">
                  Pre-use agreement accepted ({rec.version}) on {new Date(rec.acceptedAt).toLocaleString()}
                </div>
              ) : null;
            })()}
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Fritbjörn Labs and MindHive Systems are independent projects and are <strong className="text-slate-200">not</strong> affiliated with, endorsed by, sponsored by, or officially associated with <strong className="text-slate-200">Google</strong> (including <strong className="text-slate-200">Gemini</strong> and <strong className="text-slate-200">Gemma</strong>), <strong className="text-slate-200">Ollama</strong>, any <strong className="text-slate-200">CLI</strong> tools or vendors, or any other third-party entity, software project, model, or service.
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              All third-party trademarks, trade names, and logos belong to their respective owners. References to third-party tools, models, or services describe compatibility or user-configured integrations only and do not imply any partnership, sponsorship, or warranty by those third parties.
            </p>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              If you download, clone, build, or run this repository, you do so at your own risk and are responsible for complying with all applicable third-party licenses, terms, and local laws. This software is provided <strong className="text-slate-200">&ldquo;AS IS&rdquo;</strong>, without warranties or conditions of any kind, either express or implied.
            </p>
            <p className="text-[11px] text-slate-500 leading-relaxed pt-1 border-t border-slate-900">
              Apache-2.0 License, Master Legal &amp; Risk Disclosures:{' '}
              <a
                href="https://fritbjornlabs.com/license.html"
                target="_blank"
                rel="noopener noreferrer"
                className="text-cyan-400 hover:underline"
              >
                fritbjornlabs.com/license.html
              </a>
              {' '}&bull; Privacy Policy &amp; Google Limited Use:{' '}
              <a
                href="https://fritbjornlabs.com/privacy.html"
                target="_blank"
                rel="noopener noreferrer"
                className="text-cyan-400 hover:underline"
              >
                fritbjornlabs.com/privacy.html
              </a>
              {' '}&bull; Contact:{' '}
              <a href="mailto:fritbjorn@fritbjornlabs.com" className="text-cyan-400 hover:underline">
                fritbjorn@fritbjornlabs.com
              </a>
              {' '}| Website Support Chat |{' '}
              <a
                href="https://t.me/fritbjorn_labs"
                target="_blank"
                rel="noopener noreferrer"
                className="text-cyan-400 hover:underline"
              >
                Telegram (@fritbjorn_labs)
              </a>
            </p>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3 bg-slate-950 border-t border-slate-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs uppercase tracking-wider rounded-lg transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};