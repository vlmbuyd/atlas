import { baseUrl, modelOf, providerOf, type AiConfig, type ProviderId } from './config';
import { AiError, MAX_STEPS, invalidInput, type AdapterOptions, type ChatAdapter, type TurnEvents } from './types';

/** OpenAI, Gemini, OpenRouter, Ollama처럼 chat/completions 형식을 받는 곳과 이야기합니다. */
type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string }; [extra: string]: unknown };
type Message = { role: 'system' | 'user'; content: string } | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] } | { role: 'tool'; tool_call_id: string; content: string };
type Delta = { content?: string | null; tool_calls?: (Partial<ToolCall> & { index?: number })[] };

export async function request(c: AiConfig, id: ProviderId, path: string, init: RequestInit = {}) {
  const name = providerOf(id).name;
  const key = c.keys[id];
  let res: Response;
  try {
    res = await fetch(baseUrl(c, id) + path, {
      ...init,
      headers: { ...(init.body ? { 'Content-Type': 'application/json' } : {}), ...(key ? { Authorization: `Bearer ${key}` } : {}) },
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e;
    throw new AiError(id === 'ollama' ? 'Ollama에 연결하지 못했어요. 켜져 있는지, 이 앱의 접근을 허락했는지 확인해 주세요.' : `${name}에 연결하지 못했어요. 주소와 인터넷 연결을 확인해 주세요.`);
  }
  if (res.ok) return res;
  let detail = '';
  try {
    const body = await res.json();
    const err = (Array.isArray(body) ? body[0] : body)?.error;
    detail = typeof err === 'string' ? err : (err?.message ?? '');
  } catch {}
  if (res.status === 401 || /api key/i.test(detail)) throw new AiError(`${name} API 키가 맞지 않아요. 설정에서 다시 넣어 주세요.`);
  if (res.status === 404) throw new AiError(`${name}에서 그 모델이나 주소를 찾지 못했어요. ${detail}`);
  if (res.status === 429) throw new AiError(`${name} 사용 한도에 닿았어요. 잠시 뒤에 다시 하거나 요금제를 확인해 주세요. ${detail}`);
  if (res.status >= 500) throw new AiError(`${name} 서버가 바빠요. 잠시 뒤에 다시 해 주세요.`);
  throw new AiError(`${name}이 요청을 받지 않았어요. ${detail || res.status}`);
}

export async function listOpenModels(c: AiConfig, id: ProviderId = c.provider) {
  const body = (await (await request(c, id, '/models')).json()) as { data?: { id: string }[] };
  return (body.data ?? []).map((m) => m.id.replace(/^models\//, '')).sort();
}

async function* events(body: ReadableStream<Uint8Array>) {
  const reader = body.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader();
  let buf = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buf += value ?? '';
      const lines = buf.split(/\r?\n/);
      buf = done ? '' : lines.pop()!;
      for (const l of lines) {
        const data = l.startsWith('data:') ? l.slice(5).trim() : '';
        if (data && data !== '[DONE]') yield JSON.parse(data) as { choices?: { delta?: Delta; finish_reason?: string | null }[]; error?: { message?: string } };
      }
      if (done) return;
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }
}

export class OpenAdapter implements ChatAdapter {
  private messages: Message[];
  constructor(
    private config: AiConfig,
    private options: AdapterOptions,
  ) {
    this.messages = [{ role: 'system', content: options.system }, ...options.history.map((h) => ({ role: h.role, content: h.text }) as Message)];
  }

  async send(text: string, ev: TurnEvents) {
    const start = this.messages.length;
    this.messages.push({ role: 'user', content: text });
    for (let step = 0; step < MAX_STEPS; step++) {
      let said = '';
      let finish: string | null | undefined;
      const calls: ToolCall[] = [];
      try {
        const res = await request(this.config, this.config.provider, '/chat/completions', {
          method: 'POST',
          signal: ev.signal,
          body: JSON.stringify({
            model: modelOf(this.config),
            stream: true,
            messages: this.messages,
            tools: this.options.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } })),
          }),
        });
        if (!res.body) throw new AiError('답을 받지 못했어요.');
        for await (const e of events(res.body)) {
          if (e.error) throw new AiError(`모델이 답하다가 멈췄어요. ${e.error.message ?? ''}`);
          const choice = e.choices?.[0];
          if (!choice) continue;
          if (choice.delta?.content) {
            said += choice.delta.content;
            ev.onText(choice.delta.content);
          }
          for (const d of choice.delta?.tool_calls ?? []) {
            const { index, function: fn, ...rest } = d;
            // 번호를 주지 않는 서버는 새 id가 올 때마다 새 호출로 봅니다.
            let at = index ?? (d.id && !calls.some((c) => c.id === d.id) ? calls.length : Math.max(0, calls.length - 1));
            // 여러 호출에 모두 같은 번호를 붙이는 서버도 있습니다.
            if (calls[at] && d.id && calls[at].id !== d.id && fn?.name) at = calls.length;
            const have = calls[at];
            if (!have) {
              // Gemini의 서명처럼 모르는 값도 그대로 두었다가 다음 요청에 돌려줍니다.
              calls[at] = { ...rest, id: d.id || `call_${step}_${at}`, type: 'function', function: { name: fn?.name ?? '', arguments: fn?.arguments ?? '' } };
              if (fn?.name) ev.onTool(fn.name);
            } else {
              const { id: _id, type: _type, ...extra } = rest;
              Object.assign(have, extra);
              have.function.arguments += fn?.arguments ?? '';
            }
          }
          finish = choice.finish_reason ?? finish;
        }
      } catch (e) {
        if (this.messages.length === start + 1) this.messages.length = start;
        throw e;
      }

      const ready = calls.filter(Boolean);
      this.messages.push({ role: 'assistant', content: said || null, ...(ready.length ? { tool_calls: ready } : {}) });
      const cut = finish === 'length';
      for (const call of ready) {
        let out;
        if (cut) out = { text: '답이 중간에 끊겨 실행하지 않았습니다.' };
        else if (ev.signal.aborted) out = { text: '사용자가 멈췄습니다.' };
        else {
          const tool = this.options.tools.find((t) => t.name === call.function.name);
          let input: unknown;
          let bad = tool ? undefined : `${call.function.name} 도구는 없습니다.`;
          try {
            input = JSON.parse(call.function.arguments || '{}');
          } catch {
            bad ??= '도구에 넘긴 JSON을 읽지 못했습니다. 다시 써 주세요.';
          }
          bad ??= invalidInput(tool!.input_schema, input);
          out = bad ? { text: `오류: ${bad}` } : await ev.run(call.function.name, input);
        }
        this.messages.push({ role: 'tool', tool_call_id: call.id, content: out.text });
      }
      if (ev.signal.aborted) throw new DOMException('멈춤', 'AbortError');
      if (cut) throw new AiError('답이 너무 길어서 중간에 끊겼어요. 나눠서 부탁해 주세요.');
      if (finish === 'content_filter') throw new AiError('모델이 이 요청에는 답하지 않기로 했어요. 말을 바꿔서 다시 해 주세요.');
      if (!ready.length) return;
    }
    throw new AiError('단계가 너무 많아져서 멈췄어요. 조금씩 나눠서 부탁해 주세요.');
  }
}
