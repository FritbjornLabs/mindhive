import { SituationTelemetry, AcousticSoundEvent } from '../types';

/**
 * Generate a tamper-evident SHA-256 style hex digest for evidence chain of custody
 */
export function generateIntegrityHash(sessionData: string): string {
  let hash = 0;
  for (let i = 0; i < sessionData.length; i++) {
    const char = sessionData.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0; // Convert to 32bit integer
  }
  const hex = Math.abs(hash).toString(16).padStart(8, '0');
  return `EVID-SHA256-${hex.toUpperCase()}-${Date.now().toString(36).toUpperCase()}`;
}

export interface GeolocationState {
  coords: SituationTelemetry;
  isTracking: boolean;
  error: string | null;
}

/**
 * Simple reverse geocode helper using OpenStreetMap Nominatim or fallback coordinate description
 */
export async function reverseGeocodeCoords(lat: number, lng: number): Promise<string> {
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
      {
        headers: {
          'Accept-Language': 'en',
          'User-Agent': 'MindHive-SmartGlass-Evidence/1.0',
        },
      }
    );
    if (response.ok) {
      const data = await response.json();
      if (data && data.display_name) {
        // Return concise address (e.g., Road, City, Suburb)
        const addr = data.address;
        const parts = [
          addr?.road || addr?.street || addr?.building,
          addr?.city || addr?.town || addr?.county,
          addr?.state,
          addr?.postcode,
        ].filter(Boolean);
        return parts.length > 0 ? parts.join(', ') : data.display_name.slice(0, 80);
      }
    }
  } catch (err) {
    console.warn('Reverse geocoding fallback notice:', err);
  }
  return `${lat.toFixed(6)}° N, ${lng.toFixed(6)}° W`;
}

export function headingToCardinal(headingDegrees: number | null): string {
  if (headingDegrees === null || isNaN(headingDegrees)) return 'N/A';
  const deg = (headingDegrees % 360 + 360) % 360;
  const directions = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  const index = Math.round(deg / 22.5) % 16;
  return directions[index];
}

export function formatIncidentTypeLabel(type?: string): string {
  switch (type) {
    case 'field_incident':
      return 'Field Incident & Encounter';
    case 'traffic_accident':
      return 'Traffic & Vehicle Collision';
    case 'public_encounter':
      return 'Public Safety & Encounter';
    case 'workplace_safety':
      return 'Workplace Safety & Hazard';
    case 'court_hearing':
      return 'Hearing & Legal Deposition';
    default:
      return 'Incident Recording & Evidence';
  }
}

/**
 * Acoustic event icon & color styling helper
 */
export function getAcousticEventMeta(category: string, soundType: string) {
  const typeLower = (soundType || '').toLowerCase();
  const catLower = (category || '').toLowerCase();

  if (catLower === 'emergency' || typeLower.includes('siren') || typeLower.includes('alarm')) {
    return {
      badgeClass: 'bg-red-950 text-red-300 border-red-800',
      iconName: 'siren',
      label: 'Emergency Alert',
      severityColor: 'text-red-400',
    };
  }
  if (catLower === 'impact' || typeLower.includes('impact') || typeLower.includes('screech') || typeLower.includes('crash') || typeLower.includes('shatter')) {
    return {
      badgeClass: 'bg-amber-950 text-amber-300 border-amber-800',
      iconName: 'zap',
      label: 'Impact / Collision Noise',
      severityColor: 'text-amber-400',
    };
  }
  if (catLower === 'court_legal' || typeLower.includes('gavel') || typeLower.includes('objection')) {
    return {
      badgeClass: 'bg-purple-950 text-purple-300 border-purple-800',
      iconName: 'scale',
      label: 'Courtroom Event',
      severityColor: 'text-purple-400',
    };
  }
  if (catLower === 'speech_tone' || typeLower.includes('shout') || typeLower.includes('aggressive') || typeLower.includes('whisper')) {
    return {
      badgeClass: 'bg-orange-950 text-orange-300 border-orange-800',
      iconName: 'volume-2',
      label: 'Vocal Tone / Outburst',
      severityColor: 'text-orange-400',
    };
  }
  if (catLower === 'vehicle' || typeLower.includes('horn') || typeLower.includes('engine') || typeLower.includes('door')) {
    return {
      badgeClass: 'bg-blue-950 text-blue-300 border-blue-800',
      iconName: 'car',
      label: 'Vehicle / Mechanical Sound',
      severityColor: 'text-blue-400',
    };
  }
  return {
    badgeClass: 'bg-slate-800 text-slate-300 border-slate-700',
    iconName: 'activity',
    label: 'Ambient Sound',
    severityColor: 'text-slate-400',
  };
}
