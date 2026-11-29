import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Video,
  Square,
  AlertTriangle,
  Sparkles,
  Mic,
  MicOff,
  SwitchCamera,
  Zap,
  Camera,
  Send,
  RefreshCw,
  CheckCircle2,
  Bookmark,
  Activity,
} from 'lucide-react';
import {
  AppSettings,
  AudioSource,
  TranscriptEntry,
  VehicleObserved,
  VisionObservation,
} from '../types';
import { clientVisionObserve, clientVisionChat } from '../utils/clientGemini';
import {
  getSafeCameraStream,
  stopStreamTracks,
  getSafeRecorderMimeType,
} from '../utils/cameraCompatibility';
import {
  startPersistentSession,
  appendPersistentChunk,
  finalizePersistentSession,
  purgeSessionFromLedger,
  bindRecordingLifecycleProtection,
} from '../utils/persistentStreamStorage';
import { saveOfflineMemory } from '../utils/offlineDb';
import { downloadFile, formatMindHiveFactualMarkdown } from '../utils/mindhiveStorage';
import {
  User,
  createCloudForensicSession,
  updateCloudForensicSession,
  addCloudForensicObservation,
  archiveCloudForensicSession,
} from '../utils/firebaseCloud';

export interface UnifiedCaptureHandle {
  startRecording: (asEmergency?: boolean) => void;
  stopRecording: () => void;
  setAudioOnly: (audioOnly: boolean) => void;
}

interface UnifiedCaptureProps {
  settings: AppSettings;
  cloudUser: User | null;
  entries: TranscriptEntry[];
  onAddTranscriptEntry: (entry: TranscriptEntry) => void;
  onSaveMemory: (memory: AudioSource) => void;
  onStatusChange: (status: {
    isRecording: boolean;
    isEmergency: boolean;
    recordingSeconds: number;
    isMicLive: boolean;
    hasGpsLock: boolean;
    isSyncingCloud: boolean;
  }) => void;
  controlRef?: React.MutableRefObject<UnifiedCaptureHandle | null>;
}

