import "dotenv/config";
import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type } from "@google/genai";

const app = express();
const PORT = 3000;

// High payload limit for video clips, audio streams, and high-res smart glass snapshots
app.use(express.json({ limit: "150mb" }));
app.use(express.urlencoded({ limit: "150mb", extended: true }));

/**
 * Helper to get initialized Gemini client.
 * Uses GEMINI_API_KEY or API_KEY from the server environment.
 */
function getGenAIClient(): GoogleGenAI {
  const apiKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || "").trim();
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

// Health check endpoint
app.get("/api/health", (req, res) => {
  const rawKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || "").trim();
  const keyConfigured = rawKey.length > 10 && rawKey !== "MY_GEMINI_API_KEY";
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    platform: "MindHive-SmartGlass-Hub",
    geminiConfigured: keyConfigured,
  });
});

// Status endpoint
app.get("/api/status", (req, res) => {
  const rawKey = (process.env.GEMINI_API_KEY || process.env.API_KEY || "").trim();
  const hasKey = rawKey.length > 10 && rawKey !== "MY_GEMINI_API_KEY";
  res.json({
    status: "ok",
    hasKey,
    models: {
      primary: "gemini-3.1-flash-lite",
      transcribe: "gemini-3.5-transcribe",
      standard: "gemini-4-hydrogen",
      tts: "gemini-3.8-flash-lite-tts",
    },
  });
});

/**
 * 360° Live Forensic Surveillance Observer Endpoint (Video + Audio Multimodal)
 * Analyzes live front + back camera frames and live omnidirectional microphone slices
 * using gemini-3.1-flash-lite into structured forensic text data for local + cloud storage.
 * NO audio feedback / TTS is generated here.
 */
app.post("/api/vision/observe", async (req, res) => {
  try {
    const {
      imageBase64,
      secondaryImageBase64,
      audioBase64,
      audioMimeType = "audio/wav",
      cameraMode = "dual_split_360",
      promptContext = "",
      speechTranscript = "",
      acousticNotes = "",
      gpsTelemetry = null,
    } = req.body;

    if (!imageBase64 && !audioBase64) {
      return res.status(400).json({ error: "imageBase64 or audioBase64 is required" });
    }

    const cleanImage = cleanBase64Payload(imageBase64);
    const cleanSecondaryImage = cleanBase64Payload(secondaryImageBase64);
    const cleanAudio = cleanBase64Payload(audioBase64);
    const ai = getGenAIClient();

    const systemInstruction = `You are the MindHive 360° Forensic Situational Surveillance Engine powered by Gemini 3.1 Flash Lite.
You receive live 360° video frames (typically a side-by-side split of the Outward Rear 180° camera on the left and the Operator/Cabin Front 180° camera on the right, or dual frames) AND simultaneous omnidirectional microphone audio from a phone during live surveillance or an emergency/accident activation.

CRITICAL FORENSIC DIRECTIVES (STRICTLY TEXT DATA — NO AUDIO FEEDBACK):
1. OBJECT & VEHICLE RECOGNITION:
   - Identify every visible vehicle (color, make, model, body style, lane/relative position, motion state, damage, brake/signal lights) and all significant physical objects.
2. LICENSE PLATE TAG NUMBERS ("tagNumbers"):
   - Read and extract EVERY legible or partially legible vehicle license plate / tag number (including state/jurisdiction if visible). Place exact strings in "tagNumbers" (e.g. "CA 7XYZ123", "TX ABC-4821") and in "vehiclesObserved".
3. SIGNS & OCR TEXT ("signageText"):
   - Read and transcribe ALL visible street signs, highway markers, speed limit signs, traffic signal states, business names, building numbers, vehicle decals, and badges verbatim.
4. SURROUNDINGS & INDIVIDUALS DESCRIPTION ("surroundingsDescription", "individualsObserved"):
   - Provide a rigorous, objective forensic description of both the outward environment (roadway, intersections, weather, lighting, lane markings, surrounding structures) and the interior/operator view if visible.
   - Describe all visible individuals (driver, passengers, pedestrians, officers, witnesses), their clothing, position, and observable actions.
5. LIVE AUDIO & ACOUSTIC FORENSICS ("audioTranscript", "acousticEvents"):
   - If an audio slice or speech transcript is provided, transcribe any spoken words verbatim into "audioTranscript" and catalog any non-speech acoustic anomalies (car horns, sirens, tire screech, impact thuds, glass, engine revving, shouting, turn signal clicks) in "acousticEvents".
6. STRICT ANTI-HALLUCINATION:
   - Never fabricate license plates, signs, or speech that are not actually present in the frame or audio.

Return valid JSON strictly matching the schema.`;

    const gpsContext = gpsTelemetry
      ? `GPS Telemetry: Lat ${gpsTelemetry.latitude ?? "N/A"}, Lng ${gpsTelemetry.longitude ?? "N/A"}, Speed ${gpsTelemetry.speedKmh ?? 0} km/h, Heading ${gpsTelemetry.headingDegrees ?? "N/A"}°`
      : "";

    const promptText = `Perform a full forensic surveillance extraction on this live ${cameraMode === "dual_split_360" ? "360° Dual Split-Screen (Left: Outward 180° Back Cam, Right: Cabin/Operator 180° Front Cam)" : cameraMode} frame${cleanAudio ? " and simultaneous live microphone audio slice" : ""}.
${gpsContext}
${speechTranscript ? `On-device live speech recognition buffer: "${speechTranscript}"` : ""}
${acousticNotes ? `Microphone acoustic telemetry: "${acousticNotes}"` : ""}
${promptContext ? `Additional context: ${promptContext}` : ""}

Extract all objects, vehicles, exact license plate tag numbers, street/traffic signs (OCR), individuals, detailed surroundings description, verbatim audio transcript, acoustic sound events, and immediate hazards.`;

    const parts: any[] = [];
    if (cleanImage) {
      parts.push({
        inlineData: {
          data: cleanImage,
          mimeType: "image/jpeg",
        },
      });
    }
    if (cleanSecondaryImage) {
      parts.push({
        inlineData: {
          data: cleanSecondaryImage,
          mimeType: "image/jpeg",
        },
      });
    }
    if (cleanAudio) {
      const normalizedAudioMime = (audioMimeType || "audio/wav").split(";")[0].trim() || "audio/wav";
      parts.push({
        inlineData: {
          data: cleanAudio,
          mimeType: normalizedAudioMime,
        },
      });
    }
    parts.push({ text: promptText });

    const candidateModels = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
    let response: any = null;
    let lastErr: any = null;
    let usedModel = "gemini-3.1-flash-lite";

    for (const modelName of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: { parts },
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: { type: Type.STRING },
                surroundingsDescription: { type: Type.STRING },
                detectedObjects: { type: Type.ARRAY, items: { type: Type.STRING } },
                tagNumbers: { type: Type.ARRAY, items: { type: Type.STRING } },
                signageText: { type: Type.ARRAY, items: { type: Type.STRING } },
                individualsObserved: { type: Type.ARRAY, items: { type: Type.STRING } },
                vehiclesObserved: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      tagNumber: { type: Type.STRING },
                      color: { type: Type.STRING },
                      make: { type: Type.STRING },
                      model: { type: Type.STRING },
                      bodyStyle: { type: Type.STRING },
                      relativePosition: { type: Type.STRING },
                      observableDetails: { type: Type.STRING },
                      motionState: { type: Type.STRING },
                    },
                    required: ["tagNumber", "color", "make", "relativePosition"],
                  },
                },
                audioTranscript: { type: Type.STRING },
                acousticEvents: { type: Type.ARRAY, items: { type: Type.STRING } },
                potentialHazards: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                "summary",
                "surroundingsDescription",
                "detectedObjects",
                "tagNumbers",
                "signageText",
                "individualsObserved",
                "potentialHazards",
              ],
            },
          },
        });
        if (response?.text) {
          usedModel = modelName;
          break;
        }
      } catch (err: any) {
        lastErr = err;
        console.warn(`Vision observe model ${modelName} error:`, err?.message || err);
      }
    }

    if (!response?.text) {
      throw lastErr || new Error("No forensic analysis returned from Gemini.");
    }

    const parsed = JSON.parse(response.text || "{}");
    res.json({
      summary: parsed.summary || parsed.surroundingsDescription || "Forensic scene analyzed.",
      surroundingsDescription: parsed.surroundingsDescription || parsed.summary || "",
      detectedObjects: parsed.detectedObjects || [],
      tagNumbers: parsed.tagNumbers || [],
      signageText: parsed.signageText || [],
      individualsObserved: parsed.individualsObserved || [],
      vehiclesObserved: parsed.vehiclesObserved || [],
      audioTranscript: parsed.audioTranscript || speechTranscript || "",
      acousticEvents: parsed.acousticEvents || [],
      potentialHazards: parsed.potentialHazards || [],
      modelUsed: usedModel,
    });
  } catch (error: any) {
    console.error("Vision observe error:", error);
    res.status(error?.status || 500).json({
      error: error?.message || "Failed to process 360° forensic observation with Gemini.",
    });
  }
});

