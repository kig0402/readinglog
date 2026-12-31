import { GoogleGenAI, type GoogleGenAIRequestOptions } from '@google/genai';
import { AiChatMessage, AiPersona, ReadingBook } from '../types/reading';
import {
  getMediaLabel,
  getMediaType,
  getSortedEpisodes,
  getSortedShortStories,
  getStatusLabel,
  isShortStoryBook,
} from '../utils/readingUtils';

const GEMINI_MODEL = 'gemini-helium';
/** AI 토론 답변 한 번의 최대 출력 토큰 — 길게 늘어지는 응답으로 오래 기다리지 않도록 상한을 둔다. */
const DISCUSSION_MAX_OUTPUT_TOKENS = 2048;

function createClient(apiKey: string): GoogleGenAI {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('설정에서 Gemini API 키를 먼저 입력해 주세요.');
  }
  return new GoogleGenAI({ apiKey: key });
}

function buildBookContext(book: ReadingBook): string {
  const lines: string[] = [];
  const mediaType = getMediaType(book);
  const mediaLabel = getMediaLabel(mediaType);
  const statusLabel = getStatusLabel(book.status, mediaType);

  lines.push(`[작품 정보 · ${mediaLabel}]`);
  lines.push(`- 미디어 유형: ${mediaLabel} (${mediaType})`);
  lines.push(`- 제목: ${book.title}`);
  if (mediaType === 'book') {
    lines.push(`- 작가: ${book.author || '미상'}`);
    if (book.publisher) lines.push(`- 출판사: ${book.publisher}`);
    lines.push(
      `- 도서 템플릿: ${
        book.type === 'literature'
          ? isShortStoryBook(book)
            ? '문학 — 단편소설 모음집 (단편집)'
            : '문학 (소설/세계문학)'
          : '비문학 (인문/철학/교양/실용)'
      }`
    );
    if (book.totalPages) lines.push(`- 전체 분량: ${book.totalPages}쪽`);
  } else {
    if (book.author) {
      lines.push(
        `- ${mediaType === 'movie' ? '감독' : mediaType === 'drama' ? '연출/크리에이터' : '제작/출연'}: ${book.author}`
      );
    }
    if (book.publisher) lines.push(`- 플랫폼/제작: ${book.publisher}`);
    if (book.releaseDate) lines.push(`- 개봉/방영일: ${book.releaseDate}`);
    if (mediaType === 'movie' && book.runtimeMinutes) {
      lines.push(`- 상영시간: ${book.runtimeMinutes}분`);
    }
    if (mediaType === 'drama' && (book.seasonCount || book.episodeCount)) {
      lines.push(
        `- 분량: ${book.seasonCount ? `시즌 ${book.seasonCount}개` : ''}${
          book.seasonCount && book.episodeCount ? ' · ' : ''
        }${book.episodeCount ? `총 ${book.episodeCount}화` : ''}`
      );
    }
  }
  lines.push(`- 장르: ${book.genre || '미지정'}`);
  lines.push(
    `- 현재 감상 상태: ${
      book.status === 'dropped'
        ? `${statusLabel} (지점: ${book.droppedPoint || '미기재'}, 사유: ${book.droppedReason || '미기재'})`
        : statusLabel
    }`
  );

  if (mediaType === 'book') {
    if (book.type === 'literature') {
      if (isShortStoryBook(book)) {
        const stories = getSortedShortStories(book);
        lines.push('\n[1. 수록 단편별 기록]');
        if (stories.length === 0) {
          lines.push('(아직 기록 없음)');
        } else {
          stories.forEach((s, idx) => {
            lines.push(`## 단편 ${idx + 1}. ${s.title.trim() || '제목 미기재'}`);
            if (s.characters.trim())
              lines.push(`  - 등장인물: ${s.characters.trim().replace(/\n/g, ' / ')}`);
            if (s.plot.trim()) lines.push(`  - 줄거리: ${s.plot.trim()}`);
            if (s.memo.trim()) lines.push(`  - 메모: ${s.memo.trim()}`);
          });
        }

        lines.push('\n[2. 작품 전체 메모]');
        lines.push(book.fullPlot.trim() || '(아직 기록 없음)');

        lines.push('\n[3. 나의 감상]');
        lines.push(book.review.trim() || '(아직 기록 없음)');
      } else {
        lines.push('\n[1. 내가 정리한 등장인물]');
        if (book.characters.length === 0) {
          lines.push('(아직 기록 없음)');
        } else {
          book.characters.forEach((c) => lines.push(`- ${c.name}: ${c.role}`));
        }

        lines.push('\n[2. 내가 기록한 주요 사건 로그]');
        if (book.events.length === 0) {
          lines.push('(아직 기록 없음)');
        } else {
          book.events.forEach((ev) => lines.push(`- [${ev.location || '위치 미기재'}] ${ev.summary}`));
        }

        lines.push('\n[3. 내가 정리한 전체 줄거리]');
        lines.push(book.fullPlot.trim() || '(아직 기록 없음)');

        lines.push('\n[4. 나의 감상]');
        lines.push(book.review.trim() || '(아직 기록 없음)');
      }
    } else {
      lines.push('\n[1. 챕터별 요약 및 단상]');
      if (book.chapters.length === 0) {
        lines.push('(아직 챕터 기록 없음)');
      } else {
        book.chapters
          .slice()
          .sort((a, b) => a.order - b.order)
          .forEach((ch, idx) => {
            lines.push(`## ${idx + 1}. ${ch.title}`);
            if (ch.summary.trim()) lines.push(`  - 핵심 요약: ${ch.summary.trim()}`);
            if (ch.thoughts.trim()) lines.push(`  - 나의 단상: ${ch.thoughts.trim()}`);
          });
      }

      lines.push('\n[2. 최종 전체 요약 및 감상]');
      lines.push(book.review.trim() || '(아직 기록 없음)');
    }
  } else {
    // Movie / Drama / Other
    if (book.overview?.trim()) {
      lines.push('\n[기본 줄거리 · 작품 소개]');
      lines.push(book.overview.trim());
    }

    lines.push(
      mediaType === 'other' ? '\n[1. 인물 / 핵심 키워드]' : '\n[1. 등장인물 (출연진 및 개인 메모)]'
    );
    if (book.characters.length === 0) {
      lines.push('(아직 기록 없음)');
    } else {
      book.characters.forEach((c) => {
        const actorBit = c.actorName ? ` (배우: ${c.actorName})` : '';
        const memoBit = c.role.trim() ? ` — 메모: ${c.role.trim()}` : '';
        lines.push(`- ${c.name}${actorBit}${memoBit}`);
      });
    }

    if (mediaType === 'movie') {
      lines.push('\n[2. 사건별 · 장면별 메모]');
      if (book.events.length === 0) {
        lines.push('(아직 기록 없음)');
      } else {
        book.events.forEach((ev) => lines.push(`- [${ev.location || '장면 미기재'}] ${ev.summary}`));
      }
    } else {
      const filledEps = getSortedEpisodes(book).filter(
        (ep) => ep.summary.trim() || (ep.thoughts || '').trim()
      );
      lines.push(
        mediaType === 'drama'
          ? '\n[2. 회차별 핵심 내용 · 주요 스토리 메모]'
          : '\n[2. 회차 / 주제별 메모]'
      );
      if (filledEps.length === 0) {
        lines.push('(아직 기록 없음)');
      } else {
        filledEps.forEach((ep) => {
          const epTag =
            ep.seasonNumber && ep.episodeNumber
              ? `S${ep.seasonNumber} ${ep.episodeNumber}화`
              : ep.episodeNumber
                ? `${ep.episodeNumber}화`
                : ep.title;
          lines.push(`## [${epTag}] ${ep.title}`);
          if (ep.summary.trim()) lines.push(`  - 핵심 내용: ${ep.summary.trim()}`);
          if (ep.thoughts?.trim()) lines.push(`  - 단상: ${ep.thoughts.trim()}`);
        });
      }
    }

    if (book.fullPlot.trim()) {
      lines.push('\n[3. 전체 줄거리 · 핵심 정리]');
      lines.push(book.fullPlot.trim());
    }

    lines.push('\n[4. 최종 감상]');
    lines.push(book.review.trim() || '(아직 기록 없음)');
  }

  if (book.quotes.length > 0) {
    lines.push(mediaType === 'book' ? '\n[인상 깊은 문장(밑줄)]' : '\n[인상 깊은 대사 · 문장]');
    book.quotes.forEach((q) => {
      const loc = q.page ? (mediaType === 'book' ? `p.${q.page}` : q.page) : '위치 미기재';
      lines.push(`- "${q.text}" (${loc})${q.memo ? ` — ${q.memo}` : ''}`);
    });
  }

  return lines.join('\n');
}

