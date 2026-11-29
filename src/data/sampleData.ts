import { NotebookLMStudioData, AudioSource } from '../types';

export const INITIAL_AUDIO_SOURCES: AudioSource[] = [];

export const INITIAL_NOTEBOOK_STUDIO: NotebookLMStudioData = {
  title: 'Audio Session Notebook',
  caseOrMeetingRef: 'Active Workspace Session',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  sources: [],
  executiveSummary: '',
  keyPoints: [],
  actionItems: [],
  entities: [],
  qaCards: [],
  mindMapNodes: [],
  chatHistory: [],
  audioPodcastScript: '',
};
