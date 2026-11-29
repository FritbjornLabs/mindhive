import React, { useState, useRef } from 'react';
import {
  Search,
  Upload,
  Download,
  Trash2,
  Cloud,
  HardDrive,
  FileText,
  FolderOpen,
  Sparkles,
  Video,
  Mic,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import { AudioSource, NotebookLMStudioData } from '../types';
import {
  CloudForensicSession,
  CloudForensicObservation,
  User,
} from '../utils/firebaseCloud';
import { exportToGoogleDocs, saveToGoogleDrive } from '../utils/googleWorkspace';
import { downloadFile, formatMindHiveFactualMarkdown } from '../utils/mindhiveStorage';
import { getOfflineMediaBlob } from '../utils/offlineDb';

interface UnifiedVaultProps {
  localMemories: AudioSource[];
  cloudUser: User | null;
  cloudSessions: CloudForensicSession[];
  selectedCloudSessionId: string | null;
  cloudObservations: CloudForensicObservation[];
  onSelectCloudSession: (id: string | null) => void;
  onDeleteLocalMemory: (id: string) => void;
  onDeleteCloudSession: (id: string) => void;
  onAnalyzeLocalMemory: (memory: AudioSource) => Promise<void>;
  onImportFile: (file: File) => Promise<void>;
  isImporting: boolean;
  onConnectCloud: () => void;
}

type VaultFilter = 'all' | 'local' | 'cloud' | 'emergency';

export const UnifiedVault: React.FC<UnifiedVaultProps> = ({
  localMemories,
  cloudUser,
  cloudSessions,
  selectedCloudSessionId,
  cloudObservations,
  onSelectCloudSession,
  onDeleteLocalMemory,
  onDeleteCloudSession,
  onAnalyzeLocalMemory,
  onImportFile,
  isImporting,
  onConnectCloud,
}) => {
  const [filter, setFilter] = useState<VaultFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [exportBanner, setExportBanner] = useState<{ text: string; url?: string } | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const q = searchQuery.trim().toLowerCase();

  const filteredLocal = localMemories.filter((m) => {
    if (filter === 'cloud') return false;
    if (filter === 'emergency' && !(m.tags || []).some((t) => t.toLowerCase().includes('emergency') || t.toLowerCase().includes('sos'))) {
      return false;
    }
    if (!q) return true;
    const hay = [
      m.name,
      m.rawText,
      m.visualSummary,
      m.ocrText,
      (m.tags || []).join(' '),
      m.locationTag,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  const filteredCloud = cloudSessions.filter((s) => {
    if (filter === 'local') return false;
    if (filter === 'emergency' && !s.incidentType?.includes('emergency') && !s.title.toLowerCase().includes('emergency')) {
      return false;
    }
    if (!q) return true;
    const hay = [
      s.title,
      s.surroundingsSummary,
      s.detectedTagsSummary,
      s.ocrSignsSummary,
      s.transcriptSummary,
      s.locationText,
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });

  const handleDownloadLocal = async (mem: AudioSource) => {
    const safeName = (mem.name || 'MindHive_Evidence').replace(/[^a-zA-Z0-9_-]/g, '_');
    const blob = await getOfflineMediaBlob(mem.id);
    if (blob) {
      const ext = blob.type.includes('mp4') ? 'mp4' : blob.type.includes('wav') ? 'wav' : 'webm';
      downloadFile(blob, `${safeName}.${ext}`, blob.type || 'video/webm');
    }
    const md = formatMindHiveFactualMarkdown({
      title: mem.name,
      summary: mem.visualSummary || mem.rawText || '',
      ocrText: mem.ocrText,
      vehiclesObserved: mem.vehiclesObserved,
      individualsObserved: mem.individualsObserved,
      signageAndSurroundings: mem.signageAndSurroundings,
      acousticEvents: mem.acousticEvents,
      entries: mem.transcript || [],
      rawTranscript: mem.rawText || '',
      telemetry: mem.telemetry,
    });
    downloadFile(md, `${safeName}_Report.md`, 'text/markdown');
  };

  const handleExportWorkspace = async (
    target: 'docs' | 'drive',
    title: string,
    summary: string,
    keyPoints: string[],
    entries: any[],
    refId: string
  ) => {
    setIsExporting(true);
    setExportBanner(null);
    try {
      const nb: NotebookLMStudioData = {
        title,
        caseOrMeetingRef: refId,
        createdAt: new Date().toISOString().slice(0, 10),
        updatedAt: new Date().toISOString().slice(0, 10),
        executiveSummary: summary || 'Recorded MindHive evidence session.',
        keyPoints,
        actionItems: [],
        entities: [],
        qaCards: [],
        sources: [],
      };
      if (target === 'docs') {
        const res = await exportToGoogleDocs(nb, entries);
        setExportBanner(
          res.success
            ? { text: 'Exported to Google Docs', url: res.documentUrl }
            : { text: `Google Docs error: ${res.error}` }
        );
      } else {
        const res = await saveToGoogleDrive(nb, entries);
        setExportBanner(
          res.success
            ? { text: 'Saved to Google Drive', url: res.fileUrl }
            : { text: `Google Drive error: ${res.error}` }
        );
      }
    } catch (err: any) {
      setExportBanner({ text: `Export error: ${err?.message || 'Failed'}` });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Bar: Search, Filters, Import */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search plates, signs, transcripts, or locations..."
              className="w-full pl-9 pr-3 py-2 bg-slate-950 border border-slate-800 focus:border-indigo-500 focus:outline-none rounded-xl text-xs text-white placeholder-slate-500"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,video/*,image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onImportFile(f);
                e.target.value = '';
              }}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isImporting}
              className="px-3 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold font-mono flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              {isImporting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
              <span>{isImporting ? 'Analyzing…' : 'Import Media'}</span>
            </button>
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                ['all', `All (${localMemories.length + cloudSessions.length})`],
                ['local', `Local (${localMemories.length})`],
                ['cloud', `Cloud (${cloudSessions.length})`],
                ['emergency', 'Emergency'],
              ] as [VaultFilter, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition-colors ${
                  filter === key
                    ? key === 'emergency'
                      ? 'bg-red-600 text-white'
                      : 'bg-indigo-600 text-white'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {!cloudUser && (
            <button
              onClick={onConnectCloud}
              className="text-[11px] font-mono text-indigo-300 hover:text-indigo-200 underline underline-offset-2"
            >
              Sign in to view Cloud backups →
            </button>
          )}
        </div>

        {exportBanner && (
          <div className="px-3 py-2 rounded-xl bg-slate-950 border border-cyan-700/60 text-xs text-cyan-200 flex items-center justify-between gap-2">
            <span>{exportBanner.text}</span>
            {exportBanner.url && (
              <a
                href={exportBanner.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-cyan-300 font-mono font-bold underline"
              >
                Open <ExternalLink className="w-3 h-3" />
              </a>
            )}
          </div>
        )}
      </div>

      {/* Local Evidence Recordings */}
      {filteredLocal.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 px-1">
            <HardDrive className="w-3.5 h-3.5 text-indigo-400" />
            On-Device Evidence ({filteredLocal.length})
          </h3>
          {filteredLocal.map((mem) => {
            const isOpen = expandedId === mem.id;
            const isEmerg = (mem.tags || []).some(
              (t) => t.toLowerCase().includes('emergency') || t.toLowerCase().includes('sos')
            );
            return (
              <div
                key={mem.id}
                className={`bg-slate-900 border rounded-2xl overflow-hidden ${
                  isEmerg ? 'border-red-700/60' : 'border-slate-800'
                }`}
              >
                <div
                  onClick={() => setExpandedId(isOpen ? null : mem.id)}
                  className="p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isEmerg
                          ? 'bg-red-950 text-red-400 border border-red-700/60'
                          : mem.mediaType === 'video'
                          ? 'bg-emerald-950 text-emerald-400 border border-emerald-800/60'
                          : 'bg-indigo-950 text-indigo-400 border border-indigo-800/60'
                      }`}
                    >
                      {isEmerg ? (
                        <AlertTriangle className="w-4 h-4" />
                      ) : mem.mediaType === 'video' ? (
                        <Video className="w-4 h-4" />
                      ) : (
                        <Mic className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{mem.name}</div>
                      <div className="text-[11px] font-mono text-slate-400 flex items-center gap-2 flex-wrap">
                        <span>{mem.dateAdded}</span>
                        <span>· {mem.duration}</span>
                        {mem.locationTag && <span className="text-emerald-400 truncate">· {mem.locationTag}</span>}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {mem.ocrText && (
                      <span className="hidden sm:inline px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-700/60 text-[10px] font-mono">
                        OCR
                      </span>
                    )}
                    {isOpen ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </div>

                {isOpen && (
                  <div className="px-3.5 pb-3.5 pt-1 border-t border-slate-800/80 space-y-3">
                    {mem.mediaUrl && mem.mediaType === 'video' && (
                      <video src={mem.mediaUrl} controls className="w-full max-h-64 rounded-xl bg-black" />
                    )}
                    {mem.mediaUrl && mem.mediaType === 'audio' && (
                      <audio src={mem.mediaUrl} controls className="w-full" />
                    )}
                    {mem.mediaUrl && mem.mediaType === 'image' && (
                      <img src={mem.mediaUrl} alt={mem.name} className="w-full max-h-64 object-contain rounded-xl bg-black" />
                    )}

                    {mem.visualSummary && (
                      <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-200 leading-relaxed">
                        <div className="text-[10px] font-mono text-emerald-400 uppercase font-bold mb-1">
                          Scene Summary
                        </div>
                        {mem.visualSummary}
                      </div>
                    )}

                    {mem.ocrText && (
                      <div className="p-2.5 bg-amber-950/30 rounded-xl border border-amber-800/50 text-xs font-mono text-amber-200">
                        {mem.ocrText}
                      </div>
                    )}

                    {(mem.rawText || (mem.transcript && mem.transcript.length > 0)) && (
                      <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 text-xs text-slate-300 max-h-40 overflow-y-auto space-y-1">
                        <div className="text-[10px] font-mono text-indigo-400 uppercase font-bold">Transcript</div>
                        {mem.transcript && mem.transcript.length > 0 ? (
                          mem.transcript.map((t, i) => (
                            <p key={t.id || i}>
                              <span className="font-mono text-slate-500">[{t.timestamp}]</span>{' '}
                              <strong className="text-indigo-300">{t.speaker}:</strong> {t.text}
                            </p>
                          ))
                        ) : (
                          <p>{mem.rawText}</p>
                        )}
                      </div>
                    )}

                    <div className="flex items-center flex-wrap gap-2 pt-1">
                      <button
                        onClick={async () => {
                          setAnalyzingId(mem.id);
                          try {
                            await onAnalyzeLocalMemory(mem);
                          } finally {
                            setAnalyzingId(null);
                          }
                        }}
                        disabled={analyzingId === mem.id}
                        className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-[11px] font-mono font-bold flex items-center gap-1 disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{analyzingId === mem.id ? 'Analyzing…' : 'AI Analyze'}</span>
                      </button>

                      <button
                        onClick={() => handleDownloadLocal(mem)}
                        className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1 border border-slate-700"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download</span>
                      </button>

                      <button
                        onClick={() =>
                          handleExportWorkspace(
                            'docs',
                            mem.name,
                            mem.visualSummary || mem.rawText || '',
                            [mem.ocrText ? `OCR/Plates: ${mem.ocrText}` : ''].filter(Boolean),
                            mem.transcript || [],
                            mem.id
                          )
                        }
                        disabled={isExporting}
                        className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1 border border-slate-700"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Google Doc</span>
                      </button>

                      <button
                        onClick={() =>
                          handleExportWorkspace(
                            'drive',
                            mem.name,
                            mem.visualSummary || mem.rawText || '',
                            [mem.ocrText ? `OCR/Plates: ${mem.ocrText}` : ''].filter(Boolean),
                            mem.transcript || [],
                            mem.id
                          )
                        }
                        disabled={isExporting}
                        className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1 border border-slate-700"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Drive</span>
                      </button>

                      <button
                        onClick={() => onDeleteLocalMemory(mem.id)}
                        className="ml-auto px-2.5 py-1.5 bg-slate-950 hover:bg-red-950 text-slate-400 hover:text-red-300 rounded-lg text-[11px] font-mono flex items-center gap-1 border border-slate-800"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {/* Firebase Cloud Forensic Sessions */}
      {filteredCloud.length > 0 && (
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 px-1">
            <Cloud className="w-3.5 h-3.5 text-emerald-400" />
            Firebase Cloud Backups ({filteredCloud.length})
          </h3>
          {filteredCloud.map((sess) => {
            const isSelected = selectedCloudSessionId === sess.id;
            return (
              <div key={sess.id} className="bg-slate-900 border border-emerald-900/50 rounded-2xl overflow-hidden">
                <div
                  onClick={() => onSelectCloudSession(isSelected ? null : sess.id)}
                  className="p-3.5 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-800/40 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{sess.title}</div>
                    <div className="text-[11px] font-mono text-slate-400 truncate">
                      {sess.locationText || 'Cloud Session'}
                      {sess.detectedTagsSummary ? ` · Plates: ${sess.detectedTagsSummary}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 text-[10px] font-mono uppercase">
                      {sess.status}
                    </span>
                    {isSelected ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </div>
                </div>

                {isSelected && (
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-slate-800/80 space-y-2.5 text-xs">
                    {sess.surroundingsSummary && (
                      <p className="text-slate-200 leading-relaxed">{sess.surroundingsSummary}</p>
                    )}
                    {sess.detectedTagsSummary && (
                      <div className="p-2 bg-amber-950/40 border border-amber-700/50 rounded-lg font-mono text-amber-200 text-[11px]">
                        Plates: {sess.detectedTagsSummary}
                      </div>
                    )}
                    {sess.ocrSignsSummary && (
                      <div className="p-2 bg-cyan-950/30 border border-cyan-800/50 rounded-lg font-mono text-cyan-200 text-[11px]">
                        Signs: {sess.ocrSignsSummary}
                      </div>
                    )}
                    {cloudObservations.length > 0 && (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        <div className="text-[10px] font-mono uppercase text-slate-400 font-bold">
                          Timestamped Scans ({cloudObservations.length})
                        </div>
                        {cloudObservations.map((o) => (
                          <div key={o.id} className="p-2 bg-slate-950 rounded-lg border border-slate-800 text-[11px]">
                            <div className="font-mono text-emerald-400">
                              [{o.timestampStr}] {o.gpsLocation}
                            </div>
                            <div className="text-slate-200">{o.surroundingsDescription}</div>
                            {o.tagNumbers && <div className="text-amber-300 font-mono">Tags: {o.tagNumbers}</div>}
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      <button
                        onClick={() =>
                          handleExportWorkspace(
                            'docs',
                            sess.title,
                            sess.surroundingsSummary,
                            [
                              sess.detectedTagsSummary ? `Plates: ${sess.detectedTagsSummary}` : '',
                              sess.ocrSignsSummary ? `Signs: ${sess.ocrSignsSummary}` : '',
                            ].filter(Boolean),
                            [],
                            sess.id
                          )
                        }
                        disabled={isExporting}
                        className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1 border border-slate-700"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>Google Doc</span>
                      </button>
                      <button
                        onClick={() =>
                          handleExportWorkspace(
                            'drive',
                            sess.title,
                            sess.surroundingsSummary,
                            [
                              sess.detectedTagsSummary ? `Plates: ${sess.detectedTagsSummary}` : '',
                              sess.ocrSignsSummary ? `Signs: ${sess.ocrSignsSummary}` : '',
                            ].filter(Boolean),
                            [],
                            sess.id
                          )
                        }
                        disabled={isExporting}
                        className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-emerald-300 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1 border border-slate-700"
                      >
                        <FolderOpen className="w-3.5 h-3.5" />
                        <span>Drive</span>
                      </button>
                      <button
                        onClick={() => onDeleteCloudSession(sess.id)}
                        className="ml-auto px-2.5 py-1.5 bg-slate-950 hover:bg-red-950 text-slate-400 hover:text-red-300 rounded-lg text-[11px] font-mono flex items-center gap-1 border border-slate-800"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </section>
      )}

      {filteredLocal.length === 0 && filteredCloud.length === 0 && (
        <div className="bg-slate-900/60 border border-dashed border-slate-800 rounded-2xl p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-300">No evidence saved yet</p>
          <p className="text-xs text-slate-500">
            Record on the Capture screen or import an audio/video file above to build your evidence vault.
          </p>
        </div>
      )}
    </div>
  );
};
