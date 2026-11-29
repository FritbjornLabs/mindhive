import React from 'react';
import {
  Radio,
  Cloud,
  CloudUpload,
  LogOut,
  Settings,
  Mic,
  MicOff,
  Battery,
  BatteryCharging,
  MapPin,
} from 'lucide-react';
import { AppSettings, BatteryState } from '../types';
import { User } from '../utils/firebaseCloud';

interface CompactHeaderProps {
  settings: AppSettings;
  onUpdateSettings: (partial: Partial<AppSettings>) => void;
  batteryState: BatteryState;
  isRecording: boolean;
  isEmergency: boolean;
  recordingSeconds: number;
  isMicLive: boolean;
  hasGpsLock: boolean;
  cloudUser: User | null;
  isSyncingCloud: boolean;
  onConnectCloud: () => void;
  onDisconnectCloud: () => void;
  onOpenSettings: () => void;
}

function formatTimer(secs: number): string {
  const m = Math.floor(secs / 60).toString().padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export const CompactHeader: React.FC<CompactHeaderProps> = ({
  settings,
  onUpdateSettings,
  batteryState,
  isRecording,
  isEmergency,
  recordingSeconds,
  isMicLive,
  hasGpsLock,
  cloudUser,
  isSyncingCloud,
  onConnectCloud,
  onDisconnectCloud,
  onOpenSettings,
}) => {
  return (
    <header className="w-full bg-slate-950/95 backdrop-blur-md border-b border-slate-800/90 sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-3 sm:px-4 h-14 flex items-center justify-between gap-2">
        {/* Brand + Live Status */}
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 font-mono font-black text-xs text-white shadow ${
              isEmergency
                ? 'bg-red-600 animate-pulse shadow-red-600/40'
                : isRecording
                ? 'bg-rose-600 shadow-rose-600/30'
                : 'bg-indigo-600 shadow-indigo-600/30'
            }`}
          >
            MH
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold tracking-tight text-white uppercase">MindHive</span>
              {isRecording ? (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold uppercase ${
                    isEmergency
                      ? 'bg-red-600 text-white animate-pulse'
                      : 'bg-rose-950 text-rose-300 border border-rose-600/60'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                  {isEmergency ? 'SOS' : 'REC'} {formatTimer(recordingSeconds)}
                </span>
              ) : (
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold ${
                    isMicLive
                      ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-700/60'
                      : 'bg-slate-900 text-slate-400 border border-slate-800'
                  }`}
                  title={isMicLive ? 'All microphones listening' : 'Microphone muted'}
                >
                  {isMicLive ? <Mic className="w-2.5 h-2.5" /> : <MicOff className="w-2.5 h-2.5" />}
                  <span className="hidden xs:inline">{isMicLive ? 'MIC LIVE' : 'MUTED'}</span>
                </span>
              )}
            </div>
            <div className="hidden sm:flex items-center gap-2.5 text-[10px] font-mono text-slate-400">
              <span className={`inline-flex items-center gap-0.5 ${hasGpsLock ? 'text-emerald-400' : 'text-slate-500'}`}>
                <MapPin className="w-2.5 h-2.5" />
                {hasGpsLock ? 'GPS' : 'GPS…'}
              </span>
              <span className="inline-flex items-center gap-0.5">
                {batteryState.isCharging ? (
                  <BatteryCharging className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Battery className={`w-3 h-3 ${batteryState.level <= 20 ? 'text-amber-400' : 'text-slate-400'}`} />
                )}
                {batteryState.level}%
              </span>
            </div>
          </div>
        </div>

        {/* Right Controls: Car Safe, Cloud, Settings */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => onUpdateSettings({ carBluetoothSafeMode: !settings.carBluetoothSafeMode })}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1.5 border transition-colors ${
              settings.carBluetoothSafeMode
                ? 'bg-emerald-950 text-emerald-300 border-emerald-500/70'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700/80'
            }`}
            title="Car Bluetooth Safe Mode: video-only to prevent interrupting car stereo music"
          >
            <Radio className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{settings.carBluetoothSafeMode ? 'Car Safe' : 'Car Audio'}</span>
          </button>

          {cloudUser ? (
            <div className="flex items-center bg-emerald-950/70 border border-emerald-700/60 rounded-lg overflow-hidden">
              <span
                className="px-2 py-1.5 text-[11px] font-mono text-emerald-200 flex items-center gap-1 max-w-[110px] truncate"
                title={cloudUser.email || 'Cloud Connected'}
              >
                <Cloud className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="hidden md:inline truncate">
                  {isSyncingCloud ? 'Syncing…' : cloudUser.displayName?.split(' ')[0] || 'Cloud'}
                </span>
              </span>
              <button
                onClick={onDisconnectCloud}
                className="px-1.5 py-1.5 text-slate-400 hover:text-red-300 border-l border-emerald-800/60"
                title="Sign out of Cloud"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              onClick={onConnectCloud}
              className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-[11px] font-mono font-bold flex items-center gap-1.5 transition-colors"
              title="Sign in with Google for Cloud backup"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cloud</span>
            </button>
          )}

          <button
            onClick={onOpenSettings}
            className="p-2 bg-slate-900 hover:bg-slate-800 border border-slate-700/80 rounded-lg text-slate-300 hover:text-white transition-colors"
            title="Settings, API Key, Power & Install"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