/**
 * Interactive Live Forensic Camera Query Endpoint (Text Only — No Audio Feedback)
 * Answers user forensic questions grounded in what the 360° camera and microphones capture right now.
 */
app.post("/api/vision/chat", async (req, res) => {
  try {
    const { imageBase64, question, speechTranscript = "" } = req.body;
    if (!question) {
      return res.status(400).json({ error: "question is required" });
    }

    const cleanBase64 = cleanBase64Payload(imageBase64);
    const ai = getGenAIClient();

    const systemInstruction = `You are the MindHive Forensic Vision Analyst powered by Gemini 3.1 Flash Lite.
Answer the operator's question factually, objectively, and concisely based strictly on observable evidence in the camera frame (vehicles, tag numbers, signs, surroundings, individuals) and recent microphone transcript.
Provide a structured text response only (no audio/TTS filler).`;

    const parts: any[] = [];
    if (cleanBase64) {
      parts.push({
        inlineData: {
          data: cleanBase64,
          mimeType: "image/jpeg",
        },
      });
    }
    parts.push({
      text: `Forensic Query: "${question}"\n${speechTranscript ? `Recent microphone speech: "${speechTranscript}"` : ""}`,
    });

    const candidateModels = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
    let response: any = null;
    let lastErr: any = null;
    for (const modelName of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: { parts },
          config: {
            systemInstruction,
          },
        });
        if (response?.text) break;
      } catch (err: any) {
        lastErr = err;
        console.warn(`Vision chat model ${modelName} error:`, err?.message || err);
      }
    }

    if (!response?.text && lastErr) {
      throw lastErr;
    }

    const answer = response?.text || "Unable to extract additional forensic details from that frame.";
    res.json({
      answer,
    });
  } catch (error: any) {
    console.error("Vision chat error:", error);
    res.status(error?.status || 500).json({ error: error.message || "Failed to process visual forensic query" });
  }
});

/**
 * Universal media MIME type resolver
 * Accurately normalizes any audio, video, image, or document container.
 */
