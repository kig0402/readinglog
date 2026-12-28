import React from 'react';
import { Send } from 'lucide-react';
import { buildHarusayuDraftUrl } from '../../utils/harusayu';

interface HarusayuSendButtonProps {
  /** 하루사유 ?draft= 로 넘길 완성된 문장 (아직 URL 인코딩 전) */
  text: string;
  className?: string;
}

/**
 * 문장을 하루사유 '오늘의 한 줄' 임시 초안으로 넘기는 링크 버튼.
 * 새 탭에서 하루사유를 열고, 하루사유는 초안에만 이어 붙이며 자동 저장하지 않는다.
 */
export const HarusayuSendButton: React.FC<HarusayuSendButtonProps> = ({ text, className = '' }) => {
  const href = buildHarusayuDraftUrl(text);
  if (!href) return null;

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="하루사유로 보내기"
      title="하루사유로 보내기 (새 탭에서 열기)"
      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-50 dark:bg-sky-950/50 border border-sky-200/80 dark:border-sky-800/70 text-sky-700 dark:text-sky-300 text-[11px] font-bold leading-none hover:bg-sky-100 dark:hover:bg-sky-900 active:scale-95 transition shrink-0 ${className}`}
    >
      <Send className="w-3 h-3" aria-hidden="true" />
      하루사유
    </a>
  );
};
