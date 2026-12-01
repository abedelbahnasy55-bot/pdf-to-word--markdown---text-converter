import React from 'react';
import {
  Send,
  Square,
  Undo2,
  Redo2,
  Loader2,
  Check,
} from 'lucide-react';
import type { ChatMessage } from '../../model/compiler';
import type { CompilerPipelineProgress } from '../../utils/smartCompilerEngine';
import { PIPELINE_STEPS_ORDER, QUICK_REFINEMENTS } from '../../config/compilerOptions';
import { EditorialMarkdownRenderer } from '../EditorialMarkdownRenderer';

interface CompilerChatPaneProps {
  mobilePane: 'sources' | 'chat' | 'canvas';
  isHiddenInFocus: boolean;
  hasCompiledAnthology: boolean;
  canUndo: boolean;
  canRedo: boolean;
  activeVersionLabel?: string;
  isRunning: boolean;
  messages: ChatMessage[];
  pipelineProgress: CompilerPipelineProgress | null;
  chatEndRef: React.RefObject<HTMLDivElement | null>;
  chatActionMode: 'auto' | 'ask';
  onChangeChatActionMode: (mode: 'auto' | 'ask') => void;
  chatInput: string;
  onChangeChatInput: (val: string) => void;
  onSendChat: (overrideText?: string) => void;
  onCancelRunning: () => void;
  onUndoDraft: () => void;
  onRedoDraft: () => void;
}

