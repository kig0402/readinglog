import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  BookmarkCheck,
  ChevronDown,
  ChevronUp,
  Loader2,
  Maximize2,
  MessageSquarePlus,
  Minimize2,
  RotateCcw,
  Send,
  Settings,
  Shield,
  ShieldOff,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import {
  AiChatMessage,
  AiPersona,
  ReadingAiLog,
  ReadingBook,
  ReadingSettings,
} from '../../types/reading';
import {
  describeGeminiError,
  sendBookDiscussionMessageStream,
  summarizeDiscussion,
  type GeminiDiscussionStage,
} from '../../services/gemini';
import {
  capAiChatHistory,
  generateId,
  getMediaType,
  isShortStoryBook,
  normalizeAiChatHistory,
} from '../../utils/readingUtils';
import { buildAiMessageDraftText } from '../../utils/harusayu';
import { HarusayuSendButton } from '../common/HarusayuSendButton';
import { useBackLayer } from '../../hooks/useBackNavigation';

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

/** 첫 응답(또는 완료)이 이 시간 안에 오지 않으면 기다리기를 멈춘다. */
const FIRST_RESPONSE_TIMEOUT_MS = 45_000;

/** 작품별 AI 토론 패널 접힘(최소화) 상태 저장 키 */
const AI_PANEL_COLLAPSED_KEY = 'readinglog_ai_panel_collapsed_v1';

