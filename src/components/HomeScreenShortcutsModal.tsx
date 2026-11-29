import React, { useState } from 'react';
import {
  Smartphone,
  Car,
  Camera,
  Layers,
  Sparkles,
  Copy,
  Check,
  ExternalLink,
  QrCode,
  X,
  Radio,
  Share2,
  Sliders,
  ShieldAlert,
  Zap,
} from 'lucide-react';

interface HomeScreenShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
  installPromptEvent?: any;
  onTriggerQuickRecord?: (mode: 'dual_split_360' | 'audio_only' | 'back_camera') => void;
}

export const HomeScreenShortcutsModal: React.FC<HomeScreenShortcutsModalProps> = ({
  isOpen,
  onClose,
  installPromptEvent,
  onTriggerQuickRecord,
}) => {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);

  if (!isOpen) return null;

  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';

  const quickLinks = [
    {
      id: 'lite_dashcam',
      title: '⚡ MindHive Lite RoadCam (Low-RAM Edition)',
      badge: 'BEST FOR OLDER ANDROID PHONES',
      badgeColor: 'bg-amber-950 text-amber-300 border-amber-500/70',
      desc: 'Ultra lightweight full-screen road dashcam that auto-downloads video directly upon stop. Zero background lag or memory bloat.',
      url: `${originUrl}${pathname}?tab=lite&autostart=1`,
      mode: 'back_camera' as const,
      icon: Zap,
      color: 'text-amber-400',
    },
    {
      id: 'drive_360',
      title: '🚗 Driving & Commute Dashcam',
      badge: 'RECOMMENDED FOR DRIVING',
      badgeColor: 'bg-emerald-950 text-emerald-300 border-emerald-700/60',
      desc: 'Auto-starts 360° front & rear cameras + live audio logger immediately on app launch.',
      url: `${originUrl}${pathname}?action=drive&mode=dual_split_360&autostart=1`,
      mode: 'dual_split_360' as const,
      icon: Car,
      color: 'text-emerald-400',
    },
    {
      id: 'incident_360',
      title: '🔴 1-Tap Incident Record Cam',
      badge: 'RAPID INCIDENT RESPONSE',
      badgeColor: 'bg-red-950 text-red-300 border-red-700/60',
      desc: 'Instant one-touch recording of your entire split-screen surroundings, dialogue, and acoustic sounds.',
      url: `${originUrl}${pathname}?action=instant_record&mode=dual_split_360&autostart=1`,
      mode: 'dual_split_360' as const,
      icon: ShieldAlert,
      color: 'text-red-400',
    },
    {
      id: 'audio_memo',
      title: '🎙️ Instant Voice & Audio Memo',
      badge: 'AUDIO ONLY',
      badgeColor: 'bg-indigo-950 text-indigo-300 border-indigo-700/60',
      desc: 'Minimal battery drain audio logger that records in the background with Screen Off support.',
      url: `${originUrl}${pathname}?action=instant_record&mode=audio_only&autostart=1`,
      mode: 'audio_only' as const,
      icon: Radio,
      color: 'text-cyan-400',
    },
  ];

  const handleCopyUrl = (id: string, url: string) => {
    navigator.clipboard.writeText(url);
    setCopiedKey(id);
    setTimeout(() => setCopiedKey(null), 3000);
  };

  const handleShare = (link: typeof quickLinks[0]) => {
    if (navigator.share) {
      navigator.share({
        title: `MindHive - ${link.title}`,
        text: `Launch 1-Tap instant capture on MindHive:`,
        url: link.url,
      }).catch(() => {});
    } else {
      handleCopyUrl(link.id, link.url);
    }
  };

  const handleNativeInstall = async () => {
    if (installPromptEvent) {
      try {
        installPromptEvent.prompt();
        await installPromptEvent.userChoice;
      } catch (e) {
        console.warn(e);
      }
    } else {
      window.open(`${originUrl}${pathname}?install=true`, '_blank');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in">
      <div className="bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl text-slate-100 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-5 border-b border-slate-800 bg-slate-950/60 sticky top-0 z-10">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-gradient-to-br from-indigo-600 to-rose-600 shadow-md">
              <Car className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>1-Tap Homescreen & External Launch Hub</span>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-700/60">
                  INSTANT TRIGGER
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                Instantly launch 360° recording when driving to work, in traffic, or during unexpected incidents
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-5">
          {/* Method 1: Android App Shortcut Pinning Guide */}
          <div className="p-4 bg-slate-950/80 rounded-xl border border-indigo-500/30 space-y-3">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-indigo-400" />
                <h3 className="text-sm font-bold text-white">
                  Method 1: Android App Icon Quick Shortcuts
                </h3>
              </div>
              <button
                type="button"
                onClick={handleNativeInstall}
                className="px-3 py-1 bg-indigo-600 hover:bg-indigo-500 text-white font-mono text-xs font-bold rounded-lg shadow transition-all flex items-center gap-1.5"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Add / Install App</span>
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Once MindHive is added to your home screen, you can <strong className="text-cyan-300">press and hold (long-press)</strong> the MindHive app icon on Android to reveal quick actions:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
              <div className="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800 flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                <div>
                  <div className="font-bold text-slate-200">🔴 360° Incident Cam</div>
                  <div className="text-[10px] text-slate-400">Drag this onto home screen for 1-tap icon</div>
                </div>
              </div>
              <div className="p-2.5 bg-slate-900/90 rounded-lg border border-slate-800 flex items-center gap-2">
                <Car className="w-3.5 h-3.5 text-amber-400" />
                <div>
                  <div className="font-bold text-slate-200">🚗 Driving Cam</div>
                  <div className="text-[10px] text-slate-400">Drag to car dashboard / phone mount page</div>
                </div>
              </div>
            </div>
          </div>

          {/* Method 2: Direct 1-Tap Homescreen Bookmark URLs */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-cyan-400" />
                <span>Method 2: Direct Auto-Start Launch URLs (Bookmark to Homescreen)</span>
              </h3>
              <span className="text-[10px] font-mono text-slate-400">Works in Chrome & Safari</span>
            </div>
            <p className="text-xs text-slate-400">
              Copy any direct link below, open it in Chrome/Safari, then tap <strong className="text-slate-200">Share/Menu &gt; &quot;Add to Home screen&quot;</strong>. Tapping that icon on your phone will immediately launch and start recording!
            </p>

            <div className="space-y-2.5">
              {quickLinks.map((link) => {
                const IconComp = link.icon;
                const isCopied = copiedKey === link.id;

                return (
                  <div
                    key={link.id}
                    className="p-3 bg-slate-950/70 border border-slate-800 hover:border-indigo-500/40 rounded-xl transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="p-2 rounded-lg bg-slate-900 border border-slate-800 mt-0.5">
                        <IconComp className={`w-4 h-4 ${link.color}`} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-white">{link.title}</span>
                          <span className={`text-[9px] font-mono font-bold px-1.5 py-0.2 rounded border ${link.badgeColor}`}>
                            {link.badge}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">{link.desc}</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => handleCopyUrl(link.id, link.url)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-bold flex items-center gap-1 transition-all ${
                          isCopied
                            ? 'bg-emerald-600 text-white'
                            : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700'
                        }`}
                        title="Copy direct auto-start URL to add as browser home screen bookmark"
                      >
                        {isCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{isCopied ? 'Copied' : 'Copy Link'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleShare(link)}
                        className="p-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg border border-slate-700"
                        title="Share / Send link"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                      </button>

                      {onTriggerQuickRecord && (
                        <button
                          type="button"
                          onClick={() => {
                            onTriggerQuickRecord(link.mode);
                            onClose();
                          }}
                          className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-500 text-white font-mono text-xs font-bold rounded-lg shadow flex items-center gap-1"
                        >
                          <Zap className="w-3.5 h-3.5" />
                          <span>Test Now</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Method 3: Bluetooth & Car Steering Wheel Triggers */}
          <div className="p-4 bg-slate-950/70 rounded-xl border border-slate-800 space-y-2">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-emerald-400" />
              <h3 className="text-xs font-bold text-slate-200">
                Method 3: Car Bluetooth & Steering Wheel / Smart Glass Key Triggers
              </h3>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              When connected to your car Bluetooth or Bluetooth smart glasses / headset, MindHive registers the <strong className="text-slate-200">Media Session API</strong>. Tapping the <strong className="text-cyan-300">Play / Pause button</strong> on your steering wheel or headset will instantly start or stop the 360° capture without touching your phone screen.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between">
          <div className="text-[11px] text-slate-400 font-mono">
            Direct deep link auto-start is active in this build.
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs rounded-lg transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
