import { NotebookLMStudioData, TranscriptEntry } from '../types';

import firebaseConfig from '../../firebase-applet-config.json';

export interface GoogleDocExportResult {
  success: boolean;
  documentId?: string;
  documentUrl?: string;
  error?: string;
}

export interface GoogleDriveExportResult {
  success: boolean;
  fileId?: string;
  fileUrl?: string;
  error?: string;
}

const SCOPES = [
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/drive.file',
].join(' ');

/**
 * Get or request a Google OAuth access token using Google Identity Services (GIS)
 */
export async function getGoogleAccessToken(clientId?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    // Check if token already stored in session
    const cachedToken = sessionStorage.getItem('workspace_access_token');
    const tokenExpiry = sessionStorage.getItem('workspace_token_expiry');
    if (cachedToken && tokenExpiry && Date.now() < Number(tokenExpiry)) {
      return resolve(cachedToken);
    }

    // Check if Google Identity Services is available on window
    const google = (window as any).google;
    if (!google?.accounts?.oauth2) {
      return reject(
        new Error(
          'Google Identity Services client is initializing. Please ensure you are online, or grant Workspace permissions when prompted.'
        )
      );
    }

    try {
      const savedClientId =
        typeof localStorage !== 'undefined'
          ? (localStorage.getItem('user_google_oauth_client_id') || '').trim()
          : '';
      const resolvedClientId =
        clientId ||
        savedClientId ||
        (import.meta as any).env?.VITE_GOOGLE_CLIENT_ID ||
        (firebaseConfig as any).oAuthClientId ||
        '';
      if (!resolvedClientId) {
        return reject(
          new Error(
            'Google Workspace OAuth Client ID not configured. Add your Google Cloud Web OAuth Client ID in Settings.'
          )
        );
      }
      const tokenClient = google.accounts.oauth2.initTokenClient({
        client_id: resolvedClientId,
        scope: SCOPES,
        callback: (resp: any) => {
          if (resp.error) {
            return reject(new Error(resp.error_description || resp.error || 'Google Authorization failed'));
          }
          if (resp.access_token) {
            const expiresIn = resp.expires_in ? Number(resp.expires_in) * 1000 : 3500000;
            sessionStorage.setItem('workspace_access_token', resp.access_token);
            sessionStorage.setItem('workspace_token_expiry', String(Date.now() + expiresIn));
            return resolve(resp.access_token);
          }
          reject(new Error('No access token returned from Google'));
        },
      });

      tokenClient.requestAccessToken({ prompt: '' });
    } catch (err: any) {
      reject(err);
    }
  });
}

/**
 * Format NotebookLM and Transcript data into a structured Google Docs content string
 */
export function formatNotebookForGoogleDocs(
  notebook: NotebookLMStudioData,
  entries: TranscriptEntry[]
): string {
  const dateStr = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  let doc = `${notebook.title.toUpperCase()}\n`;
  doc += `MindHive AI Audio Transcriber & NotebookLM Briefing\n`;
  doc += `Date: ${dateStr} • Ref: ${notebook.caseOrMeetingRef || 'Active Session'}\n\n`;

  doc += `======================================================\n`;
  doc += `1. EXECUTIVE SUMMARY\n`;
  doc += `======================================================\n\n`;
  doc += `${notebook.executiveSummary}\n\n`;

  if (notebook.keyPoints && notebook.keyPoints.length > 0) {
    doc += `======================================================\n`;
    doc += `2. KEY TAKEAWAYS & FINDINGS\n`;
    doc += `======================================================\n\n`;
    notebook.keyPoints.forEach((point, i) => {
      doc += `• ${point}\n`;
    });
    doc += `\n`;
  }

  if (notebook.actionItems && notebook.actionItems.length > 0) {
    doc += `======================================================\n`;
    doc += `3. ACTION ITEMS & NEXT STEPS\n`;
    doc += `======================================================\n\n`;
    notebook.actionItems.forEach((action, i) => {
      doc += `[ ] ${action}\n`;
    });
    doc += `\n`;
  }

  if (notebook.entities && notebook.entities.length > 0) {
    doc += `======================================================\n`;
    doc += `4. KEY TOPICS, ENTITIES & DECISIONS\n`;
    doc += `======================================================\n\n`;
    notebook.entities.forEach((ent) => {
      doc += `• ${ent.name} [${ent.category}]: ${ent.description}\n`;
    });
    doc += `\n`;
  }

  if (notebook.qaCards && notebook.qaCards.length > 0) {
    doc += `======================================================\n`;
    doc += `5. STUDY GUIDE & Q&A CARDS\n`;
    doc += `======================================================\n\n`;
    notebook.qaCards.forEach((qa, i) => {
      doc += `Q${i + 1}: ${qa.question}\n`;
      doc += `Answer: ${qa.answer}\n`;
      if (qa.quoteRef) {
        doc += `Quote Ref: "${qa.quoteRef}" ${qa.timestampRef ? `[${qa.timestampRef}]` : ''}\n`;
      }
      doc += `\n`;
    });
  }

  if (notebook.audioPodcastScript) {
    doc += `======================================================\n`;
    doc += `6. NOTEBOOKLM AUDIO OVERVIEW SCRIPT\n`;
    doc += `======================================================\n\n`;
    doc += `${notebook.audioPodcastScript}\n\n`;
  }

  if (entries && entries.length > 0) {
    doc += `======================================================\n`;
    doc += `7. VERBATIM TIME-STAMPED TRANSCRIPT\n`;
    doc += `======================================================\n\n`;
    entries.forEach((e) => {
      doc += `[${e.timestamp}] ${e.speaker}: ${e.text}\n`;
    });
  }

  return doc;
}