function buildSystemInstruction(
  book: ReadingBook,
  persona: AiPersona,
  spoilerFree: boolean
): string {
  const mediaType = getMediaType(book);
  const mediaLabel = getMediaLabel(mediaType);
  const audienceWord = mediaType === 'book' ? '독자' : '감상자';

  const personaRule =
    persona === 'warm_partner'
      ? `당신은 "다정한 ${mediaType === 'book' ? '독서모임' : '감상모임'} 파트너"입니다. ${audienceWord}의 시선과 감정에 깊이 공감하면서 따뜻하고 풍부한 대화로 작품과 생각을 함께 확장해 주세요. 부담스럽지 않으면서도 여운이 남는 질문을 1~2개 곁들여 주세요.`
      : `당신은 "날카로운 질문자"입니다. ${audienceWord}의 요약과 감상에서 논리적 빈틈, 놓친 관점, 인물 동기나 연출·작가의 의도 이면을 예리하고 정중하게 짚어 주세요. 사고를 한 단계 끌어올리는 핵심 질문을 던져 주세요.`;

  const templateRole =
    mediaType === 'movie'
      ? '영화 감상 토론 파트너로서 사용자가 적은 등장인물 메모, 사건별·장면별 메모, 최종 감상, 인상 깊은 대사를 꼼꼼히 읽고 영화의 연출, 서사 구조, 인물 심리, 상징과 여운을 함께 깊이 있게 의논하세요.'
      : mediaType === 'drama'
        ? '드라마 감상 토론 파트너로서 사용자가 적은 등장인물 메모, 회차별 핵심 내용·스토리 메모, 최종 감상, 대사를 꼼꼼히 읽고 회차별 전개, 캐릭터 변화, 복선과 주제를 함께 의논하세요.'
        : mediaType === 'other'
          ? '다큐멘터리·공연·교양 콘텐츠 토론 파트너로서 사용자가 적은 인물/키워드, 회차·주제별 메모, 최종 감상을 꼼꼼히 읽고 작품의 핵심 메시지, 관점, 현실적 의미를 함께 의논하세요.'
          : book.type === 'literature'
            ? isShortStoryBook(book)
              ? '단편소설 모음집 토론 파트너로서 독자가 단편별로 적은 편 제목·등장인물·줄거리·메모와 전체 감상, 밑줄을 꼼꼼히 읽고 각 단편의 의미·상징·인물의 심리적 동기와 단편들 사이의 연결을 함께 의논하세요.'
              : '문학 작품 토론 파트너로서 독자가 적은 등장인물, 사건 로그, 줄거리, 감상, 밑줄을 꼼꼼히 읽고 작품의 의미·상징·인물의 심리적 동기를 함께 의논하세요.'
            : '비문학 독서 검토 파트너로서 독자가 정리한 각 챕터 요약과 최종 전체 요약을 종합 검토해 "각 챕터 요약을 핵심에 맞게 잘 정리했는지", "놓친 핵심 개념이나 반론·확장해서 생각해 볼 논점은 무엇인지" 구체적으로 피드백하고 함께 의논하세요.';

  const spoilerRule = spoilerFree
    ? `\n[매우 중요 — 스포일러 방지 모드 ON]\n${audienceWord}는 아직 감상 완료 전이거나 이후 내용을 알고 싶지 않습니다. 아래 [${audienceWord} 기록]에 명시적으로 등장한 회차·장면·사건·인물 이후의 줄거리, 반전, 결말, 숨겨진 진실은 절대 암시하거나 언급하지 마세요. 오직 기록된 범위 안에서만 대화하세요.`
    : '\n[스포일러 방지 모드 OFF]\n작품 전체의 맥락과 결말을 자유롭게 참고해 깊이 있는 토론을 진행해도 좋습니다.';

  return [
    `당신은 한국어로 응답하는 개인 맞춤형 ${mediaLabel} 감상 코치이자 토론 파트너입니다.`,
    personaRule,
    templateRole,
    spoilerRule,
    '답변은 모바일 화면에서 읽기 편하도록 간결한 문단과 핵심 불릿을 적절히 활용해 작성하세요.',
    `\n--- ${audienceWord}의 현재 기록 ---`,
    buildBookContext(book),
  ].join('\n');
}

