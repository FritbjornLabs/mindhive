// Background Keep-Alive Engine for Android & Mobile Screen-Lock Resilience

export interface KeepAliveStatus {
  wakeLockActive: boolean;
  mediaSessionActive: boolean;
  workerTimerActive: boolean;
}

export interface KeepAliveOptions {
  enableAudioKeepAlive?: boolean; // Set to false to disable silent audio playback & mediaSession hijacking (Car Bluetooth Safe Mode)
}

class BackgroundKeepAliveEngine {
  private wakeLockSentinel: any = null;
  private audioContext: AudioContext | null = null;
  private silentOscillator: OscillatorNode | null = null;
  private silentAudioElement: HTMLAudioElement | null = null;
  private worker: Worker | null = null;
  private isEnabled = false;

  // Initialize and enable multi-layer background keep-alive
  public async activate(
    onTimerTick?: (seconds: number) => void,
    options?: KeepAliveOptions
  ): Promise<KeepAliveStatus> {
    this.isEnabled = true;
    let wakeLockActive = false;
    let mediaSessionActive = false;
    let workerTimerActive = false;

    // Layer 1: Screen Wake Lock API
    wakeLockActive = await this.acquireWakeLock();

    // Re-acquire wake lock if tab visibility changes or user locks/unlocks device
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }

    // Layer 2: Silent AudioContext & MediaSession Keep-Alive (Crucial for Android OS lock-screen survival)
    // When enableAudioKeepAlive is false (e.g. Car Bluetooth Safe Mode), DO NOT play audio or hijack mediaSession
    if (options?.enableAudioKeepAlive !== false) {
      mediaSessionActive = this.startSilentMediaSession();
    } else {
      this.stopSilentMediaSession();
    }

    // Layer 3: Web Worker High-Precision Timer (Prevents Android timer throttling when screen is locked)
    if (onTimerTick) {
      workerTimerActive = this.startWorkerTimer(onTimerTick);
    }

    return {
      wakeLockActive,
      mediaSessionActive,
      workerTimerActive,
    };
  }

  // Disable any active audio or mediaSession interference immediately (for car Bluetooth music streaming)
  public disableAudioInterference() {
    this.stopSilentMediaSession();
  }

  // Deactivate all keep-alive components
  public deactivate() {
    this.isEnabled = false;

    // Release Wake Lock
    if (this.wakeLockSentinel) {
      try {
        this.wakeLockSentinel.release();
      } catch (e) {}
      this.wakeLockSentinel = null;
    }

    // Stop MediaSession & Audio
    this.stopSilentMediaSession();

    // Terminate Worker Timer
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
  }

  private handleVisibilityChange = async () => {
    if (this.isEnabled && document.visibilityState === 'visible') {
      await this.acquireWakeLock();
    }
  };

  // 1. Screen Wake Lock
  private async acquireWakeLock(): Promise<boolean> {
    if ('wakeLock' in navigator) {
      try {
        this.wakeLockSentinel = await (navigator as any).wakeLock.request('screen');
        this.wakeLockSentinel.addEventListener('release', () => {
          this.wakeLockSentinel = null;
        });
        return true;
      } catch (err) {
        console.warn('Screen Wake Lock request note:', err);
        return false;
      }
    }
    return false;
  }

  // 2. Silent MediaSession for Mobile OS Lock-Screen Audio Immunity
  private startSilentMediaSession(): boolean {
    try {
      // Setup HTML5 Audio element with tiny silent WAV loop
      if (!this.silentAudioElement) {
        // 1-second silent WAV base64
        const silentWav =
          'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
        this.silentAudioElement = new Audio(silentWav);
        this.silentAudioElement.loop = true;
        this.silentAudioElement.volume = 0.01; // nearly inaudible
      }

      const playPromise = this.silentAudioElement.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          // Fallback to Web Audio Context
          this.startWebAudioFallback();
        });
      }

      // Configure navigator.mediaSession so Android notification shade and lock-screen recognizes active audio
      if ('mediaSession' in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: 'MindHive Live Transcriber Active',
          artist: 'MindHive Background Service',
          album: 'Verbatim Lock-Screen Recording',
          artwork: [
            { src: './icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: './icon-192.png', sizes: '192x192', type: 'image/png' },
          ],
        });

        navigator.mediaSession.playbackState = 'playing';

        // Action handlers to prevent OS from suspending audio context
        navigator.mediaSession.setActionHandler('play', () => {
          if (this.silentAudioElement) this.silentAudioElement.play().catch(() => {});
          navigator.mediaSession.playbackState = 'playing';
        });

        navigator.mediaSession.setActionHandler('pause', () => {
          // Ignore pause command or keep playing to maintain lock-screen recording
          navigator.mediaSession.playbackState = 'playing';
        });

        navigator.mediaSession.setActionHandler('stop', () => {
          // Handled on recording stop
        });
      }

      return true;
    } catch (err) {
      console.warn('Silent MediaSession initialization warning:', err);
      return false;
    }
  }

  private startWebAudioFallback() {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.audioContext = new AudioCtx();
        const osc = this.audioContext.createOscillator();
        const gain = this.audioContext.createGain();
        gain.gain.value = 0.00001; // virtually silent
        osc.connect(gain);
        gain.connect(this.audioContext.destination);
        osc.start();
        this.silentOscillator = osc;
      }
    } catch (e) {}
  }

  private stopSilentMediaSession() {
    if (this.silentAudioElement) {
      try {
        this.silentAudioElement.pause();
        this.silentAudioElement.currentTime = 0;
      } catch (e) {}
    }

    if (this.silentOscillator) {
      try {
        this.silentOscillator.stop();
        this.silentOscillator.disconnect();
      } catch (e) {}
      this.silentOscillator = null;
    }

    if (this.audioContext) {
      try {
        this.audioContext.close();
      } catch (e) {}
      this.audioContext = null;
    }

    if ('mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = 'none';
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.setActionHandler('play', null);
        navigator.mediaSession.setActionHandler('pause', null);
      } catch (e) {}
    }
  }

  // 3. Web Worker-based background clock
  private startWorkerTimer(onTick: (seconds: number) => void): boolean {
    try {
      const workerCode = `
        let seconds = 0;
        let interval = null;
        self.onmessage = function(e) {
          if (e.data === 'start') {
            seconds = 0;
            if (interval) clearInterval(interval);
            interval = setInterval(function() {
              seconds++;
              self.postMessage({ type: 'tick', seconds: seconds });
            }, 1000);
          } else if (e.data === 'stop') {
            if (interval) clearInterval(interval);
            interval = null;
            seconds = 0;
          }
        };
      `;

      const blob = new Blob([workerCode], { type: 'application/javascript' });
      const workerUrl = URL.createObjectURL(blob);
      this.worker = new Worker(workerUrl);

      this.worker.onmessage = (event) => {
        if (event.data?.type === 'tick') {
          onTick(event.data.seconds);
        }
      };

      this.worker.postMessage('start');
      return true;
    } catch (err) {
      console.warn('Worker timer initialization warning:', err);
      return false;
    }
  }
}

export const backgroundKeepAlive = new BackgroundKeepAliveEngine();