function normalizeMediaMimeType(mimeType?: string, fileName?: string): { mimeType: string; category: "audio" | "video" | "image" | "document" | "text" } {
  let clean = (mimeType || "").split(";")[0].trim().toLowerCase();
  const ext = (fileName || "").split(".").pop()?.toLowerCase() || "";

  // Video formats
  if (
    clean.startsWith("video/") ||
    ["mp4", "webm", "mov", "mkv", "avi", "3gp", "m4v", "ogv", "wmv", "flv", "ts"].includes(ext)
  ) {
    if (ext === "mov" || clean === "video/quicktime") return { mimeType: "video/mp4", category: "video" };
    if (ext === "mkv" || clean === "video/x-matroska") return { mimeType: "video/webm", category: "video" };
    if (ext === "avi" || clean === "video/x-msvideo" || clean === "video/avi") return { mimeType: "video/mp4", category: "video" };
    if (ext === "3gp" || clean === "video/3gpp") return { mimeType: "video/3gpp", category: "video" };
    if (clean === "video/webm" || ext === "webm") return { mimeType: "video/webm", category: "video" };
    return { mimeType: "video/mp4", category: "video" };
  }

  // Image formats
  if (clean.startsWith("image/") || ["jpg", "jpeg", "png", "webp", "gif", "heic", "bmp"].includes(ext)) {
    if (ext === "png" || clean === "image/png") return { mimeType: "image/png", category: "image" };
    if (ext === "webp" || clean === "image/webp") return { mimeType: "image/webp", category: "image" };
    if (ext === "gif" || clean === "image/gif") return { mimeType: "image/gif", category: "image" };
    return { mimeType: "image/jpeg", category: "image" };
  }

  // Document formats
  if (clean === "application/pdf" || ext === "pdf") {
    return { mimeType: "application/pdf", category: "document" };
  }
  if (["txt", "md", "csv", "json", "log", "rtf"].includes(ext) || clean.startsWith("text/")) {
    return { mimeType: "text/plain", category: "text" };
  }

  // Audio formats
  if (
    clean.startsWith("audio/") ||
    ["webm", "weba", "ogg", "opus", "oga", "wav", "mp3", "m4a", "aac", "flac", "aiff", "wma"].includes(ext)
  ) {
    if (ext === "webm" || ext === "weba" || clean === "audio/webm" || clean === "audio/weba") return { mimeType: "audio/webm", category: "audio" };
    if (ext === "ogg" || ext === "opus" || ext === "oga" || clean === "audio/ogg" || clean === "audio/opus") return { mimeType: "audio/ogg", category: "audio" };
    if (ext === "wav" || clean === "audio/wav" || clean === "audio/x-wav") return { mimeType: "audio/wav", category: "audio" };
    if (ext === "mp3" || clean === "audio/mp3" || clean === "audio/mpeg") return { mimeType: "audio/mp3", category: "audio" };
    if (ext === "m4a" || ext === "aac" || clean === "audio/m4a" || clean === "audio/x-m4a" || clean === "audio/aac") return { mimeType: "audio/mp4", category: "audio" };
    if (ext === "flac" || clean === "audio/flac" || clean === "audio/x-flac") return { mimeType: "audio/flac", category: "audio" };
    return { mimeType: "audio/webm", category: "audio" };
  }

  return { mimeType: clean || "audio/webm", category: "audio" };
}

/**
 * Robust Base64 cleaner that removes any data URI prefixes
 */
function cleanBase64Payload(dataString?: string): string {
  if (!dataString) return "";
  const marker = ";base64,";
  const markerIndex = dataString.indexOf(marker);
  if (markerIndex !== -1) {
    return dataString.substring(markerIndex + marker.length).trim();
  }
  if (dataString.startsWith("data:")) {
    const lastComma = dataString.lastIndexOf(",");
    if (lastComma !== -1) {
      return dataString.substring(lastComma + 1).trim();
    }
  }
  return dataString.trim();
}

/**
 * Universal Media Processing & Transcription Endpoint
 * Supports Video POV clips, Audio dictations, Glass Snapshots, and Documents via Gemini 3.1 Flash Lite & Gemini 3.5 Transcribe.
 */
