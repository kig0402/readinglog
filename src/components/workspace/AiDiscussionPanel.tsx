import React, { useEffect, useRef, useState } from 'react';
import {
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  Loader2,
  MessageSquarePlus,
  Send,
  Settings,
  Shield,
  ShieldOff,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  AiChatMessage,
  AiPersona,
  ReadingAiLog,
  ReadingBook,
  ReadingSettings,
} from '../../types/reading';
import { sendBookDiscussionMessage, summarizeDiscussion } from '../../services/gemini';
import {
  capAiChatHistory,
  generateId,
  getMediaType,
  isShortStoryBook,
  normalizeAiChatHistory,
} from '../../utils/readingUtils';
import { buildAiMessageDraftText } from '../../utils/harusayu';
import { HarusayuSendButton } from '../common/HarusayuSendButton';

interface AiDiscussionPanelProps {
  book: ReadingBook;
  bookAiLogs: ReadingAiLog[];
  settings: ReadingSettings;
  onUpdateBook: (bookId: string, patch: Partial<ReadingBook>) => void;
  onSaveAiLog: (log: ReadingAiLog) => void;
  onDeleteAiLog: (logId: string) => void;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
}

export const AiDiscussionPanel: React.FC<AiDiscussionPanelProps> = ({
  book,
  bookAiLogs,
  settings,
  onUpdateBook,
  onSaveAiLog,
  onDeleteAiLog,
  onOpenSettings,
  onToast,
}) => {
  const mediaType = getMediaType(book);
  const [persona, setPersona] = useState<AiPersona>(
    () => book.aiChatPersona || settings.defaultPersona || 'warm_partner'
  );
  const [spoilerFree, setSpoilerFree] = useState<boolean>(() => {
    if (typeof book.aiChatSpoilerFree === 'boolean') return book.aiChatSpoilerFree;
    return book.status === 'completed' ? false : settings.defaultSpoilerFree;
  });
  // 창을 닫거나 탭을 오가도 이어지도록 작품 객체에 저장된 이전 대화를 즉시 복원한다.
  const [messages, setMessages] = useState<AiChatMessage[]>(() =>
    normalizeAiChatHistory(book.aiChatHistory)
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [savingSummary, setSavingSummary] = useState(false);
  const [activeLogId, setActiveLogId] = useState<string | null>(null);
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const didInitialScrollRef = useRef(false);

  useEffect(() => {
    if (messages.length === 0 && !sending) return;
    chatEndRef.current?.scrollIntoView({
      behavior: didInitialScrollRef.current ? 'smooth' : 'auto',
      block: 'nearest',
    });
    didInitialScrollRef.current = true;
  }, [messages.length, sending]);

  // 대화 내역·옵션을 작품 객체(localStorage 즉시 + 로그인 시 Firestore 동기화)에 영구 저장
  const persistChat = (
    nextMessages: AiChatMessage[],
    opts?: { persona?: AiPersona; spoilerFree?: boolean }
  ) => {
    onUpdateBook(book.id, {
      aiChatHistory: capAiChatHistory(nextMessages),
      aiChatPersona: opts?.persona ?? persona,
      aiChatSpoilerFree: opts?.spoilerFree ?? spoilerFree,
      aiChatUpdatedAt: Date.now(),
    });
  };

  const handleToggleSpoilerFree = () => {
    const next = !spoilerFree;
    setSpoilerFree(next);
    persistChat(messages, { spoilerFree: next });
  };

  const handleSelectPersona = (next: AiPersona) => {
    setPersona(next);
    persistChat(messages, { persona: next });
  };

  const quickPrompts =
    mediaType === 'movie'
      ? [
          '내가 적은 등장인물 메모와 장면별 메모를 바탕으로, 이 영화의 핵심 주제와 연출 의도를 함께 이야기해 보자.',
          '내 최종 감상에서 놓쳤을 만한 상징이나 다른 해석 관점이 있을까?',
          '가장 인상 깊었던 장면이 작품 전체 서사에서 갖는 의미는 무엇일까?',
        ]
      : mediaType === 'drama'
        ? [
            '내가 기록한 회차별 스토리와 등장인물 메모를 보고, 인물들의 심리 변화와 핵심 갈등을 함께 짚어 보자.',
            '지금까지 전개된 이야기에서 주목할 만한 복선이나 주제는 무엇일까?',
            '내 감상을 바탕으로 이 드라마가 던지는 메시지를 더 깊이 이야기해 보자.',
          ]
        : mediaType === 'other'
          ? [
              '내가 정리한 주제별 메모와 최종 감상을 바탕으로, 이 작품의 핵심 메시지를 함께 토론해 보자.',
              '이 작품이 다루는 주제를 다른 관점이나 현실 맥락에서 확장해 보면 어떨까?',
              '내 메모에서 더 깊이 탐구해 볼 만한 질문을 2~3개 던져 줄래?',
            ]
          : book.type === 'literature'
            ? isShortStoryBook(book)
              ? [
                  '내가 단편별로 적은 등장인물과 줄거리를 보고, 단편들 사이를 관통하는 주제를 함께 이야기해 보자.',
                  '가장 인상 깊었던 단편의 의미와 상징을 더 깊이 생각해 볼 관점이 있을까?',
                  '단편집 전체에 대한 내 감상에서 놓친 관점이나 다른 단편과의 연결은 무엇일까?',
                ]
              : [
                  '내가 적은 등장인물과 사건 로그를 보고, 작품의 핵심 주제와 인물 동기를 함께 이야기해 보자.',
                  '내 감상에서 더 깊이 생각해 볼 만한 상징이나 관점이 있을까?',
                  '가장 인상 깊은 인물에게 질문을 던진다면 어떤 점이 흥미로울까?',
                ]
            : [
                '내가 작성한 챕터별 요약과 최종 요약을 종합 검토해 줘. 잘 정리한 부분과 놓친 핵심을 짚어 줄래?',
                '저자의 핵심 주장에 대해 비판적으로 생각해 볼 논점이나 반론은 무엇일까?',
                '이 책의 내용을 내 일상에 적용해 볼 수 있는 핵심 질문을 만들어 줘.',
              ];

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || sending) return;
    if (!settings.geminiApiKey.trim()) {
      onToast('설정에서 Gemini API 키를 먼저 입력해 주세요.');
      onOpenSettings();
      return;
    }

    const userMsg: AiChatMessage = {
      id: generateId('msg'),
      role: 'user',
      text,
      timestamp: Date.now(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    persistChat(nextHistory);
    setInput('');
    setSending(true);

    try {
      const reply = await sendBookDiscussionMessage(
        settings.geminiApiKey,
        book,
        messages,
        text,
        { persona, spoilerFree }
      );
      const modelMsg: AiChatMessage = {
        id: generateId('msg'),
        role: 'model',
        text: reply,
        timestamp: Date.now(),
      };
      const finalMessages = [...nextHistory, modelMsg];
      setMessages(finalMessages);
      persistChat(finalMessages);
    } catch (err) {
      onToast((err as Error).message || 'AI 응답 생성에 실패했습니다.');
    } finally {
      setSending(false);
    }
  };

  const handleSavePermanentLog = async () => {
    if (messages.length < 2) {
      onToast('최소 한 번 이상 대화를 나눈 뒤 저장할 수 있어요.');
      return;
    }
    setSavingSummary(true);
    try {
      const { summaryTitle, summaryBody } = await summarizeDiscussion(
        settings.geminiApiKey,
        book,
        messages
      );
      const now = Date.now();
      const logMode: ReadingAiLog['mode'] =
        mediaType === 'movie'
          ? 'movie_discussion'
          : mediaType === 'drama'
            ? 'drama_discussion'
            : mediaType === 'other'
              ? 'other_discussion'
              : book.type === 'literature'
                ? 'literature_discussion'
                : 'nonfiction_review';
      const log: ReadingAiLog = {
        id: activeLogId || generateId('ailog'),
        bookId: book.id,
        bookTitle: book.title,
        mode: logMode,
        persona,
        spoilerFree,
        summaryTitle,
        summaryBody,
        messages,
        createdAt: activeLogId
          ? bookAiLogs.find((l) => l.id === activeLogId)?.createdAt || now
          : now,
        updatedAt: now,
      };
      onSaveAiLog(log);
      setActiveLogId(log.id);
      setExpandedLogId(log.id);
      onToast('핵심 논점을 요약해 이 작품의 영구 기록으로 저장했어요!');
    } catch (err) {
      onToast((err as Error).message || '대화 요약 저장 중 오류가 발생했어요.');
    } finally {
      setSavingSummary(false);
    }
  };

  const handleLoadSavedLog = (log: ReadingAiLog) => {
    const restored = normalizeAiChatHistory(log.messages);
    setMessages(restored);
    setPersona(log.persona);
    setSpoilerFree(log.spoilerFree);
    setActiveLogId(log.id);
    persistChat(restored, { persona: log.persona, spoilerFree: log.spoilerFree });
    onToast('저장된 토론을 불러왔어요. 이어서 대화할 수 있습니다.');
  };

  const handleNewChat = () => {
    if (messages.length === 0) return;
    const ok = window.confirm(
      '이 작품의 AI 토론 대화 내역을 모두 지우고 새 대화를 시작할까요?\n\n' +
        '지운 대화는 되돌릴 수 없습니다.\n(요약 영구 저장한 AI 토론 기록은 그대로 남아 있어요.)'
    );
    if (!ok) return;
    setMessages([]);
    setActiveLogId(null);
    persistChat([]);
    onToast('AI 토론 대화를 초기화했어요. 새 대화를 시작해 보세요.');
  };

  const sortedLogs = bookAiLogs.slice().sort((a, b) => b.createdAt - a.createdAt);

  return (
    <div className="space-y-4">
      {/* Options Card: Spoiler-Free + Persona */}
      <section className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-3 py-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {spoilerFree ? (
              <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <ShieldOff className="w-4 h-4 text-zinc-400" />
            )}
            <div>
              <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                스포일러 방지 모드
              </p>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                {spoilerFree
                  ? '내가 적은 내용 이후 줄거리·결말을 절대 언급하지 않음'
                  : '작품 전체 맥락과 결말을 포함해 자유롭게 토론'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleToggleSpoilerFree}
            className={`px-3 py-1.5 rounded-full text-xs font-extrabold transition shrink-0 ${
              spoilerFree
                ? 'bg-emerald-600 text-white'
                : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
            }`}
          >
            {spoilerFree ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => handleSelectPersona('warm_partner')}
            className={`py-2 px-2.5 rounded-xl text-xs font-bold transition ${
              persona === 'warm_partner'
                ? 'bg-violet-600 text-white shadow-sm'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
            }`}
          >
            ☕ 다정한 독서모임 파트너
          </button>
          <button
            type="button"
            onClick={() => handleSelectPersona('sharp_questioner')}
            className={`py-2 px-2.5 rounded-xl text-xs font-bold transition ${
              persona === 'sharp_questioner'
                ? 'bg-stone-900 dark:bg-zinc-100 text-white dark:text-zinc-900 shadow-sm'
                : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
            }`}
          >
            🔍 날카로운 질문자
          </button>
        </div>

        {!settings.geminiApiKey.trim() && (
          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 flex items-center justify-between gap-2 text-xs text-amber-900 dark:text-amber-200">
            <span>AI 토론을 위해 Gemini API 키를 설정해 주세요.</span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="px-2.5 py-1 rounded-lg bg-amber-600 text-white font-semibold flex items-center gap-1 shrink-0"
            >
              <Settings className="w-3 h-3" />
              설정
            </button>
          </div>
        )}
      </section>

      {/* Active Chat Box */}
      <section className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-violet-600 dark:text-violet-400" />
            <h3 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
              {book.type === 'literature' ? 'AI 작품 토론' : 'AI 종합 검토 & 토론'}
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleNewChat}
                title="이 작품의 AI 토론 대화 내역을 모두 지우고 새 대화 시작"
                className="px-2.5 py-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-[11px] font-semibold flex items-center gap-1"
              >
                <MessageSquarePlus className="w-3 h-3" />대화 초기화
              </button>
            )}
            {messages.length >= 2 && (
              <button
                type="button"
                disabled={savingSummary}
                onClick={handleSavePermanentLog}
                className="px-2.5 py-1 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1 active:scale-95 transition"
              >
                {savingSummary ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <BookmarkCheck className="w-3 h-3" />
                )}
                요약 영구 저장
              </button>
            )}
          </div>
        </div>

        {/* Restored-history indicator */}
        {messages.length > 0 && (
          <div className="px-4 py-1.5 bg-violet-50/70 dark:bg-violet-950/30 border-b border-violet-100 dark:border-violet-900/40 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
            이전 대화 {messages.length}개 메시지가 이어지고 있어요 · 작품별 자동 저장됨
          </div>
        )}

        {/* Messages area */}
        <div className="p-3.5 space-y-3 max-h-[420px] overflow-y-auto bg-zinc-50/50 dark:bg-zinc-950/40">
          {messages.length === 0 ? (
            <div className="space-y-2.5 py-2">
              <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                내가 작성한{' '}
                {book.type === 'literature'
                  ? '등장인물·사건·줄거리·감상·밑줄'
                  : '챕터별 요약·단상·최종 요약·밑줄'}
                을 AI가 먼저 읽고 대화를 시작합니다. 아래 추천 질문으로 시작해 보세요:
              </p>
              <div className="space-y-1.5">
                {quickPrompts.map((qp, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSend(qp)}
                    className="w-full text-left p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-violet-400 text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed active:scale-[0.99] transition"
                  >
                    “{qp}”
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed whitespace-pre-wrap ${
                    m.role === 'user'
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 rounded-br-md'
                      : 'bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 rounded-bl-md'
                  }`}
                >
                  {m.text}
                </div>
                {m.role === 'model' && m.text.trim() && (
                  <HarusayuSendButton
                    text={buildAiMessageDraftText(book.title, m.text)}
                    className="mt-1"
                  />
                )}
              </div>
            ))
          )}

          {sending && (
            <div className="flex justify-start">
              <div className="px-3.5 py-2.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-xs text-zinc-500 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-600" />
                기록을 읽고 답변을 정리하는 중…
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Input bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="p-2.5 border-t border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center gap-2"
        >
          <textarea
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              e.target.style.height = 'auto';
              e.target.style.height = `${Math.min(e.target.scrollHeight, 112)}px`;
            }}
            rows={1}
            placeholder="생각이나 질문을 입력하세요"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                handleSend();
              }
            }}
            className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm leading-snug resize-none min-h-[44px] max-h-28 overflow-y-auto focus:outline-none focus:ring-2 focus:ring-violet-500"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="w-11 h-11 rounded-2xl bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white shrink-0 flex items-center justify-center active:scale-95 transition"
            aria-label="전송"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </section>

      {/* Permanently Saved AI Discussion Logs */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h4 className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
            영구 저장된 AI 토론 기록 ({sortedLogs.length}건)
          </h4>
        </div>

        {sortedLogs.length === 0 ? (
          <div className="p-4 rounded-2xl bg-white/70 dark:bg-zinc-900/60 border border-dashed border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-400">
            토론 후 상단의 [요약 영구 저장]을 누르면 핵심 논점이 이 책에 영구 보관됩니다.
          </div>
        ) : (
          sortedLogs.map((log) => {
            const isOpen = expandedLogId === log.id;
            const dateText = new Date(log.createdAt).toLocaleDateString('ko-KR');
            return (
              <div
                key={log.id}
                className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setExpandedLogId(isOpen ? null : log.id)}
                  className="w-full p-3.5 text-left flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300">
                        {log.persona === 'warm_partner' ? '다정한 파트너' : '날카로운 질문자'}
                      </span>
                      <span className="text-[11px] text-zinc-400">{dateText}</span>
                    </div>
                    <h5 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-1">
                      {log.summaryTitle}
                    </h5>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-zinc-400 shrink-0 mt-1" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-zinc-400 shrink-0 mt-1" />
                  )}
                </button>

                {isOpen && (
                  <div className="px-3.5 pb-3.5 pt-1 border-t border-zinc-100 dark:border-zinc-800 space-y-3">
                    <p className="text-xs text-zinc-700 dark:text-zinc-300 leading-relaxed whitespace-pre-wrap">
                      {log.summaryBody}
                    </p>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleLoadSavedLog(log)}
                        className="text-xs font-bold text-violet-600 dark:text-violet-400"
                      >
                        이 대화 불러와서 이어하기 ({log.messages.length}개 메시지)
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAiLog(log.id)}
                        className="p-1.5 text-zinc-400 hover:text-rose-500"
                        aria-label="토론 기록 삭제"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
};
