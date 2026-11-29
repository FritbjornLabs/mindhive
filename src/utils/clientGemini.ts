import { GoogleGenAI } from '@google/genai';

/**
 * Least-expensive multimodal Gemini models available through Google AI Studio.
 * Primary: gemini-3.1-flash-lite ($0.25/1M text/image/video in, $0.50/1M audio in, $1.50/1M out).
 * Fallbacks trigger automatically if a model is unavailable/deprecated on the caller's API key.
 */
export const DEFAULT_GEMINI_MODEL = 'gemini-3.1-flash-lite';
export const FALLBACK_GEMINI_MODELS = [
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3.8-flash',
] as const;

export async function testGeminiConnection(): Promise<{ ok: boolean; model?: string; error?: string }> {
  try {
    const ai = getAIClient();
    const { model } = await generateWithFallback(ai, {
      contents: [{ text: 'Reply with OK.' }],
    });
    return { ok: true, model };
  } catch (err: any) {
    return { ok: false, error: err?.message || String(err) };
  }
}

export function getActiveGeminiModel(): string {
  const saved = (localStorage.getItem('user_gemini_model') || '').trim();
  return saved || DEFAULT_GEMINI_MODEL;
}

function getAIClient(): GoogleGenAI {
  const apiKey = (localStorage.getItem('user_gemini_api_key') || '').trim();
  if (!apiKey) {
    throw new Error('Gemini API key not found. Please open Settings and enter your Google Gemini API Key.');
  }
  return new GoogleGenAI({ apiKey });
}

function isModelUnavailableError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || '').toLowerCase();
  const status = (err as any)?.status || (err as any)?.code;
  return (
    status === 404 ||
    msg.includes('404') ||
    msg.includes('not_found') ||
    msg.includes('not found') ||
    msg.includes('no longer available') ||
    msg.includes('not supported for generatecontent') ||
    msg.includes('deprecated')
  );
}

