/**
 * MindHive Camera Compatibility Engine
 * Optimized for Android 10/11/12+ & older devices with single-ISP hardware constraints,
 * multi-lens re-enumeration, and progressive constraint fallbacks.
 */

export interface CameraDeviceInfo {
  deviceId: string;
  label: string;
  facing: 'environment' | 'user' | 'unknown';
  isFront: boolean;
  isBack: boolean;
}

export type VideoResolutionTier = '360p' | '480p' | '720p';

/**
 * Classifies camera device based on label or deviceId
 */
export function classifyCameraDevice(device: MediaDeviceInfo, index: number): CameraDeviceInfo {
  const label = (device.label || '').toLowerCase();
  let facing: 'environment' | 'user' | 'unknown' = 'unknown';
  let isFront = false;
  let isBack = false;

  if (
    label.includes('front') ||
    label.includes('user') ||
    label.includes('selfie') ||
    label.includes('facing 0') || // Some Android OEM HALs
    label.includes('facing front')
  ) {
    facing = 'user';
    isFront = true;
  } else if (
    label.includes('back') ||
    label.includes('rear') ||
    label.includes('environment') ||
    label.includes('facing 1') ||
    label.includes('facing back') ||
    label.includes('camera2 0') ||
    label.includes('camera 0')
  ) {
    facing = 'environment';
    isBack = true;
  }

  // Generate a clean, descriptive display label
  let displayLabel = device.label;
  if (!displayLabel) {
    displayLabel = `Camera ${index + 1} (${device.deviceId.slice(0, 6)}...)`;
  } else {
    // Add clear badges if not obvious
    if (isFront && !displayLabel.includes('Front')) {
      displayLabel = `🤳 Front / Cabin - ${displayLabel}`;
    } else if (isBack && !displayLabel.includes('Back') && !displayLabel.includes('Rear')) {
      displayLabel = `🚗 Back / Road - ${displayLabel}`;
    }
  }

  return {
    deviceId: device.deviceId,
    label: displayLabel,
    facing,
    isFront,
    isBack,
  };
}

/**
 * Enumerates all video input devices with auto-classification
 */
export async function enumerateVideoDevices(): Promise<CameraDeviceInfo[]> {
  try {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) {
      return [];
    }
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videoInputs = devices.filter((d) => d.kind === 'videoinput');
    return videoInputs.map((d, idx) => classifyCameraDevice(d, idx));
  } catch (err) {
    console.warn('Camera device enumeration note:', err);
    return [];
  }
}

/**
 * Safely stops all tracks in a MediaStream and releases hardware lock on Android
 */
export function stopStreamTracks(stream: MediaStream | null | undefined) {
  if (!stream) return;
  try {
    stream.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch (e) {}
    });
  } catch (e) {}
}

export interface CameraStreamOptions {
  facing: 'environment' | 'user';
  deviceId?: string | null;
  resolution?: VideoResolutionTier;
  isLegacyMode?: boolean;
}

/**
 * Progressively attempts to acquire a camera stream with multi-level fallbacks.
 * Prevents OverconstrainedError and hardware lock crashes on Android 12.
 */
export async function getSafeCameraStream(options: CameraStreamOptions): Promise<MediaStream> {
  const { facing, deviceId, resolution = '480p', isLegacyMode = false } = options;

  if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Camera hardware access is not supported in this browser.');
  }

  // Dimensions
  let width = 640;
  let height = 480;
  if (resolution === '720p' && !isLegacyMode) {
    width = 1280;
    height = 720;
  } else if (resolution === '360p' || isLegacyMode) {
    width = 640;
    height = 360;
  }

  // Attempt 1: Strict deviceId if explicitly selected by the user
  if (deviceId) {
    try {
      return await navigator.mediaDevices.getUserMedia({
        video: {
          deviceId: { exact: deviceId },
          width: { ideal: width },
          height: { ideal: height },
          frameRate: { ideal: 24, max: 30 },
        },
        audio: false,
      });
    } catch (err1) {
      console.warn(`DeviceId ${deviceId} strict acquisition failed, falling back to facingMode:`, err1);
    }
  }

  // Attempt 2: Ideal facingMode with ideal dimensions (W3C standard for Android)
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facing },
        width: { ideal: width },
        height: { ideal: height },
        frameRate: { ideal: 24, max: 30 },
      },
      audio: false,
    });
  } catch (err2) {
    console.warn(`Ideal facingMode ${facing} with dimensions failed, trying loose facingMode:`, err2);
  }

  // Attempt 3: Loose facingMode without dimension constraints (handles older Android 12 Camera HALs)
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: facing,
      },
      audio: false,
    });
  } catch (err3) {
    console.warn(`Loose facingMode ${facing} failed, trying generic video constraint:`, err3);
  }

  // Attempt 4: Absolute basic fallback
  return await navigator.mediaDevices.getUserMedia({
    video: true,
    audio: false,
  });
}

/**
 * Checks supported MediaRecorder MIME types on Android devices
 */
export function getSafeRecorderMimeType(isVideo: boolean = true): string {
  if (typeof MediaRecorder === 'undefined') return isVideo ? 'video/webm' : 'audio/webm';

  if (isVideo) {
    const videoMimes = [
      'video/mp4;codecs=avc1,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp8,opus',
      'video/webm;codecs=vp8',
      'video/webm',
    ];
    for (const mime of videoMimes) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      } catch (e) {}
    }
    return 'video/webm';
  } else {
    const audioMimes = [
      'audio/webm;codecs=opus',
      'audio/webm',
      'audio/mp4',
      'audio/aac',
      'audio/ogg;codecs=opus',
    ];
    for (const mime of audioMimes) {
      try {
        if (MediaRecorder.isTypeSupported(mime)) return mime;
      } catch (e) {}
    }
    return 'audio/webm';
  }
}