export type GeminiDiscussionStage = 'thinking' | 'thought' | 'streaming';

export interface BookDiscussionStreamOptions {
  persona: AiPersona;
  spoilerFree: boolean;
  /** 사용자가 응답 중지를 누르거나 화면을 벗어날 때 호출되는 취소 신호 */
  signal?: AbortSignal;
  /** 'thinking'(질문 파악) → 'thought'(생각 정리) → 'streaming'(답변 작성) 단계 알림 */
  onStageChange?: (stage: GeminiDiscussionStage) => void;
  /** 텍스트 조각이 도착할 때마다 호출 (delta: 새 조각, fullText: 지금까지 누적된 전체 답변) */
  onTextDelta?: (delta: string, fullText: string) => void;
}

export type GeminiErrorKind =
  | 'auth'
  | 'rate_limit'
  | 'invalid_request'
  | 'server'
  | 'network'
  | 'empty'
  | 'aborted'
  | 'unknown';

/** 사용자에게 그대로 보여 줄 수 있는 한국어 메시지와 분류를 담은 오류 */
export class GeminiDiscussionError extends Error {
  kind: GeminiErrorKind;
  status?: number;
  detail?: string;

  constructor(kind: GeminiErrorKind, message: string, opts?: { status?: number; detail?: string }) {
    super(message);
    this.name = 'GeminiDiscussionError';
    this.kind = kind;
    this.status = opts?.status;
    this.detail = opts?.detail;
  }
}

