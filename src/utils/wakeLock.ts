// Screen Wake Lock & Display Sleep Prevention Engine
// Supports Native Screen Wake Lock API + Fallback HTML5 Micro-Video Loop for older Android/iOS browsers

class ScreenWakeLockEngine {
  private sentinel: any = null;
  private fallbackVideo: HTMLVideoElement | null = null;
  private activeReasons = new Set<string>();
  private isListeningVisibility = false;

  constructor() {
    if (typeof document !== 'undefined') {
      this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
    }
  }

  /**
   * Request screen wake lock for a given reason (e.g., 'smart_glass_viewfinder', 'recording')
   */
  public async acquire(reason = 'default'): Promise<boolean> {
    this.activeReasons.add(reason);

    if (!this.isListeningVisibility && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
      this.isListeningVisibility = true;
    }

    return await this.applyWakeLock();
  }

  /**
   * Release wake lock for a specific reason
   */
  public release(reason = 'default') {
    this.activeReasons.delete(reason);

    if (this.activeReasons.size === 0) {
      this.stopAll();
    }
  }

  /**
   * Release all wake locks unconditionally
   */
  public releaseAll() {
    this.activeReasons.clear();
    this.stopAll();
  }

  private async applyWakeLock(): Promise<boolean> {
    if (this.activeReasons.size === 0) return false;

    // 1. Try Native Screen Wake Lock API
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      try {
        if (!this.sentinel || this.sentinel.released) {
          this.sentinel = await (navigator as any).wakeLock.request('screen');
          this.sentinel.addEventListener('release', () => {
            this.sentinel = null;
            // If reasons still exist and document is visible, retry
            if (this.activeReasons.size > 0 && typeof document !== 'undefined' && document.visibilityState === 'visible') {
              setTimeout(() => this.applyWakeLock(), 1000);
            }
          });
        }
        return true;
      } catch (err) {
        console.warn('Native Screen Wake Lock request note:', err);
      }
    }

    // 2. Fallback: Invisible HTML5 video playback loop for older Android / iOS browsers
    return this.startFallbackVideo();
  }

  private startFallbackVideo(): boolean {
    if (typeof document === 'undefined') return false;

    try {
      if (!this.fallbackVideo) {
        const video = document.createElement('video');
        video.setAttribute('playsinline', '');
        video.setAttribute('muted', '');
        video.setAttribute('loop', '');
        video.style.position = 'fixed';
        video.style.left = '-9999px';
        video.style.top = '-9999px';
        video.style.width = '1px';
        video.style.height = '1px';
        video.style.opacity = '0.001';
        video.style.pointerEvents = 'none';
        video.muted = true;
        video.loop = true;

        // Tiny 1-frame silent WebM/MP4 data URI to trick the mobile browser into keeping screen awake
        video.src =
          'data:video/webm;base64,GkXfo0AgQoaBAUL3gQFC8oEEQvOBCEKCQAR3ZWJtQoeBAkKFgQIYU4BnAQAAAAAAABwEUmlkUGF0aEluZm8WcGF0aGV4ZGVmYXVsdC9tb3ZpZS53ZWJtVl9WUDgBAAAAAAAAUIdQcml2YXRlRGF0YQEA';

        document.body.appendChild(video);
        this.fallbackVideo = video;
      }

      const playPromise = this.fallbackVideo.play();
      if (playPromise !== undefined) {
        playPromise.catch((err) => {
          console.warn('Fallback video wake lock note (waiting for user touch):', err);
        });
      }
      return true;
    } catch (e) {
      console.warn('Fallback video error:', e);
      return false;
    }
  }

  private stopAll() {
    if (this.sentinel) {
      try {
        this.sentinel.release();
      } catch (e) {}
      this.sentinel = null;
    }

    if (this.fallbackVideo) {
      try {
        this.fallbackVideo.pause();
        if (this.fallbackVideo.parentNode) {
          this.fallbackVideo.parentNode.removeChild(this.fallbackVideo);
        }
      } catch (e) {}
      this.fallbackVideo = null;
    }

    if (this.isListeningVisibility && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
      this.isListeningVisibility = false;
    }
  }

  private handleVisibilityChange = async () => {
    if (this.activeReasons.size > 0 && typeof document !== 'undefined' && document.visibilityState === 'visible') {
      await this.applyWakeLock();
    }
  };
}

export const screenWakeLock = new ScreenWakeLockEngine();
