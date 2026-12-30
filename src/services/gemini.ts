import { GoogleGenAI } from '@google/genai';
import { AiChatMessage, AiPersona, ReadingBook } from '../types/reading';
import { getSortedShortStories, isShortStoryBook } from '../utils/readingUtils';

const GEMINI_MODEL = 'gemini-helium';

function createClient(apiKey: string): GoogleGenAI {
  const key = apiKey.trim();
  if (!key) {
    throw new Error('설정에서 Gemini API 키를 먼저 입력해 주세요.');
  }
  return new GoogleGenAI({ apiKey: key });
}

function buildBookContext(book: ReadingBook): string {
  const lines: string[] = [];
  lines.push(`[도서 정보]`);
  lines.push(`- 제목: ${book.title}`);
  lines.push(`- 작가: ${book.author || '미상'}`);
  if (book.publisher) lines.push(`- 출판사: ${book.publisher}`);
  lines.push(
    `- 유형: ${
      book.type === 'literature'
        ? isShortStoryBook(book)
          ? '문학 — 단편소설 모음집 (단편집)'
          : '문학 (소설/세계문학)'
        : '비문학 (인문/철학/교양/실용)'
    }`
  );
  lines.push(`- 장르: ${book.genre || '미지정'}`);
  lines.push(
    `- 현재 독서 상태: ${
      book.status === 'completed'
        ? '완독'
        : book.status === 'dropped'
          ? `중도포기 (중단 지점: ${book.droppedPoint || '미기재'}, 사유: ${book.droppedReason || '미기재'})`
          : '독서중'
    }`
  );
  if (book.totalPages) lines.push(`- 전체 분량: ${book.totalPages}쪽`);

  if (book.type === 'literature') {
    if (isShortStoryBook(book)) {
      const stories = getSortedShortStories(book);
      lines.push('\n[1. 수록 단편별 기록]');
      if (stories.length === 0) {
        lines.push('(아직 기록 없음)');
      } else {
        stories.forEach((s, idx) => {
          lines.push(`## 단편 ${idx + 1}. ${s.title.trim() || '제목 미기재'}`);
          if (s.characters.trim()) lines.push(`  - 등장인물: ${s.characters.trim().replace(/\n/g, ' / ')}`);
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

  if (book.quotes.length > 0) {
    lines.push('\n[인상 깊은 문장(밑줄)]');
    book.quotes.forEach((q) => {
      lines.push(`- "${q.text}" (${q.page ? `p.${q.page}` : '페이지 미기재'})${q.memo ? ` — ${q.memo}` : ''}`);
    });
  }

  return lines.join('\n');
}

function buildSystemInstruction(
  book: ReadingBook,
  persona: AiPersona,
  spoilerFree: boolean
): string {
  const personaRule =
    persona === 'warm_partner'
      ? '당신은 "다정한 독서모임 파트너"입니다. 독자의 시선과 감정에 깊이 공감하면서 따뜻하고 풍부한 대화로 작품과 생각을 함께 확장해 주세요. 부담스럽지 않으면서도 여운이 남는 질문을 1~2개 곁들여 주세요.'
      : '당신은 "날카로운 질문자"입니다. 독자의 요약과 감상에서 논리적 빈틈, 놓친 관점, 인물 동기나 저자 주장의 이면을 예리하고 정중하게 짚어 주세요. 사고를 한 단계 끌어올리는 핵심 질문을 던져 주세요.';

  const templateRole =
    book.type === 'literature'
      ? isShortStoryBook(book)
        ? '단편소설 모음집 토론 파트너로서 독자가 단편별로 적은 편 제목·등장인물·줄거리·메모와 전체 감상, 밑줄을 꼼꼼히 읽고 각 단편의 의미·상징·인물의 심리적 동기와 단편들 사이의 연결을 함께 의논하세요.'
        : '문학 작품 토론 파트너로서 독자가 적은 등장인물, 사건 로그, 줄거리, 감상, 밑줄을 꼼꼼히 읽고 작품의 의미·상징·인물의 심리적 동기를 함께 의논하세요.'
      : '비문학 독서 검토 파트너로서 독자가 정리한 각 챕터 요약과 최종 전체 요약을 종합 검토해 "각 챕터 요약을 핵심에 맞게 잘 정리했는지", "놓친 핵심 개념이나 반론·확장해서 생각해 볼 논점은 무엇인지" 구체적으로 피드백하고 함께 의논하세요.';

  const spoilerRule = spoilerFree
    ? '\n[매우 중요 — 스포일러 방지 모드 ON]\n독자는 아직 완독 전이거나 이후 내용을 알고 싶지 않습니다. 아래 [독자 기록]에 명시적으로 등장한 사건·인물·범위 이후의 줄거리, 반전, 결말, 숨겨진 진실은 절대 암시하거나 언급하지 마세요. 오직 독자가 기록한 범위 안에서만 대화하세요.'
    : '\n[스포일러 방지 모드 OFF]\n작품 전체의 맥락과 결말을 자유롭게 참고해 깊이 있는 토론을 진행해도 좋습니다.';

  return [
    '당신은 한국어로 응답하는 개인 맞춤형 독서 코치이자 독서 토론 파트너입니다.',
    personaRule,
    templateRole,
    spoilerRule,
    '답변은 모바일 화면에서 읽기 편하도록 간결한 문단과 핵심 불릿을 적절히 활용해 작성하세요.',
    '\n--- 독자의 현재 기록 ---',
    buildBookContext(book),
  ].join('\n');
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
  const systemInstruction = buildSystemInstruction(book, options.persona, options.spoilerFree);

  // Build stateless transcript prompt so conversations work reliably across devices & resumed sessions
  const transcript = history
    .slice(-16)
    .map((m) => `${m.role === 'user' ? '독자' : 'AI 파트너'}: ${m.text}`)
    .join('\n\n');

  const combinedInput = transcript
    ? `[이전 대화 내역]\n${transcript}\n\n[독자의 새 메시지]\n${userMessage}`
    : userMessage;

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    system_instruction: systemInstruction,
    input: combinedInput,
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

  const conversation = messages
    .map((m) => `${m.role === 'user' ? '독자' : 'AI'}: ${m.text}`)
    .join('\n\n');

  const prompt = `다음은 도서 《${book.title}》(${book.author})에 대해 독자와 AI가 나눈 독서 토론 대화입니다.
이 대화의 핵심 논점, 발견한 인사이트, 독자의 생각을 영구 보관하기 좋게 정리해 주세요.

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
          summaryTitle: parsed.summaryTitle?.trim() || `${book.title} 독서 토론 요약`,
          summaryBody: parsed.summaryBody.trim(),
        };
      }
    } catch {
      // Fallback below
    }
  }

  return {
    summaryTitle: `${book.title} 독서 토론 요약`,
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