/**
 * Export NotebookLM Studio notes and transcripts directly to Google Docs
 */
export async function exportToGoogleDocs(
  notebook: NotebookLMStudioData,
  entries: TranscriptEntry[],
  accessToken?: string
): Promise<GoogleDocExportResult> {
  try {
    const token = accessToken || (await getGoogleAccessToken());
    if (!token) {
      throw new Error('Google Workspace access token is required.');
    }

    const title = `${notebook.title || 'Audio Notes'} - ${new Date().toISOString().slice(0, 10)}`;

    // 1. Create a blank Google Document
    const createRes = await fetch('https://docs.googleapis.com/v1/documents', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ title }),
    });

    if (!createRes.ok) {
      const errJson = await createRes.json().catch(() => ({}));
      throw new Error(errJson.error?.message || `Failed to create Google Doc (Status ${createRes.status})`);
    }

    const docData = await createRes.json();
    const documentId = docData.documentId;
    const documentUrl = `https://docs.google.com/document/d/${documentId}/edit`;

    // 2. Insert formatted text content into the document
    const content = formatNotebookForGoogleDocs(notebook, entries);

    const updateRes = await fetch(`https://docs.googleapis.com/v1/documents/${documentId}:batchUpdate`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            insertText: {
              location: { index: 1 },
              text: content,
            },
          },
        ],
      }),
    });

    if (!updateRes.ok) {
      console.warn('Batch update to Google Doc returned status', updateRes.status);
    }

    return {
      success: true,
      documentId,
      documentUrl,
    };
  } catch (err: any) {
    console.error('Google Docs export failed:', err);
    return {
      success: false,
      error: err.message || 'Failed to export to Google Docs',
    };
  }
}

/**
 * Save NotebookLM notes and transcripts directly to Google Drive as Markdown/Text file
 */
export async function saveToGoogleDrive(
  notebook: NotebookLMStudioData,
  entries: TranscriptEntry[],
  accessToken?: string
): Promise<GoogleDriveExportResult> {
  try {
    const token = accessToken || (await getGoogleAccessToken());
    if (!token) {
      throw new Error('Google Workspace access token is required.');
    }

    const filename = `${(notebook.title || 'MindHive_Audio_Notes').replace(/[^a-zA-Z0-9_-]/g, '_')}_${new Date().toISOString().slice(0, 10)}.md`;
    const content = formatNotebookForGoogleDocs(notebook, entries);

    const boundary = '-------314159265358979323846';
    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;

    const metadata = {
      name: filename,
      mimeType: 'text/markdown',
      description: `MindHive NotebookLM AI Briefing & Audio Transcript created on ${new Date().toISOString()}`,
    };

    const multipartRequestBody =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      'Content-Type: text/markdown\r\n\r\n' +
      content +
      closeDelimiter;

    const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: multipartRequestBody,
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.error?.message || `Failed to save to Google Drive (Status ${res.status})`);
    }

    const data = await res.json();
    return {
      success: true,
      fileId: data.id,
      fileUrl: data.webViewLink || `https://drive.google.com/file/d/${data.id}/view`,
    };
  } catch (err: any) {
    console.error('Google Drive save failed:', err);
    return {
      success: false,
      error: err.message || 'Failed to save to Google Drive',
    };
  }
}
