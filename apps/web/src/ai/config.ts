import { useSyncExternalStore } from 'react';

/** AI 연결 설정. 키는 이 기기의 localStorage에만 두고, 고른 회사의 서버로만 보냅니다. */
export type ProviderId = 'claude' | 'openai' | 'gemini' | 'openrouter' | 'ollama' | 'custom';
export type Effort = 'low' | 'medium' | 'high';
export type AiConfig = {
  provider: ProviderId;
  keys: Partial<Record<ProviderId, string>>;
  models: Partial<Record<ProviderId, string>>;
  /** 직접 넣은 주소 (custom, ollama) */
  urls: Partial<Record<ProviderId, string>>;
  effort: Effort;
  image: 'none' | 'openai' | 'gemini';
  imageModels: Partial<Record<'openai' | 'gemini', string>>;
};
export type Provider = { id: ProviderId; name: string; url: string; needsKey: boolean; keyHint?: string; keyPage?: string; model?: string; note?: string };

export const PROVIDERS: Provider[] = [
  { id: 'claude', name: 'Claude', url: 'https://api.anthropic.com', needsKey: true, keyHint: 'sk-ant-…', keyPage: 'https://platform.claude.com/settings/keys', model: 'claude-opus-5-6', note: 'claude-opus-5-6은 대화를 30일 동안 보관하는 조건으로 쓸 수 있는 모델이에요.' },
  { id: 'openai', name: 'OpenAI', url: 'https://api.openai.com/v1', needsKey: true, keyHint: 'sk-…', keyPage: 'https://platform.openai.com/api-keys' },
  { id: 'gemini', name: 'Gemini', url: 'https://generativelanguage.googleapis.com/v1beta/openai', needsKey: true, keyHint: 'AIza…', keyPage: 'https://aistudio.google.com/apikey' },
  { id: 'openrouter', name: 'OpenRouter', url: 'https://openrouter.ai/api/v1', needsKey: true, keyHint: 'sk-or-…', keyPage: 'https://openrouter.ai/settings/keys', note: '키 하나로 여러 회사의 모델을 골라 쓸 수 있어요.' },
  { id: 'ollama', name: 'Ollama', url: 'http://localhost:11434/v1', needsKey: false, note: '내 컴퓨터에서 도는 모델이에요. 도구를 쓸 줄 아는 모델을 골라 주세요. 웹에서 쓰려면 Ollama의 OLLAMA_ORIGINS에 이 사이트 주소를 넣어야 해요.' },
  { id: 'custom', name: '다른 주소', url: '', needsKey: false, note: 'OpenAI와 같은 형식(chat/completions)을 받는 서버라면 무엇이든 연결할 수 있어요.' },
];
export const providerOf = (id: ProviderId) => PROVIDERS.find((p) => p.id === id) ?? PROVIDERS[0];

const KEY = 'atlas:ai';
const DEFAULTS: AiConfig = { provider: 'claude', keys: {}, models: {}, urls: {}, effort: 'medium', image: 'none', imageModels: {} };
let current: AiConfig = read();
const listeners = new Set<() => void>();

function read(): AiConfig {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}
export const getAi = () => current;
export function setAi(patch: Partial<AiConfig>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {}
  listeners.forEach((l) => l());
}
export const useAi = () =>
  useSyncExternalStore(
    (fn) => (listeners.add(fn), () => listeners.delete(fn)),
    getAi,
  );

export const baseUrl = (c: AiConfig, id = c.provider) => (c.urls[id]?.trim() || providerOf(id).url).replace(/\/+$/, '');
export const modelOf = (c: AiConfig, id = c.provider) => c.models[id]?.trim() || providerOf(id).model || '';
/** 채팅을 시작할 수 있는지. 부족한 것이 있으면 무엇인지 알려 줍니다. */
export function missing(c: AiConfig): string | undefined {
  const p = providerOf(c.provider);
  if (p.needsKey && !c.keys[p.id]) return `${p.name} API 키를 넣어 주세요.`;
  if (!baseUrl(c)) return '서버 주소를 넣어 주세요.';
  if (!modelOf(c)) return '모델을 골라 주세요.';
}