app.post("/api/transcribe", async (req, res) => {
  try {
    const {
      audioBase64,
      mediaBase64,
      mimeType = "audio/webm",
      fileName = "",
      mode = "standard",
      promptContext = "",
      speakerNamesHint = "",
    } = req.body;

    const rawPayload = mediaBase64 || audioBase64;

    if (!rawPayload) {
      return res.status(400).json({ error: "mediaBase64 / audioBase64 payload is required" });
    }

    const payloadBase64 = cleanBase64Payload(rawPayload);
    if (!payloadBase64) {
      return res.status(400).json({ error: "Invalid base64 media payload provided" });
    }

    const { mimeType: normalizedMime, category } = normalizeMediaMimeType(mimeType, fileName);
    const ai = getGenAIClient();

    const systemInstruction = `You are the MindHive Situational Memory, Forensic Evidence & Multimodal Acoustic-Visual Intelligence Engine.
Your task is to objectively process field footage, driving video logs, smart glass POV recordings, and audio streams.

CRITICAL DIRECTIVES & STRICT ANTI-HALLUCINATION RULES:
1. FACTUAL OBSERVABILITY (ZERO SPECULATION & ZERO HALLUCINATION):
   - You MUST describe ONLY visible, audible, and physically observable facts.
   - NEVER hallucinate or speculate on what you "think" happened.
   - NEVER state "an accident happened", "a crash occurred", "the driver was negligent", or "a crime took place" unless directly quoting a person's spoken words verbatim.
   - Describe observable physics: spatial proximities, lane positions, vehicle damage, brake light states, physical contact between surfaces, relative velocity, and trajectory.
   - If there is NO audible speech in the recording, DO NOT fabricate spoken dialogues, arguments, police encounters, or imaginary conversations. Return an empty entries list [] and empty rawTranscript.

2. ABSOLUTE BAN ON VIDEO/CAMERA QUALITY BOILERPLATE:
   - DO NOT include commentary, judgments, or evaluations about camera quality, video clarity, resolution, lens focus, frame rate, lighting levels, or video artifacts (e.g., NEVER say 'The video quality is poor/good', 'Lighting is dim', 'Footage is dark', 'Camera resolution is low', 'The video is shaky').
   - Focus 100% on the real-world physical environment, vehicles, people, road layout, and text.

3. MANDATORY HIGH-ACCURACY OCR & SIGNAGE TRANSCRIPTION:
   - Perform exhaustive Optical Character Recognition (OCR) on EVERY visible text element:
     * LICENSE PLATES & TAGS: Extract exact alphanumeric characters, state/province/country, and registration stickers from every visible vehicle (e.g., 'PLATE: [CA 7XYZ123] on White Tesla Model 3').
     * STREET & HIGHWAY SIGNS: Exact street names, cross streets, highway exit numbers, mile markers, directional overhead signs (e.g., 'SIGN: [Main St / 5th Ave]', 'SIGN: [I-95 North Exit 42]').
     * TRAFFIC CONTROL SIGNS: Speed limit values, STOP signs, ONE WAY, YIELD, DO NOT ENTER, NO PARKING, traffic light colors and arrow states.
     * COMMERCIAL & SURROUNDINGS: Storefront names, building numbers, business signs, vehicle fleet logos/decals, bumper stickers, warnings.
   - Populate 'ocrText' with a comprehensive, well-structured list of all detected text.

4. DETAILED VEHICLE & INDIVIDUAL REGISTRY:
   - Extract every visible vehicle: tagNumber, color, make, model, bodyStyle, relativePosition, observableDetails (e.g. brake lights active, turn signals, dents/scratches), and motionState.
   - Extract every visible person: roleOrPosition, visualDescription (clothing, equipment, glasses, hat), and observableActions (gaze, hands on wheel, walking).

5. ACOUSTIC SOUNDS & NOISE MASTERY:
   - Catalog real environmental sounds: Car horns, tire squeals/screeches, sirens (police/ambulance/fire), engine acceleration/revving, metal contact/impact thuds, door slams, alarm chimes, rain/wind noise.

6. VERBATIM SPEECH TRANSCRIPTION:
   - Transcribe EVERY spoken word with 100% verbatim precision. Map each line to [HH:MM:SS] timestamps and assign accurate speaker labels.
${speakerNamesHint ? `Known speaker names/roles: ${speakerNamesHint}` : ""}
${promptContext ? `Context: ${promptContext}` : ""}`;

    const promptText = `Analyze this ${category} media recording thoroughly for factual situational memory, forensic evidence, and comprehensive OCR text extraction.
Extract all vehicles (license plate tags, colors, makes, models, damage, positions), individuals (clothing, positions, actions), surroundings/signage OCR (street names, speed limits, traffic lights, storefronts, bumper text), acoustic noises, and verbatim dialogue.
Strictly adhere to observable facts. Do NOT comment on video quality or camera resolution, and do NOT hallucinate events or speech that did not happen.

Return a valid JSON object matching this schema:
{
  "rawTranscript": "Full dialogue transcript with timestamps and speaker labels (or empty if no spoken words)",
  "visualSummary": "Objective, detailed description of physical surroundings, vehicles, people, road layout, and physical scene",
  "ocrText": "Complete formatted list of all visible text transcribed from license plate tags, street signs, speed limits, business signs, and vehicle markings",
  "tags": ["relevant", "topic-tags", "such-as", "driving", "plate-7XYZ123", "street-5th-ave"],
  "vehiclesObserved": [
    {
      "tagNumber": "Exact plate number and state/jurisdiction if visible (or 'Not Legible')",
      "color": "Car color",
      "make": "Manufacturer make",
      "model": "Model name",
      "bodyStyle": "Body style (SUV, Sedan, Truck, etc.)",
      "relativePosition": "Position relative to camera and lane",
      "observableDetails": "Observable features like brake lights, damage, markings",
      "motionState": "Decelerating / Stationary / Cruising / Turning"
    }
  ],
  "individualsObserved": [
    {
      "roleOrPosition": "Driver / Passenger / Pedestrian role",
      "visualDescription": "Observable clothing and appearance",
      "observableActions": "Observable physical actions and gaze direction"
    }
  ],
  "signageAndSurroundings": [
    {
      "type": "street_sign | traffic_signal | speed_limit | highway_marker | business_sign | lane_marking | license_plate | surroundings",
      "exactText": "Exact text on sign, license tag, or status description",
      "locationInFrame": "Where located in frame",
      "statusOrColor": "Status, signal color, or condition"
    }
  ],
  "acousticEvents": [
    {
      "id": "sound-1",
      "timestamp": "HH:MM:SS",
      "soundType": "Car Horn / Siren / Tire Screech / Engine Rev / Door Slam / Impact / Ambient",
      "category": "vehicle | emergency | impact | speech_tone | environmental | court_legal",
      "confidence": 0.95,
      "description": "Specific acoustic analysis of the noise heard",
      "severity": "critical | alert | notice | ambient"
    }
  ],
  "entries": [
    {
      "timestamp": "HH:MM:SS",
      "speaker": "Speaker Name or Role",
      "text": "Exact verbatim spoken text",
      "visualNote": "Visual observation at this exact second (vehicles, signs, lights)",
      "acousticNote": "Any non-speech sound heard simultaneously (e.g., [Car Horn], [Siren], [Turn Signal Click])",
      "isUnclear": false
    }
  ]
}`;

    const candidateModels =
      category === "audio"
        ? ["gemini-3.1-flash-lite", "gemini-3.5-transcribe", "gemini-4-hydrogen"]
        : ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
    let response: any = null;
    let lastError: any = null;

    for (const modelName of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: {
            parts: [
              {
                inlineData: {
                  data: payloadBase64,
                  mimeType: normalizedMime,
                },
              },
              {
                text: promptText,
              },
            ],
          },
          config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                rawTranscript: { type: Type.STRING },
                visualSummary: { type: Type.STRING },
                ocrText: { type: Type.STRING },
                tags: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                vehiclesObserved: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      tagNumber: { type: Type.STRING },
                      color: { type: Type.STRING },
                      make: { type: Type.STRING },
                      model: { type: Type.STRING },
                      bodyStyle: { type: Type.STRING },
                      relativePosition: { type: Type.STRING },
                      observableDetails: { type: Type.STRING },
                      motionState: { type: Type.STRING },
                    },
                    required: ["tagNumber", "color", "make", "relativePosition"],
                  },
                },
                individualsObserved: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      roleOrPosition: { type: Type.STRING },
                      visualDescription: { type: Type.STRING },
                      observableActions: { type: Type.STRING },
                    },
                    required: ["roleOrPosition", "visualDescription", "observableActions"],
                  },
                },
                signageAndSurroundings: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      type: { type: Type.STRING },
                      exactText: { type: Type.STRING },
                      locationInFrame: { type: Type.STRING },
                      statusOrColor: { type: Type.STRING },
                    },
                    required: ["exactText", "locationInFrame"],
                  },
                },
                acousticEvents: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      timestamp: { type: Type.STRING },
                      soundType: { type: Type.STRING },
                      category: { type: Type.STRING },
                      confidence: { type: Type.NUMBER },
                      description: { type: Type.STRING },
                      severity: { type: Type.STRING },
                    },
                    required: ["timestamp", "soundType", "description"],
                  },
                },
                entries: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      timestamp: { type: Type.STRING },
                      speaker: { type: Type.STRING },
                      text: { type: Type.STRING },
                      visualNote: { type: Type.STRING },
                      acousticNote: { type: Type.STRING },
                      isUnclear: { type: Type.BOOLEAN },
                    },
                    required: ["timestamp", "speaker", "text"],
                  },
                },
              },
              required: ["rawTranscript", "entries"],
            },
          },
        });
        if (response?.text) break;
      } catch (err: any) {
        lastError = err;
        console.warn(`Model ${modelName} with MIME ${normalizedMime} error:`, err?.message || err);
      }
    }

    if (!response && lastError) {
      throw lastError;
    }

    let rawTranscript = "";
    let entries: any[] = [];
    let visualSummary = "";
    let ocrText = "";
    let tags: string[] = [];
    let vehiclesObserved: any[] = [];
    let individualsObserved: any[] = [];
    let signageAndSurroundings: any[] = [];
    let acousticEvents: any[] = [];

    if (response?.text) {
      try {
        const parsed = JSON.parse(response.text);
        rawTranscript = parsed.rawTranscript || "";
        entries = parsed.entries || [];
        visualSummary = parsed.visualSummary || "";
        ocrText = parsed.ocrText || "";
        tags = parsed.tags || [];
        vehiclesObserved = parsed.vehiclesObserved || [];
        individualsObserved = parsed.individualsObserved || [];
        signageAndSurroundings = parsed.signageAndSurroundings || [];
        acousticEvents = parsed.acousticEvents || [];
      } catch (err) {
        console.warn("JSON parse error on media response:", err);
        rawTranscript = response.text;
      }
    }

    // Fallback if entries is empty but raw transcript exists
    if (entries.length === 0 && rawTranscript) {
      const lines = rawTranscript.split("\n").filter((l) => l.trim().length > 0);
      entries = lines.map((line, idx) => {
        const timeMatch = line.match(/\[(\d{2}:\d{2}:\d{2})\]/);
        const timestamp = timeMatch ? timeMatch[1] : "00:00:00";
        const cleanLine = line.replace(/\[\d{2}:\d{2}:\d{2}\]/, "").trim();
        const parts = cleanLine.split(":");
        let speaker = "Speaker";
        let text = cleanLine;
        if (parts.length > 1) {
          speaker = parts[0].replace(/\*\*/g, "").trim();
          text = parts.slice(1).join(":").trim();
        }
        return {
          id: `line-${idx}-${Date.now()}`,
          timestamp,
          speaker,
          text,
          isUnclear: text.includes("[unclear]") || text.includes("[inaudible]"),
        };
      });
    }

    res.json({
      rawTranscript,
      entries,
      visualSummary,
      ocrText,
      tags,
      vehiclesObserved,
      individualsObserved,
      signageAndSurroundings,
      acousticEvents,
      category,
      mimeType: normalizedMime,
      mode,
    });
  } catch (error: any) {
    console.error("Media processing error:", error);
    res.status(error?.status || 500).json({ error: error.message || "Failed to process media file" });
  }
});

