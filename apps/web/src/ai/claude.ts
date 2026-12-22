import Anthropic from '@anthropic-ai/sdk';
import { baseUrl, modelOf, type AiConfig } from './config';
import { AiError, MAX_STEPS, invalidInput, type AdapterOptions, type ChatAdapter, type TurnEvents } from './types';

type Beta = Anthropic.Beta.Messages.BetaMessageParam;
type Block = Anthropic.Beta.Messages.BetaContentBlock;

/** 진행 상황을 알려 주고, 안전 장치에 막히면 다른 모델이 이어받을 수 있는 모델들 */
const NEWEST = /^claude-(?:fable-5|mythos-5|opus-5-[5-9]|sonnet-5-[5-9])/;
const ADAPTIVE = /^claude-(?:(?:fable|mythos|opus|sonnet)-(?:5|4-[6-9])|haiku-5)/;

const client = (c: AiConfig) =>
  new Anthropic({
    apiKey: c.keys.claude,
    baseURL: baseUrl(c, 'claude'),
    // 키는 쓰는 사람이 자기 기기에 직접 넣은 것이고, 이 화면에서 Anthropic으로만 갑니다.
    dangerouslyAllowBrowser: true,
  });

export async function listClaudeModels(c: AiConfig) {
  const ids: string[] = [];
  try {
    for await (const m of client(c).models.list({ limit: 100 })) ids.push(m.id);
  } catch (e) {
    throw explain(e);
  }
  return ids;
}

function explain(e: unknown): Error {
  if (e instanceof Anthropic.APIUserAbortError) return new DOMException('멈춤', 'AbortError');
  if (e instanceof Anthropic.AuthenticationError) return new AiError('Claude API 키가 맞지 않아요. 설정에서 다시 넣어 주세요.');
  if (e instanceof Anthropic.PermissionDeniedError) return new AiError('이 키로는 쓸 수 없는 모델이에요. 설정에서 다른 모델을 골라 주세요.');
  if (e instanceof Anthropic.NotFoundError) return new AiError('그 모델을 찾지 못했어요. 설정에서 모델을 다시 골라 주세요.');
  if (e instanceof Anthropic.RateLimitError) return new AiError('지금은 요청이 많아서 받지 못했어요. 잠시 뒤에 다시 해 주세요.');
  if (e instanceof Anthropic.APIConnectionError) return new AiError('Claude에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.');
  if (e instanceof Anthropic.InternalServerError) return new AiError('Claude 서버가 바빠요. 잠시 뒤에 다시 해 주세요.');
  if (e instanceof Anthropic.APIError) return new AiError(`Claude가 요청을 받지 않았어요. ${e.message}`);
  return e instanceof Error ? e : new Error(String(e));
}

/** 다른 모델이 이어받은 답을 돌려보낼 때, 앞 모델이 남긴 생각과 도구 호출은 빼야 합니다. */
function echo(content: Block[]): Block[] {
  const last = content.map((b) => b.type).lastIndexOf('fallback');
  return last < 0 ? content : content.filter((b, i) => i >= last || b.type === 'text' || b.type === 'fallback');
}

export class ClaudeAdapter implements ChatAdapter {
  private messages: Beta[];
  constructor(
    private config: AiConfig,
    private options: AdapterOptions,
  ) {
    this.messages = options.history.map((h) => ({ role: h.role, content: h.text }));
  }

  async send(text: string, ev: TurnEvents) {
    const api = client(this.config);
    const model = modelOf(this.config, 'claude');
    const newest = NEWEST.test(model);
    const start = this.messages.length;
    this.messages.push({ role: 'user', content: text });
    let badJson = 0;

    for (let step = 0; step < MAX_STEPS; step++) {
      let message;
      try {
        const stream = api.beta.messages.stream(
          {
            model,
            max_tokens: ADAPTIVE.test(model) ? 64000 : 16000,
            system: this.options.system,
            messages: this.messages,
            tools: this.options.tools.map((t) => ({ ...t, input_schema: t.input_schema as Anthropic.Beta.Messages.BetaTool.InputSchema, eager_input_streaming: true })),
            cache_control: { type: 'ephemeral' },
            ...(ADAPTIVE.test(model) ? { output_config: { effort: this.config.effort }, thinking: { type: 'adaptive' as const, ...(newest ? { display: 'updates' as const } : {}) } } : {}),
            ...(newest ? { fallbacks: 'default' as const, betas: ['server-side-fallback-2026-07-01', 'thinking-display-updates-2026-08-18'] } : {}),
          },
          { signal: ev.signal },
        );
        stream.on('text', ev.onText);
        stream.on('streamEvent', (e) => {
          if (e.type === 'content_block_start' && e.content_block.type === 'tool_use') ev.onTool(e.content_block.name);
        });
        stream.on('contentBlock', (b) => {
          if (b.type === 'thinking' && b.thinking.trim()) ev.onNote(b.thinking.trim());
        });
        message = await stream.finalMessage();
      } catch (e) {
        // 도구에 넘길 JSON이 깨져서 읽지 못한 것이면 같은 요청을 두 번까지 다시 보냅니다.
        if (e instanceof Anthropic.AnthropicError && !(e instanceof Anthropic.APIError) && /JSON/i.test(e.message) && badJson++ < 2) continue;
        this.forget(start);
        throw explain(e);
      }

      if (message.stop_reason === 'refusal') {
        this.forget(start);
        throw new AiError('Claude가 이 요청에는 답하지 않기로 했어요. 말을 바꿔서 다시 해 주세요.');
      }
      const content = echo(message.content);
      if (content.length) this.messages.push({ role: 'assistant', content });
      const calls = content.filter((b) => b.type === 'tool_use');
      if (message.stop_reason !== 'tool_use' || !calls.length) {
        // 실행하지 않은 도구 호출이 이력에 남으면 다음 요청이 막히므로 답을 채워 둡니다.
        if (calls.length) this.messages.push({ role: 'user', content: calls.map((b) => ({ type: 'tool_result' as const, tool_use_id: b.id, is_error: true, content: '답이 중간에 끊겨 실행하지 않았습니다.' })) });
        if (message.stop_reason === 'max_tokens') throw new AiError('답이 너무 길어서 중간에 끊겼어요. 나눠서 부탁해 주세요.');
        if (message.stop_reason === 'model_context_window_exceeded') throw new AiError('대화가 너무 길어졌어요. 새 대화를 시작해 주세요.');
        return;
      }

      const results: Anthropic.Beta.Messages.BetaToolResultBlockParam[] = [];
      for (const call of calls) {
        const tool = this.options.tools.find((t) => t.name === call.name);
        const bad = tool ? invalidInput(tool.input_schema, call.input) : `${call.name} 도구는 없습니다.`;
        const out = ev.signal.aborted ? { text: '사용자가 멈췄습니다.', error: true } : bad ? { text: JSON.stringify({ INVALID_INPUT: bad }), error: true } : await ev.run(call.name, call.input);
        results.push({ type: 'tool_result', tool_use_id: call.id, content: out.text, ...(out.error ? { is_error: true } : {}) });
      }
      this.messages.push({ role: 'user', content: results });
      if (ev.signal.aborted) throw new DOMException('멈춤', 'AbortError');
    }
    throw new AiError('단계가 너무 많아져서 멈췄어요. 조금씩 나눠서 부탁해 주세요.');
  }

  /** 답을 받지 못한 물음만 뺍니다. 이미 답이 오간 부분은 고치지 않습니다. */
  private forget(start: number) {
    if (this.messages.length === start + 1) this.messages.length = start;
  }
}