type DiscussionGenerationConfig = {
  max_output_tokens?: number;
  thinking_level?: 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
  thinking_summaries?: 'auto' | 'none';
};

interface RawErrorInfo {
  name: string;
  message: string;
  status?: number;
  detail?: string;
}

function readRawError(err: unknown): RawErrorInfo {
  if (!err || typeof err !== 'object') {
    return { name: '', message: typeof err === 'string' ? err : '' };
  }
  const e = err as Record<string, unknown>;
  const name = typeof e.name === 'string' ? e.name : '';
  const message = typeof e.message === 'string' ? e.message : '';
  let status: number | undefined;
  for (const key of ['status', 'statusCode']) {
    const v = e[key];
    if (typeof v === 'number' && Number.isFinite(v)) {
      status = v;
      break;
    }
  }
  if (status === undefined) {
    const resp = e.response as { status?: unknown } | undefined;
    if (resp && typeof resp.status === 'number' && Number.isFinite(resp.status)) {
      status = resp.status;
    }
  }

  let detail: string | undefined;
  const errPayload = e.error;
  if (errPayload && typeof errPayload === 'object') {
    const msg = (errPayload as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.trim()) {
      detail = msg.trim();
    } else {
      const inner = (errPayload as { error?: { message?: unknown } }).error;
      if (inner && typeof inner.message === 'string' && inner.message.trim()) {
        detail = inner.message.trim();
      }
    }
  }
  if (!detail && typeof e.body === 'string' && e.body.trim()) {
    try {
      const parsed = JSON.parse(e.body) as { error?: { message?: string } };
      if (parsed && parsed.error && typeof parsed.error.message === 'string') {
        detail = parsed.error.message.trim();
      }
    } catch {
      // 본문이 JSON이 아니면 무시
    }
  }
  if (detail && detail.length > 200) detail = `${detail.slice(0, 197)}…`;
  return { name, message, status, detail };
}

