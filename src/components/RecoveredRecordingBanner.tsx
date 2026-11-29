import React, { useState, useEffect } from 'react';
import { ShieldAlert, Download, Eye, Trash2, Check, Video, X } from 'lucide-react';
import {
  getUnfinalizedSessions,
  recoverSessionAsBlob,
  purgeSessionFromLedger,
  StreamSessionMeta,
} from '../utils/persistentStreamStorage';
import { downloadFile, getMindHiveTimestamp } from '../utils/mindhiveStorage';
import { saveOfflineMemory } from '../utils/offlineDb';
import { AudioSource } from '../types';

interface RecoveredRecordingBannerProps {
  onMemoryAdded?: (memory: AudioSource) => void;
}

export const RecoveredRecordingBanner: React.FC<RecoveredRecordingBannerProps> = ({ onMemoryAdded }) => {
  const [unfinalizedSessions, setUnfinalizedSessions] = useState<StreamSessionMeta[]>([]);
  const [activeSession, setActiveSession] = useState<StreamSessionMeta | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);

  // Check for any unfinalized or interrupted sessions on mount and on visibility return
  const refreshSessions = async () => {
    try {
      const sessions = await getUnfinalizedSessions();
      setUnfinalizedSessions(sessions);
      if (sessions.length > 0 && !activeSession) {
        setActiveSession(sessions[0]);
      } else if (sessions.length === 0) {
        setActiveSession(null);
      }
    } catch (err) {
      console.warn('Error checking recovered recordings:', err);
    }
  };

  useEffect(() => {
    refreshSessions();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshSessions();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  if (!activeSession) return null;

  const sizeMb = ((activeSession.totalBytes || 0) / (1024 * 1024)).toFixed(2);
  const durSecs = activeSession.durationSeconds || Math.round(activeSession.chunkCount * 1);
  const durMins = Math.floor(durSecs / 60);
  const durRemSecs = durSecs % 60;
  const durStr = `${durMins.toString().padStart(2, '0')}:${durRemSecs.toString().padStart(2, '0')}`;
  const startTimeStr = new Date(activeSession.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // Handle Save / Download to Phone
  const handleSaveToDevice = async () => {
    setIsProcessing(true);
    setStatusMsg('Assembling recovered video from device storage...');
    try {
      const result = await recoverSessionAsBlob(activeSession.sessionId);
      if (result) {
        const ext = result.blob.type.includes('mp4') ? 'mp4' : 'webm';
        const fileName = `MindHive_Recovered_Video_${getMindHiveTimestamp()}.${ext}`;
        downloadFile(result.blob, fileName, result.blob.type);
        setStatusMsg('✅ Recovered video saved directly to device Downloads!');
        setTimeout(() => setStatusMsg(null), 4000);
      } else {
        setStatusMsg('Could not recover video chunks.');
      }
    } catch (e: any) {
      setStatusMsg(`Error saving video: ${e?.message || 'Unknown'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle Preview
  const handleTogglePreview = async () => {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      return;
    }

    setIsProcessing(true);
    try {
      const result = await recoverSessionAsBlob(activeSession.sessionId);
      if (result) {
        const url = URL.createObjectURL(result.blob);
        setPreviewUrl(url);
      }
    } catch (e) {
      console.warn('Preview error:', e);
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle Save to MindHive Vault
  const handleSaveToVault = async () => {
    setIsProcessing(true);
    try {
      const result = await recoverSessionAsBlob(activeSession.sessionId);
      if (result) {
        const ext = result.blob.type.includes('mp4') ? 'mp4' : 'webm';
        const blobUrl = URL.createObjectURL(result.blob);
        const newMemory: AudioSource = {
          id: `recovered-${activeSession.sessionId}`,
          name: `Recovered Road Video (${startTimeStr})`,
          duration: durStr,
          dateAdded: new Date().toISOString().slice(0, 10),
          type: 'glass_pov',
          mediaType: 'video',
          mimeType: result.blob.type,
          transcript: [],
          rawText: `[Crash-Proof Recovered Video Session • Duration: ${durStr} • Size: ${sizeMb} MB]`,
          visualSummary: `Recovered video from interrupted session on ${new Date(activeSession.startedAt).toLocaleDateString()}. Screen was locked or app backgrounded, but video was preserved.`,
          mediaUrl: blobUrl,
          analysisStatus: 'pending_offline',
          isOfflineSaved: true,
          tags: ['recovered-video', 'crash-proof', 'device-saved'],
        };

        await saveOfflineMemory(newMemory, result.blob);
        if (onMemoryAdded) {
          onMemoryAdded(newMemory);
        }
        setStatusMsg('✅ Saved to MindHive Offline Vault!');
        setTimeout(() => setStatusMsg(null), 3000);
      }
    } catch (e: any) {
      setStatusMsg(`Vault save error: ${e?.message || 'Unknown'}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle Discard
  const handleDiscard = async () => {
    if (confirm('Discard this recovered video? It will be removed from device recovery storage.')) {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }
      await purgeSessionFromLedger(activeSession.sessionId);
      refreshSessions();
    }
  };

  return (
    <div className="mb-4 bg-gradient-to-r from-amber-950/90 via-slate-900 to-amber-950/90 border-2 border-amber-500/80 rounded-2xl p-3.5 shadow-2xl animate-fadeIn text-slate-100">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/50 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5 text-amber-400 animate-pulse" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-amber-300 uppercase tracking-wider font-mono">
                🛡️ Crash-Proof Recovery
              </span>
              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-bold border border-amber-500/40">
                {durStr} • {sizeMb} MB
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Video preserved from interrupted recording at <strong>{startTimeStr}</strong> (screen was locked or app minimized).
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={handleSaveToDevice}
            disabled={isProcessing}
            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-emerald-900/40 transition-all active:scale-95 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Save to Phone</span>
          </button>

          <button
            type="button"
            onClick={handleTogglePreview}
            disabled={isProcessing}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 border border-slate-700 transition-all active:scale-95"
          >
            <Eye className="w-3.5 h-3.5 text-cyan-400" />
            <span>{previewUrl ? 'Hide' : 'Preview'}</span>
          </button>

          <button
            type="button"
            onClick={handleSaveToVault}
            disabled={isProcessing}
            className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-md shadow-indigo-900/40 transition-all active:scale-95"
          >
            <Check className="w-3.5 h-3.5" />
            <span>Add to Vault</span>
          </button>

          <button
            type="button"
            onClick={handleDiscard}
            disabled={isProcessing}
            className="p-1.5 rounded-xl bg-slate-900/80 hover:bg-red-950 text-slate-400 hover:text-red-300 border border-slate-800 transition-all"
            title="Discard recovered video"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="mt-2.5 p-2 rounded-lg bg-slate-950/80 border border-slate-800 text-xs text-amber-200 font-mono flex items-center gap-2">
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Video Preview Player */}
      {previewUrl && (
        <div className="mt-3 p-2 bg-black rounded-xl border border-slate-800 relative">
          <div className="flex items-center justify-between mb-1.5 px-1">
            <span className="text-[11px] font-mono text-cyan-300 flex items-center gap-1">
              <Video className="w-3.5 h-3.5" /> Previewing Recovered Footage
            </span>
            <button
              onClick={() => {
                URL.revokeObjectURL(previewUrl);
                setPreviewUrl(null);
              }}
              className="text-slate-400 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <video
            src={previewUrl}
            controls
            playsInline
            autoPlay
            className="w-full max-h-60 rounded-lg object-contain bg-black"
          />
        </div>
      )}
    </div>
  );
};