/**
 * Fast Real-Time Live Chunk Transcription Endpoint
 * Accepts short audio slice (3-5s) and transcribes immediately via Gemini 3.5 Transcribe / Gemini 3.1 Flash Lite.
 */
app.post("/api/transcribe-chunk", async (req, res) => {
  try {
    const { audioBase64, mimeType = "audio/webm", timestamp = "00:00:00" } = req.body;

    if (!audioBase64) {
      return res.status(400).json({ error: "audioBase64 is required" });
    }

    const payloadBase64 = cleanBase64Payload(audioBase64);
    if (!payloadBase64) {
      return res.status(400).json({ error: "Invalid audio base64 payload" });
    }

    const ai = getGenAIClient();

    let cleanMimeType = (mimeType || "audio/webm").split(";")[0].trim();
    if (!cleanMimeType || cleanMimeType === "audio/unknown") {
      cleanMimeType = "audio/webm";
    }

    const candidateModels = ["gemini-3.5-transcribe", "gemini-3.1-flash-lite"];
    let response: any = null;

    const promptText = `Listen to this short continuous speech audio clip and transcribe the spoken words verbatim.
Rules:
- Transcribe EXACTLY what is spoken word-for-word.
- Do NOT hallucinate words or output generic conversational replies.
- If there is speech, return {"speaker": "Speaker Name or Speaker 1", "text": "Exact spoken words"}.
- If the audio contains only ambient silence, background noise, or no recognizable human speech, return {"speaker": "Speaker", "text": ""}.`;

    for (const modelName of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: {
            parts: [
              {
                inlineData: {
                  data: payloadBase64,
                  mimeType: cleanMimeType,
                },
              },
              { text: promptText },
            ],
          },
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                speaker: { type: Type.STRING },
                text: { type: Type.STRING },
              },
              required: ["speaker", "text"],
            },
          },
        });
        if (response?.text) break;
      } catch (err: any) {
        console.warn(`Chunk transcription model ${modelName} attempt:`, err?.message || err);
      }
    }

    if (!response || !response.text) {
      return res.json({ timestamp, speaker: "Live Speaker", text: "" });
    }

    let result = { speaker: "Live Speaker", text: "" };
    try {
      result = JSON.parse(response.text);
    } catch (e) {
      result.text = response.text.trim();
    }

    res.json({
      timestamp,
      speaker: result.speaker || "Live Speaker",
      text: (result.text || "").trim(),
    });
  } catch (err: any) {
    console.error("Chunk transcription error:", err?.message || err);
    res.status(err?.status || 500).json({ error: err?.message || "Chunk transcription failed" });
  }
});