export const CompilerChatPane: React.FC<CompilerChatPaneProps> = ({
  mobilePane,
  isHiddenInFocus,
  hasCompiledAnthology,
  canUndo,
  canRedo,
  activeVersionLabel,
  isRunning,
  messages,
  pipelineProgress,
  chatEndRef,
  chatActionMode,
  onChangeChatActionMode,
  chatInput,
  onChangeChatInput,
  onSendChat,
  onCancelRunning,
  onUndoDraft,
  onRedoDraft,
}) => {
  const activeStageIndex = pipelineProgress
    ? PIPELINE_STEPS_ORDER.findIndex((s) => s.id === pipelineProgress.stage)
    : -1;

  return (
    <section
      aria-label="محادثة الأوامر والتحرير"
      className={`${mobilePane === 'chat' ? 'flex' : 'hidden'} ${
        isHiddenInFocus ? 'lg:hidden' : 'lg:flex'
      } flex-1 lg:flex-[0.88] min-w-0 flex-col bg-white dark:bg-[#111520] lg:border-l border-slate-200/90 dark:border-[#1E2433] overflow-hidden`}
    >
      {/* Clean Top Bar */}
      <div className="px-4 py-2.5 border-b border-slate-200/80 dark:border-[#1E2433] flex items-center justify-between gap-2 shrink-0">
        <div
          role="tablist"
          aria-label="وضع المحادثة"
          className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-100/90 dark:bg-[#0B0D12] border border-slate-200/80 dark:border-[#1E2433]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={chatActionMode === 'auto'}
            onClick={() => onChangeChatActionMode('auto')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              chatActionMode === 'auto'
                ? 'bg-white dark:bg-[#1B2232] text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {hasCompiledAnthology ? 'تعديل وتنقيح' : 'تجميع وهيكلة'}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={chatActionMode === 'ask'}
            onClick={() => onChangeChatActionMode('ask')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap ${
              chatActionMode === 'ask'
                ? 'bg-white dark:bg-[#1B2232] text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            سؤال عن المصادر
          </button>
        </div>

        {/* Undo / Redo Draft Controls */}
        {hasCompiledAnthology && (
          <div className="flex items-center gap-1">
            {activeVersionLabel && (
              <span className="hidden xl:inline text-[11px] text-slate-500 dark:text-slate-400 ml-1 truncate max-w-[140px]">
                {activeVersionLabel}
              </span>
            )}
            <button
              type="button"
              disabled={!canUndo || isRunning}
              onClick={onUndoDraft}
              title="تراجع للنسخة السابقة"
              aria-label="تراجع للنسخة السابقة"
              className="p-1.5 rounded-md border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-600 dark:text-slate-300 disabled:opacity-35 cursor-pointer transition-colors"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo || isRunning}
              onClick={onRedoDraft}
              title="إعادة للنسخة الأحدث"
              aria-label="إعادة للنسخة الأحدث"
              className="p-1.5 rounded-md border border-slate-200 dark:border-[#262E40] hover:bg-slate-50 dark:hover:bg-[#191F2E] text-slate-600 dark:text-slate-300 disabled:opacity-35 cursor-pointer transition-colors"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.map((m) => {
          if (m.role === 'system') {
            return (
              <div
                key={m.id}
                className="text-center text-[11px] text-slate-500 dark:text-slate-400 py-1 border-y border-slate-100 dark:border-[#1B2130]"
              >
                {m.text}
              </div>
            );
          }

          if (m.role === 'user') {
            return (
              <div key={m.id} className="flex justify-start">
                <div className="max-w-[88%] rounded-xl rounded-tr-xs bg-slate-900 dark:bg-blue-600 text-white px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap">
                  {m.text}
                </div>
              </div>
            );
          }

          return (
            <div key={m.id} className="space-y-1.5">
              <div className="rounded-xl bg-[#FBFBF9] dark:bg-[#0E1118] border border-slate-200/80 dark:border-[#1E2433] px-3.5 py-3 text-xs sm:text-[13px] text-slate-800 dark:text-slate-100 leading-relaxed prose prose-sm dark:prose-invert max-w-none">
                <EditorialMarkdownRenderer markdown={m.text} isRtl={true} />
              </div>
              {m.metaSummary && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums px-1">
                  {m.metaSummary}
                </p>
              )}
            </div>
          );
        })}

        {/* Live Pipeline Progress Rail with Stop Button */}
        {isRunning && pipelineProgress && (
          <div className="rounded-xl border border-blue-200/80 dark:border-blue-500/30 bg-blue-50/40 dark:bg-blue-500/5 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                  {pipelineProgress.stageLabel}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs font-mono font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                  {pipelineProgress.percentage}%
                </span>
                <button
                  type="button"
                  onClick={onCancelRunning}
                  className="px-2.5 py-1 rounded-md border border-red-200 dark:border-red-500/30 bg-white dark:bg-[#111520] hover:bg-red-50 dark:hover:bg-red-500/10 text-red-700 dark:text-red-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                >
                  <Square className="w-3 h-3 fill-current" />
                  <span>إيقاف</span>
                </button>
              </div>
            </div>

            <div className="h-1.5 w-full rounded-full bg-slate-200/80 dark:bg-[#1E2433] overflow-hidden">
              <div
                className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                style={{ width: `${Math.max(4, Math.min(100, pipelineProgress.percentage))}%` }}
              />
            </div>

            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              {pipelineProgress.detailMessage}
            </p>

            <div className="grid grid-cols-5 gap-1 pt-1">
              {PIPELINE_STEPS_ORDER.map((step, idx) => {
                const isDone = activeStageIndex > idx;
                const isCurrent = activeStageIndex === idx;
                return (
                  <div
                    key={step.id}
                    className={`text-center py-1 px-1 rounded text-[10px] font-medium truncate ${
                      isDone
                        ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-500/10'
                        : isCurrent
                        ? 'text-blue-700 dark:text-blue-300 bg-blue-100/70 dark:bg-blue-500/15 font-bold'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    <span className="inline-flex items-center gap-0.5">
                      {isDone && <Check className="w-2.5 h-2.5 shrink-0" />}
                      <span className="truncate">{step.label}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* Contextual Quick Refinements when Draft Exists */}
      {hasCompiledAnthology && !isRunning && chatActionMode === 'auto' && (
        <div className="px-3.5 py-2 border-t border-slate-100 dark:border-[#1B2130] flex items-center gap-1.5 overflow-x-auto shrink-0">
          {QUICK_REFINEMENTS.map((refinement) => (
            <button
              key={refinement}
              type="button"
              onClick={() => onSendChat(refinement)}
              className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-[#262E40] bg-[#FBFBF9] dark:bg-[#0E1118] hover:border-blue-500 text-[11px] font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              {refinement}
            </button>
          ))}
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSendChat();
        }}
        className="p-3 border-t border-slate-200/80 dark:border-[#1E2433] bg-[#FBFBF9] dark:bg-[#0E1118] shrink-0"
      >
        <div className="relative rounded-xl border border-slate-200 dark:border-[#262E40] bg-white dark:bg-[#111520] focus-within:border-blue-600 focus-within:ring-2 focus-within:ring-blue-600/20 transition-all">
          <textarea
            rows={2}
            value={chatInput}
            onChange={(e) => onChangeChatInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (chatInput.trim() && !isRunning) onSendChat();
              }
            }}
            disabled={isRunning}
            placeholder={
              chatActionMode === 'ask'
                ? 'اسأل عن الدروس أو السنوات أو أي فقرة داخل المصادر المحددة...'
                : hasCompiledAnthology
                ? 'اطلب تعديلاً على التجميعة (مثال: انقل الإجابات للملحق أو رتب من الأحدث للأقدم)...'
                : 'اكتب خطة التجميع المطلوبة من المصادر المحددة...'
            }
            className="w-full px-3.5 pt-2.5 pb-9 bg-transparent text-xs sm:text-[13px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 resize-none focus:outline-none leading-relaxed"
          />

          <div className="absolute bottom-2 left-2 right-3 flex items-center justify-between gap-2">
            <span className="text-[10px] text-slate-400 dark:text-slate-500">
              Enter للإرسال · Shift+Enter لسطر جديد
            </span>
            {isRunning ? (
              <button
                type="button"
                onClick={onCancelRunning}
                className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>إيقاف</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!chatInput.trim()}
                className="px-3 py-1 rounded-lg bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 disabled:opacity-35 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <span>إرسال</span>
                <Send className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>
      </form>
    </section>
  );
};
