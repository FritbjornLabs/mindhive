export type TranscriptionMode = 'standard' | 'conservation';

export type MediaType = 'audio' | 'video' | 'image' | 'document' | 'text_note';

export interface VehicleObserved {
  tagNumber: string;         // Exact license plate/tag text or "[Legible/Partially Legible: ABC123]" or "Not Legible"
  color: string;             // e.g. "Silver / Metallic Grey"
  make: string;              // e.g. "Toyota", "Ford", "Honda"
  model: string;             // e.g. "RAV4", "F-150", "Civic"
  bodyStyle: string;         // e.g. "Compact SUV", "Crew Cab Pickup", "4-Door Sedan", "Commercial Semi"
  relativePosition: string;  // e.g. "Directly ahead in center lane, ~25 feet", "Passing on driver left side"
  observableDetails: string; // e.g. "Rear brake lights illuminated, dent on rear passenger quarter-panel, silver roof rails"
  motionState?: string;      // e.g. "Decelerating", "Cruising at constant speed", "Stationary at signal", "Lane changing right"
}

export interface IndividualObserved {
  roleOrPosition: string;     // e.g. "Driver of White Sedan", "Front Passenger of Red SUV", "Pedestrian on Crosswalk"
  visualDescription: string;  // e.g. "Individual wearing neon safety vest and dark baseball cap"
  observableActions: string;  // e.g. "Holding device in right hand, looking down", "Both hands gripping steering wheel", "Stepping off west sidewalk"
}

export interface SignageAndSurroundings {
  type: 'street_sign' | 'traffic_signal' | 'speed_limit' | 'highway_marker' | 'business_sign' | 'lane_marking' | 'weather_lighting';
  exactText: string;          // e.g. "MAIN ST & 5TH AVE", "SPEED LIMIT 35", "EXIT 42A MILE 128"
  locationInFrame: string;    // e.g. "Overhead gantry", "Right corner roadside post", "Directly painted on asphalt"
  statusOrColor?: string;     // e.g. "Solid Green Signal", "Flashing Yellow Arrow", "Double Solid Yellow Lines", "Overcast daylight / Wet asphalt"
}

export interface AcousticSoundEvent {
  id: string;
  timestamp: string; // HH:MM:SS
  soundType: string; // e.g. "Car Horn (Short blast)", "Siren (Emergency)", "Tire Screech / Impact", "Glass Shatter", "Door Slam", "Alarm Beep", "Engine Revving"
  category: 'vehicle' | 'emergency' | 'impact' | 'speech_tone' | 'environmental' | 'court_legal';
  confidence: number; // 0.0 - 1.0
  description: string;
  severity: 'critical' | 'alert' | 'notice' | 'ambient';
}

export interface SituationTelemetry {
  latitude: number | null;
  longitude: number | null;
  altitude: number | null;
  accuracyMeters: number | null;
  speedKmh: number | null;
  headingDegrees: number | null;
  compassDirection?: string | null; // N, NE, E, SE, S, SW, W, NW
  tiltPitch?: number | null; // Device orientation pitch
  tiltRoll?: number | null;  // Device orientation roll
  accelerometerG?: number | null; // Live G-force
  batteryPercentage?: number | null;
  addressLandmark: string | null;
  timestamp: string;
  deviceMotion: 'stationary' | 'walking' | 'in_vehicle' | 'sudden_impact';
  integrityHash: string; // Cryptographic session stamp for legal/evidence integrity
}

export interface TranscriptEntry {
  id: string;
  timestamp: string; // HH:MM:SS format
  speaker: string;   // e.g., "Driver", "Officer", "Passenger", "Speaker 1"
  text: string;
  isUnclear?: boolean;
  confidence?: number;
  speakerRole?: string;
  visualNote?: string; // Visual scene or action observed by smart glass/phone camera
  acousticNote?: string; // Sound/noise heard simultaneously (e.g. [Car Horn], [Siren in distance])
}

export interface AudioSource {
  id: string;
  name: string;
  duration: string; // e.g., "00:14:25" or "Video Log" or "Text Note"
  dateAdded: string;
  type: 'live' | 'upload' | 'text_note' | 'glass_pov' | 'glass_snapshot';
  mediaType?: MediaType;
  transcript: TranscriptEntry[];
  mimeType?: string;
  rawText?: string;
  visualSummary?: string; // Multimodal scene summary from smart glass camera or phone camera
  ocrText?: string;       // Text extracted from video/images/docs
  vehiclesObserved?: VehicleObserved[]; // Extracted car makes, models, colors, tag numbers, and details
  individualsObserved?: IndividualObserved[]; // Extracted descriptions of persons in cars/roadside
  signageAndSurroundings?: SignageAndSurroundings[]; // Street signs, mile markers, signal states
  acousticEvents?: AcousticSoundEvent[]; // Recognized non-speech sounds, sirens, impacts
  telemetry?: SituationTelemetry;        // GPS, motion, time & location evidence stamp
  mediaUrl?: string;      // Blob URL or Base64 data URL for in-app video/audio/image preview
  thumbnailUrl?: string;  // Frame snapshot thumbnail
  fileSize?: string;
  locationTag?: string;   // e.g., "Main St & 5th Ave", "I-95 North Mile 42"
  incidentType?: 'court_hearing' | 'traffic_accident' | 'field_incident' | 'public_encounter' | 'driving_commute' | 'general_memory' | 'workplace_safety' | 'general';
  tags?: string[];        // e.g., ["driving", "traffic", "plate-7xyz123", "gps-stamped"]
  isSelected?: boolean;
  analysisStatus?: 'pending_offline' | 'analyzing' | 'analyzed' | 'failed';
  isOfflineSaved?: boolean;
}

