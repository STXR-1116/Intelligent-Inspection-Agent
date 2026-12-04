import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  CheckCircle2,
  Circle,
  AlertCircle,
  SlidersHorizontal,
  GitBranch,
  PlayCircle,
  Send,
  Video,
  FileText,
  Image as ImageIcon,
  PanelRightOpen,
  PanelRightClose,
  Target,
  Tag,
  User,
  Terminal,
  Brain,
  Maximize2,
  X,
  Square,
  ListOrdered,
  CornerDownLeft,
  CornerDownRight,
  Pencil,
  Zap,
  HelpCircle,
  RotateCcw,
  Paperclip,
  Crosshair,
  ListChecks,
  ArrowRight,
  ChevronUp,
  ClipboardCheck,
  PackageCheck,
  FileClock,
  Upload,
} from 'lucide-react';
import { UnifiedUploadModal, type UnifiedHistoryItem } from './UnifiedUploadModal';
import type {
  ChatImageItem,
  ChatMessage,
  PlanStep,
  QueuedMessage,
  TaskItem,
  ThinkingStep,
  UserRole,
  WorkspaceTab,
} from '../types';
import { formatTaskStatusLabel, TASK_STATUS_META } from '../utils/taskStatus';
import { buildCanonicalSixPlanSteps } from '../utils/planSteps';

export interface StreamingReplyState {
  taskId: string;
  startedAt: string;
  thinkingSteps: ThinkingStep[];
  visibleText: string;
  fullText: string;
}

interface ChatPaneProps {
  task: TaskItem;
  userRole: UserRole;
  workspaceOpen: boolean;
  openTabCount: number;
  streamingReply: StreamingReplyState | null;
  queuedMessages: QueuedMessage[];
  onBackToWelcome?: () => void;
  onToggleWorkspace: () => void;
  onOpenWorkspaceTab: (tab: WorkspaceTab, options?: { annotateMode?: 'image' | 'video' }) => void;
  onJumpToAlert: (alertId: string) => void;
  onUpdateRuleOption: (messageId: string, groupId: string, optionId: string) => void;
  onUpdateRuleCustomAnswer: (messageId: string, text: string) => void;
  onSubmitRuleControl: (messageId: string) => void;
  onReopenRuleControl: (messageId: string) => void;
  onAnswerQuickQuestion: (messageId: string, optionId: string, answerText: string) => void;
  onSendMessage: (
    text: string,
    attachment?: { name: string; type: 'video' | 'rule' | 'image'; url?: string }
  ) => void;
  onStopGeneration: () => void;
  onContinueInterrupted: (messageId: string) => void;
  onQueueMessage: (
    text: string,
    attachment?: { name: string; type: 'video' | 'rule' | 'image'; url?: string }
  ) => void;
  onSendQueuedNow: (queueId: string) => void;
  onRemoveQueued: (queueId: string) => void;
  onClearQueue: () => void;
  onTriggerTrialVideo?: (video: { name: string; url?: string; durationSec?: number }) => void;
}

