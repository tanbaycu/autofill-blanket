export type AIProvider = 'gemini' | 'openai';

export interface AISettings {
  enabled: boolean;
  provider: AIProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
  captureScreenshot: boolean;
  includeProfileContext: boolean;
  customInstruction: string;
}

export interface AIFieldOptionItem {
  value: string;
  label: string;
}

export interface AIFormFieldDescriptor {
  index: number;
  fieldId: string;
  tagName: string;
  type: string;
  name: string;
  label: string;
  placeholder: string;
  ariaLabel: string;
  helperText: string;
  nearbyHeading: string;
  heuristicKind: string;
  required: boolean;
  maxLength: number;
  pattern: string;
  currentValuePreview: string;
  options?: AIFieldOptionItem[];
  rect: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
}

export interface AIPageContextSnapshot {
  url: string;
  hostname: string;
  pageTitle: string;
  pageLanguage: string;
  formHeading: string;
  formSummaryText: string;
  viewport: {
    width: number;
    height: number;
  };
  fields: AIFormFieldDescriptor[];
}

export interface AIFillSuggestionItem {
  fieldId: string;
  value: string;
  detectedPurpose: string;
  confidence: number;
}

export interface AIFillPlanResponse {
  ok: boolean;
  pageSummary?: string;
  suggestions: AIFillSuggestionItem[];
  usedVision: boolean;
  provider: AIProvider;
  model: string;
  latencyMs: number;
  error?: string;
}

export interface AIConnectionTestResult {
  ok: boolean;
  provider: AIProvider;
  model: string;
  latencyMs: number;
  message: string;
}