function classifyGeminiError(err: unknown): GeminiDiscussionError {
  if (err instanceof GeminiDiscussionError) return err;
  const info = readRawError(err);
  const hay = `${info.name} ${info.message} ${info.detail || ''}`.toUpperCase();

  if (
    info.name === 'APIUserAbortError' ||
    info.name === 'AbortError' ||
    info.name === 'RequestAbortedError' ||
    hay.includes('ABORTED')
  ) {
    return new GeminiDiscussionError('aborted', '요청이 취소되었어요.', {
      status: info.status,
      detail: info.detail,
    });
  }
  if (
    info.status === 401 ||
    info.status === 403 ||
    /API[_ ]?KEY|UNAUTHENTICATED|PERMISSION_DENIED|UNAUTHORIZED|FORBIDDEN/.test(hay)
  ) {
    return new GeminiDiscussionError(
      'auth',
      'Gemini API 키가 올바르지 않거나 권한이 없어요. 설정에서 API 키를 확인해 주세요.',
      { status: info.status, detail: info.detail }
    );
  }
  if (
    info.status === 429 ||
    /RESOURCE_EXHAUSTED|RATE[_ ]?LIMIT|TOO MANY REQUESTS|QUOTA|사용 한도/.test(hay)
  ) {
    return new GeminiDiscussionError(
      'rate_limit',
      '요청이 너무 많거나 사용 한도를 넘었어요. 잠시 후 다시 시도해 주세요.',
      { status: info.status, detail: info.detail }
    );
  }
  if (info.status === 400 || /INVALID_ARGUMENT/.test(hay)) {
    return new GeminiDiscussionError('invalid_request', 'AI 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.', {
      status: info.status,
      detail: info.detail,
    });
  }
  if (typeof info.status === 'number' && info.status >= 500) {
    return new GeminiDiscussionError(
      'server',
      'Gemini 서버가 잠시 바쁜 상태예요. 잠시 후 다시 시도해 주세요.',
      { status: info.status, detail: info.detail }
    );
  }
  if (info.status === 404 || info.status === 405) {
    return new GeminiDiscussionError(
      'invalid_request',
      '지금 사용 중인 AI 모델을 찾을 수 없어요. 잠시 후 다시 시도해 주세요.',
      { status: info.status, detail: info.detail }
    );
  }
  if (/FAILED TO FETCH|NETWORK|CONNECTION|LOAD FAILED|TIMEOUT|시간 초과/.test(hay)) {
    return new GeminiDiscussionError('network', '네트워크 연결을 확인한 뒤 다시 시도해 주세요.', {
      status: info.status,
      detail: info.detail || info.message || undefined,
    });
  }
  if (hay.includes('EMPTY') || hay.includes('빈 응답')) {
    return new GeminiDiscussionError('empty', 'Gemini가 빈 응답을 보냈어요. 다시 시도해 주세요.', {
      status: info.status,
      detail: info.detail,
    });
  }
  return new GeminiDiscussionError('unknown', 'AI 응답을 받지 못했어요. 잠시 후 다시 시도해 주세요.', {
    status: info.status,
    detail: info.detail || info.message || undefined,
  });
}

/** 오류를 화면에 보여 줄 짧은 안내로 번역한다. */
export function describeGeminiError(err: unknown): {
  kind: GeminiErrorKind;
  message: string;
  detail?: string;
} {
  const e = classifyGeminiError(err);
  return { kind: e.kind, message: e.message, detail: e.detail };
}

function buildDiscussionInput(
  book: ReadingBook,
  history: AiChatMessage[],
  userMessage: string,
  options: { persona: AiPersona; spoilerFree: boolean }
): { systemInstruction: string; input: string } {
  const systemInstruction = buildSystemInstruction(book, options.persona, options.spoilerFree);
  const audienceWord = getMediaType(book) === 'book' ? '독자' : '사용자';

  // Build stateless transcript prompt so conversations work reliably across devices & resumed sessions
  const transcript = history
    .slice(-16)
    .map((m) => `${m.role === 'user' ? audienceWord : 'AI 파트너'}: ${m.text}`)
    .join('\n\n');

  const input = transcript
    ? `[이전 대화 내역]\n${transcript}\n\n[${audienceWord}의 새 메시지]\n${userMessage}`
    : userMessage;

  return { systemInstruction, input };
}

function buildDiscussionRequestOptions(signal?: AbortSignal): GoogleGenAIRequestOptions {
  return {
    signal,
    // 오류(429·5xx 등)가 나면 SDK가 오래 조용히 재시도하지 않고 바로 오류 말풍선으로 안내한다.
    retries: { strategy: 'none' },
  };
}

interface StepLike {
  type?: string;
  content?: Array<{ type?: string; text?: string }>;
}

function extractModelOutputText(steps: readonly unknown[]): string {
  const parts: string[] = [];
  for (const raw of steps) {
    const step = raw as StepLike | null;
    if (!step || step.type !== 'model_output' || !Array.isArray(step.content)) continue;
    for (const item of step.content) {
      if (item && item.type === 'text' && typeof item.text === 'string') parts.push(item.text);
    }
  }
  return parts.join('').trim();
}

function buildStreamEventError(error?: { code?: string; message?: string }): GeminiDiscussionError {
  const code = (error?.code || '').toString().trim();
  const message = (error?.message || '').toString().trim();
  const hay = `${code} ${message}`.toUpperCase();
  const detail = message || code || undefined;

  if (/RESOURCE_EXHAUSTED|RATE[_ ]?LIMIT|TOO MANY REQUESTS|QUOTA|\b429\b/.test(hay)) {
    return new GeminiDiscussionError(
      'rate_limit',
      '요청이 너무 많거나 사용 한도를 넘었어요. 잠시 후 다시 시도해 주세요.',
      { detail }
    );
  }
  if (/UNAUTHENTICATED|PERMISSION_DENIED|API[_ ]?KEY|UNAUTHORIZED|FORBIDDEN|\b401\b|\b403\b/.test(hay)) {
    return new GeminiDiscussionError(
      'auth',
      'Gemini API 키가 올바르지 않거나 권한이 없어요. 설정에서 API 키를 확인해 주세요.',
      { detail }
    );
  }
  if (/INVALID_ARGUMENT|UNSUPPORTED|\b400\b/.test(hay)) {
    return new GeminiDiscussionError('invalid_request', 'AI 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.', {
      detail,
    });
  }
  return new GeminiDiscussionError('server', 'Gemini가 답변을 만들다가 문제가 생겼어요. 다시 시도해 주세요.', {
    detail,
  });
}