export interface SmartGlassStatus {
  isConnected: boolean;
  modelName: string;
  batteryLevel: number;
  isRecordingVideo: boolean;
  isRecordingAudio: boolean;
  cameraFacing: 'environment' | 'user' | 'dual_pip' | 'dual_split'; // Outward glass/back camera vs front user/driver camera vs Picture-in-Picture vs Side-by-Side Split (~360° view)
  resolution: '720p' | '1080p' | '4k';
  hudVisible: boolean;
  fovGridVisible: boolean;
  thermalStatus: 'normal' | 'warm' | 'conserving';
  storageAvailableMb: number;
  acousticDetectionActive: boolean;
  gpsTrackingActive: boolean;
}

export type RecordingCaptureMode = 'audio_only' | 'dual_split_360' | 'dual_pip' | 'back_camera' | 'front_camera';
export type MicrophoneArrayMode = 'full_omnidirectional' | 'standard_voice';

export interface EvidenceIncidentDossier {
  incidentId: string;
  incidentTitle: string;
  incidentType: 'court_hearing' | 'traffic_accident' | 'field_incident' | 'public_encounter' | 'driving_commute' | 'general_memory' | 'workplace_safety' | 'general';
  dateTimeIso: string;
  locationText: string;
  gpsCoordinates: { lat: number; lng: number; accuracy: number };
  chainOfCustody: {
    recordedByDevice: string;
    integrityHash: string;
    rawDuration: string;
    mediaSourcesCount: number;
  };
  executiveSituationSummary: string; // Strictly factual, no speculation, no hallucinated "accident happened" claims
  vehiclesObserved: VehicleObserved[];
  individualsObserved: IndividualObserved[];
  signageAndSurroundings: SignageAndSurroundings[];
  chronologicalTimeline: Array<{
    timestamp: string;
    type: 'speech' | 'acoustic_noise' | 'visual_scene' | 'telemetry';
    actorOrSource: string;
    description: string;
    significance: 'crucial' | 'supporting' | 'ambient';
  }>;
  acousticEvidenceList: AcousticSoundEvent[];
  identifiedParties: Array<{ nameOrRole: string; statementsSummary: string }>;
  keyFactualFindings: string[];
  recommendedLegalOrFollowupActions: string[];
}

export interface NotebookChatMessage {
  id: string;
  sender?: 'user' | 'assistant';
  role?: 'user' | 'assistant' | 'model';
  text: string;
  timestamp: string;
  sourceReferences?: string[];
}

export interface NotebookMindMapNode {
  id: string;
  label: string;
  category: 'core' | 'driver' | 'witness' | 'vehicle' | 'location' | 'action';
  details?: string;
  notes?: string;
  children?: NotebookMindMapNode[];
  connections: string[];
}

export interface NotebookLMStudioData {
  id?: string;
  title: string;
  caseOrMeetingRef: string;
  createdAt: string;
  updatedAt: string;
  executiveSummary: string;
  keyPoints: string[];
  actionItems: string[];
  entities: Array<{
    name: string;
    type?: string;
    category?: string;
    details?: string;
    description?: string;
    tagNumber?: string;
    vehicleColor?: string;
  }>;
  qaCards: Array<{
    question: string;
    answer: string;
    confidence?: number;
    quoteRef?: string;
    timestampRef?: string;
  }>;
  mindMapNodes?: NotebookMindMapNode[];
  audioPodcastScript?: string;
  audioPodcastBase64?: string;
  chatHistory?: NotebookChatMessage[];
  chatMessages?: NotebookChatMessage[];
  sources: AudioSource[];
  vehiclesObserved?: VehicleObserved[];
  individualsObserved?: IndividualObserved[];
  signageAndSurroundings?: SignageAndSurroundings[];
  acousticEvents?: AcousticSoundEvent[];
}

export interface BatteryState {
  level: number; // 0 to 100
  isCharging: boolean;
  isConservationActive: boolean;
  estimatedHoursRemaining: number;
  cpuThrottled: boolean;
}

export interface AppSettings {
  autoConservationOnLowBattery: boolean; // auto switch at <= 20%
  androidFrameMode: boolean; // toggle visual Android phone wrapper vs full viewport
  theme: 'dark' | 'light' | 'amoled'; // amoled black for battery saver
  sampleRate: number; // e.g. 16000
  keepScreenAwake: boolean; // Screen Wake Lock API to keep screen awake during continuous streams
  autoSaveToMindHiveDownloads: boolean; // Automatically export audio and verbatim logs into Download/MindHive
  lockScreenKeepAlive: boolean; // MediaSession & WebWorker audio background keep-alive for screen-lock immunity
  smartGlassHudEnabled?: boolean; // Heads-Up Display for smart glass viewfinder
  smartGlassAutoSnapshotInterval?: number; // 0 = off, or seconds between scene snapshots
  carBluetoothSafeMode?: boolean; // When true: Video-only mode, disables mic capture, silent audio playback, and mediaSession takeover to protect car radio/music
}

export interface VisionObservation {
  id: string;
  timestamp: string; // HH:MM:SS
  cameraMode?: 'dual_split_360' | 'environment' | 'user';
  summary: string;
  surroundingsDescription?: string;
  detectedObjects: string[];
  tagNumbers?: string[];
  signageText?: string[];
  individualsObserved?: string[];
  vehiclesObserved?: VehicleObserved[];
  audioTranscript?: string;
  acousticEvents?: string[];
  potentialHazards?: string[];
  gpsLocation?: string;
  syncedToCloud?: boolean;
  confidence?: number;
  isLocalFallback?: boolean;
}

export type ActiveTabType = 'capture' | 'vault';