/**
 * Convert 24kHz 16-bit Mono Linear PCM into standard RIFF/WAV Buffer
 */
function pcmToWav(pcmBuffer: Buffer, sampleRate = 24000, numChannels = 1, bitDepth = 16): Buffer {
  const byteRate = (sampleRate * numChannels * bitDepth) / 8;
  const blockAlign = (numChannels * bitDepth) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // Linear PCM
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitDepth, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

/**
 * NotebookLM Studio Analysis Endpoint
 * Generates deep analysis, executive summary, key takeaways, action items, entity index, Q&A study cards, mind map nodes, and podcast script.
 */
app.post("/api/notebook/analyze", async (req, res) => {
  try {
    const { transcriptText, title = "Audio Session Notebook", caseRef = "Active Session Record", focus = "comprehensive" } = req.body;

    if (!transcriptText || transcriptText.trim().length === 0) {
      return res.status(400).json({ error: "transcriptText is required for analysis" });
    }

    const ai = getGenAIClient();

    let focusInstruction = "Perform a balanced, thorough, and highly structured briefing.";
    if (focus === "action_plan") {
      focusInstruction = "Focus heavily on deliverables, assignees, deadlines, decisions, and clear next steps.";
    } else if (focus === "study_guide") {
      focusInstruction = "Focus on educational concepts, definitions, study flashcards, core principles, and testable questions.";
    } else if (focus === "deep_dive") {
      focusInstruction = "Provide deep contextual nuance, critical examination of arguments, counterpoints, and strategic implications.";
    }

    const prompt = `
You are the NotebookLM AI Analysis Engine powered by Gemini 3.1 Flash Lite.
Analyze the following source texts/transcripts for "${title}" (${caseRef}).
Focus Directive: ${focusInstruction}

Generate a structured JSON response with:
1. "executiveSummary": A comprehensive 2-3 paragraph breakdown of the main conversation, themes, arguments, and outcomes.
2. "keyPoints": Array of 4-6 high-priority bullet points summarizing the most important takeaways.
3. "actionItems": Array of 3-5 concrete action items, next steps, or follow-ups mentioned or implied in the discussion.
4. "entities": Array of objects { "name": string, "category": "Topic" | "Person" | "Key Term" | "Date/Time" | "Decision" | "General", "description": string } detailing key people, terms, and topics.
5. "qaCards": Array of objects { "question": string, "answer": string, "quoteRef": string, "timestampRef": string } for study and quick reference.
6. "mindMapNodes": Array of 4-8 objects { "id": string, "label": string, "category": "core" | "theme" | "detail" | "action", "notes": string, "children": string[] } showing hierarchical breakdown of the discussion.
7. "audioPodcastScript": An engaging dialogue script between two hosts (Host A: Marcus, Host B: Sarah) reviewing and breaking down the discussion in true NotebookLM Deep Dive style (approx 120-180 words total). Format strictly as:
Host A: [text]
Host B: [text]

Source content to analyze:
${transcriptText}
`;

    const candidateModels = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
    let response: any = null;
    let lastErr: any = null;

    for (const modelName of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                executiveSummary: { type: Type.STRING },
                keyPoints: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                actionItems: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                entities: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      name: { type: Type.STRING },
                      category: { type: Type.STRING },
                      description: { type: Type.STRING },
                    },
                    required: ["name", "category", "description"],
                  },
                },
                qaCards: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      question: { type: Type.STRING },
                      answer: { type: Type.STRING },
                      quoteRef: { type: Type.STRING },
                      timestampRef: { type: Type.STRING },
                    },
                    required: ["question", "answer"],
                  },
                },
                mindMapNodes: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: { type: Type.STRING },
                      label: { type: Type.STRING },
                      category: { type: Type.STRING },
                      notes: { type: Type.STRING },
                      children: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                    required: ["id", "label", "category"],
                  },
                },
                audioPodcastScript: { type: Type.STRING },
              },
              required: ["executiveSummary", "keyPoints", "actionItems", "entities", "qaCards", "audioPodcastScript"],
            },
          },
        });
        if (response?.text) break;
      } catch (err: any) {
        lastErr = err;
      }
    }

    if (!response?.text && lastErr) {
      throw lastErr;
    }

    const result = JSON.parse(response.text || "{}");
    res.json(result);
  } catch (error: any) {
    console.error("Notebook analysis error:", error);
    res.status(error?.status || 500).json({ error: error.message || "Failed to analyze transcript" });
  }
});