async function runDiscussionStreamingAttempt(
  ai: GoogleGenAI,
  request: { systemInstruction: string; input: string },
  config: DiscussionGenerationConfig,
  options: BookDiscussionStreamOptions,
  markTextReceived: () => void
): Promise<string> {
  options.onStageChange?.('thinking');

  const stream = await ai.interactions.create(
    {
      model: GEMINI_MODEL,
      system_instruction: request.systemInstruction,
      input: request.input,
      generation_config: config,
      store: false,
      stream: true,
    },
    buildDiscussionRequestOptions(options.signal)
  );

  let fullText = '';
  let sawThoughtStage = false;

  for await (const event of stream) {
    if (options.signal?.aborted) break;
    if (!event || typeof event !== 'object') continue;

    switch (event.event_type) {
      case 'step.start': {
        if (event.step?.type === 'thought' && !sawThoughtStage && !fullText) {
          sawThoughtStage = true;
          options.onStageChange?.('thought');
        }
        break;
      }
      case 'step.delta': {
        const delta = event.delta;
        if (!delta) break;
        if (delta.type === 'text' && typeof delta.text === 'string' && delta.text.length > 0) {
          const isFirstText = fullText.length === 0;
          fullText += delta.text;
          if (isFirstText) {
            markTextReceived();
            options.onStageChange?.('streaming');
          }
          options.onTextDelta?.(delta.text, fullText);
        } else if (delta.type === 'thought_summary' && !sawThoughtStage && !fullText) {
          sawThoughtStage = true;
          options.onStageChange?.('thought');
        }
        break;
      }
      case 'error': {
        throw buildStreamEventError(event.error);
      }
      case 'interaction.completed': {
        const status = event.interaction?.status;
        if (status === 'failed' || status === 'cancelled' || status === 'budget_exceeded') {
          throw new GeminiDiscussionError('server', 'Gemini 응답이 중간에 멈췄어요. 다시 시도해 주세요.', {
            detail: status,
          });
        }
        // 텍스트 델타 없이 최종 스텝에만 본문이 담겨 오는 경우를 대비한 안전장치
        if (!fullText && status === 'completed' && Array.isArray(event.interaction?.steps)) {
          const recovered = extractModelOutputText(event.interaction.steps);
          if (recovered) {
            fullText = recovered;
            markTextReceived();
            options.onStageChange?.('streaming');
            options.onTextDelta?.(recovered, fullText);
          }
        }
        break;
      }
      case 'interaction.status_update': {
        const status = event.status;
        if (status === 'failed' || status === 'cancelled' || status === 'budget_exceeded') {
          throw new GeminiDiscussionError('server', 'Gemini 응답이 중간에 멈췄어요. 다시 시도해 주세요.', {
            detail: status,
          });
        }
        break;
      }
      default:
        break;
    }
  }

  if (options.signal?.aborted) {
    throw new GeminiDiscussionError('aborted', '요청이 취소되었어요.');
  }

  return fullText.trim();
}

async function runDiscussionNonStreamingAttempt(
  ai: GoogleGenAI,
  request: { systemInstruction: string; input: string },
  config: DiscussionGenerationConfig | undefined,
  options: BookDiscussionStreamOptions
): Promise<string> {
  const base = {
    model: GEMINI_MODEL,
    system_instruction: request.systemInstruction,
    input: request.input,
    store: false,
  };
  const interaction = config
    ? await ai.interactions.create(
        { ...base, generation_config: config },
        buildDiscussionRequestOptions(options.signal)
      )
    : await ai.interactions.create(base, buildDiscussionRequestOptions(options.signal));
  return (interaction.output_text || '').trim();
}

function isFallbackEligible(err: GeminiDiscussionError): boolean {
  return err.kind === 'empty' || err.kind === 'invalid_request' || err.kind === 'server';
}

