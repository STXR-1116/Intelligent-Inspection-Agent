import React, { useEffect, useRef, useState } from 'react';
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
  Upload,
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
  Pencil,
  Zap,
  HelpCircle,
  RotateCcw,
} from 'lucide-react';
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
  streamingReply: StreamingReplyState | null;
  queuedMessages: QueuedMessage[];
  onToggleWorkspace: () => void;
  onOpenWorkspaceTab: (tab: WorkspaceTab) => void;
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
  onQuickUploadTestVideo: (file: File) => void;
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

/* ---------- Hoverable Compact Task Progress Pill ---------- */
const TaskProgressHoverPill: React.FC<{
  steps: PlanStep[];
  queueAheadCount?: number;
  stage: TaskItem['stage'];
}> = ({ steps, queueAheadCount, stage }) => {
  const [open, setOpen] = useState(false);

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

  return (
    <div
      className="progress-hover-wrap"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className={`progress-compact-pill ${stage === 'error' ? 'has-error' : ''}`}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`当前任务进度：步骤 ${currentNum}/${total} ${currentStep?.title ?? ''}`}
      >
        <span className="progress-step-ratio">
          {currentNum}/{total}
        </span>
        <span className="progress-current-name">{currentStep?.title ?? '准备中'}</span>
        <span className="progress-mini-bar" aria-hidden="true">
          <span
            className={`progress-mini-fill ${stage === 'error' ? 'error' : ''}`}
            style={{ width: `${pct}%` }}
          />
        </span>
      </button>

      {open && (
        <div className="task-plan-popover" role="tooltip">
          <div className="task-plan-popover-head">
            <span style={{ fontWeight: 600, fontSize: 12.5 }}>Agent 任务执行计划</span>
            <span className="coord-mono">
              已完成 {doneCount} / {total} 步
            </span>
          </div>

          {stage === 'queued' && typeof queueAheadCount === 'number' && queueAheadCount > 0 && (
            <div className="plan-queue-notice">
              当前处于视觉算力队列：<strong>排队中（前面 {queueAheadCount} 个）</strong>
            </div>
          )}

          <ol className="plan-step-list">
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
                    <span className={`plan-step-tag ${st.status}`}>
                      {st.status === 'done'
                        ? '已完成'
                        : st.status === 'active'
                          ? '当前步骤'
                          : st.status === 'error'
                            ? '异常'
                            : '待执行'}
                    </span>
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

/* ---------- Main Redesigned ChatPane ---------- */
export const ChatPane: React.FC<ChatPaneProps> = ({
  task,
  userRole,
  workspaceOpen,
  streamingReply,
  queuedMessages,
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
  onQuickUploadTestVideo,
}) => {
  const [input, setInput] = useState('');
  const [pendingAttachment, setPendingAttachment] = useState<{
    name: string;
    type: 'video' | 'rule' | 'image';
    url?: string;
  } | null>(null);

  // Lightbox state (supports single image or gallery with prev/next)
  const [lightboxState, setLightboxState] = useState<{
    items: ChatImageItem[];
    index: number;
    showBbox: boolean;
  } | null>(null);

  const bottomRef = useRef<HTMLDivElement>(null);
  const attachVideoRef = useRef<HTMLInputElement>(null);
  const attachImageRef = useRef<HTMLInputElement>(null);
  const attachTestVideoRef = useRef<HTMLInputElement>(null);

  const isGenerating = Boolean(streamingReply && streamingReply.taskId === task.id);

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
    if (!trimmed && !pendingAttachment) return;

    const finalText =
      trimmed ||
      (pendingAttachment?.type === 'image'
        ? `我上传了一张现场截图（${pendingAttachment.name}），请结合该画面细化报警规则。`
        : `已上传附件 ${pendingAttachment?.name}，请结合当前规则继续分析。`);

    if (isGenerating) {
      onQueueMessage(finalText, pendingAttachment ?? undefined);
    } else {
      onSendMessage(finalText, pendingAttachment ?? undefined);
    }

    setInput('');
    setPendingAttachment(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmitInput();
    }
  };

  const handleEditQueued = (q: QueuedMessage) => {
    setInput(q.text);
    if (q.attachment) setPendingAttachment(q.attachment);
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
            <span
              className={`task-status-pill ${task.stage}`}
              title={TASK_STATUS_META[task.stage].shortHint}
            >
              <span className={`status-indicator ${task.stage}`} />
              <span>{statusLabel}</span>
            </span>
          </div>

          <div className="chat-topbar-actions">
            {task.planSteps.length > 0 && (
              <TaskProgressHoverPill
                key={task.id}
                steps={task.planSteps}
                queueAheadCount={task.queueAheadCount}
                stage={task.stage}
              />
            )}

            <button
              type="button"
              className="icon-btn"
              onClick={onToggleWorkspace}
              title={workspaceOpen ? '收起右侧工作台' : '展开右侧工作台'}
              aria-label={workspaceOpen ? '收起右侧工作台' : '展开右侧工作台'}
              style={{
                borderColor: 'var(--border-hairline)',
                background: 'var(--bg-surface)',
              }}
            >
              {workspaceOpen ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
            </button>
          </div>
        </div>

        {/* Task Summary Strip: 1. 巡检目标  2. 业务类别  3. 创建者（仅管理员可见） */}
        <div className="task-summary-strip" aria-label="任务摘要">
          <div className="summary-goal" title={task.inspectionGoal}>
            <Target size={13} className="summary-icon" />
            <span className="summary-goal-text">
              <span className="summary-label">巡检目标：</span>
              {task.inspectionGoal}
            </span>
          </div>

          <div className="summary-meta-right">
            <span className="summary-chip" title="业务类别">
              <Tag size={11} />
              <span>{task.sceneTag}</span>
            </span>

            {userRole === 'admin' && (
              <span className="summary-chip creator-chip" title="任务创建者（仅管理员可见）">
                <User size={11} />
                <span>创建者：{task.creatorName}</span>
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Conversation Stream */}
      <div className="chat-scroll">
        <div className="chat-stream">
          {task.messages.map((msg) => {
            if (msg.role === 'user') {
              return (
                <div key={msg.id} className="msg-user-wrap">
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

                  {/* Workflow Ready Artifact Callout */}
                  {msg.workflowCard && (
                    <div className="artifact-callout">
                      <div className="artifact-callout-top">
                        <div>
                          <div className="artifact-callout-title">
                            <GitBranch size={15} style={{ color: 'var(--accent)' }} />
                            <span>
                              报警规则 Workflow ({msg.workflowCard.version}) ·{' '}
                              {msg.workflowCard.nodeCount} 节点
                            </span>
                          </div>
                          <div className="artifact-callout-sub">{msg.workflowCard.summary}</div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            className="secondary-btn"
                            onClick={() => onOpenWorkspaceTab('workflow')}
                          >
                            查看编排图
                          </button>
                          <button
                            type="button"
                            className="primary-btn"
                            style={{ height: 34, fontSize: 12.5 }}
                            onClick={() => onOpenWorkspaceTab('test')}
                          >
                            测试视频效果
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Test Verification Summary Card */}
                  {msg.testSummaryCard && (
                    <div className="artifact-callout">
                      <div className="artifact-callout-top">
                        <div>
                          <div className="artifact-callout-title">
                            <PlayCircle size={15} style={{ color: 'var(--success)' }} />
                            <span>
                              测试结果：{msg.testSummaryCard.videoName}（命中{' '}
                              {msg.testSummaryCard.alertCount} 段告警）
                            </span>
                          </div>
                          <div className="artifact-callout-sub">
                            点击下方时间区间，在右侧定位视频片段与抓拍证据图
                          </div>
                        </div>
                        <button
                          type="button"
                          className="secondary-btn"
                          onClick={() => onOpenWorkspaceTab('test')}
                        >
                          查看全部结果
                        </button>
                      </div>

                      <div className="interval-pills">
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
                    </div>
                  )}

                  {/* Interactive Follow-Up Question Card */}
                  {msg.quickQuestion && (
                    <QuickQuestionCard
                      question={msg.quickQuestion}
                      onAnswer={(optId, text) => onAnswerQuickQuestion(msg.id, optId, text)}
                    />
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

      {/* Composer Wrap + Docked Message Queue Tray + Interrupt / Queue Controls */}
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

          {/* Claude-style Floating Composer */}
          <form className="chat-composer" onSubmit={handleSubmitInput}>
            {pendingAttachment && (
              <div className="msg-attachments">
                <div className="attachment-chip">
                  {pendingAttachment.type === 'image' ? (
                    <ImageIcon size={13} style={{ color: 'var(--accent)' }} />
                  ) : (
                    <Video size={13} style={{ color: 'var(--accent)' }} />
                  )}
                  <span>{pendingAttachment.name}</span>
                  <button
                    type="button"
                    onClick={() => setPendingAttachment(null)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--ink-muted)',
                      padding: '0 2px',
                      fontSize: 12,
                    }}
                    aria-label="移除附件"
                  >
                    ×
                  </button>
                </div>
              </div>
            )}

            <textarea
              className="chat-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={
                isGenerating
                  ? 'Agent 正在回答中… 可继续输入并回车「加入排队」，或点击右侧「停止」中断回答'
                  : '继续和 Agent 讨论报警规则细节，例如“把停留阈值改成 8 秒”或“排除右侧临时周转区”...'
              }
            />

            <div className="chat-composer-bar">
              <div className="composer-tools">
                <input
                  ref={attachImageRef}
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setPendingAttachment({
                      name: file.name,
                      type: 'image',
                      url: URL.createObjectURL(file),
                    });
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="tool-chip-btn"
                  onClick={() => attachImageRef.current?.click()}
                >
                  <ImageIcon size={14} />
                  <span>发截图</span>
                </button>

                <input
                  ref={attachVideoRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setPendingAttachment({
                      name: file.name,
                      type: 'video',
                      url: URL.createObjectURL(file),
                    });
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="tool-chip-btn"
                  onClick={() => attachVideoRef.current?.click()}
                >
                  <Video size={14} />
                  <span>补视频</span>
                </button>

                <input
                  ref={attachTestVideoRef}
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    onQuickUploadTestVideo(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="tool-chip-btn"
                  onClick={() => attachTestVideoRef.current?.click()}
                >
                  <Upload size={14} />
                  <span>测视频</span>
                </button>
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
                      disabled={!input.trim() && !pendingAttachment}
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
                    disabled={!input.trim() && !pendingAttachment}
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