interface ChatErrorState {
  kind: string;
  message: string;
  detail?: string;
  retryable: boolean;
  /** 다시 시도 시 그대로 재전송할 사용자 질문 */
  prompt: string;
  /** 이미 대화 목록·저장에 들어가 있는 사용자 메시지 (중복 추가하지 않는다) */
  userMsg: AiChatMessage;
  /** 이번 질문 직전까지의 대화 내역 */
  historyBefore: AiChatMessage[];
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
  // 스트리밍 UX 상태 (대화 내역 aiChatHistory 에는 저장하지 않는 임시 상태)
  const [streamStage, setStreamStage] = useState<GeminiDiscussionStage>('thinking');
  const [streamingText, setStreamingText] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [chatError, setChatError] = useState<ChatErrorState | null>(null);
  // 화면 모드: 기본 카드 / 접힘(최소화) / 전체화면. 세 상태 모두 같은 컴포넌트 안에서 전환한다.
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      const raw = localStorage.getItem(AI_PANEL_COLLAPSED_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
      return Boolean(map && map[book.id]);
    } catch {
      return false;
    }
  });
  const [fullscreen, setFullscreen] = useState(false);

  const persistCollapsed = (next: boolean) => {
    setCollapsed(next);
    try {
      const raw = localStorage.getItem(AI_PANEL_COLLAPSED_KEY);
      const map = raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
      map[book.id] = next;
      localStorage.setItem(AI_PANEL_COLLAPSED_KEY, JSON.stringify(map));
    } catch {
      // 저장소를 쓸 수 없는 환경에서는 이번 세션 상태만 유지
    }
  };

  const openFullscreen = () => {
    if (collapsed) persistCollapsed(false);
    setFullscreen(true);
  };
  const closeFullscreen = () => setFullscreen(false);

  // 안드로이드 뒤로가기(popstate)로는 워크스페이스를 나가지 않고 전체화면만 닫는다.
  useBackLayer(fullscreen, closeFullscreen);

  // 전체화면 동안 배경 스크롤을 잠그고, 닫히거나 언마운트되면 반드시 되돌린다.
  useEffect(() => {
    if (!fullscreen) return;
    const prevBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [fullscreen]);

  // Escape 키로도 전체화면만 닫는다.
  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const didInitialScrollRef = useRef(false);
  const mountedRef = useRef(true);
  const sendingRef = useRef(false);
  const controllerRef = useRef<AbortController | null>(null);
  const stopReasonRef = useRef<'user' | 'timeout' | 'unmount' | null>(null);
  const streamingTextRef = useRef('');
  const tickTimerRef = useRef<number | null>(null);
  const firstResponseTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (collapsed || fullscreen) {
      if (collapsed) return;
    }
    if (messages.length === 0 && !sending) return;
    chatEndRef.current?.scrollIntoView({
      behavior: didInitialScrollRef.current && !fullscreen ? 'smooth' : 'auto',
      block: 'nearest',
    });
    didInitialScrollRef.current = true;
  }, [messages.length, sending, fullscreen, collapsed]);

  // 스트리밍 중에는 글자가 늘어날 때마다 맨 아래로 따라간다.
  useEffect(() => {
    if (!sending) return;
    chatEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'nearest' });
  }, [sending, streamStage, streamingText]);

  useEffect(() => {
    if (chatError) chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [chatError]);

  // 탭 전환·화면 이탈로 창이 닫히면 진행 중인 스트림을 취소해 메모리 누수를 막는다.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (controllerRef.current) {
        stopReasonRef.current = 'unmount';
        controllerRef.current.abort();
      }
      if (tickTimerRef.current !== null) {
        window.clearInterval(tickTimerRef.current);
        tickTimerRef.current = null;
      }
      if (firstResponseTimerRef.current !== null) {
        window.clearTimeout(firstResponseTimerRef.current);
        firstResponseTimerRef.current = null;
      }
    };
  }, []);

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

  const clearTickTimer = () => {
    if (tickTimerRef.current !== null) {
      window.clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
  };

  const clearFirstResponseTimer = () => {
    if (firstResponseTimerRef.current !== null) {
      window.clearTimeout(firstResponseTimerRef.current);
      firstResponseTimerRef.current = null;
    }
  };

  const handleStop = () => {
    if (!sendingRef.current) return;
    if (stopReasonRef.current === null) {
      stopReasonRef.current = 'user';
      controllerRef.current?.abort();
    }
  };

  /**
   * 질문 하나를 스트리밍으로 보낸다.
   * - existingUserMsg 가 없으면 새 사용자 메시지를 대화에 추가·저장한다.
   * - existingUserMsg 가 있으면(오류 후 '다시 시도') 같은 사용자 메시지를 재사용해 중복을 만들지 않는다.
   */
  const runSend = async (text: string, historyBefore: AiChatMessage[], existingUserMsg?: AiChatMessage) => {
    if (sendingRef.current) return;
    if (!settings.geminiApiKey.trim()) {
      onToast('설정에서 Gemini API 키를 먼저 입력해 주세요.');
      onOpenSettings();
      return;
    }

    const userMsg: AiChatMessage =
      existingUserMsg ?? { id: generateId('msg'), role: 'user', text, timestamp: Date.now() };

    if (!existingUserMsg) {
      const nextMessages = [...historyBefore, userMsg];
      setMessages(nextMessages);
      persistChat(nextMessages);
      setInput('');
    }
    setChatError(null);

    sendingRef.current = true;
    setSending(true);
    setStreamStage('thinking');
    setStreamingText('');
    streamingTextRef.current = '';
    setElapsedSec(0);
    stopReasonRef.current = null;

    const startedAt = Date.now();
    const controller = new AbortController();
    controllerRef.current = controller;

    clearTickTimer();
    clearFirstResponseTimer();
    tickTimerRef.current = window.setInterval(() => {
      if (mountedRef.current) setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 250);
    firstResponseTimerRef.current = window.setTimeout(() => {
      if (stopReasonRef.current === null) {
        stopReasonRef.current = 'timeout';
        controller.abort();
      }
    }, FIRST_RESPONSE_TIMEOUT_MS);

    try {
      const reply = await sendBookDiscussionMessageStream(
        settings.geminiApiKey,
        book,
        historyBefore,
        text,
        {
          persona,
          spoilerFree,
          signal: controller.signal,
          onStageChange: (stage) => {
            if (stage === 'streaming') clearFirstResponseTimer();
            if (mountedRef.current) setStreamStage(stage);
          },
          onTextDelta: (_delta, fullText) => {
            clearFirstResponseTimer();
            streamingTextRef.current = fullText;
            if (mountedRef.current) setStreamingText(fullText);
          },
        }
      );

      const finalText = reply.trim();
      if (!finalText) {
        throw new Error('EMPTY_RESPONSE');
      }

      const modelMsg: AiChatMessage = {
        id: generateId('msg'),
        role: 'model',
        text: finalText,
        timestamp: Date.now(),
      };
      const finalMessages = [...historyBefore, userMsg, modelMsg];
      if (mountedRef.current) {
        setMessages(finalMessages);
        setChatError(null);
      }
      // 스트리밍 완료 시점에 한 번만 영구 저장한다.
      persistChat(finalMessages);
    } catch (err) {
      const reason = stopReasonRef.current;
      const partial = streamingTextRef.current.trim();

      if (reason === 'user') {
        if (partial) {
          // 중지해도 이미 받은 텍스트는 버리지 않고 답변으로 저장한다.
          const modelMsg: AiChatMessage = {
            id: generateId('msg'),
            role: 'model',
            text: partial,
            timestamp: Date.now(),
          };
          const finalMessages = [...historyBefore, userMsg, modelMsg];
          if (mountedRef.current) {
            setMessages(finalMessages);
            setChatError(null);
            onToast('응답을 중지했어요. 지금까지 받은 내용은 저장했어요.');
          }
          persistChat(finalMessages);
        } else if (mountedRef.current) {
          setChatError({
            kind: 'stopped',
            message: '응답을 받기 전에 중지했어요. 다시 시도하거나 새로 질문해 주세요.',
            retryable: true,
            prompt: text,
            userMsg,
            historyBefore,
          });
          onToast('응답을 중지했어요.');
        }
      } else if (reason === 'timeout') {
        if (mountedRef.current) {
          setChatError({
            kind: 'timeout',
            message:
              '45초 안에 응답이 시작되지 않아 기다리기를 멈췄어요. 네트워크를 확인하거나 잠시 후 다시 시도해 주세요.',
            retryable: true,
            prompt: text,
            userMsg,
            historyBefore,
          });
          onToast('응답이 45초 넘게 없어 기다리기를 멈췄어요.');
        }
      } else if (reason === 'unmount') {
        // 화면을 떠나며 취소된 경우: 아직 저장하지 않은 부분 응답은 버리고 조용히 종료한다.
      } else {
        const info = describeGeminiError(err);
        if (mountedRef.current) {
          setChatError({
            kind: info.kind,
            message: info.message,
            detail: info.detail,
            retryable: true,
            prompt: text,
            userMsg,
            historyBefore,
          });
          onToast(info.message);
        }
      }
    } finally {
      clearTickTimer();
      clearFirstResponseTimer();
      controllerRef.current = null;
      sendingRef.current = false;
      streamingTextRef.current = '';
      if (mountedRef.current) {
        setSending(false);
        setStreamingText('');
        setElapsedSec(0);
        setStreamStage('thinking');
      }
    }
  };

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || sendingRef.current) return;
    await runSend(text, messages);
  };

  const handleRetry = () => {
    if (!chatError || sendingRef.current) return;
    const { prompt, userMsg, historyBefore } = chatError;
    void runSend(prompt, historyBefore, userMsg);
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
    if (sendingRef.current) return;
    const restored = normalizeAiChatHistory(log.messages);
    setMessages(restored);
    setPersona(log.persona);
    setSpoilerFree(log.spoilerFree);
    setActiveLogId(log.id);
    persistChat(restored, { persona: log.persona, spoilerFree: log.spoilerFree });
    onToast('저장된 토론을 불러왔어요. 이어서 대화할 수 있습니다.');
  };

  const handleNewChat = () => {
    if (messages.length === 0 || sendingRef.current) return;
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

  /** 대화 목록·대기 말풍선·스트리밍·오류 말풍선 (기본 카드와 전체화면이 같은 상태를 그대로 그린다) */
  const renderMessagesContent = () => (
    <>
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
                  ? 'bg-indigo-50 text-indigo-950 border border-indigo-200/80 dark:bg-indigo-950/80 dark:text-indigo-50 dark:border-indigo-800/60 rounded-br-md'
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

      {sending && streamStage !== 'streaming' && (
        <div className="flex justify-start">
          <div className="px-3.5 py-2.5 rounded-2xl rounded-bl-md bg-white dark:bg-zinc-900 border border-violet-200/80 dark:border-violet-900/60 text-xs text-zinc-600 dark:text-zinc-300 flex items-center gap-2 shadow-sm">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-violet-600 dark:text-violet-400 shrink-0" />
            <span>
              {streamStage === 'thought' ? '생각을 정리하는 중…' : '생각하는 중…'}{' '}
              <span className="font-bold text-violet-600 dark:text-violet-400 tabular-nums">
                {elapsedSec}초
              </span>
            </span>
          </div>
        </div>
      )}

      {sending && streamStage === 'streaming' && (
        <div className="flex flex-col items-start">
          <div className="max-w-[88%] px-3.5 py-2.5 rounded-2xl rounded-bl-md text-sm leading-relaxed whitespace-pre-wrap bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200">
            {streamingText}
            <span
              className="inline-block w-[2px] h-4 ml-0.5 align-text-bottom bg-violet-500 animate-pulse"
              aria-hidden="true"
            />
          </div>
          <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
            <Loader2 className="w-3 h-3 animate-spin text-violet-600 dark:text-violet-400" />
            <span>
              답변을 쓰는 중…{' '}
              <span className="font-semibold tabular-nums">{elapsedSec}초</span>
            </span>
          </div>
        </div>
      )}

      {chatError && !sending && (
        <div className="flex justify-start" role="alert">
          <div
            className={`max-w-[92%] px-3.5 py-3 rounded-2xl rounded-bl-md border text-xs leading-relaxed ${
              chatError.kind === 'stopped'
                ? 'bg-zinc-100 dark:bg-zinc-800/80 border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200'
                : 'bg-amber-50 dark:bg-amber-950/40 border-amber-300/80 dark:border-amber-800/70 text-amber-950 dark:text-amber-100'
            }`}
          >
            <div className="flex items-start gap-2">
              <AlertCircle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  chatError.kind === 'stopped'
                    ? 'text-zinc-500 dark:text-zinc-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              />
              <div className="min-w-0 space-y-2">
                <p className="font-semibold break-words">{chatError.message}</p>
                {chatError.detail && (
                  <p
                    className="text-[10px] leading-snug opacity-70 break-words"
                    title={chatError.detail}
                  >
                    {chatError.detail}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {chatError.retryable && (
                    <button
                      type="button"
                      onClick={handleRetry}
                      className={`px-2.5 py-1.5 rounded-lg text-white font-bold flex items-center gap-1 active:scale-95 transition whitespace-nowrap ${
                        chatError.kind === 'stopped'
                          ? 'bg-zinc-700 hover:bg-zinc-800 dark:bg-zinc-600 dark:hover:bg-zinc-500'
                          : 'bg-amber-600 hover:bg-amber-700'
                      }`}
                    >
                      <RotateCcw className="w-3 h-3" />다시 시도
                    </button>
                  )}
                  {chatError.kind === 'auth' && (
                    <button
                      type="button"
                      onClick={onOpenSettings}
                      className="px-2.5 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-900/60 text-amber-900 dark:text-amber-100 font-bold flex items-center gap-1 whitespace-nowrap"
                    >
                      <Settings className="w-3 h-3" />설정 열기
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      <div ref={chatEndRef} />
    </>
  );

  /** 하단 입력 바 (기본 카드와 전체화면에서 공통 사용) */
  const renderInputForm = () => (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        handleSend();
      }}
      className="p-2.5 border-t border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center gap-2 shrink-0"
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
      {sending ? (
        <button
          type="button"
          onClick={handleStop}
          className="h-11 px-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white shrink-0 flex items-center justify-center gap-1.5 active:scale-95 transition text-xs font-bold whitespace-nowrap"
          aria-label="응답 중지"
        >
          <Square className="w-3.5 h-3.5 fill-current shrink-0" />
          응답 중지
        </button>
      ) : (
        <button
          type="submit"
          disabled={!input.trim()}
          className="w-11 h-11 rounded-2xl bg-violet-600 hover:bg-violet-700 disabled:opacity-40 text-white shrink-0 flex items-center justify-center active:scale-95 transition"
          aria-label="전송"
        >
          <Send className="w-4 h-4" />
        </button>
      )}
    </form>
  );

  // ===== 전체화면 모드 =====
  // 같은 컴포넌트 상태(messages·streamingText·input·chatError)를 그대로 그리므로 전환해도 스트림이 끊기지 않는다.
  if (fullscreen) {
    return createPortal(
      <div
        className="fixed inset-0 z-50 flex flex-col bg-zinc-50 dark:bg-zinc-950 overscroll-contain"
        style={{
          height: '100dvh',
          paddingTop: 'env(safe-area-inset-top)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
        role="dialog"
        aria-modal="true"
        aria-label="AI 작품 토론 전체화면"
      >
        {/* 전체화면 헤더: 1행 작품 제목 + 축소 / 2행 스포일러 칩·초기화·요약 저장 */}
        <header className="shrink-0 bg-white dark:bg-zinc-900 border-b border-zinc-200/80 dark:border-zinc-800 px-3 py-2 space-y-1.5">
          <div className="flex items-center gap-2 flex-nowrap">
            <div className="flex items-center gap-1.5 flex-1 min-w-0">
              <Sparkles size={15} className="shrink-0 text-violet-600 dark:text-violet-400" />
              <h3 className="text-[14px] font-bold text-zinc-900 dark:text-zinc-100 truncate min-w-0">
                {book.title}
              </h3>
            </div>
            <button
              type="button"
              onClick={closeFullscreen}
              aria-label="축소"
              title="기본 화면으로 축소"
              className="h-8 px-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-[12px] font-bold flex items-center gap-1 shrink-0 whitespace-nowrap active:scale-95 transition"
            >
              <Minimize2 size={14} className="shrink-0" />
              축소
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleSpoilerFree}
              aria-label="스포일러 방지 모드 전환"
              aria-pressed={spoilerFree}
              className={`h-7 px-2 rounded-full text-[11px] font-extrabold transition flex items-center gap-1 shrink-0 whitespace-nowrap ${
                spoilerFree
                  ? 'bg-emerald-600 text-white'
                  : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {spoilerFree ? (
                <Shield size={12} className="shrink-0" />
              ) : (
                <ShieldOff size={12} className="shrink-0" />
              )}
              스포일러 {spoilerFree ? 'ON' : 'OFF'}
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                disabled={sending}
                onClick={handleNewChat}
                aria-label="대화 초기화"
                title="이 작품의 AI 토론 대화 내역을 모두 지우고 새 대화 시작"
                className="h-7 px-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-[11px] font-semibold flex items-center gap-1 disabled:opacity-40 shrink-0 whitespace-nowrap"
              >
                <MessageSquarePlus size={12} className="shrink-0" />
                초기화
              </button>
            )}
            {messages.length >= 2 && (
              <button
                type="button"
                disabled={savingSummary || sending}
                onClick={handleSavePermanentLog}
                aria-label="요약 영구 저장"
                className="h-7 px-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1 active:scale-95 transition shrink-0 whitespace-nowrap"
              >
                {savingSummary ? (
                  <Loader2 size={12} className="animate-spin shrink-0" />
                ) : (
                  <BookmarkCheck size={12} className="shrink-0" />
                )}
                요약 저장
              </button>
            )}
          </div>
        </header>

        {messages.length > 0 && (
          <div className="shrink-0 px-3 py-1 bg-violet-50/70 dark:bg-violet-950/30 border-b border-violet-100 dark:border-violet-900/40 text-[11px] font-semibold text-violet-700 dark:text-violet-300 whitespace-nowrap overflow-hidden text-ellipsis">
            이전 대화 {messages.length}개 메시지가 이어지고 있어요 · 작품별 자동 저장됨
          </div>
        )}

        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3 bg-zinc-50/50 dark:bg-zinc-950/40">
          {renderMessagesContent()}
        </div>

        {renderInputForm()}
      </div>,
      document.body
    );
  }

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

      {/* Active Chat Box: 접힘(최소화) 또는 기본 카드 */}
      {collapsed ? (
        <section
          id="ai-discussion-collapsed"
          className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 overflow-hidden"
        >
          <div className="px-2.5 py-1.5 flex items-center justify-between gap-1 flex-nowrap">
            <div className="flex items-center gap-1 min-w-0 flex-nowrap">
              <Sparkles size={13} className="shrink-0 text-violet-600 dark:text-violet-400" />
              <h3 className="text-[13px] font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0">
                AI 작품 토론
              </h3>
              {messages.length > 0 && (
                <span
                  className="text-[10px] font-bold px-1 py-0.5 rounded-full bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 whitespace-nowrap shrink-0 leading-none"
                  aria-label={`대화 ${messages.length}개 메시지`}
                >
                  {messages.length}
                </span>
              )}
              {sending && (
                <span
                  className="flex items-center gap-0.5 text-[9px] font-semibold text-violet-600 dark:text-violet-400 whitespace-nowrap shrink-0 tabular-nums"
                  aria-live="polite"
                >
                  <Loader2 size={11} className="animate-spin shrink-0" />
                  {elapsedSec}초
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => persistCollapsed(false)}
                aria-label="펼치기"
                aria-expanded={false}
                title="AI 토론 펼치기"
                className="h-8 px-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 active:scale-95 transition"
              >
                <ChevronDown size={12} className="shrink-0" />
                펼치기
              </button>
              <button
                type="button"
                onClick={openFullscreen}
                aria-label="전체화면"
                title="전체화면으로 대화"
                className="h-8 px-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 active:scale-95 transition"
              >
                <Maximize2 size={12} className="shrink-0" />
                전체화면
              </button>
            </div>
          </div>
        </section>
      ) : (
        <section className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 overflow-hidden flex flex-col">
          {/* 카드 헤더: 1행 제목 + 접기·전체화면 / 2행 대화 초기화·요약 영구 저장 */}
          <div className="px-3 py-2.5 border-b border-zinc-100 dark:border-zinc-800 space-y-1.5">
            <div className="flex items-center justify-between gap-2 flex-nowrap">
              <div className="flex items-center gap-1.5 min-w-0 flex-nowrap">
                <Sparkles size={15} className="shrink-0 text-violet-600 dark:text-violet-400" />
                <h3 className="text-[14px] font-bold text-zinc-900 dark:text-zinc-100 whitespace-nowrap shrink-0">
                  {book.type === 'literature' ? 'AI 작품 토론' : 'AI 종합 검토 & 토론'}
                </h3>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => persistCollapsed(true)}
                  aria-label="접기"
                  aria-expanded={true}
                  title="최소화해서 접기"
                  className="h-8 px-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-[11px] font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 active:scale-95 transition"
                >
                  <ChevronUp size={14} className="shrink-0" />
                  접기
                </button>
                <button
                  type="button"
                  onClick={openFullscreen}
                  aria-label="전체화면"
                  title="전체화면으로 대화"
                  className="h-8 px-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 active:scale-95 transition"
                >
                  <Maximize2 size={13} className="shrink-0" />
                  전체화면
                </button>
              </div>
            </div>
            {messages.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={sending}
                  onClick={handleNewChat}
                  title="이 작품의 AI 토론 대화 내역을 모두 지우고 새 대화 시작"
                  className="h-7 px-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-[11px] font-semibold flex items-center gap-1 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <MessageSquarePlus size={12} className="shrink-0" />대화 초기화
                </button>
                {messages.length >= 2 && (
                  <button
                    type="button"
                    disabled={savingSummary || sending}
                    onClick={handleSavePermanentLog}
                    className="h-7 px-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-[11px] font-bold flex items-center gap-1 active:scale-95 transition whitespace-nowrap shrink-0"
                  >
                    {savingSummary ? (
                      <Loader2 size={12} className="animate-spin shrink-0" />
                    ) : (
                      <BookmarkCheck size={12} className="shrink-0" />
                    )}
                    요약 영구 저장
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Restored-history indicator */}
          {messages.length > 0 && (
            <div className="px-4 py-1.5 bg-violet-50/70 dark:bg-violet-950/30 border-b border-violet-100 dark:border-violet-900/40 text-[11px] font-semibold text-violet-700 dark:text-violet-300">
              이전 대화 {messages.length}개 메시지가 이어지고 있어요 · 작품별 자동 저장됨
            </div>
          )}

          {/* Messages area */}
          <div className="p-3.5 space-y-3 max-h-[420px] overflow-y-auto bg-zinc-50/50 dark:bg-zinc-950/40">
            {renderMessagesContent()}
          </div>

          {/* Input bar */}
          {renderInputForm()}
        </section>
      )}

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