// Encode Float32 PCM samples into a 16kHz mono WAV blob for Gemini audio analysis
function encodeWAV16k(samples: Float32Array, inputSampleRate: number): Blob {
  const targetRate = 16000;
  const ratio = inputSampleRate / targetRate;
  const newLen = Math.max(1, Math.round(samples.length / ratio));
  const resampled = new Float32Array(newLen);
  for (let i = 0; i < newLen; i++) {
    resampled[i] = samples[Math.min(samples.length - 1, Math.round(i * ratio))];
  }
  const buffer = new ArrayBuffer(44 + resampled.length * 2);
  const view = new DataView(buffer);
  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + resampled.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, resampled.length * 2, true);
  let offset = 44;
  for (let i = 0; i < resampled.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, resampled[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([view], { type: 'audio/wav' });
}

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

function formatDuration(secs: number): string {
  const m = Math.floor(secs / 60).toString().padStart(2, '0');
  const s = (secs % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

export const UnifiedCapture: React.FC<UnifiedCaptureProps> = ({
  settings,
  cloudUser,
  entries,
  onAddTranscriptEntry,
  onSaveMemory,
  onStatusChange,
  controlRef,
}) => {
  // Capture modes: default = unified front+back split screen; optional Audio Only or Low-Power
  const [audioOnly, setAudioOnly] = useState(false);
  const [lowPower, setLowPower] = useState(false);
  const [singleCamFacing, setSingleCamFacing] = useState<'environment' | 'user'>('environment');
  const [hasDistinctDualCam, setHasDistinctDualCam] = useState(false);

  // Hardware & Mic state — all mics listening immediately on activation (unless Car Safe video-only)
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isMicEnabled, setIsMicEnabled] = useState(!settings.carBluetoothSafeMode);
  const [isMicLive, setIsMicLive] = useState(false);
  const [micLevelPct, setMicLevelPct] = useState(0);
  const [interimSpeech, setInterimSpeech] = useState('');

  // Recording & Emergency state
  const [isRecording, setIsRecording] = useState(false);
  const [isEmergency, setIsEmergency] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [lastSavedUrl, setLastSavedUrl] = useState<string | null>(null);
  const [lastSavedMime, setLastSavedMime] = useState<string>('video/webm');

  // AI state — Manual by default ($0 API cost on routine drives), optional Auto-Scan toggle
  const [autoAiScan, setAutoAiScan] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isAsking, setIsAsking] = useState(false);
  const [customQuery, setCustomQuery] = useState('');
  const [aiQueryAnswer, setAiQueryAnswer] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Live extracted evidence ledger
  const [evidenceFilter, setEvidenceFilter] = useState<'all' | 'plates' | 'signs' | 'transcript'>('all');
  const [latestObs, setLatestObs] = useState<VisionObservation | null>(null);
  const [allPlates, setAllPlates] = useState<string[]>([]);
  const [allSigns, setAllSigns] = useState<string[]>([]);
  const [allVehicles, setAllVehicles] = useState<VehicleObserved[]>([]);
  const [allObjects, setAllObjects] = useState<string[]>([]);

  // Telemetry & Cloud sync
  const [gps, setGps] = useState<{ lat: number | null; lng: number | null; speedKmh: number }>({
    lat: null,
    lng: null,
    speedKmh: 0,
  });
  const [activeCloudSessionId, setActiveCloudSessionId] = useState<string | null>(null);
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);

  // Media Refs
  const backVideoRef = useRef<HTMLVideoElement | null>(null);
  const frontVideoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const backStreamRef = useRef<MediaStream | null>(null);
  const frontStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const pcmRingRef = useRef<Float32Array[]>([]);
  const speechRecRef = useRef<any>(null);
  const animRef = useRef<number | null>(null);

  // Recorder Refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const persistentSessionIdRef = useRef<string | null>(null);
  const chunkCounterRef = useRef(0);
  const lifecycleUnbindRef = useRef<(() => void) | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const recSecondsRef = useRef(0);
  const isEmergencyRef = useRef(false);
  const shouldListenRef = useRef(true);

  // Keep mic enabled synced with Car Bluetooth Safe toggle
  useEffect(() => {
    setIsMicEnabled(!settings.carBluetoothSafeMode);
  }, [settings.carBluetoothSafeMode]);

  // Bubble live status up to CompactHeader
  useEffect(() => {
    onStatusChange({
      isRecording,
      isEmergency,
      recordingSeconds,
      isMicLive,
      hasGpsLock: gps.lat !== null,
      isSyncingCloud,
    });
  }, [isRecording, isEmergency, recordingSeconds, isMicLive, gps.lat, isSyncingCloud, onStatusChange]);

  // GPS tracking
  useEffect(() => {
    if (!('geolocation' in navigator)) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setGps({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          speedKmh: pos.coords.speed ? Math.round(pos.coords.speed * 3.6) : 0,
        });
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 10000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, []);

  // Initialize Unified Front + Back Cameras (skipped only when Audio-Only is toggled)
  const initCameras = useCallback(async () => {
    stopStreamTracks(backStreamRef.current);
    stopStreamTracks(frontStreamRef.current);
    backStreamRef.current = null;
    frontStreamRef.current = null;
    setHasDistinctDualCam(false);

    if (audioOnly) {
      setCameraError(null);
      return;
    }

    setCameraError(null);
    const resTier = lowPower ? '360p' : '720p';

    // 1. Primary camera (Rear by default, or flipped preference on single-ISP devices)
    const primaryFacing = singleCamFacing;
    const secondaryFacing = singleCamFacing === 'environment' ? 'user' : 'environment';

    try {
      const primaryStream = await getSafeCameraStream({
        facing: primaryFacing,
        resolution: resTier,
        isLegacyMode: lowPower,
      });
      if (primaryFacing === 'environment') {
        backStreamRef.current = primaryStream;
        if (backVideoRef.current) {
          backVideoRef.current.srcObject = primaryStream;
          await backVideoRef.current.play().catch(() => {});
        }
      } else {
        frontStreamRef.current = primaryStream;
        if (frontVideoRef.current) {
          frontVideoRef.current.srcObject = primaryStream;
          await frontVideoRef.current.play().catch(() => {});
        }
      }
    } catch (err: any) {
      console.warn('Primary camera init notice:', err);
    }

    // 2. Attempt simultaneous second camera for true Front + Back split-screen
    try {
      const secondStream = await getSafeCameraStream({
        facing: secondaryFacing,
        resolution: '360p',
        isLegacyMode: true,
      });
      const primaryTrack = (primaryFacing === 'environment' ? backStreamRef.current : frontStreamRef.current)?.getVideoTracks()[0];
      const secondTrack = secondStream.getVideoTracks()[0];
      const pId = primaryTrack?.getSettings?.().deviceId;
      const sId = secondTrack?.getSettings?.().deviceId;

      // On single-camera devices both requests return the same deviceId — release duplicate
      if (pId && sId && pId === sId) {
        stopStreamTracks(secondStream);
      } else {
        if (secondaryFacing === 'user') {
          frontStreamRef.current = secondStream;
          if (frontVideoRef.current) {
            frontVideoRef.current.srcObject = secondStream;
            await frontVideoRef.current.play().catch(() => {});
          }
        } else {
          backStreamRef.current = secondStream;
          if (backVideoRef.current) {
            backVideoRef.current.srcObject = secondStream;
            await backVideoRef.current.play().catch(() => {});
          }
        }
        // Check if primary track survived opening second camera (dual-ISP hardware)
        if (primaryTrack && primaryTrack.readyState === 'live' && !primaryTrack.muted && secondTrack?.readyState === 'live') {
          setHasDistinctDualCam(true);
        }
      }
    } catch {
      // Single-ISP phone — gracefully continues with primary camera
    }

    if (!backStreamRef.current && !frontStreamRef.current) {
      setCameraError('Camera unavailable. Grant camera permission or switch to Audio Only.');
    }
  }, [audioOnly, lowPower, singleCamFacing]);

  useEffect(() => {
    initCameras();
    return () => {
      stopStreamTracks(backStreamRef.current);
      stopStreamTracks(frontStreamRef.current);
      backStreamRef.current = null;
      frontStreamRef.current = null;
    };
  }, [initCameras]);

  // Initialize All Microphones Immediately on Activation (unless muted or Car Bluetooth Safe)
  useEffect(() => {
    let cancelled = false;

    const cleanupMic = () => {
      stopStreamTracks(micStreamRef.current);
      micStreamRef.current = null;
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
      setIsMicLive(false);
      setMicLevelPct(0);
    };

    if (!isMicEnabled || settings.carBluetoothSafeMode) {
      cleanupMic();
      return;
    }

    (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: { ideal: 2 },
          },
        });
        if (cancelled) {
          stopStreamTracks(stream);
          return;
        }
        micStreamRef.current = stream;
        setIsMicLive(true);

        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const source = ctx.createMediaStreamSource(stream);
          const proc = ctx.createScriptProcessor(4096, 1, 1);
          proc.onaudioprocess = (e) => {
            const input = e.inputBuffer.getChannelData(0);
            if (pcmRingRef.current.length >= 12) pcmRingRef.current.shift();
            pcmRingRef.current.push(new Float32Array(input));
            let sum = 0;
            for (let i = 0; i < input.length; i += 8) sum += input[i] * input[i];
            const rms = Math.sqrt(sum / (input.length / 8));
            setMicLevelPct(Math.min(100, Math.round(rms * 320)));
          };
          source.connect(proc);
          proc.connect(ctx.destination);
          audioCtxRef.current = ctx;
        }
      } catch (err) {
        console.warn('Mic activation notice:', err);
        setIsMicLive(false);
      }
    })();

    return () => {
      cancelled = true;
      cleanupMic();
    };
  }, [isMicEnabled, settings.carBluetoothSafeMode]);

  // Continuous Free On-Device Web Speech Recognition (Zero AI Cost)
  useEffect(() => {
    shouldListenRef.current = isMicEnabled && !settings.carBluetoothSafeMode;
    if (!shouldListenRef.current) {
      try {
        speechRecRef.current?.stop();
      } catch {}
      speechRecRef.current = null;
      setInterimSpeech('');
      return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    try {
      const rec = new SpeechRecognition();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';
      rec.onresult = (event: any) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const seg = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            const clean = seg.trim();
            if (clean) {
              onAddTranscriptEntry({
                id: `mic-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                timestamp: new Date().toTimeString().split(' ')[0],
                speaker: 'Mic',
                text: clean,
              });
            }
          } else {
            interim += seg;
          }
        }
        setInterimSpeech(interim);
      };
      rec.onerror = () => {};
      rec.onend = () => {
        if (shouldListenRef.current) {
          try {
            rec.start();
          } catch {}
        }
      };
      rec.start();
      speechRecRef.current = rec;
      return () => {
        shouldListenRef.current = false;
        try {
          rec.stop();
        } catch {}
      };
    } catch {}
  }, [isMicEnabled, settings.carBluetoothSafeMode, onAddTranscriptEntry]);

  // Unified Front + Back Split-Screen Canvas Compositor Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || audioOnly) return;
    canvas.width = lowPower ? 640 : 960;
    canvas.height = lowPower ? 360 : 540;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return;

    let lastTs = 0;
    const frameMs = lowPower ? 1000 / 15 : 1000 / 24;

    const isLive = (v: HTMLVideoElement | null, s: MediaStream | null) => {
      if (!v || !s || v.readyState < 2 || v.videoWidth === 0) return false;
      const t = s.getVideoTracks()[0];
      return Boolean(t && t.readyState === 'live' && !t.muted);
    };

    const draw = (ts: number) => {
      if (ts - lastTs >= frameMs) {
        lastTs = ts;
        const w = canvas.width;
        const h = canvas.height;
        const viewH = h - 28;

        ctx.fillStyle = '#020617';
        ctx.fillRect(0, 0, w, h);

        const backOk = isLive(backVideoRef.current, backStreamRef.current);
        const frontOk = isLive(frontVideoRef.current, frontStreamRef.current);
        const bId = backStreamRef.current?.getVideoTracks()[0]?.getSettings?.().deviceId;
        const fId = frontStreamRef.current?.getVideoTracks()[0]?.getSettings?.().deviceId;
        const dualOk = backOk && frontOk && (!bId || !fId || bId !== fId);

        if (dualOk) {
          const halfW = w / 2;
          // Left: Back / Road 180°
          ctx.drawImage(backVideoRef.current!, 0, 0, halfW, viewH);
          // Right: Front / Cabin 180° (mirrored)
          ctx.save();
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(frontVideoRef.current!, 0, 0, halfW, viewH);
          ctx.restore();

          // Clean divider
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(halfW, 0);
          ctx.lineTo(halfW, viewH);
          ctx.stroke();

          ctx.fillStyle = 'rgba(2,6,23,0.75)';
          ctx.fillRect(8, 8, 118, 20);
          ctx.fillRect(halfW + 8, 8, 122, 20);
          ctx.font = 'bold 10px monospace';
          ctx.fillStyle = '#34d399';
          ctx.fillText('REAR / ROAD 180°', 14, 21);
          ctx.fillStyle = '#38bdf8';
          ctx.fillText('FRONT / CABIN 180°', halfW + 14, 21);
        } else if (backOk) {
          ctx.drawImage(backVideoRef.current!, 0, 0, w, viewH);
          ctx.fillStyle = 'rgba(2,6,23,0.75)';
          ctx.fillRect(8, 8, 148, 20);
          ctx.font = 'bold 10px monospace';
          ctx.fillStyle = '#34d399';
          ctx.fillText('REAR CAMERA · LIVE', 14, 21);
        } else if (frontOk) {
          ctx.save();
          ctx.translate(w, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(frontVideoRef.current!, 0, 0, w, viewH);
          ctx.restore();
          ctx.fillStyle = 'rgba(2,6,23,0.75)';
          ctx.fillRect(8, 8, 152, 20);
          ctx.font = 'bold 10px monospace';
          ctx.fillStyle = '#38bdf8';
          ctx.fillText('FRONT CAMERA · LIVE', 14, 21);
        } else {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, w, viewH);
          ctx.fillStyle = '#64748b';
          ctx.font = 'bold 12px monospace';
          ctx.fillText('Starting front & rear cameras…', 20, viewH / 2);
        }

        // Bottom timestamp + GPS chain-of-custody strip
        ctx.fillStyle = '#020617';
        ctx.fillRect(0, viewH, w, 28);
        ctx.font = 'bold 10px monospace';
        ctx.fillStyle = isEmergencyRef.current ? '#f87171' : '#10b981';
        const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
        const gpsStr =
          gps.lat !== null ? `${gps.lat.toFixed(5)}, ${gps.lng?.toFixed(5)} · ${gps.speedKmh} km/h` : 'GPS acquiring';
        ctx.fillText(`MINDHIVE · ${stamp} · ${gpsStr}`, 10, viewH + 18);
      }
      animRef.current = requestAnimationFrame(draw);
    };

    animRef.current = requestAnimationFrame(draw);
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [audioOnly, lowPower, gps]);

  // Drain last ~3s of mic PCM as base64 WAV for AI Scan
  const drainRecentAudioBase64 = async (): Promise<string | undefined> => {
    if (pcmRingRef.current.length === 0) return undefined;
    const chunks = [...pcmRingRef.current];
    pcmRingRef.current = [];
    const total = chunks.reduce((acc, c) => acc + c.length, 0);
    if (total < 4096) return undefined;
    const merged = new Float32Array(total);
    let off = 0;
    for (const c of chunks) {
      merged.set(c, off);
      off += c.length;
    }
    const sr = audioCtxRef.current?.sampleRate || 44100;
    const wav = encodeWAV16k(merged, sr);
    return await blobToBase64(wav);
  };

  const captureFrameBase64 = (): string | undefined => {
    if (audioOnly || !canvasRef.current || canvasRef.current.width === 0) return undefined;
    const url = canvasRef.current.toDataURL('image/jpeg', 0.82);
    const idx = url.indexOf(';base64,');
    return idx !== -1 ? url.substring(idx + 8) : url;
  };

  const ensureCloudSession = useCallback(
    async (emergencyMode: boolean): Promise<string | null> => {
      if (!cloudUser) return null;
      if (activeCloudSessionId) return activeCloudSessionId;
      try {
        const loc = gps.lat !== null ? `${gps.lat.toFixed(5)}, ${gps.lng?.toFixed(5)}` : 'Mobile Node';
        const id = await createCloudForensicSession({
          sessionId: `mh_${Date.now()}`,
          title: `${emergencyMode ? 'EMERGENCY ' : ''}MindHive Session - ${new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}`,
          incidentType: emergencyMode ? 'emergency_surveillance' : 'driving_commute',
          locationText: loc,
        });
        if (id) setActiveCloudSessionId(id);
        return id;
      } catch {
        return null;
      }
    },
    [cloudUser, activeCloudSessionId, gps]
  );

  // Manual (or Auto / Emergency) AI Scan via Gemini 3.1 Flash Lite
  const runAiScan = useCallback(async () => {
    if (isScanning) return;
    const frameB64 = captureFrameBase64();
    const audioB64 = await drainRecentAudioBase64();
    if (!frameB64 && !audioB64) {
      setStatusNotice('No active camera frame or mic audio to analyze yet.');
      return;
    }

    setIsScanning(true);
    setStatusNotice(null);
    try {
      const recentSpeech = entries
        .slice(-5)
        .map((e) => e.text)
        .join('. ');
      const data = await clientVisionObserve({
        imageBase64: frameB64,
        audioBase64: audioB64,
        audioMimeType: 'audio/wav',
        cameraMode: audioOnly ? 'audio_only' : hasDistinctDualCam ? 'dual_split_360' : singleCamFacing,
        speechTranscript: recentSpeech,
        gpsTelemetry: gps.lat !== null ? { latitude: gps.lat, longitude: gps.lng, speedKmh: gps.speedKmh } : null,
      });

      const time = new Date().toTimeString().split(' ')[0];
      const gpsStr = gps.lat !== null ? `${gps.lat.toFixed(5)}, ${gps.lng?.toFixed(5)}` : 'GPS active';
      const obs: VisionObservation = {
        id: `scan-${Date.now()}`,
        timestamp: time,
        summary: data.summary || 'Scan complete.',
        surroundingsDescription: data.surroundingsDescription || data.summary || '',
        detectedObjects: Array.isArray(data.detectedObjects) ? data.detectedObjects : [],
        tagNumbers: Array.isArray(data.tagNumbers) ? data.tagNumbers : [],
        signageText: Array.isArray(data.signageText) ? data.signageText : [],
        individualsObserved: Array.isArray(data.individualsObserved) ? data.individualsObserved : [],
        vehiclesObserved: Array.isArray(data.vehiclesObserved) ? data.vehiclesObserved : [],
        audioTranscript: data.audioTranscript || '',
        acousticEvents: Array.isArray(data.acousticEvents) ? data.acousticEvents : [],
        potentialHazards: Array.isArray(data.potentialHazards) ? data.potentialHazards : [],
        gpsLocation: gpsStr,
      };

      const nextPlates = Array.from(
        new Set([
          ...allPlates,
          ...(obs.tagNumbers || []),
          ...(obs.vehiclesObserved || [])
            .map((v) => v.tagNumber)
            .filter((t) => t && t.toLowerCase() !== 'not legible'),
        ])
      );
      const nextSigns = Array.from(new Set([...allSigns, ...(obs.signageText || [])]));
      const nextObjects = Array.from(new Set([...allObjects, ...(obs.detectedObjects || [])]));

      setAllPlates(nextPlates);
      setAllSigns(nextSigns);
      setAllObjects(nextObjects);
      if (obs.vehiclesObserved && obs.vehiclesObserved.length > 0) {
        setAllVehicles((prev) => [...obs.vehiclesObserved!, ...prev].slice(0, 20));
      }
      if (obs.audioTranscript && obs.audioTranscript.trim()) {
        onAddTranscriptEntry({
          id: `ai-aud-${Date.now()}`,
          timestamp: time,
          speaker: 'AI Audio',
          text: obs.audioTranscript.trim(),
        });
      }

      // Cloud sync if signed in
      if (cloudUser) {
        setIsSyncingCloud(true);
        try {
          const sessId = await ensureCloudSession(isEmergencyRef.current);
          if (sessId) {
            await addCloudForensicObservation({
              sessionId: sessId,
              observationId: obs.id,
              timestampStr: time,
              cameraMode: hasDistinctDualCam ? 'dual_split_360' : singleCamFacing,
              surroundingsDescription: obs.surroundingsDescription || obs.summary,
              recognizedObjects: obs.detectedObjects.join(', '),
              signsAndOcr: (obs.signageText || []).join(' | '),
              tagNumbers: (obs.tagNumbers || []).join(', '),
              individualsDescription: (obs.individualsObserved || []).join('; '),
              audioTranscript: obs.audioTranscript || recentSpeech,
              acousticNotes: (obs.acousticEvents || []).join(', '),
              gpsLocation: gpsStr,
            });
            await updateCloudForensicSession(sessId, {
              surroundingsSummary: obs.surroundingsDescription || obs.summary,
              detectedTagsSummary: nextPlates.join(', '),
              ocrSignsSummary: nextSigns.join(' | '),
              objectsSummary: nextObjects.join(', '),
              transcriptSummary: entries
                .slice(-20)
                .map((e) => `[${e.timestamp}] ${e.speaker}: ${e.text}`)
                .join('\n'),
            });
            obs.syncedToCloud = true;
          }
        } catch (cloudErr) {
          console.warn('Cloud sync warning:', cloudErr);
        } finally {
          setIsSyncingCloud(false);
        }
      }

      setLatestObs(obs);
    } catch (err: any) {
      setStatusNotice(`AI Scan error: ${err?.message || 'Check Gemini API key in Settings.'}`);
    } finally {
      setIsScanning(false);
    }
  }, [
    isScanning,
    audioOnly,
    hasDistinctDualCam,
    singleCamFacing,
    entries,
    gps,
    allPlates,
    allSigns,
    allObjects,
    cloudUser,
    ensureCloudSession,
    onAddTranscriptEntry,
  ]);

  // Optional periodic Auto AI Scan (every 15s — OFF by default, ON only if user toggles or presses Emergency)
  useEffect(() => {
    if (!autoAiScan) return;
    const id = window.setInterval(() => {
      runAiScan();
    }, 15000);
    return () => window.clearInterval(id);
  }, [autoAiScan, runAiScan]);

  // Crash-Proof Start Recording (Video+Audio split-screen, or Audio-Only)
  const startRecording = useCallback(
    async (asEmergency = false) => {
      if (isRecording) {
        if (asEmergency && !isEmergency) {
          setIsEmergency(true);
          isEmergencyRef.current = true;
          setAutoAiScan(true);
          runAiScan();
        }
        return;
      }

      try {
        setStatusNotice(null);
        setLastSavedUrl(null);
        isEmergencyRef.current = asEmergency;
        setIsEmergency(asEmergency);

        const combined = new MediaStream();
        let isVideoRec = false;

        if (!audioOnly && canvasRef.current) {
          const fps = lowPower ? 15 : 24;
          const canvasStream = canvasRef.current.captureStream(fps);
          canvasStream.getVideoTracks().forEach((t) => combined.addTrack(t));
          isVideoRec = true;
        }

        if (micStreamRef.current && !settings.carBluetoothSafeMode) {
          micStreamRef.current.getAudioTracks().forEach((t) => combined.addTrack(t));
        }

        if (combined.getTracks().length === 0) {
          setStatusNotice('No camera or microphone stream available. Check browser permissions.');
          return;
        }

        const mimeType = getSafeRecorderMimeType(isVideoRec);
        const sessionId = `rec_${Date.now()}`;
        persistentSessionIdRef.current = sessionId;
        chunkCounterRef.current = 0;
        recordedChunksRef.current = [];
        recSecondsRef.current = 0;
        setRecordingSeconds(0);
        setLastSavedMime(mimeType);

        await startPersistentSession({
          sessionId,
          mode: lowPower ? 'lite' : 'dual_split',
          mimeType,
          sourceTitle: `${asEmergency ? 'EMERGENCY ' : ''}MindHive ${isVideoRec ? 'Video' : 'Audio'} Evidence`,
          telemetry: gps.lat !== null ? { latitude: gps.lat, longitude: gps.lng, speedKmh: gps.speedKmh } : undefined,
        });

        const recorder = new MediaRecorder(combined, {
          mimeType,
          ...(isVideoRec ? { videoBitsPerSecond: lowPower ? 700_000 : 1_800_000 } : {}),
        });

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            recordedChunksRef.current.push(ev.data);
            const idx = chunkCounterRef.current++;
            appendPersistentChunk(sessionId, ev.data, idx, recSecondsRef.current).catch(() => {});
          }
        };

        recorder.onstop = async () => {
          if (lifecycleUnbindRef.current) {
            lifecycleUnbindRef.current();
            lifecycleUnbindRef.current = null;
          }
          const finalRes = await finalizePersistentSession(sessionId, mimeType);
          const finalBlob =
            finalRes?.blob || new Blob(recordedChunksRef.current, { type: mimeType });
          await purgeSessionFromLedger(sessionId);
          persistentSessionIdRef.current = null;

          if (finalBlob.size > 0) {
            const url = URL.createObjectURL(finalBlob);
            setLastSavedUrl(url);

            const dur = formatDuration(recSecondsRef.current);
            const title = `${isEmergencyRef.current ? 'EMERGENCY ' : ''}MindHive ${
              isVideoRec ? '360° Recording' : 'Audio Memo'
            } (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`;

            const ocrStr = [
              ...allPlates.map((p) => `PLATE: ${p}`),
              ...allSigns.map((s) => `SIGN: ${s}`),
            ].join(' · ');

            const mem: AudioSource = {
              id: `mh-${Date.now()}`,
              name: title,
              duration: dur,
              dateAdded: new Date().toLocaleString(),
              type: isVideoRec ? 'glass_pov' : 'live',
              mediaType: isVideoRec ? 'video' : 'audio',
              mimeType,
              mediaUrl: url,
              transcript: entries.slice(-40),
              rawText: entries.map((e) => `[${e.timestamp}] ${e.text}`).join('\n'),
              visualSummary: latestObs?.surroundingsDescription || latestObs?.summary,
              ocrText: ocrStr || undefined,
              vehiclesObserved: allVehicles,
              locationTag: gps.lat !== null ? `${gps.lat.toFixed(5)}, ${gps.lng?.toFixed(5)}` : undefined,
              tags: [
                isVideoRec ? 'video' : 'audio',
                ...(isEmergencyRef.current ? ['emergency', 'sos'] : ['driving']),
                ...allPlates.map((p) => `plate-${p}`),
              ],
              analysisStatus: latestObs ? 'analyzed' : 'pending_offline',
              isOfflineSaved: true,
            };

            await saveOfflineMemory(mem, finalBlob);
            onSaveMemory(mem);

            if (settings.autoSaveToMindHiveDownloads) {
              const safe = title.replace(/[^a-zA-Z0-9_-]/g, '_');
              const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
              downloadFile(finalBlob, `${safe}.${ext}`, mimeType);
            }

            if (cloudUser && activeCloudSessionId) {
              archiveCloudForensicSession(activeCloudSessionId, {
                surroundingsSummary: mem.visualSummary || 'Recorded MindHive session.',
                ocrSignsSummary: allSigns.join(' | '),
                detectedTagsSummary: allPlates.join(', '),
                objectsSummary: allObjects.join(', '),
                transcriptSummary: mem.rawText || '',
              }).catch(() => {});
              setActiveCloudSessionId(null);
            }

            setStatusNotice(`Saved to Vault (${dur}).`);
          }
          setIsEmergency(false);
          isEmergencyRef.current = false;
        };

        lifecycleUnbindRef.current = bindRecordingLifecycleProtection(recorder, sessionId, () => {
          setStatusNotice('Recording flushed safely to device storage.');
        });

        recorder.start(1000);
        mediaRecorderRef.current = recorder;
        setIsRecording(true);

        recTimerRef.current = window.setInterval(() => {
          recSecondsRef.current += 1;
          setRecordingSeconds(recSecondsRef.current);
        }, 1000);

        if (asEmergency) {
          setAutoAiScan(true);
          if (cloudUser) ensureCloudSession(true);
          setTimeout(() => runAiScan(), 800);
        }
      } catch (err: any) {
        setStatusNotice(`Recording error: ${err?.message || 'Could not start MediaRecorder.'}`);
      }
    },
    [
      isRecording,
      isEmergency,
      audioOnly,
      lowPower,
      settings.carBluetoothSafeMode,
      settings.autoSaveToMindHiveDownloads,
      gps,
      entries,
      latestObs,
      allPlates,
      allSigns,
      allVehicles,
      allObjects,
      cloudUser,
      activeCloudSessionId,
      onSaveMemory,
      ensureCloudSession,
      runAiScan,
    ]
  );

  const stopRecording = useCallback(() => {
    if (recTimerRef.current) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
    }
    setIsRecording(false);
    setAutoAiScan(false);
  }, []);

  // Expose handle for deep links & MediaSession hardware triggers
  useEffect(() => {
    if (controlRef) {
      controlRef.current = {
        startRecording,
        stopRecording,
        setAudioOnly,
      };
    }
  }, [controlRef, startRecording, stopRecording]);

  // Quick Scene Q&A (Manual AI call)
  const handleAskScene = async (preset?: string) => {
    const q = (preset || customQuery).trim();
    if (!q || isAsking) return;
    setIsAsking(true);
    setAiQueryAnswer(null);
    setStatusNotice(null);
    try {
      const frame = captureFrameBase64();
      const recent = entries
        .slice(-5)
        .map((e) => e.text)
        .join('. ');
      const res = await clientVisionChat({
        imageBase64: frame || '',
        question: q,
        speechTranscript: recent,
      });
      const ans = res.answer || 'No response.';
      setAiQueryAnswer(ans);
      onAddTranscriptEntry({
        id: `qa-${Date.now()}`,
        timestamp: new Date().toTimeString().split(' ')[0],
        speaker: 'AI Query',
        text: `${q} → ${ans}`,
      });
      setCustomQuery('');
    } catch (err: any) {
      setStatusNotice(`AI Query error: ${err?.message || 'Check Gemini API key in Settings.'}`);
    } finally {
      setIsAsking(false);
    }
  };

  // Save current snapshot + extracted evidence directly to Vault without stopping
  const handleSaveSnapshot = async () => {
    const frame = captureFrameBase64();
    const ts = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const title = `MindHive Snapshot (${ts})`;
    const ocrStr = [
      ...allPlates.map((p) => `PLATE: ${p}`),
      ...allSigns.map((s) => `SIGN: ${s}`),
    ].join(' · ');

    const mem: AudioSource = {
      id: `snap-${Date.now()}`,
      name: title,
      duration: 'Snapshot',
      dateAdded: new Date().toLocaleString(),
      type: 'glass_snapshot',
      mediaType: frame ? 'image' : 'text_note',
      mediaUrl: frame ? `data:image/jpeg;base64,${frame}` : undefined,
      transcript: entries.slice(-20),
      rawText: entries.map((e) => `[${e.timestamp}] ${e.text}`).join('\n'),
      visualSummary: latestObs?.surroundingsDescription || latestObs?.summary || 'Captured field snapshot.',
      ocrText: ocrStr || undefined,
      vehiclesObserved: allVehicles,
      locationTag: gps.lat !== null ? `${gps.lat.toFixed(5)}, ${gps.lng?.toFixed(5)}` : undefined,
      tags: ['snapshot', ...allPlates.map((p) => `plate-${p}`)],
      analysisStatus: latestObs ? 'analyzed' : 'pending_offline',
      isOfflineSaved: true,
    };

    await saveOfflineMemory(mem);
    onSaveMemory(mem);

    if (settings.autoSaveToMindHiveDownloads) {
      const md = formatMindHiveFactualMarkdown({
        title,
        summary: mem.visualSummary,
        ocrText: mem.ocrText,
        vehiclesObserved: allVehicles,
        entries: mem.transcript,
        rawTranscript: mem.rawText,
      });
      downloadFile(md, `${title.replace(/[^a-zA-Z0-9_-]/g, '_')}.md`, 'text/markdown');
    }
    setStatusNotice('Snapshot saved to Vault.');
  };

  return (
    <div className="space-y-3">
      {/* Hidden hardware video elements feeding the split-screen compositor */}
      <video ref={backVideoRef} playsInline muted className="hidden" />
      <video ref={frontVideoRef} playsInline muted className="hidden" />

      {/* 1. UNIFIED FRONT + BACK SPLIT-SCREEN VIEWFINDER */}
      <div
        className={`relative rounded-2xl overflow-hidden bg-slate-950 border shadow-xl ${
          isEmergency
            ? 'border-red-500 ring-2 ring-red-500/40'
            : isRecording
            ? 'border-rose-500/80'
            : 'border-slate-800'
        }`}
      >
        {audioOnly ? (
          <div className="h-44 sm:h-52 flex flex-col items-center justify-center p-6 text-center bg-gradient-to-b from-slate-900 to-slate-950 space-y-3">
            <div
              className={`w-14 h-14 rounded-full flex items-center justify-center border ${
                isMicLive
                  ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-400'
                  : 'bg-slate-900 border-slate-700 text-slate-500'
              }`}
            >
              {isMicLive ? <Mic className="w-7 h-7" /> : <MicOff className="w-7 h-7" />}
            </div>
            <div>
              <div className="text-sm font-bold text-white">Audio-Only Pocket Mode</div>
              <div className="text-xs text-slate-400 font-mono">
                {isMicLive ? 'All microphones listening · Zero camera drain' : 'Microphone muted'}
              </div>
            </div>
            <div className="w-48 h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-100"
                style={{ width: `${micLevelPct}%` }}
              />
            </div>
          </div>
        ) : (
          <div className="relative aspect-video w-full bg-black">
            <canvas ref={canvasRef} className="w-full h-full object-contain block" />
            {cameraError && (
              <div className="absolute inset-0 bg-slate-950/90 flex flex-col items-center justify-center p-5 text-center space-y-2.5">
                <AlertTriangle className="w-7 h-7 text-amber-400" />
                <p className="text-xs text-slate-300 max-w-xs">{cameraError}</p>
                <div className="flex gap-2">
                  <button
                    onClick={initCameras}
                    className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold"
                  >
                    Retry Cameras
                  </button>
                  <button
                    onClick={() => setAudioOnly(true)}
                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg text-xs font-bold"
                  >
                    Audio Only
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Top-Right Compact Mode Pills on Viewfinder */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 z-10">
          {!audioOnly && !hasDistinctDualCam && (
            <button
              onClick={() => setSingleCamFacing((prev) => (prev === 'environment' ? 'user' : 'environment'))}
              className="px-2 py-1 rounded-lg bg-slate-950/80 hover:bg-slate-900 border border-slate-700/80 text-[10px] font-mono font-bold text-slate-200 flex items-center gap-1 backdrop-blur"
              title="Flip Rear / Front camera"
            >
              <SwitchCamera className="w-3 h-3 text-emerald-400" />
              <span>Flip</span>
            </button>
          )}
          <button
            onClick={() => setLowPower((v) => !v)}
            className={`px-2 py-1 rounded-lg border text-[10px] font-mono font-bold flex items-center gap-1 backdrop-blur ${
              lowPower
                ? 'bg-amber-500/90 text-slate-950 border-amber-300'
                : 'bg-slate-950/80 text-slate-300 border-slate-700/80 hover:text-white'
            }`}
            title="Low-power 360p / 15fps dashcam mode for long drives"
          >
            <Zap className="w-3 h-3" />
            <span>Lite</span>
          </button>
          <button
            onClick={() => setAudioOnly((v) => !v)}
            className={`px-2 py-1 rounded-lg border text-[10px] font-mono font-bold flex items-center gap-1 backdrop-blur ${
              audioOnly
                ? 'bg-indigo-600 text-white border-indigo-400'
                : 'bg-slate-950/80 text-slate-300 border-slate-700/80 hover:text-white'
            }`}
            title="Audio-only pocket recording (turns off camera)"
          >
            <Mic className="w-3 h-3" />
            <span>Audio</span>
          </button>
        </div>

        {/* Live Rolling Speech Caption Strip (Always Listening) */}
        <div className="bg-slate-950/95 border-t border-slate-800/80 px-3 py-2 flex items-center gap-2.5 text-xs">
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`w-2 h-2 rounded-full ${
                isMicLive ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'
              }`}
            />
            <div className="w-10 h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-400 transition-all duration-100"
                style={{ width: `${micLevelPct}%` }}
              />
            </div>
          </div>
          <div className="truncate flex-1 text-slate-300">
            {interimSpeech ? (
              <span className="text-cyan-300 italic">{interimSpeech}</span>
            ) : entries.length > 0 ? (
              <span>
                <span className="font-mono text-[10px] text-slate-500 mr-1.5">
                  [{entries[entries.length - 1].timestamp}]
                </span>
                {entries[entries.length - 1].text}
              </span>
            ) : (
              <span className="text-slate-500">
                {isMicLive
                  ? 'Listening on all mics… live speech appears here ($0 AI cost)'
                  : settings.carBluetoothSafeMode
                  ? 'Car Audio Safe active (video-only)'
                  : 'Mic muted'}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 2. PRIMARY THUMB-FRIENDLY CONTROLS (Everyday Driving, On-the-Fly & Emergency) */}
      <div className="grid grid-cols-2 sm:grid-cols-12 gap-2">
        {/* Main Record / Stop */}
        <button
          onClick={() => (isRecording ? stopRecording() : startRecording(false))}
          className={`col-span-1 sm:col-span-4 py-3 px-4 rounded-xl text-xs font-extrabold font-mono uppercase tracking-wider flex items-center justify-center gap-2 shadow-lg transition-all active:scale-[0.98] ${
            isRecording
              ? 'bg-rose-600 hover:bg-rose-500 text-white border border-rose-400'
              : 'bg-indigo-600 hover:bg-indigo-500 text-white'
          }`}
        >
          {isRecording ? (
            <>
              <Square className="w-4 h-4 fill-white" />
              <span>Stop ({formatDuration(recordingSeconds)})</span>
            </>
          ) : (
            <>
              <Video className="w-4 h-4" />
              <span>Record</span>
            </>
          )}
        </button>

        {/* 1-Tap Emergency SOS */}
        <button
          onClick={() => (isEmergency ? stopRecording() : startRecording(true))}
          className={`col-span-1 sm:col-span-3 py-3 px-4 rounded-xl text-xs font-extrabold font-mono uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-lg transition-all active:scale-[0.98] ${
            isEmergency
              ? 'bg-red-600 text-white border-2 border-red-300 animate-pulse'
              : 'bg-gradient-to-r from-red-700 to-rose-600 hover:from-red-600 hover:to-rose-500 text-white'
          }`}
          title="1-tap Emergency: starts recording, enables 15s Auto AI Scan, and syncs to Cloud"
        >
          <AlertTriangle className="w-4 h-4" />
          <span>{isEmergency ? 'SOS Active' : 'Emergency'}</span>
        </button>

        {/* Manual AI Scan (default $0 on routine drives) */}
        <button
          onClick={runAiScan}
          disabled={isScanning}
          className="col-span-1 sm:col-span-2 py-3 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold font-mono uppercase flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
          title="Run Gemini 3.1 Flash Lite on current frame + audio for plates, signs, and scene"
        >
          {isScanning ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
          <span>{isScanning ? 'Scanning' : 'AI Scan'}</span>
        </button>

        {/* Optional Auto AI Toggle + Mic Mute */}
        <div className="col-span-1 sm:col-span-3 flex gap-2">
          <button
            onClick={() => setAutoAiScan((v) => !v)}
            className={`flex-1 py-3 px-2.5 rounded-xl text-[11px] font-mono font-bold uppercase border flex items-center justify-center gap-1 transition-colors ${
              autoAiScan
                ? 'bg-emerald-950 text-emerald-300 border-emerald-500/70'
                : 'bg-slate-900 hover:bg-slate-800 text-slate-400 border-slate-700'
            }`}
            title="Optional: automatically run AI Scan every 15s (off by default to save API cost)"
          >
            <Activity className="w-3.5 h-3.5" />
            <span>{autoAiScan ? 'Auto 15s' : 'Auto Off'}</span>
          </button>

          <button
            onClick={() => setIsMicEnabled((v) => !v)}
            disabled={!!settings.carBluetoothSafeMode}
            className={`px-3.5 py-3 rounded-xl border flex items-center justify-center transition-colors disabled:opacity-40 ${
              isMicEnabled && !settings.carBluetoothSafeMode
                ? 'bg-slate-900 hover:bg-slate-800 text-emerald-400 border-emerald-700/60'
                : 'bg-red-950/70 text-red-300 border-red-700/60'
            }`}
            title={isMicEnabled ? 'Mute microphone' : 'Unmute microphone'}
          >
            {isMicEnabled && !settings.carBluetoothSafeMode ? (
              <Mic className="w-4 h-4" />
            ) : (
              <MicOff className="w-4 h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Notices / Quick Saved Preview */}
      {statusNotice && (
        <div className="px-3.5 py-2 rounded-xl bg-slate-900 border border-indigo-700/60 text-xs text-indigo-200 flex items-center justify-between gap-2">
          <span>{statusNotice}</span>
          <button onClick={() => setStatusNotice(null)} className="text-slate-400 hover:text-white text-xs">
            ✕
          </button>
        </div>
      )}

      {lastSavedUrl && !isRecording && (
        <div className="p-3 bg-slate-900 border border-emerald-700/50 rounded-2xl flex items-center justify-between gap-3 flex-wrap text-xs">
          <span className="font-mono text-emerald-300 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            Last recording saved to Vault
          </span>
          <a
            href={lastSavedUrl}
            download={`MindHive_${Date.now()}.${lastSavedMime.includes('mp4') ? 'mp4' : 'webm'}`}
            className="px-3 py-1 bg-emerald-700 hover:bg-emerald-600 text-white rounded-lg font-mono font-bold"
          >
            Download File
          </a>
        </div>
      )}

      {/* 3. COMPACT LIVE EVIDENCE FEED & QUICK AI QUERY */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3.5 space-y-3">
        {/* Filter Row + Save Snapshot */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            {(
              [
                ['all', 'Live Feed'],
                ['plates', `Plates (${allPlates.length})`],
                ['signs', `Signs (${allSigns.length})`],
                ['transcript', `Transcript (${entries.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                onClick={() => setEvidenceFilter(id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-bold transition-colors ${
                  evidenceFilter === id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            onClick={handleSaveSnapshot}
            className="px-2.5 py-1 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 rounded-lg text-[11px] font-mono flex items-center gap-1"
            title="Save current frame & extracted evidence to Vault"
          >
            <Bookmark className="w-3 h-3 text-indigo-400" />
            <span>Save Snapshot</span>
          </button>
        </div>

        {/* Genuine Physical Hazard Alert (only if real physical hazard observed) */}
        {latestObs?.potentialHazards && latestObs.potentialHazards.length > 0 && (
          <div className="p-2.5 bg-red-950/70 border border-red-600/60 rounded-xl text-xs text-red-200 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div>
              <span className="font-mono font-bold uppercase text-[10px] text-red-300">Safety Hazard: </span>
              <span>{latestObs.potentialHazards.join(' · ')}</span>
            </div>
          </div>
        )}

        {/* Filtered Live Evidence Body */}
        <div className="space-y-2 max-h-56 overflow-y-auto pr-1 text-xs">
          {(evidenceFilter === 'all' || evidenceFilter === 'plates') && allPlates.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {allPlates.map((p, i) => (
                <span
                  key={i}
                  className="px-2 py-0.5 rounded bg-amber-950 border border-amber-600/70 text-amber-200 font-mono text-[11px] font-bold"
                >
                  PLATE: {p}
                </span>
              ))}
            </div>
          )}

          {(evidenceFilter === 'all' || evidenceFilter === 'signs') && allSigns.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {allSigns.map((s, i) => (
                <span
                  key={i}
                  className="px-2 py-0.5 rounded bg-cyan-950 border border-cyan-700/70 text-cyan-200 font-mono text-[11px]"
                >
                  SIGN: {s}
                </span>
              ))}
            </div>
          )}

          {evidenceFilter === 'plates' && allVehicles.length > 0 && (
            <div className="space-y-1.5">
              {allVehicles.map((v, i) => (
                <div key={i} className="p-2 bg-slate-950 rounded-lg border border-slate-800">
                  <div className="font-bold text-white">
                    {v.color} {v.make} {v.model} ({v.bodyStyle || 'Vehicle'}) ·{' '}
                    <span className="text-amber-300 font-mono">{v.tagNumber}</span>
                  </div>
                  {v.relativePosition && <div className="text-[11px] text-slate-400">{v.relativePosition}</div>}
                </div>
              ))}
            </div>
          )}

          {evidenceFilter === 'all' && latestObs && (
            <div className="p-2.5 bg-slate-950 rounded-xl border border-slate-800 text-slate-200 leading-relaxed">
              <span className="font-mono text-[10px] text-emerald-400 mr-1.5">[{latestObs.timestamp}]</span>
              {latestObs.surroundingsDescription || latestObs.summary}
            </div>
          )}

          {(evidenceFilter === 'all' || evidenceFilter === 'transcript') && entries.length > 0 && (
            <div className="space-y-1">
              {entries
                .slice(-12)
                .reverse()
                .map((e) => (
                  <div key={e.id} className="p-2 bg-slate-950/80 rounded-lg border border-slate-800/80 text-slate-300">
                    <span className="font-mono text-[10px] text-slate-500 mr-1.5">[{e.timestamp}]</span>
                    <strong className="text-indigo-300 mr-1">{e.speaker}:</strong>
                    <span>{e.text}</span>
                  </div>
                ))}
            </div>
          )}

          {evidenceFilter === 'all' && !latestObs && entries.length === 0 && (
            <p className="text-slate-500 text-center py-3">
              Press <strong className="text-slate-300">Record</strong> for everyday driving ($0 AI cost),{' '}
              <strong className="text-emerald-300">AI Scan</strong> to extract plates/signs on demand, or{' '}
              <strong className="text-red-300">Emergency</strong> for continuous AI + Cloud sync.
            </p>
          )}
        </div>

        {/* AI Query Answer */}
        {aiQueryAnswer && (
          <div className="p-2.5 bg-indigo-950/60 border border-indigo-500/50 rounded-xl text-xs text-slate-100">
            <div className="text-[10px] font-mono text-indigo-300 font-bold uppercase mb-0.5 flex items-center gap-1">
              <Sparkles className="w-3 h-3" /> Scene AI Response
            </div>
            <p className="leading-relaxed">{aiQueryAnswer}</p>
          </div>
        )}

        {/* Quick Chips + Single-Line Scene Query */}
        <div className="pt-2 border-t border-slate-800 space-y-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              ['Plates', 'Read all visible license plate tag numbers'],
              ['Signs', 'Read all visible street signs and speed limits'],
              ['Vehicles', 'Describe all visible vehicles, colors, makes, and damage'],
              ['Scene', 'Summarize surroundings and any people visible'],
            ].map(([label, prompt]) => (
              <button
                key={label}
                onClick={() => handleAskScene(prompt)}
                disabled={isAsking}
                className="px-2.5 py-1 bg-slate-950 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-700 rounded-lg text-[11px] font-mono disabled:opacity-50"
              >
                {label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAskScene();
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              value={customQuery}
              onChange={(e) => setCustomQuery(e.target.value)}
              placeholder="Ask AI about live scene (plates, signs, vehicles)…"
              disabled={isAsking}
              className="flex-1 bg-slate-950 border border-slate-800 focus:border-emerald-500 focus:outline-none rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500"
            />
            <button
              type="submit"
              disabled={isAsking || !customQuery.trim()}
              className="p-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl disabled:opacity-40"
            >
              {isAsking ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