function renderFormattedText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code
          key={idx}
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.88em',
            padding: '1px 5px',
            borderRadius: 4,
            background: 'var(--bg-subtle)',
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/* ---------- Admin-Only Thinking & Tool Call Debug Trace ---------- */
const AdminThinkingTrace: React.FC<{
  steps: ThinkingStep[];
  durationLabel?: string;
  defaultOpen?: boolean;
}> = ({ steps, durationLabel, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  const [expandedPayloads, setExpandedPayloads] = useState<Record<number, boolean>>({});

  const toolCount = steps.filter((s) => s.kind === 'tool_call').length;

  return (
    <div className="thinking-disclosure">
      <button
        type="button"
        className="thinking-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="thinking-trigger-left">
          <Sparkles size={13} style={{ color: 'var(--accent)', flexShrink: 0 }} />
          <span className="thinking-trigger-text">
            思考与工具 · {steps.length} 步
            {toolCount > 0 ? ` (${toolCount}次调用)` : ''}
          </span>
          {durationLabel && <span className="coord-mono">{durationLabel}</span>}
          <span className="debug-admin-tag">管理员调试</span>
        </span>
        {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>

      {open && (
        <div className="thinking-steps">
          {steps.map((s, i) => {
            const isTool = s.kind === 'tool_call';
            const hasPayload = Boolean(s.inputJson || s.outputJson);
            const payloadOpen = Boolean(expandedPayloads[i]);

            return (
              <div key={s.id ?? i} className="thinking-step">
                <span className={`thinking-step-icon ${s.status}`}>
                  {s.status === 'error' ? (
                    <AlertCircle size={14} />
                  ) : isTool ? (
                    <Terminal size={13} />
                  ) : (
                    <Brain size={13} />
                  )}
                </span>

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="thinking-step-head">
                    <span className="thinking-step-title">{s.title}</span>
                    {isTool && s.toolName && (
                      <code className="tool-call-badge">{s.toolName}</code>
                    )}
                    {typeof s.latencyMs === 'number' && (
                      <span className="coord-mono">{s.latencyMs}ms</span>
                    )}
                    {hasPayload && (
                      <button
                        type="button"
                        className="payload-toggle-btn"
                        onClick={() =>
                          setExpandedPayloads((prev) => ({ ...prev, [i]: !prev[i] }))
                        }
                      >
                        {payloadOpen ? '收起 I/O' : '查看入参/出参'}
                      </button>
                    )}
                  </div>
                  <div className="thinking-step-detail">{s.detail}</div>

                  {hasPayload && payloadOpen && (
                    <div className="tool-payload-box">
                      {s.inputJson && (
                        <div className="tool-payload-row">
                          <span className="tool-io-label">IN</span>
                          <code>{s.inputJson}</code>
                        </div>
                      )}
                      {s.outputJson && (
                        <div className="tool-payload-row">
                          <span className="tool-io-label out">OUT</span>
                          <code>{s.outputJson}</code>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

/* ---------- Prominent Docked Agent Execution Plan Banner (Floating Overlay Drawer) ---------- */
const TaskExecutionPlanBanner: React.FC<{
  steps: PlanStep[];
  queueAheadCount?: number;
  stage: TaskItem['stage'];
}> = ({ steps, queueAheadCount, stage }) => {
  const [expanded, setExpanded] = useState(false);
  const bannerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!expanded) return;
    const handleOutside = (e: MouseEvent) => {
      if (bannerRef.current && !bannerRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExpanded(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [expanded]);

  const total = Math.max(1, steps.length);
  const doneCount = steps.filter((s) => s.status === 'done').length;
  const activeIdx = steps.findIndex((s) => s.status === 'active' || s.status === 'error');
  const currentStep =
    activeIdx >= 0
      ? steps[activeIdx]
      : doneCount === total
        ? steps[total - 1]
        : steps[0];
  const currentNum = activeIdx >= 0 ? activeIdx + 1 : Math.max(1, doneCount);
  const pct =
    doneCount === total
      ? 100
      : Math.round(((doneCount + (activeIdx >= 0 ? 0.45 : 0)) / total) * 100);

  const toneClass =
    stage === 'error' ? 'tone-error' : doneCount === total ? 'tone-done' : 'tone-active';

  return (
    <div ref={bannerRef} className={`plan-banner-shell ${toneClass} ${expanded ? 'expanded' : ''}`}>
      <div
        className="plan-banner-summary"
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded((v) => !v);
          }
        }}
      >
        <div className="plan-banner-left">
          <span className="plan-banner-badge">
            <ListChecks size={13} />
            <span>Agent 任务执行计划</span>
          </span>
          <span className="plan-banner-ratio coord-mono">
            {currentNum}/{total}
          </span>
          <span className="plan-banner-current" title={currentStep?.title}>
            {currentStep?.title ?? '准备执行'}
          </span>
        </div>

        {/* Visual Segmented Stepper Track */}
        <div className="plan-stepper-track" aria-hidden="true">
          {steps.map((st, idx) => (
            <React.Fragment key={st.id}>
              <span
                className={`plan-stepper-node ${st.status}`}
                title={`${idx + 1}. ${st.title}`}
              >
                {st.status === 'done' ? (
                  <CheckCircle2 size={11} />
                ) : st.status === 'error' ? (
                  <AlertCircle size={11} />
                ) : st.status === 'active' ? (
                  <span className="plan-stepper-pulse" />
                ) : (
                  <span className="plan-stepper-idle" />
                )}
              </span>
              {idx < steps.length - 1 && (
                <span
                  className={`plan-stepper-line ${
                    st.status === 'done' ? 'done' : ''
                  }`}
                />
              )}
            </React.Fragment>
          ))}
        </div>

        <div className="plan-banner-right">
          <span className="plan-banner-pct coord-mono">{pct}%</span>
          <span className="plan-banner-toggle">
            <span>{expanded ? '收起' : '展开计划'}</span>
            {expanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
          </span>
        </div>
      </div>

      {expanded && (
        <div className="plan-banner-drawer">
          {stage === 'queued' && typeof queueAheadCount === 'number' && queueAheadCount > 0 && (
            <div className="plan-queue-notice">
              当前处于视觉算力队列：<strong>排队中（前面 {queueAheadCount} 个）</strong>
            </div>
          )}

          <ol className="plan-step-list plan-banner-list">
            {steps.map((st, idx) => (
              <li key={st.id} className={`plan-step-item ${st.status}`}>
                <span className={`plan-step-marker ${st.status}`}>
                  {st.status === 'done' ? (
                    <CheckCircle2 size={14} />
                  ) : st.status === 'error' ? (
                    <AlertCircle size={14} />
                  ) : st.status === 'active' ? (
                    <span className="plan-active-dot" />
                  ) : (
                    <Circle size={13} />
                  )}
                </span>
                <div className="plan-step-body">
                  <div className="plan-step-title-row">
                    <span className="plan-step-title">
                      {idx + 1}. {st.title}
                    </span>
                    <div className="plan-step-right-meta">
                      {st.status === 'done' && st.completedDuration && (
                        <span className="plan-time-pill done coord-mono">
                          耗时 {st.completedDuration}
                        </span>
                      )}
                      {st.status === 'active' && (
                        <span className="plan-time-pill active coord-mono">
                          已用 {st.elapsedDuration ?? '30s'} · 剩余 ~{st.remainingDuration ?? '45s'}
                        </span>
                      )}
                      {st.status === 'pending' && st.estimatedDuration && (
                        <span className="plan-time-pill pending coord-mono">
                          预估 ~{st.estimatedDuration}
                        </span>
                      )}
                      {st.status === 'error' && (
                        <span className="plan-time-pill error coord-mono">
                          已用 {st.elapsedDuration ?? '45s'}
                        </span>
                      )}
                      <span className={`plan-step-tag ${st.status}`}>
                        {st.status === 'done'
                          ? '已完成'
                          : st.status === 'active'
                            ? '进行中'
                            : st.status === 'error'
                              ? '异常'
                              : '未开始'}
                      </span>
                    </div>
                  </div>
                  <div className="plan-step-detail">{st.detail}</div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
};

/* ---------- Fallback Next-Step Guidance Derivation ---------- */
function deriveNextStepSuggestions(
  task: TaskItem,
  msg: ChatMessage
): NonNullable<ChatMessage['suggestedNextSteps']> {
  if (msg.suggestedNextSteps && msg.suggestedNextSteps.length > 0) {
    return msg.suggestedNextSteps;
  }

  const list: NonNullable<ChatMessage['suggestedNextSteps']> = [];

  if (task.annotations.length === 0 || !task.workflowReady) {
    list.push({
      id: 'sug-annotate',
      label: '前往「标注中心」标注目标框',
      targetTab: 'annotate',
    });
  } else {
    list.push({
      id: 'sug-tune-dwell',
      label: `把停留时长阈值调整为 ${task.ruleDetails.dwellSeconds + 3} 秒以进一步降低误报`,
      prompt: `请把持续停留判定阈值调整为 ${task.ruleDetails.dwellSeconds + 3} 秒，减少短暂路过引起的误报。`,
    });
  }

  if (task.testRun) {
    list.push({
      id: 'sug-review',
      label: '打开「评测与复核」查看版本指标与复核结论',
      targetTab: 'review',
    });
  } else {
    list.push({
      id: 'sug-run-test',
      label: '进入「试跑」验证监控视频命中区间',
      targetTab: 'test',
    });
  }

  list.push({
    id: 'sug-ignore-zone',
    label: '帮我分析夜间反光或遮挡场景下如何优化排误策略',
    prompt: '请分析夜间强反光与局部遮挡场景下如何优化 VLM 复核与忽略区策略。',
  });

  return list.slice(0, 3);
}

/* ---------- Interactive Quick Question Card (Single Choice + Custom Answer) ---------- */
const QuickQuestionCard: React.FC<{
  question: NonNullable<ChatMessage['quickQuestion']>;
  onAnswer: (optionId: string, answerText: string) => void;
}> = ({ question, onAnswer }) => {
  const [selectedId, setSelectedId] = useState<string>(question.options[0]?.id ?? '');
  const [customText, setCustomText] = useState('');
  const [useCustom, setUseCustom] = useState(false);

  const isAnswered = Boolean(question.answeredId || question.answeredText);

  const handleSubmit = () => {
    if (useCustom) {
      const clean = customText.trim();
      if (!clean) return;
      onAnswer('custom', clean);
      return;
    }
    const opt = question.options.find((o) => o.id === selectedId);
    if (!opt) return;
    onAnswer(opt.id, opt.label);
  };

  return (
    <div className="inline-card question-card">
      <div className="inline-card-head">
        <span className="inline-card-title">
          <HelpCircle size={14} style={{ color: 'var(--accent)' }} />
          <span>Agent 需要你确认一个规则问题</span>
        </span>
        {isAnswered && (
          <span className="stage-pill verified">
            <span className="stage-dot" />
            已回答
          </span>
        )}
      </div>

      <div className="question-prompt-text">{question.prompt}</div>

      {isAnswered ? (
        <div className="question-answered-receipt">
          <CheckCircle2 size={14} style={{ color: 'var(--success)', flexShrink: 0 }} />
          <span>
            你的选择：<strong>{question.answeredText}</strong>
          </span>
        </div>
      ) : (
        <>
          <div className="question-options-list">
            {question.options.map((opt) => {
              const active = !useCustom && selectedId === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`question-option-row ${active ? 'selected' : ''}`}
                  onClick={() => {
                    setUseCustom(false);
                    setSelectedId(opt.id);
                  }}
                >
                  <span className={`radio-circle ${active ? 'selected' : ''}`} />
                  <span className="question-option-label">{opt.label}</span>
                  {opt.hint && <span className="question-option-hint">{opt.hint}</span>}
                </button>
              );
            })}

            {question.allowCustom && (
              <div
                className={`question-option-row custom-row ${useCustom ? 'selected' : ''}`}
                onClick={() => setUseCustom(true)}
              >
                <span className={`radio-circle ${useCustom ? 'selected' : ''}`} />
                <input
                  type="text"
                  className="question-custom-input"
                  value={customText}
                  onFocus={() => setUseCustom(true)}
                  onChange={(e) => {
                    setUseCustom(true);
                    setCustomText(e.target.value);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSubmit();
                    }
                  }}
                  placeholder="或者输入你的自定义处理方式..."
                  aria-label="自定义回答 Agent 问题"
                />
              </div>
            )}
          </div>

          <div className="inline-card-footer">
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              提交后 Agent 将按你的口径立即修订规则与 Workflow
            </span>
            <button
              type="button"
              className="primary-btn"
              style={{ height: 32, fontSize: 12.5 }}
              onClick={handleSubmit}
              disabled={useCustom ? !customText.trim() : !selectedId}
            >
              提交回答
            </button>
          </div>
        </>
      )}
    </div>
  );
};

function stripMarkdownPlain(text: string): string {
  return text.replace(/\*\*([^*]+)\*\*/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\s+/g, ' ').trim();
}

/* ---------- Main Redesigned ChatPane ---------- */
export const ChatPane: React.FC<ChatPaneProps> = ({
  task,
  userRole,
  workspaceOpen,
  openTabCount,
  streamingReply,
  queuedMessages,
  onBackToWelcome,
  onToggleWorkspace,
  onOpenWorkspaceTab,
  onJumpToAlert,
  onUpdateRuleOption,
  onUpdateRuleCustomAnswer,
  onSubmitRuleControl,
  onReopenRuleControl,
  onAnswerQuickQuestion,
  onSendMessage,
  onStopGeneration,
  onContinueInterrupted,
  onQueueMessage,
  onSendQueuedNow,
  onRemoveQueued,
  onClearQueue,
  onTriggerTrialVideo,
}) => {
  const [input, setInput] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<
    Array<{
      id: string;
      name: string;
      type: 'video' | 'rule' | 'image';
      url?: string;
    }>
  >([]);
  const [isDragOverComposer, setIsDragOverComposer] = useState(false);

  // Unified Two-Layer Upload Modal State ('chat' for general composer upload, 'trial_video' for 试跑视频上传)
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadModalMode, setUploadModalMode] = useState<'chat' | 'trial_video'>('chat');

  // Lightbox state (supports single image or gallery with prev/next)
  const [lightboxState, setLightboxState] = useState<{
    items: ChatImageItem[];
    index: number;
    showBbox: boolean;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const unifiedFileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Conversation Directory Minimap (Antigravity-style right dot rail)
  const conversationTurns = useMemo(() => {
    const turns: Array<{
      id: string;
      index: number;
      title: string;
      summary: string;
      timestamp: string;
    }> = [];

    for (let i = 0; i < task.messages.length; i++) {
      const m = task.messages[i];
      if (m.role === 'user') {
        const nextAgent =
          task.messages[i + 1]?.role === 'agent' ? task.messages[i + 1] : undefined;
        turns.push({
          id: m.id,
          index: turns.length,
          title: stripMarkdownPlain(m.text) || '用户上传了附件',
          summary: nextAgent
            ? stripMarkdownPlain(nextAgent.text)
            : '等待 Agent 响应…',
          timestamp: nextAgent?.timestamp || m.timestamp,
        });
      }
    }
    return turns;
  }, [task.messages]);

  const [activeTurnId, setActiveTurnId] = useState<string | null>(null);
  const [hoveredTurnId, setHoveredTurnId] = useState<string | null>(null);
  const [flashTurnId, setFlashTurnId] = useState<string | null>(null);

  useEffect(() => {
    const lastTurn = conversationTurns[conversationTurns.length - 1];
    setActiveTurnId(lastTurn?.id ?? null);
    setHoveredTurnId(null);
  }, [task.id, conversationTurns.length]);

  const handleChatScroll = () => {
    const scroller = chatScrollRef.current;
    if (!scroller || conversationTurns.length === 0) return;
    const scrollerTop = scroller.getBoundingClientRect().top;
    const anchors = scroller.querySelectorAll<HTMLElement>('[data-turn-anchor]');
    let bestId = conversationTurns[0].id;
    let bestDist = Infinity;
    anchors.forEach((el) => {
      const id = el.dataset.turnAnchor;
      if (!id) return;
      const top = el.getBoundingClientRect().top - scrollerTop;
      const dist = Math.abs(top - 48);
      if (top <= 160 && dist < bestDist) {
        bestDist = dist;
        bestId = id;
      }
    });
    if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 36) {
      bestId = conversationTurns[conversationTurns.length - 1].id;
    }
    setActiveTurnId(bestId);
  };

  const scrollToTurn = (turnId: string) => {
    const scroller = chatScrollRef.current;
    if (!scroller) return;
    const target = scroller.querySelector<HTMLElement>(`[data-turn-anchor="${turnId}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setActiveTurnId(turnId);
      setFlashTurnId(turnId);
      window.setTimeout(() => {
        setFlashTurnId((prev) => (prev === turnId ? null : prev));
      }, 1050);
    }
  };

  const isGenerating = Boolean(streamingReply && streamingReply.taskId === task.id);
  const isReadOnly = Boolean(task.isShowcaseReadOnly);

  const attachFilesSmart = (files: FileList | File[]) => {
    const arr = Array.from(files);
    if (arr.length === 0) return;
    const nextItems = arr.map((file, idx) => {
      const isImg =
        file.type.startsWith('image/') ||
        /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(file.name);
      const isVid =
        file.type.startsWith('video/') ||
        /\.(mp4|mov|webm|avi|mkv|flv)$/i.test(file.name);
      const detectedType: 'image' | 'video' | 'rule' = isImg
        ? 'image'
        : isVid
          ? 'video'
          : 'rule';
      const safeName =
        file.name ||
        (detectedType === 'image'
          ? `clipboard-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.png`
          : `upload-${Date.now()}-${idx}`);
      return {
        id: `att-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: safeName,
        type: detectedType,
        url: isImg || isVid ? URL.createObjectURL(file) : undefined,
      };
    });
    setPendingAttachments((prev) => [...prev, ...nextItems]);
    setUploadModalOpen(false);
    inputRef.current?.focus();
  };

  const handleComposerDrop = (e: React.DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsDragOverComposer(false);
    if (e.dataTransfer.files?.length) {
      attachFilesSmart(e.dataTransfer.files);
    }
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.kind === 'file') {
        const file = item.getAsFile();
        if (file) files.push(file);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      attachFilesSmart(files);
    }
  };

  const handleSelectHistoryFromModal = (items: UnifiedHistoryItem[]) => {
    setPendingAttachments((prev) => {
      const existingNames = new Set(prev.map((p) => p.name));
      const added = items
        .filter((s) => !existingNames.has(s.name))
        .map((s) => ({
          id: `hist-${s.id}-${Date.now()}`,
          name: s.name,
          type: (s.category === 'file' ? 'rule' : s.category) as 'image' | 'video' | 'rule',
          url: s.previewSrc,
        }));
      return [...prev, ...added];
    });
    inputRef.current?.focus();
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [task.id, task.messages.length, streamingReply?.visibleText, queuedMessages.length]);

  // Global keyboard shortcuts: Esc closes Lightbox OR interrupts live generation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxState) {
          setLightboxState(null);
        } else if (isGenerating) {
          onStopGeneration();
        }
      } else if (lightboxState && lightboxState.items.length > 1) {
        if (e.key === 'ArrowRight') {
          setLightboxState((prev) =>
            prev ? { ...prev, index: (prev.index + 1) % prev.items.length } : null
          );
        } else if (e.key === 'ArrowLeft') {
          setLightboxState((prev) =>
            prev
              ? {
                  ...prev,
                  index: (prev.index - 1 + prev.items.length) % prev.items.length,
                }
              : null
          );
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxState, isGenerating, onStopGeneration]);

  const openLightbox = (items: ChatImageItem[], index = 0) => {
    setLightboxState({ items, index, showBbox: true });
  };

  const handleSubmitInput = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    const leadAttachment = pendingAttachments[0];
    if (!trimmed && pendingAttachments.length === 0) return;

    const multiNames =
      pendingAttachments.length > 1
        ? `（共 ${pendingAttachments.length} 个文件：${pendingAttachments.map((a) => a.name).join('、')}）`
        : '';

    const finalText =
      trimmed ||
      (leadAttachment?.type === 'image'
        ? `我上传了现场图片 ${leadAttachment.name}${multiNames}，请结合画面细化报警规则。`
        : leadAttachment?.type === 'video'
          ? `我上传了视频素材 ${leadAttachment.name}${multiNames}，请分析并更新评测方案。`
          : `已上传文件 ${leadAttachment?.name}${multiNames}，请结合当前规则继续分析。`);

    const attachmentPayload = leadAttachment
      ? {
          name:
            pendingAttachments.length > 1
              ? `${leadAttachment.name} 等 ${pendingAttachments.length} 项`
              : leadAttachment.name,
          type: leadAttachment.type,
          url: leadAttachment.url,
        }
      : undefined;

    if (isGenerating) {
      onQueueMessage(finalText, attachmentPayload);
    } else {
      onSendMessage(finalText, attachmentPayload);
    }

    setInput('');
    setPendingAttachments([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmitInput();
    }
  };

  const handleEditQueued = (q: QueuedMessage) => {
    setInput(q.text);
    if (q.attachment) {
      setPendingAttachments([
        { id: `q-${q.id}`, ...q.attachment },
      ]);
    }
    onRemoveQueued(q.id);
  };

  const statusLabel = formatTaskStatusLabel(task.stage, task.queueAheadCount);

  return (
    <section className="chat-pane" aria-label="Agent 会话界面">
      {/* 2-Tier Session Header: Title + 6-State Status + Hover Task Progress + Task Summary */}
      <header className="chat-session-header">
        <div className="chat-header-row1">
          <div className="chat-title-group">
            <h1 className="chat-task-title" title={task.title}>
              {task.title}
            </h1>
            {isReadOnly ? (
              <span className="readonly-case-pill" title="该任务为固定只读演示案例，不可修改">
                只读案例演示
              </span>
            ) : (
              <span
                className={`task-status-pill ${task.stage}`}
                title={TASK_STATUS_META[task.stage].shortHint}
              >
                <span className={`status-indicator ${task.stage}`} />
                <span>{statusLabel}</span>
              </span>
            )}
          </div>

          <div className="chat-topbar-actions">
            {isReadOnly && onBackToWelcome && (
              <button
                type="button"
                className="chat-header-tool-btn"
                onClick={onBackToWelcome}
              >
                <ChevronLeft size={13} />
                <span>返回欢迎页</span>
              </button>
            )}

            {userRole === 'admin' && !isReadOnly && (
              <button
                type="button"
                className="chat-header-tool-btn"
                onClick={() => onOpenWorkspaceTab('docs')}
                title="查看 Agent 排查文档记录（仅管理员）"
              >
                <FileClock size={13} />
                <span>文档记录</span>
              </button>
            )}

            {openTabCount > 0 && (
              <button
                type="button"
                className="icon-btn chat-wb-toggle-btn"
                onClick={onToggleWorkspace}
                title={workspaceOpen ? '收起右侧工作台' : `展开右侧工作台（${openTabCount} 个模块）`}
                aria-label={workspaceOpen ? '收起右侧工作台' : '展开右侧工作台'}
                style={{
                  borderColor: 'var(--border-hairline)',
                  background: 'var(--bg-surface)',
                }}
              >
                {workspaceOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
                {!workspaceOpen && <span className="wb-toggle-count">{openTabCount}</span>}
              </button>
            )}
          </div>
        </div>

        {/* Task Summary Strip: 巡检目标 + 创建者（仅管理员可见，已去除业务类别） */}
        <div className="task-summary-strip" aria-label="任务摘要">
          <div className="summary-goal" title={task.inspectionGoal}>
            <Target size={13} className="summary-icon" />
            <span className="summary-goal-text">
              <span className="summary-label">巡检目标：</span>
              {task.inspectionGoal}
            </span>
          </div>

          <div className="summary-meta-right">
            {userRole === 'admin' && (
              <span className="summary-chip creator-chip" title="任务创建者（仅管理员可见）">
                <User size={11} />
                <span>创建者：{task.creatorName}</span>
              </span>
            )}
          </div>
        </div>

        {/* Prominent Docked Agent Execution Plan Banner (Canonical 6 Steps + Duration Telemetry) */}
        <TaskExecutionPlanBanner
          key={task.id}
          steps={buildCanonicalSixPlanSteps(task)}
          queueAheadCount={task.queueAheadCount}
          stage={task.stage}
        />
      </header>

      {/* Conversation Stream + Right-Side Antigravity Dot Directory Minimap */}
      <div className="chat-scroll-wrap">
        <div ref={chatScrollRef} className="chat-scroll" onScroll={handleChatScroll}>
          <div className="chat-stream">
            {task.messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div
                    key={msg.id}
                    data-turn-anchor={msg.id}
                    className={`msg-user-wrap ${flashTurnId === msg.id ? 'turn-flash' : ''}`}
                  >
                  <div className="msg-user-bubble">
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="msg-attachments">
                        {msg.attachments.map((att, idx) => (
                          <div key={idx} className="attachment-chip">
                            {att.type === 'video' ? (
                              <Video size={14} style={{ color: 'var(--accent)' }} />
                            ) : att.type === 'image' ? (
                              <ImageIcon size={14} style={{ color: 'var(--accent)' }} />
                            ) : (
                              <FileText size={14} style={{ color: 'var(--ink-secondary)' }} />
                            )}
                            <span style={{ fontWeight: 500 }}>{att.name}</span>
                            <span className="attachment-chip-meta">{att.meta}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    <p className="msg-text">{renderFormattedText(msg.text)}</p>

                    {msg.images && msg.images.length > 0 && (
                      <div className={`chat-image-grid count-${Math.min(2, msg.images.length)}`}>
                        {msg.images.map((img, idx) => (
                          <button
                            key={img.id}
                            type="button"
                            className="chat-inline-img-card"
                            onClick={() => openLightbox(msg.images!, idx)}
                            title="点击查看大图"
                          >
                            <div className="chat-inline-img-frame">
                              <img src={img.src} alt={img.title} />
                              <span className="img-zoom-hint">
                                <Maximize2 size={12} />
                              </span>
                            </div>
                            <span className="chat-inline-img-title">{img.title}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {msg.annotationSummary && (
                      <div className="ann-summary-strip">
                        <button
                          type="button"
                          className="ann-thumb-btn"
                          onClick={() =>
                            openLightbox([
                              {
                                id: `ann-${msg.id}`,
                                src: msg.annotationSummary!.frameSrc,
                                title: `已提交 ${msg.annotationSummary!.count} 处画面标注`,
                                caption: msg.annotationSummary!.labels.join(' · '),
                              },
                            ])
                          }
                          title="点击放大查看标注画面"
                        >
                          <img
                            src={msg.annotationSummary.frameSrc}
                            alt="已标注的关键帧缩略图"
                            className="ann-summary-img"
                          />
                        </button>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          <span style={{ fontSize: 12, fontWeight: 600 }}>
                            已提交 {msg.annotationSummary.count} 处画面标注
                          </span>
                          <div className="ann-summary-tags">
                            {msg.annotationSummary.labels.map((lbl, idx) => (
                              <span key={idx} className="mini-tag">
                                {lbl}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <article key={msg.id} className="msg-agent-row">
                <div className="agent-avatar" aria-hidden="true">
                  <Sparkles size={14} />
                </div>

                <div className="msg-agent-body">
                  <div className="msg-agent-header">
                    <span className="agent-name">智能巡检Agent</span>
                    <span className="msg-time">{msg.timestamp}</span>
                    {msg.interrupted && (
                      <span className="interrupted-badge">已手动中断回答</span>
                    )}
                  </div>

                  {/* Admin-ONLY Thinking Process & Tool Call Debug Trace */}
                  {userRole === 'admin' && msg.thinkingSteps && msg.thinkingSteps.length > 0 && (
                    <AdminThinkingTrace
                      steps={msg.thinkingSteps}
                      durationLabel={msg.thinkingDurationLabel}
                    />
                  )}

                  <p className="msg-text">{renderFormattedText(msg.text)}</p>

                  {msg.interrupted && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <button
                        type="button"
                        className="secondary-btn"
                        style={{ height: 28, fontSize: 12 }}
                        onClick={() => onContinueInterrupted(msg.id)}
                      >
                        <RotateCcw size={12} />
                        <span>继续生成完整回答</span>
                      </button>
                    </div>
                  )}

                  {/* Inline Image Gallery with Click-to-Zoom Lightbox */}
                  {msg.images && msg.images.length > 0 && (
                    <div className={`chat-image-grid count-${Math.min(2, msg.images.length)}`}>
                      {msg.images.map((img, idx) => (
                        <button
                          key={img.id}
                          type="button"
                          className="chat-inline-img-card"
                          onClick={() => openLightbox(msg.images!, idx)}
                          title="点击放大预览原图"
                        >
                          <div className="chat-inline-img-frame">
                            <img src={img.src} alt={img.title} />
                            {img.bbox && (
                              <span
                                className="alert-shot-box"
                                style={{
                                  left: `${img.bbox.x}%`,
                                  top: `${img.bbox.y}%`,
                                  width: `${img.bbox.w}%`,
                                  height: `${img.bbox.h}%`,
                                }}
                              />
                            )}
                            {img.timeLabel && (
                              <span className="media-time-badge">{img.timeLabel}</span>
                            )}
                            <span className="img-zoom-hint">
                              <Maximize2 size={12} />
                            </span>
                          </div>
                          <div className="chat-inline-img-meta">
                            <span className="chat-inline-img-title">{img.title}</span>
                            {img.caption && (
                              <span className="chat-inline-img-caption">{img.caption}</span>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Shape of AI: Multi-Group Interactive Rule Detail Controls */}
                  {msg.ruleControl && (
                    <div className="inline-card">
                      <div className="inline-card-head">
                        <span className="inline-card-title">
                          <SlidersHorizontal size={14} style={{ color: 'var(--accent)' }} />
                          <span>报警规则细节确认</span>
                        </span>
                        {msg.ruleControl.submitted && (
                          <span className="stage-pill verified">
                            <span className="stage-dot" />
                            已确认应用
                          </span>
                        )}
                      </div>

                      {msg.ruleControl.groups.map((grp) => (
                        <div key={grp.id} className="rule-group">
                          <div className="rule-group-label">
                            <span className="rule-group-name">{grp.title}</span>
                            <span className="rule-group-desc">{grp.description}</span>
                          </div>
                          <div className="rule-options-row">
                            {grp.options.map((opt) => {
                              const isSel = grp.selectedId === opt.id;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  disabled={msg.ruleControl?.submitted}
                                  className={`rule-option-pill ${isSel ? 'selected' : ''}`}
                                  onClick={() => onUpdateRuleOption(msg.id, grp.id, opt.id)}
                                >
                                  <span>{opt.label}</span>
                                  {opt.hint && (
                                    <span className="rule-option-hint">· {opt.hint}</span>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}

                      {!msg.ruleControl.submitted && (
                        <input
                          type="text"
                          className="form-input compact-text"
                          value={msg.ruleControl.customAnswer ?? ''}
                          onChange={(e) => onUpdateRuleCustomAnswer(msg.id, e.target.value)}
                          placeholder="可选补充回答：例如“夜间 22 点后将停留阈值改为 3 秒”..."
                          aria-label="补充回答报警细节"
                        />
                      )}

                      <div className="inline-card-footer">
                        <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                          {msg.ruleControl.submitted
                            ? '参数已同步至 Workflow 编排图，支持随时修改'
                            : '选择完毕后点击确认，Agent 将立即同步至规则引擎'}
                        </span>
                        {msg.ruleControl.submitted ? (
                          <button
                            type="button"
                            className="secondary-btn"
                            onClick={() => onReopenRuleControl(msg.id)}
                          >
                            重新调整参数
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="primary-btn"
                            onClick={() => onSubmitRuleControl(msg.id)}
                          >
                            确认所选报警细节
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Step 1: Annotation Trigger Card ("去标注" -> Workbench 标注中心) */}
                  {msg.annotationPrompt && (
                    <div
                      className={`annotation-prompt-card ${
                        msg.annotationPrompt.completed ? 'completed' : ''
                      }`}
                    >
                      <div className="ann-prompt-icon">
                        <Crosshair size={16} />
                      </div>
                      <div className="ann-prompt-body">
                        <div className="ann-prompt-title">
                          <span>{msg.annotationPrompt.title}</span>
                          {msg.annotationPrompt.targetLabel && (
                            <span className="ann-prompt-tag">
                              {msg.annotationPrompt.targetLabel}
                            </span>
                          )}
                        </div>
                        <div className="ann-prompt-desc">{msg.annotationPrompt.summary}</div>
                      </div>
                      <button
                        type="button"
                        className={
                          msg.annotationPrompt.completed
                            ? 'secondary-btn ann-prompt-cta'
                            : 'neutral-cta-btn ann-prompt-cta'
                        }
                        onClick={() =>
                          onOpenWorkspaceTab('annotate', {
                            annotateMode: msg.annotationPrompt?.mediaKind ?? 'image',
                          })
                        }
                      >
                        <Crosshair size={13} />
                        <span>{msg.annotationPrompt.completed ? '重新调整标注' : '去标注'}</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  )}

                  {/* Step 2: Workflow Ready Flow-Trigger Card (Unified Style) */}
                  {msg.workflowCard && (
                    <div className="annotation-prompt-card">
                      <div className="ann-prompt-icon">
                        <GitBranch size={16} />
                      </div>
                      <div className="ann-prompt-body">
                        <div className="ann-prompt-title">
                          <span>{msg.workflowCard.title ?? '第二步：多节点视觉巡检编排图已生成'}</span>
                          <span className="ann-prompt-tag">
                            {msg.workflowCard.badge ?? '多节点编排图'}
                          </span>
                        </div>
                        <div className="ann-prompt-desc">{msg.workflowCard.summary}</div>
                      </div>
                      <button
                        type="button"
                        className="neutral-cta-btn ann-prompt-cta"
                        onClick={() => onOpenWorkspaceTab('workflow')}
                      >
                        <GitBranch size={13} />
                        <span>{msg.workflowCard.ctaLabel ?? '查看编排图'}</span>
                        <ArrowRight size={13} />
                      </button>
                    </div>
                  )}

                  {/* Step 3 & 4: Pre-Test Tool Callout (评测与复核 / 上传试跑视频) */}
                  {msg.toolCallout &&
                    (!msg.toolCallout.adminOnly || userRole === 'admin') &&
                    (msg.toolCallout.tab === 'review' ||
                      msg.toolCallout.action === 'upload_trial_video') && (
                      <div className="annotation-prompt-card">
                        <div className="ann-prompt-icon">
                          {msg.toolCallout.action === 'upload_trial_video' ? (
                            <Upload size={16} />
                          ) : (
                            <ClipboardCheck size={16} />
                          )}
                        </div>
                        <div className="ann-prompt-body">
                          <div className="ann-prompt-title">
                            <span>{msg.toolCallout.title}</span>
                            {msg.toolCallout.badge && (
                              <span className="ann-prompt-tag">{msg.toolCallout.badge}</span>
                            )}
                          </div>
                          <div className="ann-prompt-desc">{msg.toolCallout.summary}</div>
                        </div>
                        <button
                          type="button"
                          className="neutral-cta-btn ann-prompt-cta"
                          disabled={
                            msg.toolCallout.action === 'upload_trial_video' && isReadOnly
                          }
                          onClick={() => {
                            if (msg.toolCallout?.action === 'upload_trial_video') {
                              if (isReadOnly) return;
                              setUploadModalMode('trial_video');
                              setUploadModalOpen(true);
                            } else {
                              onOpenWorkspaceTab(msg.toolCallout!.tab);
                            }
                          }}
                        >
                          {msg.toolCallout.action === 'upload_trial_video' ? (
                            <Upload size={13} />
                          ) : (
                            <ClipboardCheck size={13} />
                          )}
                          <span>{msg.toolCallout.ctaLabel}</span>
                          <ArrowRight size={13} />
                        </button>
                      </div>
                    )}

                  {/* Step 5: Test Verification Summary Flow-Trigger Card (Unified Style) */}
                  {msg.testSummaryCard && (
                    <div className="annotation-prompt-card with-intervals">
                      <div className="ann-prompt-row">
                        <div className="ann-prompt-icon">
                          <PlayCircle size={16} />
                        </div>
                        <div className="ann-prompt-body">
                          <div className="ann-prompt-title">
                            <span>
                              {msg.testSummaryCard.title ??
                                `第五步：试跑结果（${msg.testSummaryCard.videoName}）`}
                            </span>
                            <span className="ann-prompt-tag">
                              {msg.testSummaryCard.badge ??
                                `命中 ${msg.testSummaryCard.alertCount} 段告警`}
                            </span>
                          </div>
                          <div className="ann-prompt-desc">
                            {msg.testSummaryCard.summary ??
                              '点击下方时间区间或右侧按钮，在「试跑」工作台定位视频片段与抓拍证据图并逐条确认。'}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="neutral-cta-btn ann-prompt-cta"
                          onClick={() => onOpenWorkspaceTab('test')}
                        >
                          <PlayCircle size={13} />
                          <span>{msg.testSummaryCard.ctaLabel ?? '查看试跑结果'}</span>
                          <ArrowRight size={13} />
                        </button>
                      </div>

                      {msg.testSummaryCard.intervals.length > 0 && (
                        <div className="interval-pills ann-prompt-intervals">
                          {msg.testSummaryCard.intervals.map((item) => (
                            <button
                              key={item.alertId}
                              type="button"
                              className={`interval-pill-btn ${item.severity}`}
                              onClick={() => onJumpToAlert(item.alertId)}
                            >
                              <span>{item.label}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Interactive Follow-Up Question Card */}
                  {msg.quickQuestion && (
                    <QuickQuestionCard
                      question={msg.quickQuestion}
                      onAnswer={(optId, text) => onAnswerQuickQuestion(msg.id, optId, text)}
                    />
                  )}

                  {/* Step 6 & Archive: Post-Test Tool Callout (交付部署 / 文档记录 等) */}
                  {msg.toolCallout &&
                    (!msg.toolCallout.adminOnly || userRole === 'admin') &&
                    msg.toolCallout.tab !== 'review' &&
                    msg.toolCallout.action !== 'upload_trial_video' && (
                      <div className="annotation-prompt-card">
                        <div className="ann-prompt-icon">
                          {msg.toolCallout.tab === 'deploy' ? (
                            <PackageCheck size={16} />
                          ) : msg.toolCallout.tab === 'docs' ? (
                            <FileClock size={16} />
                          ) : msg.toolCallout.tab === 'workflow' ? (
                            <GitBranch size={16} />
                          ) : msg.toolCallout.tab === 'test' ? (
                            <PlayCircle size={16} />
                          ) : (
                            <Crosshair size={16} />
                          )}
                        </div>
                        <div className="ann-prompt-body">
                          <div className="ann-prompt-title">
                            <span>{msg.toolCallout.title}</span>
                            {msg.toolCallout.badge && (
                              <span className="ann-prompt-tag">{msg.toolCallout.badge}</span>
                            )}
                          </div>
                          <div className="ann-prompt-desc">{msg.toolCallout.summary}</div>
                        </div>
                        <button
                          type="button"
                          className="neutral-cta-btn ann-prompt-cta"
                          onClick={() => onOpenWorkspaceTab(msg.toolCallout!.tab)}
                        >
                          {msg.toolCallout.tab === 'deploy' ? (
                            <PackageCheck size={13} />
                          ) : msg.toolCallout.tab === 'docs' ? (
                            <FileClock size={13} />
                          ) : msg.toolCallout.tab === 'workflow' ? (
                            <GitBranch size={13} />
                          ) : msg.toolCallout.tab === 'test' ? (
                            <PlayCircle size={13} />
                          ) : (
                            <Crosshair size={13} />
                          )}
                          <span>{msg.toolCallout.ctaLabel}</span>
                          <ArrowRight size={13} />
                        </button>
                      </div>
                    )}

                  {/* General Next-Step Guidance (Hidden in fixed read-only showcase cases) */}
                  {!isReadOnly &&
                    !isGenerating &&
                    msg.id ===
                      [...task.messages]
                        .reverse()
                        .find((m) => m.role === 'agent' && !m.interrupted)?.id && (
                      <div className="next-step-guidance" aria-label="下一步建议引导">
                        <div className="nsg-head">
                          <span className="nsg-title">建议下一步</span>
                          <span className="nsg-hint">点击直达，或直接在下方输入框输入指令</span>
                        </div>
                        <div className="nsg-list">
                          {deriveNextStepSuggestions(task, msg).map((sug) => (
                            <div key={sug.id} className="nsg-item-wrap">
                              <button
                                type="button"
                                className="nsg-item-btn"
                                onClick={() => {
                                  if (sug.targetTab) {
                                    onOpenWorkspaceTab(sug.targetTab);
                                  } else if (sug.prompt) {
                                    onSendMessage(sug.prompt);
                                  }
                                }}
                              >
                                {sug.targetTab === 'annotate' ? (
                                  <Crosshair size={13} className="nsg-icon accent" />
                                ) : (
                                  <CornerDownRight size={13} className="nsg-icon" />
                                )}
                                <span className="nsg-label">{sug.label}</span>
                                <ArrowRight size={12} className="nsg-arrow" />
                              </button>
                              {sug.prompt && !sug.targetTab && (
                                <button
                                  type="button"
                                  className="nsg-prefill-btn"
                                  title="填入输入框继续编辑"
                                  aria-label={`将「${sug.label}」填入输入框`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setInput(sug.prompt!);
                                    inputRef.current?.focus();
                                  }}
                                >
                                  <Pencil size={11} />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                </div>
              </article>
            );
          })}

          {/* Live Streaming Agent Response (Interruptible!) */}
          {isGenerating && streamingReply && (
            <article className="msg-agent-row streaming-row">
              <div className="agent-avatar streaming" aria-hidden="true">
                <Sparkles size={14} />
              </div>

              <div className="msg-agent-body">
                <div className="msg-agent-header">
                  <span className="agent-name">智能巡检Agent</span>
                  <span className="streaming-status-text">正在思考与生成回答...</span>
                </div>

                {userRole === 'admin' && streamingReply.thinkingSteps.length > 0 && (
                  <AdminThinkingTrace
                    steps={streamingReply.thinkingSteps}
                    durationLabel="实时追踪"
                    defaultOpen
                  />
                )}

                <p className="msg-text">
                  {renderFormattedText(
                    streamingReply.visibleText || '正在结合视频上下文与巡检规则组织回答'
                  )}
                  <span className="streaming-caret" aria-hidden="true" />
                </p>
              </div>
            </article>
          )}

            <div ref={bottomRef} />
          </div>
        </div>

        {/* Right-Side Antigravity-Style Conversation Directory Dot Rail */}
        {conversationTurns.length > 0 && (
          <nav
            className="chat-minimap-rail"
            aria-label="会话目录导航"
            onMouseLeave={() => setHoveredTurnId(null)}
          >
            {conversationTurns.map((turn) => {
              const isActive = activeTurnId === turn.id;
              const isHovered = hoveredTurnId === turn.id;
              return (
                <div
                  key={turn.id}
                  className="chat-minimap-item"
                  onMouseEnter={() => setHoveredTurnId(turn.id)}
                >
                  <button
                    type="button"
                    className={`chat-minimap-dot ${isActive ? 'active' : ''} ${
                      isHovered ? 'hovered' : ''
                    }`}
                    onClick={() => scrollToTurn(turn.id)}
                    aria-label={`跳转到第 ${turn.index + 1} 轮对话：${turn.title.slice(0, 24)}`}
                  />

                  {isHovered && (
                    <div
                      className="chat-minimap-popover"
                      role="tooltip"
                      onClick={() => scrollToTurn(turn.id)}
                    >
                      <div className="minimap-pop-title">{turn.title}</div>
                      <div className="minimap-pop-summary">{turn.summary}</div>
                      <div className="minimap-pop-foot">
                        <span className="coord-mono">
                          {turn.index + 1} of {conversationTurns.length}
                        </span>
                        <span className="coord-mono">{turn.timestamp}</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        )}
      </div>

      {/* Composer Wrap (Or Fixed Read-Only Showcase Notice Bar) */}
      {isReadOnly ? (
        <div className="chat-composer-wrap">
          <div className="chat-composer-shell">
            <div className="readonly-composer-banner" role="status">
              <div className="readonly-banner-left">
                <Sparkles size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                <span>
                  当前为<strong>只读案例演示</strong>：可完整浏览对话流与右侧工作台各模块，不支持发送新指令或修改规则配置
                </span>
              </div>
              {onBackToWelcome && (
                <button
                  type="button"
                  className="secondary-btn"
                  style={{ height: 30, fontSize: 12, flexShrink: 0 }}
                  onClick={onBackToWelcome}
                >
                  返回欢迎页
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
      <div className="chat-composer-wrap">
        <div className="chat-composer-shell">
          {/* Docked Queue Tray (Visible when user queues follow-up messages during generation) */}
          {queuedMessages.length > 0 && (
            <div className="queue-tray" aria-label="待发送排队队列">
              <div className="queue-tray-head">
                <span className="queue-tray-title">
                  <ListOrdered size={13} style={{ color: 'var(--accent)' }} />
                  <span>
                    排队发送中 · {queuedMessages.length} 条（当前回答结束后将依次自动发送）
                  </span>
                </span>
                <button
                  type="button"
                  className="ghost-link-btn"
                  style={{ fontSize: 11.5 }}
                  onClick={onClearQueue}
                >
                  清空队列
                </button>
              </div>

              <div className="queue-tray-list">
                {queuedMessages.map((q, idx) => (
                  <div key={q.id} className="queue-item-row">
                    <span className="queue-order-badge">#{idx + 1}</span>
                    <span className="queue-item-text" title={q.text}>
                      {q.text}
                    </span>
                    <div className="queue-item-actions">
                      <button
                        type="button"
                        className="queue-act-btn"
                        onClick={() => onSendQueuedNow(q.id)}
                        title="中断当前回答并立即发送此条消息"
                      >
                        <Zap size={11} />
                        <span>插队发送</span>
                      </button>
                      <button
                        type="button"
                        className="queue-icon-btn"
                        onClick={() => handleEditQueued(q)}
                        title="移回输入框编辑"
                        aria-label="编辑排队消息"
                      >
                        <Pencil size={11} />
                      </button>
                      <button
                        type="button"
                        className="queue-icon-btn"
                        onClick={() => onRemoveQueued(q.id)}
                        title="移除此条排队消息"
                        aria-label="移除排队消息"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Claude-style Floating Composer (Unified Upload + Drag-and-Drop + Ctrl+V Paste) */}
          <form
            className={`chat-composer ${isDragOverComposer ? 'drag-over' : ''}`}
            onSubmit={handleSubmitInput}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOverComposer(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                setIsDragOverComposer(false);
              }
            }}
            onDrop={handleComposerDrop}
          >
            {isDragOverComposer && (
              <div className="composer-drop-overlay" aria-hidden="true">
                <Paperclip size={18} />
                <span>松开即可上传图片、视频或规则文档</span>
              </div>
            )}

            {pendingAttachments.length > 0 && (
              <div className="msg-attachments">
                {pendingAttachments.map((att) => (
                  <div key={att.id} className="attachment-chip">
                    {att.type === 'image' && att.url ? (
                      <img
                        src={att.url}
                        alt={att.name}
                        className="attachment-chip-thumb"
                      />
                    ) : att.type === 'image' ? (
                      <ImageIcon size={13} style={{ color: 'var(--accent)' }} />
                    ) : att.type === 'video' ? (
                      <Video size={13} style={{ color: 'var(--accent)' }} />
                    ) : (
                      <FileText size={13} style={{ color: 'var(--ink-secondary)' }} />
                    )}
                    <span>{att.name}</span>
                    <span className="attachment-chip-meta">
                      {att.type === 'image'
                        ? '图片'
                        : att.type === 'video'
                          ? '视频'
                          : '文件'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAttachments((prev) => prev.filter((x) => x.id !== att.id))
                      }
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--ink-muted)',
                        padding: '0 2px',
                        fontSize: 12,
                      }}
                      aria-label={`移除附件 ${att.name}`}
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}

            <textarea
              ref={inputRef}
              className="chat-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              onPaste={handleComposerPaste}
              placeholder={
                isGenerating
                  ? 'Agent 正在回答中… 可继续输入并回车「加入排队」，或点击右侧「停止」中断回答'
                  : '继续和 Agent 讨论规则细节，支持拖拽或 Ctrl+V 粘贴图片、视频与文档...'
              }
            />

            <div className="chat-composer-bar">
              <div className="composer-tools">
                <input
                  ref={unifiedFileRef}
                  type="file"
                  accept="image/*,video/*,.md,.txt,.pdf,.doc,.docx,.json,.yaml,.yml,.csv"
                  multiple
                  hidden
                  onChange={(e) => {
                    if (e.target.files?.length) attachFilesSmart(e.target.files);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="tool-chip-btn unified-upload-btn"
                  onClick={() => {
                    setUploadModalMode('chat');
                    setUploadModalOpen(true);
                  }}
                  title="选择本地文件或平台历史文件"
                >
                  <Paperclip size={14} />
                  <span>上传文件</span>
                </button>
                <span className="composer-shortcut-hint">
                  支持拖拽文件或 <kbd>Ctrl+V</kbd> 粘贴
                </span>
              </div>

              <div className="composer-send-controls">
                {isGenerating ? (
                  <>
                    <button
                      type="button"
                      className="stop-gen-btn"
                      onClick={onStopGeneration}
                      title="中断当前 Agent 回答 (Esc)"
                    >
                      <Square size={11} fill="currentColor" />
                      <span>中断回答</span>
                    </button>

                    <button
                      type="submit"
                      className="queue-send-btn"
                      disabled={!input.trim() && pendingAttachments.length === 0}
                      title="加入排队，待当前回答完成后自动发送"
                    >
                      <CornerDownLeft size={13} />
                      <span>排队发送</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="submit"
                    className="send-circle-btn"
                    disabled={!input.trim() && pendingAttachments.length === 0}
                    aria-label="发送消息"
                    title="发送消息 (Enter)"
                  >
                    <Send size={15} />
                  </button>
                )}
              </div>
            </div>
          </form>
        </div>
      </div>
      )}

      {/* Unified Platform Two-Layer Upload Modal */}
      <UnifiedUploadModal
        open={uploadModalOpen}
        title={uploadModalMode === 'trial_video' ? '上传试跑视频' : '上传文件'}
        subtitle={
          uploadModalMode === 'trial_video'
            ? '支持从本地上传或从平台历史视频中选取，选择后将立即执行试跑'
            : '请选择文件来源通道，支持图片、视频与规范/真值文档'
        }
        multiple={uploadModalMode !== 'trial_video'}
        defaultCategory={uploadModalMode === 'trial_video' ? 'video' : 'image'}
        allowedCategories={
          uploadModalMode === 'trial_video' ? ['video'] : ['image', 'video', 'file']
        }
        onSelectLocalFiles={(files) => {
          if (uploadModalMode === 'trial_video') {
            const first = files[0];
            if (first && onTriggerTrialVideo) {
              const url = URL.createObjectURL(first);
              onTriggerTrialVideo({ name: first.name, url, durationSec: 80 });
            }
            setUploadModalOpen(false);
            return;
          }
          attachFilesSmart(files);
        }}
        onSelectHistoryItems={(items) => {
          if (uploadModalMode === 'trial_video') {
            const first = items[0];
            if (first && onTriggerTrialVideo) {
              onTriggerTrialVideo({
                name: first.name,
                durationSec: first.durationSec ?? 80,
              });
            }
            setUploadModalOpen(false);
            return;
          }
          handleSelectHistoryFromModal(items);
        }}
        onClose={() => setUploadModalOpen(false)}
      />

      {/* High-Resolution Image Lightbox Preview */}
      {lightboxState && lightboxState.items[lightboxState.index] && (
        <div
          className="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="对话图片大图预览"
          onClick={() => setLightboxState(null)}
        >
          <div className="lightbox-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                {lightboxState.items[lightboxState.index].timeLabel && (
                  <span className="media-time-badge" style={{ position: 'static' }}>
                    {lightboxState.items[lightboxState.index].timeLabel}
                  </span>
                )}
                <strong
                  style={{
                    fontSize: 14,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {lightboxState.items[lightboxState.index].title}
                </strong>
                {lightboxState.items.length > 1 && (
                  <span className="coord-mono">
                    {lightboxState.index + 1} / {lightboxState.items.length}
                  </span>
                )}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {lightboxState.items[lightboxState.index].bbox && (
                  <button
                    type="button"
                    className="secondary-btn"
                    style={{ height: 28, fontSize: 12 }}
                    onClick={() =>
                      setLightboxState((prev) =>
                        prev ? { ...prev, showBbox: !prev.showBbox } : null
                      )
                    }
                  >
                    {lightboxState.showBbox ? '隐藏检测框' : '显示检测框'}
                  </button>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => setLightboxState(null)}
                  aria-label="关闭大图预览"
                >
                  <X size={16} />
                </button>
              </div>
            </div>

            <div className="lightbox-media-stage">
              <img
                src={lightboxState.items[lightboxState.index].src}
                alt={lightboxState.items[lightboxState.index].title}
              />
              {lightboxState.showBbox && lightboxState.items[lightboxState.index].bbox && (
                <div
                  className={`bbox-item ${
                    lightboxState.items[lightboxState.index].bbox?.kind ?? 'roi'
                  }`}
                  style={{
                    left: `${lightboxState.items[lightboxState.index].bbox!.x}%`,
                    top: `${lightboxState.items[lightboxState.index].bbox!.y}%`,
                    width: `${lightboxState.items[lightboxState.index].bbox!.w}%`,
                    height: `${lightboxState.items[lightboxState.index].bbox!.h}%`,
                  }}
                >
                  <span className="bbox-tag">
                    {lightboxState.items[lightboxState.index].bbox!.label}
                  </span>
                </div>
              )}

              {lightboxState.items.length > 1 && (
                <>
                  <button
                    type="button"
                    className="lightbox-nav-btn prev"
                    onClick={() =>
                      setLightboxState((prev) =>
                        prev
                          ? {
                              ...prev,
                              index: (prev.index - 1 + prev.items.length) % prev.items.length,
                            }
                          : null
                      )
                    }
                    aria-label="上一张图片"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    type="button"
                    className="lightbox-nav-btn next"
                    onClick={() =>
                      setLightboxState((prev) =>
                        prev
                          ? { ...prev, index: (prev.index + 1) % prev.items.length }
                          : null
                      )
                    }
                    aria-label="下一张图片"
                  >
                    <ChevronRight size={18} />
                  </button>
                </>
              )}
            </div>

            {lightboxState.items[lightboxState.index].caption && (
              <div className="lightbox-caption">
                {lightboxState.items[lightboxState.index].caption}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