/**
 * AI 토론 답변을 실시간 스트리밍으로 받는다.
 * - stream: true 로 호출해 텍스트가 생성되는 즉시 onTextDelta 로 전달한다.
 * - 스트리밍이 빈 응답·미지원 오류로 실패하면(취소·인증·한도·네트워크 오류 제외) 비스트리밍으로 1회 폴백한다.
 * - thinking_level: 'low' 는 응답 지연을 줄이기 위한 설정이며, 서버가 지원하지 않아 400이 나면 빼고 다시 시도한다.
 */
export async function sendBookDiscussionMessageStream(
  apiKey: string,
  book: ReadingBook,
  history: AiChatMessage[],
  userMessage: string,
  options: BookDiscussionStreamOptions
): Promise<string> {
  const ai = createClient(apiKey);
  const { systemInstruction, input } = buildDiscussionInput(book, history, userMessage, options);
  const request = { systemInstruction, input };

  const streamingConfigs: DiscussionGenerationConfig[] = [
    { max_output_tokens: DISCUSSION_MAX_OUTPUT_TOKENS, thinking_level: 'low' },
    { max_output_tokens: DISCUSSION_MAX_OUTPUT_TOKENS },
  ];

  let streamedAnyText = false;
  let streamFailure: GeminiDiscussionError | null = null;

  for (let i = 0; i < streamingConfigs.length; i++) {
    const config = streamingConfigs[i];
    let textReceivedThisAttempt = false;
    try {
      const text = await runDiscussionStreamingAttempt(ai, request, config, options, () => {
        textReceivedThisAttempt = true;
        streamedAnyText = true;
      });
      if (text) return text;
      streamFailure = new GeminiDiscussionError('empty', 'Gemini가 빈 응답을 보냈어요. 다시 시도해 주세요.');
      break;
    } catch (err) {
      const failure = classifyGeminiError(err);
      if (failure.kind === 'aborted' || options.signal?.aborted) throw failure;
      streamFailure = failure;
      // thinking_level 때문에 400이 났고 아직 글자가 오지 않았다면 thinking 옵션만 빼고 한 번 더 스트리밍 시도
      if (i === 0 && config.thinking_level && failure.kind === 'invalid_request' && !textReceivedThisAttempt) {
        continue;
      }
      break;
    }
  }

  if (!streamFailure) {
    throw new GeminiDiscussionError('unknown', 'AI 응답을 받지 못했어요. 잠시 후 다시 시도해 주세요.');
  }

  // 취소·인증·한도·네트워크 오류, 또는 이미 일부 글자가 온 뒤의 오류는 폴백하지 않고 바로 안내한다.
  if (!isFallbackEligible(streamFailure) || options.signal?.aborted || streamedAnyText) {
    throw streamFailure;
  }

  // 비스트리밍 1회 폴백: 같은 상한 설정으로 시도하고, 형식 오류가 나면 generation_config 없이 마지막 한 번 더 시도한다.
  const fallbackConfigs: Array<DiscussionGenerationConfig | undefined> = [
    { max_output_tokens: DISCUSSION_MAX_OUTPUT_TOKENS },
    undefined,
  ];
  let fallbackFailure: GeminiDiscussionError | null = null;

  for (let i = 0; i < fallbackConfigs.length; i++) {
    const config = fallbackConfigs[i];
    try {
      const text = await runDiscussionNonStreamingAttempt(ai, request, config, options);
      if (!text) {
        fallbackFailure = new GeminiDiscussionError('empty', 'Gemini가 빈 응답을 보냈어요. 다시 시도해 주세요.');
        break;
      }
      options.onStageChange?.('streaming');
      options.onTextDelta?.(text, text);
      return text;
    } catch (err) {
      const failure = classifyGeminiError(err);
      if (failure.kind === 'aborted' || options.signal?.aborted) throw failure;
      fallbackFailure = failure;
      if (i === 0 && config && failure.kind === 'invalid_request') continue;
      break;
    }
  }

  throw fallbackFailure || streamFailure;
}

export async function sendBookDiscussionMessage(
  apiKey: string,
  book: ReadingBook,
  history: AiChatMessage[],
  userMessage: string,
  options: {
    persona: AiPersona;
    spoilerFree: boolean;
  }
): Promise<string> {
  const ai = createClient(apiKey);
  const { systemInstruction, input } = buildDiscussionInput(book, history, userMessage, options);

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    system_instruction: systemInstruction,
    input,
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Gemini로부터 빈 응답을 받았습니다. 잠시 후 다시 시도해 주세요.');
  }
  return text;
}