async function generateWithFallback(
  ai: GoogleGenAI,
  request: { contents: any; config?: any }
) {
  const preferred = getActiveGeminiModel();
  const candidates = Array.from(new Set([preferred, ...FALLBACK_GEMINI_MODELS]));
  let lastError: unknown;

  for (const model of candidates) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: request.contents,
        ...(request.config ? { config: request.config } : {}),
      });
      return { response, model };
    } catch (err) {
      lastError = err;
      if (isModelUnavailableError(err)) {
        console.warn(`MindHive AI: model "${model}" unavailable, trying fallback...`, err);
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('No compatible Gemini Flash-Lite model is available for this API key.');
}

function parseJsonObject(rawText: string | undefined): any {
  const cleaned = (rawText || '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned || '{}');
  if (Array.isArray(parsed)) {
    return parsed[0] && typeof parsed[0] === 'object' ? parsed[0] : {};
  }
  return parsed && typeof parsed === 'object' ? parsed : {};
}

export async function clientTranscribe(body: any) {
  const ai = getAIClient();
  const {
    audioBase64,
    mediaBase64,
    mimeType = 'audio/webm',
    fileName = '',
    mode = 'standard',
    promptContext = '',
    speakerNamesHint = '',
  } = body;

  const rawPayload = mediaBase64 || audioBase64;
  if (!rawPayload) {
    throw new Error('mediaBase64 / audioBase64 payload is required');
  }

  const base64Data = rawPayload.includes(',') ? rawPayload.split(',')[1] : rawPayload;
  const systemInstruction = `You are the MindHive Situational Memory, Forensic Evidence & Multimodal Acoustic-Visual Intelligence Engine.
Your task is to objectively process field footage, driving video logs, smart glass POV recordings, and audio streams.
Return a single valid JSON object (not an array) matching the requested schema.`;

  const extraContext = [
    fileName ? `File: ${fileName}` : '',
    mode ? `Mode: ${mode}` : '',
    speakerNamesHint ? `Speaker hint: ${speakerNamesHint}` : '',
    promptContext ? `Additional context: ${promptContext}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const promptText = `Analyze this media recording thoroughly for factual situational memory, forensic evidence, and comprehensive OCR text extraction.
${extraContext ? `${extraContext}\n` : ''}
Return a single valid JSON object matching this schema:
{
  "rawTranscript": "Full dialogue transcript with timestamps and speaker labels (or empty if no spoken words)",
  "visualSummary": "Objective, detailed description of physical surroundings, vehicles, people, road layout, and physical scene",
  "ocrText": "Complete formatted list of all visible text transcribed from license plate tags, street signs, speed limits, business signs, and vehicle markings",
  "tags": ["relevant", "topic-tags"],
  "vehiclesObserved": [],
  "individualsObserved": [],
  "acousticEvents": [],
  "entries": [{"id": "entry-1", "timestamp": "00:00", "speaker": "Speaker", "text": "Transcript text"}]
}`;

  const { response } = await generateWithFallback(ai, {
    contents: [
      {
        role: 'user',
        parts: [
          { text: promptText },
          {
            inlineData: {
              mimeType: mimeType || 'audio/webm',
              data: base64Data,
            },
          },
        ],
      },
    ],
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
    },
  });

  return parseJsonObject(response.text);
}

export async function clientVisionObserve(body: any) {
  const ai = getAIClient();
  const {
    imageBase64,
    secondaryImageBase64,
    audioBase64,
    audioMimeType = 'audio/wav',
    cameraMode = 'dual_split_360',
    promptContext = '',
    speechTranscript = '',
    acousticNotes = '',
    gpsTelemetry = null,
  } = body;

  const cleanImage = imageBase64?.includes(',') ? imageBase64.split(',')[1] : imageBase64;
  const cleanSecondaryImage = secondaryImageBase64?.includes(',') ? secondaryImageBase64.split(',')[1] : secondaryImageBase64;
  const cleanAudio = audioBase64?.includes(',') ? audioBase64.split(',')[1] : audioBase64;

  const systemInstruction = `You are the MindHive 360° Forensic Situational Surveillance Engine.
Return a single valid JSON object (not an array) matching the schema for surveillance observation.
IMPORTANT RULES:
- Only describe what is actually visible in the live image(s) and heard in the audio. Never fabricate details.
- "potentialHazards" MUST ONLY include genuine, real-world physical safety hazards visible in the scene (e.g. collision risk, reckless vehicle, pedestrian in roadway, road obstacle, fire, weapon, physical threat).
- NEVER report camera sensor status, missing/dark/black split-screen feeds, single-camera mode, lens cover, or dark/low lighting as a hazard in "potentialHazards". Return "potentialHazards": [] when no real physical safety hazard is present.`;

  const extraContext = [
    cameraMode ? `Camera mode: ${cameraMode}` : '',
    gpsTelemetry ? `GPS telemetry: ${JSON.stringify(gpsTelemetry)}` : '',
    speechTranscript ? `Recent speech transcript: ${speechTranscript}` : '',
    acousticNotes ? `Acoustic notes: ${acousticNotes}` : '',
    promptContext ? `Additional context: ${promptContext}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const promptText = `Perform a factual forensic surveillance extraction on this live frame.
${extraContext ? `${extraContext}\n` : ''}
Return a single valid JSON object with keys:
- summary (string)
- surroundingsDescription (string)
- detectedObjects (string[])
- tagNumbers (string[])
- signageText (string[])
- individualsObserved (string[])
- vehiclesObserved (array of {color, make, model, bodyStyle, tagNumber, relativePosition, motionState, observableDetails})
- audioTranscript (string)
- acousticEvents (string[])
- potentialHazards (string[] — real-world physical safety hazards ONLY; empty array [] if none)`;

  const parts: any[] = [];
  if (cleanImage) {
    parts.push({ inlineData: { data: cleanImage, mimeType: 'image/jpeg' } });
  }
  if (cleanSecondaryImage) {
    parts.push({ inlineData: { data: cleanSecondaryImage, mimeType: 'image/jpeg' } });
  }
  if (cleanAudio) {
    parts.push({ inlineData: { data: cleanAudio, mimeType: audioMimeType || 'audio/wav' } });
  }
  parts.push({ text: promptText });

  const { response } = await generateWithFallback(ai, {
    contents: { parts },
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
    },
  });

  return parseJsonObject(response.text);
}

export async function clientVisionChat(body: any) {
  const ai = getAIClient();
  const { imageBase64, question, speechTranscript } = body;
  const cleanImage = imageBase64?.includes(',') ? imageBase64.split(',')[1] : imageBase64;

  const parts: any[] = [];
  if (cleanImage) {
    parts.push({ inlineData: { data: cleanImage, mimeType: 'image/jpeg' } });
  }
  parts.push({ text: `Question: ${question}\nSpeech context: ${speechTranscript || ''}` });

  const { response } = await generateWithFallback(ai, {
    contents: { parts },
  });

  return { answer: response.text || 'No response.' };
}

export async function clientNotebookAsk(body: any) {
  const ai = getAIClient();
  const { question, transcriptText } = body;

  const { response } = await generateWithFallback(ai, {
    contents: [
      {
        text: `You are MindHive NotebookLM Studio Assistant. Answer the user question based on the provided source text.\n\nSources:\n${transcriptText}\n\nQuestion: ${question}`,
      },
    ],
  });

  return {
    answer: response.text || 'No response received.',
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

export async function clientGeneratePodcast(body: any) {
  const ai = getAIClient();
  const { script } = body;

  const { response } = await generateWithFallback(ai, {
    contents: [
      {
        text: `Summarize this script into a concise audio overview presentation style: ${script}`,
      },
    ],
  });

  // Since browser TTS audio generation from model modalities requires specific backend support, we return a fallback response or text summary
  return {
    audioBase64: '',
    mimeType: 'audio/wav',
    summaryText: response.text || '',
  };
}
