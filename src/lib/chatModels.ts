export const DEFAULT_CHAT_MODEL = 'gemini-4-hydrogen';

export const CHAT_MODEL_LABELS = {
  [DEFAULT_CHAT_MODEL]: 'Gemini 4 Hydrogen',
  'gemini-3.8-flash': 'Gemini 3.8 Flash',
  'gemini-3.6-flash': 'Gemini 3.6 Flash',
  'gemini-3.5-flash-lite': 'Gemini 3.5 Flash-Lite',
} as const;

export type ChatModel = keyof typeof CHAT_MODEL_LABELS;
export const CHAT_MODELS = Object.keys(CHAT_MODEL_LABELS) as ChatModel[];

export function isChatModel(value: unknown): value is ChatModel {
  return typeof value === 'string' && Object.hasOwn(CHAT_MODEL_LABELS, value);
}