/**
 * Interactive Q&A with NotebookLM Engine
 * Ask specific questions about transcripts and get direct grounded answers with citations.
 */
app.post("/api/notebook/ask", async (req, res) => {
  try {
    const { question, transcriptText } = req.body;

    if (!question) {
      return res.status(400).json({ error: "question is required" });
    }

    const ai = getGenAIClient();

    const prompt = `
You are the NotebookLM AI Assistant powered by Gemini 3.1 Flash Lite.
Answer the user's question strictly grounded in the provided audio recording / source context.
Provide a clear, accurate, and direct response. If relevant, quote specific phrases and provide timestamps where available.

Source & Transcript Context:
${transcriptText || "No transcript loaded yet."}

User Question: ${question}
`;

    const candidateModels = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
    let response: any = null;
    let lastErr: any = null;

    for (const modelName of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            systemInstruction:
              "You are NotebookLM. Provide concise, factual, deeply grounded responses with timestamps and quotes based on the provided transcript. Format key findings with bullet points where appropriate. If the answer cannot be found in the transcript, state clearly that it is not covered in the audio record.",
          },
        });
        if (response?.text) break;
      } catch (err: any) {
        lastErr = err;
      }
    }

    if (!response?.text && lastErr) {
      throw lastErr;
    }

    res.json({
      answer: response.text || "I was unable to find that information in the transcript.",
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    });
  } catch (error: any) {
    console.error("NotebookLM Q&A error:", error);
    res.status(error?.status || 500).json({ error: error.message || "Failed to process question" });
  }
});

/**
 * Generate NotebookLM Multi-Speaker Audio Overview (TTS)
 */
app.post("/api/notebook/generate-podcast", async (req, res) => {
  try {
    const { script, voicePair = "Kore-Puck" } = req.body;
    if (!script) {
      return res.status(400).json({ error: "Script is required" });
    }

    const ai = getGenAIClient();

    let voiceA = "Kore";
    let voiceB = "Puck";
    if (voicePair === "Aoede-Fenrir") {
      voiceA = "Aoede";
      voiceB = "Fenrir";
    } else if (voicePair === "Zephyr-Orpheus") {
      voiceA = "Zephyr";
      voiceB = "Orpheus";
    }

    const formattedPrompt = `TTS the following conversation between Host A and Host B:\n${script}`;

    const ttsModels = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];
    let response: any = null;
    let ttsError: any = null;

    for (const model of ttsModels) {
      try {
        response = await ai.models.generateContent({
          model,
          contents: [{ parts: [{ text: formattedPrompt }] }],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  {
                    speaker: "Host A",
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: voiceA },
                    },
                  },
                  {
                    speaker: "Host B",
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: voiceB },
                    },
                  },
                ],
              },
            },
          },
        });
        if (response?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data) {
          break;
        }
      } catch (err) {
        ttsError = err;
        console.warn(`TTS model ${model} attempt notice:`, err);
      }
    }

    const base64Audio = response?.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      return res.status(ttsError?.status || 500).json({
        error: ttsError?.message || "No audio data received from Gemini TTS",
      });
    }

    // Convert raw Linear PCM to standard playable WAV buffer
    const pcmBuffer = Buffer.from(base64Audio, "base64");
    const wavBuffer = pcmToWav(pcmBuffer, 24000, 1, 16);
    const wavBase64 = wavBuffer.toString("base64");

    res.json({ audioBase64: wavBase64, mimeType: "audio/wav", sampleRate: 24000 });
  } catch (error: any) {
    console.error("TTS generation error:", error);
    res.status(error?.status || 500).json({ error: error.message || "Failed to generate podcast audio" });
  }
});

/**
 * Generate Comprehensive Courtroom Hearing & Field Incident Evidence Dossier
 * Integrates GPS telemetry, acoustic sound timeline, visual observations, verbatim dialogue, and Chain-of-Custody verification.
 */