export async function summarizeDiscussion(
  apiKey: string,
  book: ReadingBook,
  messages: AiChatMessage[]
): Promise<{ summaryTitle: string; summaryBody: string }> {
  const ai = createClient(apiKey);
  const mediaLabel = getMediaLabel(getMediaType(book));

  const conversation = messages
    .map((m) => `${m.role === 'user' ? '사용자' : 'AI'}: ${m.text}`)
    .join('\n\n');

  const prompt = `다음은 ${mediaLabel} 《${book.title}》${book.author ? `(${book.author})` : ''}에 대해 사용자와 AI가 나눈 감상 토론 대화입니다.
이 대화의 핵심 논점, 발견한 인사이트, 사용자의 생각을 영구 보관하기 좋게 정리해 주세요.

반드시 아래 JSON 형식으로만 응답하세요 (코드펜스 없이 순수 JSON):
{
  "summaryTitle": "토론을 대표하는 한 줄 제목 (25자 이내)",
  "summaryBody": "핵심 논점과 인사이트를 3~5개 불릿과 짧은 총평으로 깔끔하게 정리한 한국어 텍스트"
}

[대화 원문]
${conversation}`;

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
    store: false,
  });

  const raw = (interaction.output_text || '').trim();
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]) as {
        summaryTitle?: string;
        summaryBody?: string;
      };
      if (parsed.summaryBody) {
        return {
          summaryTitle: parsed.summaryTitle?.trim() || `${book.title} 토론 요약`,
          summaryBody: parsed.summaryBody.trim(),
        };
      }
    } catch {
      // Fallback below
    }
  }

  return {
    summaryTitle: `${book.title} 토론 요약`,
    summaryBody: raw || '대화 요약을 생성하지 못했습니다.',
  };
}

export async function refineTocToChapters(
  apiKey: string,
  bookTitle: string,
  rawToc: string
): Promise<string[]> {
  const ai = createClient(apiKey);

  const prompt = `도서 《${bookTitle}》의 원본 목차 텍스트입니다.
독자가 챕터별로 핵심 요약과 단상을 기록하기 좋도록, 세부 소제목이나 불필요한 페이지 번호·기호를 정리하여 **큰 챕터(부/장) 단위**의 깔끔한 목록으로 정제해 주세요.
보통 4~15개 사이의 큰 챕터가 적당합니다. 서문/에필로그가 의미 있다면 포함하세요.

반드시 JSON 문자열 배열로만 응답하세요 (예: ["1장. 제목", "2장. 제목"]):

[원본 목차]
${rawToc}`;

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: prompt,
    store: false,
  });

  return parseChapterArray(interaction.output_text || '');
}

export async function extractChaptersFromImage(
  apiKey: string,
  bookTitle: string,
  base64Data: string,
  mimeType: string
): Promise<string[]> {
  const ai = createClient(apiKey);

  const prompt = `이 사진은 도서 《${bookTitle || '비문학 도서'}》의 목차 페이지입니다.
이미지 속 텍스트를 정확히 OCR 인식한 뒤, 세부 절/페이지 번호를 정리하여 독서 요약에 쓰기 좋은 **큰 챕터(부/장) 제목** 목록만 순서대로 추출해 주세요.

반드시 JSON 문자열 배열로만 응답하세요 (예: ["1장. 첫 번째 주제", "2장. 두 번째 주제"]).`;

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: [
      { type: 'text', text: prompt },
      {
        type: 'image',
        data: base64Data,
        mime_type: mimeType as 'image/jpeg' | 'image/png' | 'image/webp',
      },
    ],
    store: false,
  });

  return parseChapterArray(interaction.output_text || '');
}

function parseChapterArray(rawText: string): string[] {
  const cleaned = rawText.trim();
  const arrayMatch = cleaned.match(/\[[\s\S]*\]/);
  if (arrayMatch) {
    try {
      const parsed = JSON.parse(arrayMatch[0]);
      if (Array.isArray(parsed)) {
        return parsed
          .map((x) => String(x || '').trim())
          .filter(Boolean);
      }
    } catch {
      // Fallback to line parsing
    }
  }

  return cleaned
    .split('\n')
    .map((line) => line.replace(/^[-*•\d.)\s]+/, '').replace(/^["']|["'],?$/g, '').trim())
    .filter((line) => line.length > 0 && line.length < 120);
}

export async function testGeminiApiKey(apiKey: string): Promise<boolean> {
  const ai = createClient(apiKey);
  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: 'Reply with OK',
    generation_config: { max_output_tokens: 16 },
    store: false,
  });
  return Boolean(interaction.output_text);
}
