import type { AgentTool } from '@atlas/core';

export type ToolOutcome = { text: string; error?: boolean };
/** 답을 만드는 동안 화면에 알리는 일들 */
export type TurnEvents = {
  signal: AbortSignal;
  onText: (delta: string) => void;
  /** 도구 사이에 모델이 남기는 짧은 진행 상황 */
  onNote: (text: string) => void;
  /** 모델이 도구에 넘길 내용을 쓰기 시작했을 때 */
  onTool: (name: string) => void;
  run: (name: string, input: unknown) => Promise<ToolOutcome>;
};
export type Said = { role: 'user' | 'assistant'; text: string };
export interface ChatAdapter {
  /** 한 번 묻고, 모델이 도구를 다 쓸 때까지 이어 갑니다. */
  send(text: string, events: TurnEvents): Promise<void>;
}
export type AdapterOptions = { system: string; tools: AgentTool[]; history: Said[] };

/** 사람에게 그대로 보여 줄 수 있는 오류 */
export class AiError extends Error {}

/** 도구를 이 횟수까지만 이어서 씁니다. 같은 자리를 맴도는 모델이 돈을 계속 쓰지 않게 합니다. */
export const MAX_STEPS = 30;

type Schema = { type?: string; properties?: Record<string, Schema>; required?: string[]; items?: Schema; enum?: unknown[] };
/** 모델이 준 값이 도구의 형식과 맞는지 봅니다. 중간에 끊긴 값을 그대로 실행하지 않으려는 확인입니다. */
export function invalidInput(schema: unknown, value: unknown, at = 'input'): string | undefined {
  const s = schema as Schema;
  if (s.type === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return `${at}은 객체여야 합니다.`;
    const v = value as Record<string, unknown>;
    for (const k of s.required ?? []) if (v[k] === undefined) return `${at}.${k}가 없습니다.`;
    for (const [k, sub] of Object.entries(s.properties ?? {})) {
      if (v[k] === undefined || v[k] === null) continue;
      const bad = invalidInput(sub, v[k], `${at}.${k}`);
      if (bad) return bad;
    }
  } else if (s.type === 'array') {
    if (!Array.isArray(value)) return `${at}은 배열이어야 합니다.`;
    for (let i = 0; i < value.length; i++) {
      const bad = s.items && invalidInput(s.items, value[i], `${at}[${i}]`);
      if (bad) return bad;
    }
  } else if (s.type && typeof value !== s.type) return `${at}은 ${s.type}이어야 합니다.`;
}