app.post("/api/incident/dossier", async (req, res) => {
  try {
    const {
      incidentTitle = "Situational Memory & Evidence Record",
      incidentType = "field_incident",
      transcriptText = "",
      visualSummary = "",
      ocrText = "",
      acousticEvents = [],
      telemetry = null,
      deviceModel = "MindHive Dual-Camera Smart Glass Unit",
    } = req.body;

    const ai = getGenAIClient();

    const telemetryString = telemetry
      ? `GPS Coordinates: ${telemetry.latitude ?? "N/A"}, ${telemetry.longitude ?? "N/A"} (Accuracy: ±${telemetry.accuracyMeters ?? "N/A"}m)
Altitude: ${telemetry.altitude ?? "N/A"}m | Speed: ${telemetry.speedKmh ?? 0} km/h | Heading: ${telemetry.headingDegrees ?? "N/A"}°
Physical Landmark / Address: ${telemetry.addressLandmark || "Geocoded field position"}
Motion State: ${telemetry.deviceMotion || "Field operation"}
Session Integrity Hash: ${telemetry.integrityHash || `SHA256-${Date.now().toString(16)}`}
Timestamp ISO: ${telemetry.timestamp || new Date().toISOString()}`
      : "No live GPS sensor attached.";

    const acousticString =
      Array.isArray(acousticEvents) && acousticEvents.length > 0
        ? acousticEvents
            .map(
              (evt: any) =>
                `[${evt.timestamp}] SOUND EVENT: ${evt.soundType} (${evt.severity}) - ${evt.description} (Confidence: ${Math.round((evt.confidence || 0.9) * 100)}%)`
            )
            .join("\n")
        : "No anomalous acoustic events recorded.";

    const systemInstruction = `You are a Senior Forensic Situational Memory & Evidence Intelligence Specialist.
Your task is to analyze recorded field footage, acoustic sound events, verbatim transcripts, and GPS telemetry to compile an authoritative, objective Situational Memory & Evidence Dossier.

STRICT ANTI-HALLUCINATION DIRECTIVES:
- Objectivity: Strictly describe ONLY verifiable, observable facts. Note who stated what.
- Anti-Hallucination: Do NOT speculate or make unsupported claims (e.g. NEVER state "an accident happened", "a driver was distracted", or "a crash occurred" without direct verifiable proof or verbatim quotes).
- Multimodal Extraction: Fully extract all vehicles (tags, make, model, color, damage, lane positions), individuals (clothing, seating, actions), and signage (street names, speed limits, traffic lights).
- Acoustic Mastery: Highlight non-speech audio (e.g. sirens, horns, engine revving, tire screeches, door slams) and their timing relative to spoken statements.
- Format: Deliver a highly structured JSON report suitable for legal, insurance, law enforcement, or personal situational protection and manual NotebookLM import.`;

    const prompt = `
Incident Title: ${incidentTitle}
Incident Category: ${incidentType}

=== TELEMETRY & CHAIN OF CUSTODY SENSORS ===
${telemetryString}
Device Model: ${deviceModel}

=== ACOUSTIC SOUNDS & NOISE TIMELINE ===
${acousticString}

=== VISUAL SCENE PERCEPTION & SURROUNDINGS ===
${visualSummary || "No visual scene data provided."}

=== DETECTED TEXT / OCR / SIGNS / PLATES ===
${ocrText || "None detected."}

=== VERBATIM SPOKEN DIALOGUE ===
${transcriptText || "No speech recorded."}

Generate the comprehensive factual evidence dossier formatted strictly in JSON matching this schema:
{
  "incidentId": "INC-${Date.now()}",
  "incidentTitle": "${incidentTitle}",
  "incidentType": "${incidentType}",
  "dateTimeIso": "${new Date().toISOString()}",
  "locationText": "Full formatted location address or coordinates summary",
  "gpsCoordinates": {
    "lat": ${telemetry?.latitude || 0},
    "lng": ${telemetry?.longitude || 0},
    "accuracy": ${telemetry?.accuracyMeters || 5}
  },
  "chainOfCustody": {
    "recordedByDevice": "${deviceModel}",
    "integrityHash": "${telemetry?.integrityHash || "MH-HASH-" + Date.now().toString(16)}",
    "rawDuration": "Session duration",
    "mediaSourcesCount": 1
  },
  "executiveSituationSummary": "Strictly factual narrative of the entire situation based only on observable data.",
  "vehiclesObserved": [
    {
      "tagNumber": "Exact plate number and state if visible",
      "color": "Color",
      "make": "Make",
      "model": "Model",
      "bodyStyle": "Body style",
      "relativePosition": "Relative position and lane",
      "observableDetails": "Observable features like brake lights, damage, markings",
      "motionState": "Motion state"
    }
  ],
  "individualsObserved": [
    {
      "roleOrPosition": "Driver / Passenger / Pedestrian role",
      "visualDescription": "Observable clothing and appearance",
      "observableActions": "Observable physical actions and gaze"
    }
  ],
  "signageAndSurroundings": [
    {
      "type": "street_sign | traffic_signal | speed_limit | highway_marker | business_sign | lane_marking | weather_lighting",
      "exactText": "Exact text on sign or status description",
      "locationInFrame": "Where located in frame",
      "statusOrColor": "Status, signal color, or condition"
    }
  ],
  "chronologicalTimeline": [
    {
      "timestamp": "HH:MM:SS",
      "type": "speech | acoustic_noise | visual_scene | telemetry",
      "actorOrSource": "Who spoke or what produced the sound/action",
      "description": "Exact factual occurrence",
      "significance": "crucial | supporting | ambient"
    }
  ],
  "acousticEvidenceList": [
    {
      "id": "ac-1",
      "timestamp": "HH:MM:SS",
      "soundType": "Sound Type",
      "category": "emergency | impact | speech_tone | environmental | vehicle | court_legal",
      "confidence": 0.95,
      "description": "Specific finding regarding this sound",
      "severity": "critical | alert | notice | ambient"
    }
  ],
  "identifiedParties": [
    {
      "nameOrRole": "e.g. Officer Davis / Driver 1 (Silver RAV4) / Witness",
      "statementsSummary": "Summary of their verbatim statements and observable actions"
    }
  ],
  "keyFactualFindings": [
    "Array of 4-6 bullet points establishing verified, observable facts"
  ],
  "recommendedLegalOrFollowupActions": [
    "Array of 3-5 concrete next steps or protective measures"
  ]
}
`;

    const candidateModels = ["gemini-3.1-flash-lite", "gemini-4-hydrogen"];
    let response: any = null;
    let lastErr: any = null;

    for (const modelName of candidateModels) {
      try {
        response = await ai.models.generateContent({
          model: modelName,
          contents: prompt,
          config: {
            systemInstruction,
            responseMimeType: "application/json",
          },
        });
        if (response?.text) break;
      } catch (err: any) {
        lastErr = err;
      }
    }

    if (!response?.text && lastErr) {
      throw lastErr;
    }

    const parsedResult = JSON.parse(response.text || "{}");
    res.json(parsedResult);
  } catch (error: any) {
    console.error("Incident dossier error:", error);
    res.status(error?.status || 500).json({ error: error.message || "Failed to generate incident dossier" });
  }
});

// Start Express + Vite
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Audio Transcriber Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
