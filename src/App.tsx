import React, { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  GitBranch,
  PlayCircle,
  ClipboardCheck,
  PackageCheck,
  FileClock,
  CheckCircle2,
  X,
} from 'lucide-react';
import type {
  AnnotationBox,
  ChatImageItem,
  ChatMessage,
  EvalVideoEntry,
  GroundTruthSegment,
  MediaAssetItem,
  MediaSourceMode,
  NewTaskDraftPayload,
  QueuedMessage,
  RuleDetailState,
  TaskItem,
  TaskStage,
  TaskVersion,
  ThinkingStep,
  UserRole,
  WorkspaceTab,
} from './types';
import {
  DEMO_FRAMES,
  INITIAL_TASKS,
  WELCOME_SHOWCASE_TASKS,
  buildBaselineVersion,
  buildDemoAlerts,
} from './data/mockTasks';
import { exportWorkflowZip, formatSec } from './utils/zipExport';
import { DEMO_USERS, TASK_STATUS_META } from './utils/taskStatus';
import { Sidebar } from './components/Sidebar';
import { WelcomeHome } from './components/WelcomeHome';
import { NewTaskEmptyState } from './components/NewTaskEmptyState';
import { ChatPane, type StreamingReplyState } from './components/ChatPane';
import { AnnotationWorkspace } from './components/AnnotationWorkspace';
import { EvaluationReviewWorkspace } from './components/EvaluationReviewWorkspace';
import { DeployWorkspace } from './components/DeployWorkspace';
import { AgentLogsWorkspace } from './components/AgentLogsWorkspace';
import { WorkflowCanvas } from './components/WorkflowCanvas';
import { TestResultsWorkspace } from './components/TestResultsWorkspace';

function nowTimeLabel(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const DEFAULT_BUILT_IN_CATEGORIES = [
  '仓库装卸区安全',
  '消防与通道合规',
  '人车防碰撞预警',
  '明火与烟雾监测',
  '产线劳保规范穿戴',
  '周界越界入侵',
  '其他',
];

function bumpVersionTag(versionStr: string): string {
  const m = versionStr.match(/^v(\d+)/i);
  if (!m) return 'v2';
  return `v${Number(m[1]) + 1}`;
}

export const App: React.FC = () => {
  const [tasks, setTasks] = useState<TaskItem[]>(() =>
    INITIAL_TASKS.map((t) =>
      t.versions && t.versions.length > 0
        ? t
        : {
            ...t,
            versions: [
              buildBaselineVersion({
                version: t.workflowVersion || 'v1',
                videoName: t.sampleVideoName,
                videoUrl: t.sampleVideoUrl,
                posterSrc: t.frames[0]?.src ?? '/frames/alert-intrusion-1.jpg',
                durationSec: t.sampleDurationSec,
                dwellSeconds: t.ruleDetails.dwellSeconds,
              }),
            ],
          }
    )
  );
  const [userRole, setUserRole] = useState<UserRole>('admin');
  const [builtInCategories, setBuiltInCategories] = useState<string[]>(
    DEFAULT_BUILT_IN_CATEGORIES
  );
  const [mainView, setMainView] = useState<'welcome' | 'new_task' | 'task'>('welcome');
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [activeShowcaseCaseId, setActiveShowcaseCaseId] = useState<string | null>(null);
  const [newTaskPresetId, setNewTaskPresetId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return window.localStorage.getItem('inspect-agent-theme') === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [openTabsByTask, setOpenTabsByTask] = useState<Record<string, WorkspaceTab[]>>({});

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('inspect-agent-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('workflow');
  const [annotateMode, setAnnotateMode] = useState<'image' | 'video'>('image');
  const [annotateModeNonce, setAnnotateModeNonce] = useState(0);
  const [focusedAlertId, setFocusedAlertId] = useState<string | null>('alert-01');

  // Streaming & Interrupt / Message Queue state
  const [streamingReply, setStreamingReply] = useState<StreamingReplyState | null>(null);
  const [queuedByTask, setQueuedByTask] = useState<Record<string, QueuedMessage[]>>({});

  const streamTimerRef = useRef<number | null>(null);
  const streamMetaRef = useRef<{
    taskId: string;
    fullText: string;
    visibleText: string;
    thinkingSteps: ThinkingStep[];
    patchDetails: Partial<RuleDetailState>;
    extraImages?: ChatImageItem[];
    extraAnnotationPrompt?: ChatMessage['annotationPrompt'];
    extraToolCallout?: ChatMessage['toolCallout'];
  } | null>(null);
  const interruptedRemainderRef = useRef<Record<string, string>>({});
  const queuedByTaskRef = useRef<Record<string, QueuedMessage[]>>({});
  const tasksRef = useRef<TaskItem[]>(tasks);

  useEffect(() => {
    queuedByTaskRef.current = queuedByTask;
  }, [queuedByTask]);

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  useEffect(() => {
    return () => {
      if (streamTimerRef.current !== null) {
        window.clearInterval(streamTimerRef.current);
      }
    };
  }, []);

  // Test run progress animation state
  const [isTesting, setIsTesting] = useState(false);
  const [testProgress, setTestProgress] = useState(0);
  const [testStageText, setTestStageText] = useState('');

  // Version Audit Re-analysis progress state
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [reanalyzeProgress, setReanalyzeProgress] = useState(0);
  const [reanalyzeStageText, setReanalyzeStageText] = useState('');

  // Export toast state
  const [toast, setToast] = useState<{ title: string; detail: string } | null>(null);

  const currentUser = DEMO_USERS[userRole];
  const visibleTasks =
    userRole === 'admin'
      ? tasks
      : tasks.filter((t) => t.creatorId === currentUser.id);
  const activeTask =
    mainView === 'task'
      ? activeShowcaseCaseId
        ? WELCOME_SHOWCASE_TASKS[activeShowcaseCaseId] ?? null
        : tasks.find((t) => t.id === activeTaskId) ?? null
      : null;

  const showToast = (title: string, detail: string) => {
    setToast({ title, detail });
    window.setTimeout(() => {
      setToast((prev) => (prev?.title === title ? null : prev));
    }, 4800);
  };

  const handleSwitchRole = (nextRole: UserRole) => {
    if (nextRole === userRole) return;
    setUserRole(nextRole);
    const nextUser = DEMO_USERS[nextRole];

    if (nextRole === 'member') {
      setOpenTabsByTask((prev) => {
        const nextMap: Record<string, WorkspaceTab[]> = {};
        Object.entries(prev).forEach(([tid, tabs]) => {
          nextMap[tid] = tabs.filter((t) => t !== 'docs');
        });
        return nextMap;
      });
      if (activeTab === 'docs') {
        const remaining = (activeTaskId ? openTabsByTask[activeTaskId] ?? [] : []).filter(
          (t) => t !== 'docs'
        );
        if (remaining.length > 0) {
          setActiveTab(remaining[remaining.length - 1]);
        } else {
          setWorkspaceOpen(false);
        }
      }
    }

    if (nextRole === 'member' && activeTaskId) {
      const current = tasks.find((t) => t.id === activeTaskId);
      if (current && current.creatorId !== nextUser.id) {
        const ownFirst = tasks.find((t) => t.creatorId === nextUser.id);
        setActiveTaskId(ownFirst?.id ?? null);
        if (!ownFirst) setMainView('welcome');
      }
    }

    showToast(
      `已切换至${nextUser.title}视角（${nextUser.name}）`,
      nextRole === 'admin'
        ? `可查看全部 ${tasks.length} 个任务，并拥有新建业务类别权限`
        : `仅显示「${nextUser.name}」本人创建的任务`
    );
  };

  const handleRenameTask = (taskId: string, nextTitle: string) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, title: nextTitle, updatedAt: '刚刚' } : t))
    );
    showToast('已更新任务名称', `任务已重命名为「${nextTitle}」`);
  };

  const handleDeleteTask = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    const remaining = tasks.filter((t) => t.id !== taskId);
    setTasks(remaining);
    if (activeTaskId === taskId) {
      const visibleNext =
        userRole === 'admin'
          ? remaining[0]
          : remaining.find((t) => t.creatorId === currentUser.id);
      setActiveTaskId(visibleNext?.id ?? null);
      if (!visibleNext) setMainView('welcome');
    }
    if (target) {
      showToast('已删除任务', `「${target.title}」已从任务列表中移除`);
    }
  };

  const handleTogglePinTask = (taskId: string) => {
    const target = tasks.find((t) => t.id === taskId);
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, pinned: !t.pinned } : t))
    );
    if (target) {
      showToast(
        target.pinned ? '已取消置顶' : '已置顶任务',
        `「${target.title}」${target.pinned ? '已恢复默认排序' : '将固定在分组顶部'}`
      );
    }
  };

  const handleDuplicateTask = (taskId: string) => {
    const src = tasks.find((t) => t.id === taskId);
    if (!src) return;
    const copyId = `task-copy-${Date.now()}`;
    const copy: TaskItem = {
      ...src,
      id: copyId,
      title: `${src.title}（副本）`,
      stage: 'not_started',
      pinned: false,
      creatorId: currentUser.id,
      creatorName: currentUser.name,
      createdAtIso: new Date().toISOString(),
      createdBucket: 'today',
      updatedAt: '刚刚',
      testRun: null,
      annotations: src.annotations.map((a) => ({ ...a, id: `${a.id}-copy` })),
      messages: [
        {
          id: `${copyId}-m1`,
          role: 'agent',
          timestamp: nowTimeLabel(),
          text: `已基于「${src.title}」创建副本任务，当前状态为 **未开始**。你可以直接发送新指令或在右侧「效果测试」上传测试视频以启动执行。`,
        },
      ],
    };
    setTasks((prev) => [copy, ...prev]);
    setActiveTaskId(copyId);
    setMainView('task');
    showToast('已创建任务副本', `「${copy.title}」已加入列表（未开始）`);
  };

  const handleChangeTaskStatus = (taskId: string, nextStage: TaskStage) => {
    const target = tasks.find((t) => t.id === taskId);
    setTasks((prev) =>
      prev.map((t) => (t.id === taskId ? { ...t, stage: nextStage, updatedAt: '刚刚' } : t))
    );
    if (target) {
      showToast(
        `任务状态已更新为「${TASK_STATUS_META[nextStage].label}」`,
        `「${target.title}」`
      );
    }
  };

  const updateActiveTask = (updater: (task: TaskItem) => TaskItem) => {
    if (!activeTaskId) return;
    setTasks((prev) => prev.map((t) => (t.id === activeTaskId ? updater(t) : t)));
  };

  const openWorkspaceTab = (tab: WorkspaceTab, taskIdOverride?: string) => {
    if (tab === 'docs' && userRole !== 'admin') return;
    const tid = taskIdOverride ?? activeTaskId;
    if (!tid) return;
    setOpenTabsByTask((prev) => {
      const existing = prev[tid] ?? [];
      if (existing.includes(tab)) return prev;
      return { ...prev, [tid]: [...existing, tab] };
    });
    setActiveTab(tab);
    setWorkspaceOpen(true);
  };

  const closeWorkspaceTab = (tab: WorkspaceTab) => {
    if (!activeTaskId) return;
    const current = (openTabsByTask[activeTaskId] ?? []).filter(
      (t) => !(userRole !== 'admin' && t === 'docs')
    );
    const idx = current.indexOf(tab);
    const remaining = current.filter((t) => t !== tab);
    setOpenTabsByTask((prev) => ({ ...prev, [activeTaskId]: remaining }));

    if (remaining.length === 0) {
      setWorkspaceOpen(false);
    } else if (activeTab === tab) {
      const nextTab = remaining[Math.max(0, Math.min(idx, remaining.length - 1))];
      setActiveTab(nextTab);
    }
  };

  const inferMentionedTabs = (task: TaskItem, role: UserRole): WorkspaceTab[] => {
    const found: WorkspaceTab[] = [];
    const push = (t: WorkspaceTab) => {
      if (t === 'docs' && role !== 'admin') return;
      if (!found.includes(t)) found.push(t);
    };
    task.messages.forEach((m) => {
      if (m.annotationPrompt || m.annotationSummary) push('annotate');
      if (m.workflowCard) push('workflow');
      if (m.testSummaryCard) push('test');
      if (m.toolCallout && m.toolCallout.action !== 'upload_trial_video') push(m.toolCallout.tab);
    });
    return found;
  };

  const handleSelectTask = (taskId: string) => {
    setActiveShowcaseCaseId(null);
    setActiveTaskId(taskId);
    setMainView('task');
    const target = tasks.find((t) => t.id === taskId);
    if (!target) return;

    const hasSavedTabs = Object.prototype.hasOwnProperty.call(openTabsByTask, taskId);
    const tabsToUse = hasSavedTabs
      ? (openTabsByTask[taskId] ?? []).filter((t) => !(userRole !== 'admin' && t === 'docs'))
      : inferMentionedTabs(target, userRole);

    if (!hasSavedTabs && tabsToUse.length > 0) {
      setOpenTabsByTask((prev) => ({ ...prev, [taskId]: tabsToUse }));
    }

    if (tabsToUse.length > 0) {
      setWorkspaceOpen(true);
      setActiveTab(tabsToUse[tabsToUse.length - 1]);
    } else {
      setWorkspaceOpen(false);
    }
    if (target.testRun?.alerts[0]) {
      setFocusedAlertId(target.testRun.alerts[0].id);
    }
  };

  const handleOpenShowcaseCase = (caseId: string) => {
    const sc = WELCOME_SHOWCASE_TASKS[caseId];
    if (!sc) return;
    setActiveShowcaseCaseId(caseId);
    setActiveTaskId(sc.id);
    setMainView('task');
    const autoTabs = inferMentionedTabs(sc, userRole);
    setOpenTabsByTask((prev) => ({ ...prev, [sc.id]: autoTabs }));
    if (autoTabs.length > 0) {
      setWorkspaceOpen(true);
      setActiveTab(autoTabs[0]);
    } else {
      setWorkspaceOpen(false);
    }
    if (sc.testRun?.alerts[0]) {
      setFocusedAlertId(sc.testRun.alerts[0].id);
    }
  };

  const handleAddBuiltInCategory = (name: string) => {
    setBuiltInCategories((prev) => {
      if (prev.includes(name)) return prev;
      const withoutOther = prev.filter((c) => c !== '其他');
      return [...withoutOther, name, '其他'];
    });
  };

  const handleCreateTask = (payload: NewTaskDraftPayload) => {
    const mediaCount = payload.mediaAssets.length;
    const primaryAsset = payload.mediaAssets[0];

    const frameList =
      mediaCount > 0
        ? payload.mediaAssets.map((asset, idx) => ({
            id: `frame-${asset.id}`,
            timeSec: asset.segments[0]?.startSec ?? (idx + 1) * 8,
            timeLabel: formatSec(asset.segments[0]?.startSec ?? (idx + 1) * 8),
            title: asset.name,
            src: asset.previewPoster,
            cameraLabel:
              asset.sourceType === 'url' ? 'URL STREAM · 1080P' : `LOCAL #${idx + 1} · 1080P`,
          }))
        : [DEMO_FRAMES.intrusion, DEMO_FRAMES.baseDock, DEMO_FRAMES.forklift];

    const leadFrame = frameList[0];
    const newId = `task-${Date.now()}`;
    const time = nowTimeLabel();

    // Convert any spatial bounding boxes drawn in the New Task Ground Truth studio into Task annotations
    const initialAnnotations: AnnotationBox[] = [];
    payload.mediaAssets.forEach((asset) => {
      const fId = `frame-${asset.id}`;
      asset.segments.forEach((seg) => {
        if (seg.bbox) {
          initialAnnotations.push({
            id: `ann-${seg.id}`,
            frameId: fId,
            label: seg.label,
            kind: seg.polarity === 'negative' ? 'ignore' : 'roi',
            x: seg.bbox.x,
            y: seg.bbox.y,
            w: seg.bbox.w,
            h: seg.bbox.h,
          });
        }
      });
    });

    const totalGt = payload.mediaAssets.reduce((sum, a) => sum + a.segments.length, 0);

    const userAttachments: NonNullable<ChatMessage['attachments']> = [];
    if (payload.requirementFile) {
      userAttachments.push({
        name: payload.requirementFile.name,
        type: 'rule',
        meta: `需求文件 · ${payload.requirementFile.sizeLabel}`,
      });
    }
    if (payload.groundTruthFileName) {
      userAttachments.push({
        name: payload.groundTruthFileName,
        type: 'rule',
        meta: `导入真值文件 · ${totalGt} 条真值`,
      });
    }
    payload.mediaAssets.forEach((asset) => {
      userAttachments.push({
        name: asset.name,
        type: 'video',
        meta: `${asset.sourceType === 'url' ? '视频 URL' : '本地视频'} · ${formatSec(asset.durationSec)} · ${asset.segments.length} 真值`,
      });
    });

    const composedUserText = [
      payload.requirementText || `已上传需求描述文档《${payload.requirementFile?.name ?? '业务规范'}》，请 Agent 自动读取解析。`,
      `系统自动归类：${payload.sceneTag}`,
    ]
      .filter(Boolean)
      .join('\n');

    const distilledGoal = (
      payload.requirementText ||
      payload.requirementFile?.extractedPreview ||
      `监测「${payload.title}」场景下的违规异常并输出可核验报警证据`
    )
      .replace(/\s+/g, ' ')
      .slice(0, 68);

    const newTask: TaskItem = {
      id: newId,
      title: payload.title,
      inspectionGoal: distilledGoal,
      sceneTag: payload.sceneTag,
      stage: 'pending_confirm',
      planSteps: [
        {
          id: `${newId}-s1`,
          title: '解析需求文档与示例素材',
          detail: `已载入 ${mediaCount || frameList.length} 段素材与 ${totalGt} 条真值`,
          status: 'done',
        },
        {
          id: `${newId}-s2`,
          title: '确认报警判定口径与细节',
          detail: '等待确认触发条件、停留阈值与冷却时间',
          status: 'active',
        },
        {
          id: `${newId}-s3`,
          title: '关键帧 ROI 空间标注',
          detail:
            initialAnnotations.length > 0
              ? `已同步 ${initialAnnotations.length} 处标注，可继续微调`
              : '在监控画面中框选目标并打标签',
          status: 'pending',
        },
        {
          id: `${newId}-s4`,
          title: '编排可执行 Workflow',
          detail: '生成多节点检测、过滤与 VLM 复核图',
          status: 'pending',
        },
        {
          id: `${newId}-s5`,
          title: '测试验证并导出部署包',
          detail: '上传测试视频复核命中区间并导出 ZIP',
          status: 'pending',
        },
      ],
      creatorId: currentUser.id,
      creatorName: currentUser.name,
      createdAtIso: new Date().toISOString(),
      createdBucket: 'today',
      updatedAt: '刚刚',
      sampleVideoName: primaryAsset?.name ?? 'sample_footage.mp4',
      sampleVideoUrl: primaryAsset?.sourceType === 'local' ? primaryAsset.url : undefined,
      sampleDurationSec: primaryAsset?.durationSec ?? 80,
      ruleDocumentText:
        payload.requirementText || payload.requirementFile?.extractedPreview || payload.title,
      frames: frameList,
      activeFrameId: leadFrame.id,
      annotations: initialAnnotations,
      ruleDetails: {
        dwellSeconds: 5,
        triggerMode: `${payload.sceneTag} · 违规目标越线触发`,
        confidenceThreshold: 0.75,
        cooldownSeconds: 60,
        requireVlmVerify: true,
        alertChannels: ['企微告警群', 'Webhook 回调'],
      },
      workflowVersion: 'v1',
      workflowReady: false,
      testMediaSourceMode: payload.mediaSourceMode,
      testMediaAssets: payload.mediaAssets,
      testGroundTruthFileName: payload.groundTruthFileName,
      testRun: null,
      versions: [
        {
          ...buildBaselineVersion({
            version: 'v1',
            videoName: primaryAsset?.name ?? 'sample_footage.mp4',
            videoUrl: primaryAsset?.sourceType === 'local' ? primaryAsset.url : undefined,
            posterSrc: primaryAsset?.previewPoster ?? '/frames/alert-intrusion-1.jpg',
            durationSec: primaryAsset?.durationSec ?? 80,
            dwellSeconds: 5,
          }),
          videos:
            payload.mediaAssets.length > 0
              ? payload.mediaAssets.map((a, idx) => ({
                  id: `ev-init-${a.id}`,
                  name: a.name,
                  sourceStage: 'created' as const,
                  sourceNote: '创建任务上传',
                  videoUrl: a.sourceType === 'local' ? a.url : undefined,
                  posterSrc: a.previewPoster,
                  durationSec: a.durationSec || 80,
                  alerts: buildDemoAlerts(5).slice(0, idx === 0 ? 2 : 1),
                  groundTruths: a.segments.length > 0 ? a.segments : undefined,
                }))
              : buildBaselineVersion({
                  version: 'v1',
                  videoName: 'sample_footage.mp4',
                }).videos,
        },
      ],
      messages: [
        {
          id: `${newId}-m1`,
          role: 'user',
          timestamp: time,
          text: composedUserText,
          attachments: userAttachments.length > 0 ? userAttachments : undefined,
        },
        {
          id: `${newId}-m2`,
          role: 'agent',
          timestamp: time,
          thinkingSteps: [
            {
              title: payload.requirementFile
                ? `已读取需求文件《${payload.requirementFile.name}》与任务描述`
                : '已解析任务需求描述',
              detail: `系统已自动归类为「${payload.sceneTag}」。`,
              status: 'done',
            },
            {
              title: `载入 ${mediaCount || frameList.length} 路测试素材与 ${totalGt} 条真值标注`,
              detail:
                initialAnnotations.length > 0
                  ? `已将新建任务中标注的 ${initialAnnotations.length} 处空间区域写入规则上下文。`
                  : '已抽取示例关键帧，等待确认触发口径后编排工作流。',
              status: 'done',
            },
          ],
          text: `任务 **「${payload.title}」** 已创建并归入 **${payload.sceneTag}**。我已读取你的需求${
            payload.requirementFile ? `文档《${payload.requirementFile.name}》` : '说明'
          }${
            totalGt > 0 ? `以及 **${mediaCount} 段视频的 ${totalGt} 条真值标注**` : ''
          }。请先确认下方报警判定细节，确认后我将立即为你编排完整 Workflow：`,
          ruleControl: {
            controlId: `ctrl-${newId}`,
            submitted: false,
            groups: [
              {
                id: 'triggerMode',
                title: '核心触发条件',
                description: '确定触发告警所需满足的视觉组合条件',
                selectedId: `${payload.sceneTag} · 核心违规行为触发`,
                options: [
                  { id: `${payload.sceneTag} · 核心违规行为触发`, label: '区域 + 属性组合触发', hint: '推荐' },
                  { id: '任意异常目标进入警戒区即报', label: '任意目标越线即报' },
                  { id: '结合真值负样本严格过滤误报', label: '严格匹配正样本并排误' },
                ],
              },
              {
                id: 'dwellSeconds',
                title: '持续停留阈值',
                description: '过滤短暂经过画面边缘的瞬时目标',
                selectedId: '5',
                options: [
                  { id: '2', label: '2 秒' },
                  { id: '5', label: '5 秒', hint: '推荐' },
                  { id: '10', label: '10 秒' },
                ],
              },
              {
                id: 'confidenceThreshold',
                title: '复核与灵敏度策略',
                description: '决定是否启用多模态 VLM 降低误报',
                selectedId: '0.75',
                options: [
                  { id: '0.6', label: '高召回 (0.60)' },
                  { id: '0.75', label: '均衡 + VLM 复核 (0.75)', hint: '推荐' },
                  { id: '0.85', label: '严苛低误报 (0.85)' },
                ],
              },
              {
                id: 'cooldownSeconds',
                title: '告警冷却时间',
                description: '同一目标在该时间内不重复推送',
                selectedId: '60',
                options: [
                  { id: '30', label: '30 秒' },
                  { id: '60', label: '60 秒' },
                  { id: '300', label: '5 分钟' },
                ],
              },
            ],
          },
          images: [
            {
              id: `img-create-${newId}`,
              src: leadFrame.src,
              title: `示例视频关键帧 · ${leadFrame.timeLabel}`,
              timeLabel: leadFrame.timeLabel,
              caption:
                initialAnnotations.length > 0
                  ? `已同步 ${initialAnnotations.length} 处空间标注，点击可放大核对。`
                  : '示例视频关键帧预览，点击可放大查看现场画面。',
            },
          ],
          annotationPrompt: {
            title: '第一步：在「标注中心」标注目标框',
            summary: `已载入 ${mediaCount || frameList.length} 段示例视频，点击右侧「去标注」自动进入标注中心，为关键目标画框并打上标签。`,
            targetLabel: '视频标注 · 自动定位',
            mediaKind: 'video',
          },
          suggestedNextSteps: [
            {
              id: `sug-${newId}-1`,
              label: '前往「标注中心」标注目标框',
              targetTab: 'annotate',
            },
            {
              id: `sug-${newId}-2`,
              label: '先按推荐参数直接编排多节点工作流',
              prompt: '先按推荐的 5 秒停留与 60 秒冷却参数，直接为我编排多节点视觉巡检工作流。',
            },
            {
              id: `sug-${newId}-3`,
              label: '分析该场景常见的误报来源与排误策略',
              prompt: '请分析该巡检场景下常见的反光、遮挡或合规作业误报来源，并给出排误建议。',
            },
          ],
        },
      ],
    };

    setTasks((prev) => [newTask, ...prev]);
    setActiveShowcaseCaseId(null);
    setActiveTaskId(newId);
    setMainView('task');
    setNewTaskPresetId(null);
    setOpenTabsByTask((prev) => ({ ...prev, [newId]: [] }));
    setWorkspaceOpen(false);
    showToast('新任务创建成功', `已进入「${payload.title}」的 Agent 对话`);
  };

  const handleUpdateRuleOption = (messageId: string, groupId: string, optionId: string) => {
    updateActiveTask((task) => ({
      ...task,
      messages: task.messages.map((m) => {
        if (m.id !== messageId || !m.ruleControl) return m;
        return {
          ...m,
          ruleControl: {
            ...m.ruleControl,
            groups: m.ruleControl.groups.map((g) =>
              g.id === groupId ? { ...g, selectedId: optionId } : g
            ),
          },
        };
      }),
    }));
  };

  const handleUpdateRuleCustomAnswer = (messageId: string, text: string) => {
    updateActiveTask((task) => ({
      ...task,
      messages: task.messages.map((m) => {
        if (m.id !== messageId || !m.ruleControl) return m;
        return {
          ...m,
          ruleControl: {
            ...m.ruleControl,
            customAnswer: text,
          },
        };
      }),
    }));
  };

  const handleSubmitRuleControl = (messageId: string) => {
    if (!activeTask) return;
    const msg = activeTask.messages.find((m) => m.id === messageId);
    if (!msg?.ruleControl) return;

    const picked: Record<string, string> = {};
    msg.ruleControl.groups.forEach((g) => {
      picked[g.id] = g.selectedId;
    });

    const nextDetails: RuleDetailState = {
      ...activeTask.ruleDetails,
      triggerMode: picked.triggerMode ?? activeTask.ruleDetails.triggerMode,
      dwellSeconds: picked.dwellSeconds
        ? Number(picked.dwellSeconds)
        : activeTask.ruleDetails.dwellSeconds,
      confidenceThreshold: picked.confidenceThreshold
        ? Number(picked.confidenceThreshold)
        : activeTask.ruleDetails.confidenceThreshold,
      cooldownSeconds: picked.cooldownSeconds
        ? Number(picked.cooldownSeconds)
        : activeTask.ruleDetails.cooldownSeconds,
    };

    const nextVersion = activeTask.workflowReady
      ? bumpVersionTag(activeTask.workflowVersion)
      : 'v1';

    const agentReply: ChatMessage = {
      id: `m-${Date.now()}`,
      role: 'agent',
      timestamp: nowTimeLabel(),
      thinkingSteps: [
        {
          title: '锁定业务规则参数',
          detail: `触发条件：${nextDetails.triggerMode}；停留 ≥ ${nextDetails.dwellSeconds}s；置信度 ≥ ${nextDetails.confidenceThreshold}；冷却 ${nextDetails.cooldownSeconds}s。`,
          status: 'done',
        },
        {
          title: '编排多节点视觉巡检 Workflow',
          detail: `已结合规则参数与 ${activeTask.annotations.length} 处标注区域生成可执行编排图。`,
          status: 'done',
        },
      ],
      text: `已应用你确认的报警规则细节（停留 **≥ ${nextDetails.dwellSeconds}s**，冷却 **${nextDetails.cooldownSeconds}s**），并生成最新 **Workflow (${nextVersion})**。你可以点击下方「查看编排图」打开工作流，或点击「进入试跑」验证视频效果：`,
      workflowCard: {
        version: nextVersion,
        nodeCount: 6,
        summary: `${nextDetails.triggerMode} · 停留 ≥ ${nextDetails.dwellSeconds}s · 冷却 ${nextDetails.cooldownSeconds}s`,
      },
    };

    updateActiveTask((task) => ({
      ...task,
      ruleDetails: nextDetails,
      updatedAt: '刚刚',
      workflowReady: true,
      workflowVersion: nextVersion,
      stage: 'working',
      messages: [
        ...task.messages.map((m) =>
          m.id === messageId && m.ruleControl
            ? { ...m, ruleControl: { ...m.ruleControl, submitted: true } }
            : m
        ),
        agentReply,
      ],
    }));
  };

  const handleReopenRuleControl = (messageId: string) => {
    updateActiveTask((task) => ({
      ...task,
      messages: task.messages.map((m) =>
        m.id === messageId && m.ruleControl
          ? { ...m, ruleControl: { ...m.ruleControl, submitted: false } }
          : m
      ),
    }));
  };

  const handleConfirmAnnotations = () => {
    if (!activeTask || activeTask.annotations.length === 0) return;
    const activeFrame =
      activeTask.frames.find((f) => f.id === activeTask.activeFrameId) ?? activeTask.frames[0];
    const nextVersion = activeTask.workflowReady
      ? bumpVersionTag(activeTask.workflowVersion)
      : 'v1';
    const time = nowTimeLabel();

    const userMsg: ChatMessage = {
      id: `m-u-${Date.now()}`,
      role: 'user',
      timestamp: time,
      text: `我已在画面 ${activeFrame.timeLabel} 上完成了 ${activeTask.annotations.length} 处标注，请同步这些区域并输出最新的报警 Workflow。`,
      annotationSummary: {
        count: activeTask.annotations.length,
        labels: activeTask.annotations.map((a) => a.label),
        frameSrc: activeFrame.src,
      },
    };

    const agentMsg: ChatMessage = {
      id: `m-a-${Date.now() + 1}`,
      role: 'agent',
      timestamp: time,
      thinkingSteps: [
        {
          title: `写入 ${activeTask.annotations.length} 组归一化坐标至空间判定节点`,
          detail: activeTask.annotations
            .map((a) => `${a.label}[${a.x.toFixed(0)}%,${a.y.toFixed(0)}%]`)
            .join(' · '),
          status: 'done',
        },
        {
          title: `编排多节点报警 Workflow (${nextVersion})`,
          detail: '已完成检测模型、ROI 过滤、时序停留状态机、VLM 复核与证据推送串联。',
          status: 'done',
        },
      ],
      text: `已将你的 **${activeTask.annotations.length} 处目标框标注** 写入规则引擎，编排生成 **多节点视觉巡检编排图** 并同步完成首轮评测。你可以先点击下方查看编排图，随后进入「评测与复核」核验指标与分析结论：`,
      workflowCard: {
        version: nextVersion,
        nodeCount: 6,
        title: '第二步：多节点视觉巡检编排图已生成',
        badge: '多节点编排图',
        ctaLabel: '查看编排图',
        summary: `${activeTask.ruleDetails.triggerMode} · ${activeTask.annotations.length} 处目标框 · 停留 ≥ ${activeTask.ruleDetails.dwellSeconds}s`,
      },
      toolCallout: {
        tab: 'review',
        badge: '自动评测完成',
        title: '第三步：评测报告与 Agent 复核清单已就绪',
        summary: '已基于当前编排图完成评测与深度分析，请进入「评测与复核」逐项确认结论；复核通过后即可上传视频试跑。',
        ctaLabel: '进入评测与复核',
      },
    };

    updateActiveTask((task) => ({
      ...task,
      stage: 'pending_confirm',
      workflowReady: true,
      workflowVersion: nextVersion,
      updatedAt: '刚刚',
      messages: [...task.messages, userMsg, agentMsg],
    }));

    openWorkspaceTab('workflow');
    showToast('画面标注已同步', `Workflow ${nextVersion} 已根据最新标注重新编排`);
  };

  const DEFAULT_DEMO_GROUND_TRUTHS: GroundTruthSegment[] = [
    {
      id: 'gt-demo-1',
      startSec: 7,
      endSec: 20,
      label: '真值：未戴安全帽越线',
      polarity: 'positive',
      note: '人工核验确认：人员进入黄色警戒区且未佩戴安全帽，持续 13s',
      bbox: { x: 55.8, y: 33, w: 10.6, h: 25.5 },
    },
    {
      id: 'gt-demo-2',
      startSec: 33,
      endSec: 47,
      label: '真值：叉车近距交汇未戴帽',
      polarity: 'positive',
      note: '人工核验确认：货架通道叉车与未戴帽行人近距离交汇',
      bbox: { x: 58, y: 49, w: 9.2, h: 29 },
    },
    {
      id: 'gt-demo-3',
      startSec: 50,
      endSec: 57,
      label: '真值负样本：左侧合规拣货',
      polarity: 'negative',
      note: '正常在忽略通道内作业，不应触发告警',
      bbox: { x: 4, y: 30, w: 21, h: 55 },
    },
  ];

  const handleUpdateTestMedia = (patch: {
    sourceMode?: MediaSourceMode;
    assets?: MediaAssetItem[];
    groundTruthFileName?: string;
  }) => {
    updateActiveTask((task) => ({
      ...task,
      testMediaSourceMode: patch.sourceMode ?? task.testMediaSourceMode ?? 'local',
      testMediaAssets: patch.assets ?? task.testMediaAssets ?? [],
      testGroundTruthFileName:
        patch.groundTruthFileName !== undefined
          ? patch.groundTruthFileName
          : task.testGroundTruthFileName,
    }));
  };

  const runTestSimulation = (
    videoName: string,
    videoUrl?: string,
    groundTruths?: GroundTruthSegment[],
    durationSec = 80
  ) => {
    if (!activeTask) return;
    setWorkspaceOpen(true);
    setActiveTab('test');
    setIsTesting(true);
    setTestProgress(14);
    setTestStageText('1/4 正在解码测试视频并按 5 FPS 抽取关键帧...');

    window.setTimeout(() => {
      setTestProgress(44);
      setTestStageText('2/4 执行目标检测、安全帽属性识别与 ROI 空间越界判定...');
    }, 520);

    window.setTimeout(() => {
      setTestProgress(76);
      setTestStageText(
        groundTruths && groundTruths.length > 0
          ? `3/4 正在调用 VLM 多模态复核节点，并对齐 ${groundTruths.length} 条真值区间...`
          : '3/4 正在调用 VLM 多模态复核节点过滤疑似误报...'
      );
    }, 1080);

    window.setTimeout(() => {
      setTestProgress(100);
      setTestStageText('4/4 生成带标注回放视频、双轨时间轴与告警复核清单...');

      const alerts = buildDemoAlerts(activeTask.ruleDetails.dwellSeconds).map((a) => ({
        ...a,
        feedback: undefined,
        wrongReason: undefined,
      }));
      const time = nowTimeLabel();
      const resolvedGts =
        groundTruths && groundTruths.length > 0 ? groundTruths : undefined;
      const newRun = {
        id: `run-${Date.now()}`,
        videoName,
        videoUrl,
        durationSec: Math.max(30, durationSec),
        ranAt: time,
        filteredFalsePositives: activeTask.ruleDetails.requireVlmVerify ? 2 : 0,
        avgConfidence: 0.928,
        alerts,
        groundTruths: resolvedGts,
        reviewSubmittedAt: undefined,
      };

      const userMsg: ChatMessage = {
        id: `m-tu-${Date.now()}`,
        role: 'user',
        timestamp: time,
        text: `请使用当前 Workflow (${activeTask.workflowVersion}) 测试这段视频的报警效果${
          resolvedGts ? `（附带 ${resolvedGts.length} 条真值标注对比）` : ''
        }。`,
        attachments: [
          {
            name: videoName,
            type: 'video',
            meta: `测试视频 · ${formatSec(newRun.durationSec)}${
              resolvedGts ? ` · ${resolvedGts.length} 条真值` : ''
            }`,
          },
        ],
      };

      const agentMsg: ChatMessage = {
        id: `m-ta-${Date.now() + 1}`,
        role: 'agent',
        timestamp: time,
        thinkingSteps: [
          {
            title: `运行 Workflow (${activeTask.workflowVersion}) 全链路检测`,
            detail: `共处理测试视频 ${videoName}（${newRun.durationSec}s），完成空间越界与时序停留判定。`,
            status: 'done',
          },
          {
            title: resolvedGts
              ? `对齐 ${resolvedGts.length} 条人工真值并生成双轨时间轴`
              : '输出时间区间与抓拍截图报告',
            detail: `共命中 ${alerts.length} 段告警，拦截 ${newRun.filteredFalsePositives} 次误报${
              resolvedGts ? '，已在时间轴双轨高亮对比' : ''
            }。`,
            status: 'done',
          },
        ],
        text: `试跑已完成！共输出 **${alerts.length} 个模型报警区间**${
          resolvedGts ? `，并在时间轴上同步高亮了 **${resolvedGts.length} 条人工真值区间**` : ''
        }。请点击下方区间或右侧按钮进入「试跑」逐条确认每条报警的 **对 / 错**，确认完毕后点击「将确认结果发送给 Agent」即可进入交付部署：`,
        testSummaryCard: {
          videoName,
          alertCount: alerts.length,
          title: `第五步：试跑结果（${videoName}）`,
          badge: `命中 ${alerts.length} 段告警`,
          summary: '点击下方时间区间或右侧按钮，在「试跑」工作台定位片段并完成对/错确认。',
          ctaLabel: '查看试跑结果',
          intervals: alerts.map((a) => ({
            alertId: a.id,
            label: `${formatSec(a.startSec)}–${formatSec(a.endSec)} · ${a.title.slice(0, 8)}`,
            severity: a.severity,
          })),
        },
      };

      updateActiveTask((task) => ({
        ...task,
        workflowReady: true,
        stage: 'pending_confirm',
        updatedAt: '刚刚',
        testRun: newRun,
        messages: [...task.messages, userMsg, agentMsg],
      }));

      setFocusedAlertId(alerts[0].id);
      setIsTesting(false);
      showToast(
        '效果测试完成',
        resolvedGts
          ? `共命中 ${alerts.length} 段告警并已对齐 ${resolvedGts.length} 条真值，请在右侧确认对/错`
          : `共命中 ${alerts.length} 段告警，可在右侧时间轴逐段复核`
      );
    }, 1680);
  };

  const handleRunConfiguredTest = () => {
    if (!activeTask) return;
    const assets = activeTask.testMediaAssets ?? [];
    if (assets.length > 0) {
      const primary = assets.find((a) => a.segments.length > 0) ?? assets[0];
      const allGts = assets.flatMap((a) => a.segments);
      runTestSimulation(
        primary.name,
        primary.sourceType === 'local' ? primary.url : undefined,
        allGts,
        primary.durationSec || 80
      );
      return;
    }
    runTestSimulation(
      'B3_test_footage_20261201_verify.mp4',
      undefined,
      activeTask.testRun?.groundTruths ?? DEFAULT_DEMO_GROUND_TRUTHS,
      80
    );
  };

  const startStreamingForTask = (
    targetTaskId: string,
    userText: string,
    attachment?: { name: string; type: 'video' | 'rule' | 'image'; url?: string },
    mintedVersion?: TaskVersion
  ) => {
    const taskSnapshot = tasksRef.current.find((t) => t.id === targetTaskId);
    if (!taskSnapshot) return;

    if (streamTimerRef.current !== null) {
      window.clearInterval(streamTimerRef.current);
      streamTimerRef.current = null;
    }

    const dwellMatch = userText.match(/(\d+)\s*秒/);
    const isAuditNotify = /复核结果通知/.test(userText);
    const hasWrongInAudit = isAuditNotify && /结论有误|错\s*[1-9]/.test(userText);
    const isReviewBatch = /试跑报警确认结果|效果测试报警确认结果|报警结果人工确认/.test(userText);
    const hasWrongInBatch = isReviewBatch && /误报需优化|错\s*[1-9]/.test(userText);
    const isExportAsk = /导出|下载|zip|压缩包/i.test(userText);
    const isAnnotateAsk = /标注|画框|警戒区|忽略区|ROI/i.test(userText);
    const isWorkflowAsk = /编排|workflow|流程图|节点/i.test(userText);
    const isFalsePosAsk = /误报|过滤|排除|忽略/i.test(userText);

    let fullText = '';
    let patchDetails: Partial<RuleDetailState> = {};
    let extraImages: ChatImageItem[] | undefined;
    let extraToolCallout: ChatMessage['toolCallout'] | undefined;

    if (mintedVersion) {
      fullText = `已接收你在会话中补充的视频 **「${mintedVersion.addedVideoName ?? attachment?.name}」** 并刷新评测结果！\n1. **评测结果已更新**：已将新视频与历史素材统一完成带标注检测与真值对齐（共 ${mintedVersion.videos.length} 段视频）；\n2. **主指标趋势刷新**：综合主指标 F1 提升至 **${mintedVersion.metrics.primaryScore.toFixed(1)}%**（准确率 ${mintedVersion.metrics.precision.toFixed(1)}% · 召回率 ${mintedVersion.metrics.recall.toFixed(1)}%）；\n3. **复核总结已就绪**：我已对新增视频输出深度分析结论，请先在「评测与复核」确认无误后再上传视频试跑。`;
      extraToolCallout = {
        tab: 'review',
        badge: `F1 ${mintedVersion.metrics.primaryScore.toFixed(1)}%`,
        title: '第三步：评测报告与 Agent 复核清单已刷新',
        summary: '请进入「评测与复核」核验最新指标与分析结论，确认通过后即可上传视频试跑。',
        ctaLabel: '进入评测与复核',
      };
    } else if (isAuditNotify && hasWrongInAudit) {
      patchDetails = { confidenceThreshold: 0.8, requireVlmVerify: true };
      fullText = `已收到你的 **复核结果通知**！我已经记录你标记为「有误」的分析结论及补充原因，并完成了以下纠偏：\n1. **修正 Agent 判定口径**：已调整有争议场景的检测与过滤逻辑；\n2. **重算规则特征权重**：已同步微调检测与复核门控。\n\n你可以重新查看「评测与复核」确认结果，或直接上传一段试跑视频验证修正后的实际报警效果：`;
      extraToolCallout = {
        tab: 'test',
        action: 'upload_trial_video',
        badge: '试跑准备 · 本地或历史视频',
        title: '第四步：上传试跑视频验证修正效果',
        summary: '点击右侧按钮上传本地视频或复用平台历史视频，立即试跑验证纠偏后的报警表现。',
        ctaLabel: '上传试跑视频',
      };
    } else if (isAuditNotify) {
      fullText = `已收到你的 **复核结果通知**！全部评测指标与 Agent 分析结论均已确认无误。\n\n接下来可以进行 **实拍视频试跑** 验证现场报警效果，请先点击下方按钮上传一段试跑视频（支持本地文件或平台历史视频）：`;
      extraToolCallout = {
        tab: 'test',
        action: 'upload_trial_video',
        badge: '试跑准备 · 本地或历史视频',
        title: '第四步：上传试跑视频验证实际报警效果',
        summary: '复核已确认无误，请上传本地视频或选取平台历史视频，选择后将立即执行试跑。',
        ctaLabel: '上传试跑视频',
      };
    } else if (isReviewBatch && hasWrongInBatch) {
      patchDetails = { confidenceThreshold: 0.82, requireVlmVerify: true };
      fullText = `已收到你打包发送的 **试跑确认结果**！结合标记为「准确」的正样本与「误报」归因，我已完成以下针对性调优：\n1. **收紧空间边界与边缘过滤**：针对误报区间优化过滤策略；\n2. **上调复核门控**：已将检测置信度阈值由 ${taskSnapshot.ruleDetails.confidenceThreshold} 调整至 **0.82**，并强化 VLM 二次复核。\n\n你可以点击下方按钮重新上传视频试跑，验证优化后的命中率：`;
      extraToolCallout = {
        tab: 'test',
        action: 'upload_trial_video',
        badge: '重新试跑验证',
        title: '上传视频再次试跑验证调优效果',
        summary: '参数已按误报反馈完成调优，上传本地或历史视频即可重新试跑比对。',
        ctaLabel: '上传试跑视频',
      };
    } else if (isReviewBatch) {
      fullText = `已收到你的 **试跑确认结果**！本次试跑报警记录全部准确命中，未发现误报漂移，当前巡检方案已满足现场投产精度要求。\n\n现在可以前往 **「交付部署」** 导出离线成果物压缩包：`;
      extraToolCallout = {
        tab: 'deploy',
        badge: '本地离线 ZIP 成果包',
        title: '第六步：离线部署成果物已打包就绪',
        summary: '试跑结果已全部确认通过，点击右侧按钮前往「交付部署」一键导出离线成果物。',
        ctaLabel: '前往交付部署',
      };
    } else if (dwellMatch) {
      const secs = Math.max(1, Math.min(120, Number(dwellMatch[1])));
      patchDetails = { dwellSeconds: secs };
      fullText = `明白，我已将时序规则节点的 **持续停留阈值调整为 ${secs} 秒**，并同步刷新了右侧 Workflow 编排图和 \`rules.yaml\` 参数配置。你现在可以直接重新运行测试视频，观察短时路过误报是否已明显下降；如果还需要微调冷却时间或检测置信度，继续告诉我即可。`;
    } else if (isFalsePosAsk) {
      patchDetails = { confidenceThreshold: 0.82, requireVlmVerify: true };
      fullText = `收到你的口径反馈！我已经完成两项联动调整：\n1. 将目标检测置信度阈值上调至 **0.82**，并保持 **VLM 多模态二次复核** 处于开启状态；\n2. 针对边缘干扰区域，已同步标出建议纳入「忽略区 (Mask)」的参考画面（点击下方截图可放大核对）。如需进一步重跑测试验证，随时上传视频或点击右侧重跑即可。`;
      extraImages = [
        {
          id: `img-reply-${Date.now()}`,
          src: '/frames/alert-intrusion-1.jpg',
          title: '建议调整的边缘过滤区域参考',
          timeLabel: '01:05',
          caption: '虚线框内为建议新增的边缘周转货箱忽略掩码',
          bbox: { x: 74.5, y: 25, w: 10.5, h: 27, label: '建议忽略区 Mask', kind: 'ignore' },
        },
      ];
    } else if (isExportAsk) {
      fullText = `当前任务的 **Workflow (${taskSnapshot.workflowVersion})** 已全部就绪，包含多节点编排图 JSON、\`rules.yaml\`、ROI 标注坐标与测试报告。你可以直接点击右上角的 **导出 Workflow** 按钮打包下载 \`.zip\` 成果包。`;
    } else if (isAnnotateAsk) {
      fullText = `已为你开启右侧工作台的 **「标注中心」**，你可以在图片上直接拖拽画出目标框，或在视频播放画面上标注目标并设定出现的时间区间，完成后点击「确认标注并同步给 Agent」即可更新工作流。`;
      openWorkspaceTab('annotate', targetTaskId);
    } else if (isWorkflowAsk) {
      fullText = `已为你展示当前 **多节点视觉巡检 Workflow (${taskSnapshot.workflowVersion})**，右侧画布正在动态呈现从视频抽帧、目标检测、ROI 空间过滤、VLM 复核到证据推送的完整数据流。`;
      openWorkspaceTab('workflow', targetTaskId);
    } else {
      fullText = `已记录并同步你的说明：“${userText.slice(0, 60)}${userText.length > 60 ? '...' : ''}”。我已结合当前巡检目标（${taskSnapshot.sceneTag}）和历史标注上下文更新了规则草稿；你可以继续在对话中补充边界条件，或在右侧验证 Workflow 编排与测试结果。`;
    }

    const baseThinking: ThinkingStep[] = [
      {
        id: `st-1-${Date.now()}`,
        kind: 'reasoning',
        title: '解析用户输入与上下文规则约束',
        detail: `关联任务「${taskSnapshot.title}」当前参数（停留 ${taskSnapshot.ruleDetails.dwellSeconds}s，置信度 ${taskSnapshot.ruleDetails.confidenceThreshold}）。`,
        status: 'done',
      },
      {
        id: `st-2-${Date.now()}`,
        kind: 'tool_call',
        toolName: mintedVersion
          ? 'eval.create_task_version'
          : isAuditNotify
            ? 'eval.sync_version_audit_review'
            : isReviewBatch
              ? 'workflow.apply_test_review_feedback'
              : dwellMatch
                ? 'workflow.patch_temporal_node'
                : isFalsePosAsk
                  ? 'rule.tune_false_positive_gate'
                  : 'rule.sync_conversation_context',
        latencyMs: mintedVersion ? 420 : isAuditNotify || isReviewBatch ? 340 : 280,
        title: mintedVersion
          ? `生成新任务版本 ${mintedVersion.version} 并刷新主指标趋势`
          : isAuditNotify
            ? hasWrongInAudit
              ? '吸收复核纠偏原因并更新策略口径'
              : '固化已复核通过的版本基线'
            : isReviewBatch
              ? hasWrongInBatch
                ? '分析人工复核的对/错样本并生成忽略掩码与阈值调优方案'
                : '归档全部准确确认结果并标记工作流通过验收'
              : dwellMatch
                ? `更新时序节点参数（dwellSeconds=${dwellMatch[1]}s）`
                : isFalsePosAsk
                  ? '收紧检测置信度并生成忽略区建议'
                  : '同步对话指令至巡检规则上下文',
        detail: mintedVersion
          ? `已将补充视频「${mintedVersion.addedVideoName}」纳入评测集，F1 更新为 ${mintedVersion.metrics.primaryScore.toFixed(1)}%。`
          : isAuditNotify
            ? '已完成版本复核结论入库，准备输出下一步调优或交付建议。'
            : attachment
              ? `已读取用户附带的 ${attachment.name} 并更新当前视觉上下文。`
              : isReviewBatch
                ? '已结合双轨真值对比与误报归因完成参数重算，准备输出优化建议。'
                : '校验通过，准备输出结构化回复与下一步建议。',
        status: 'active',
        inputJson: JSON.stringify({
          task_id: taskSnapshot.id,
          intent: isReviewBatch
            ? hasWrongInBatch
              ? 'apply_review_tune'
              : 'review_accepted'
            : dwellMatch
              ? 'update_dwell'
              : isFalsePosAsk
                ? 'reduce_fp'
                : 'discuss_rule',
          patch: patchDetails,
        }),
        outputJson: '{"status":"ok","workflow_synced":true}',
      },
    ];

    setTasks((prev) =>
      prev.map((t) =>
        t.id === targetTaskId ? { ...t, stage: 'working', updatedAt: '刚刚' } : t
      )
    );

    const extraAnnotationPrompt: ChatMessage['annotationPrompt'] | undefined = isAnnotateAsk
      ? {
          title: '在右侧「视频标注」画布调整空间区域',
          summary: '支持绘制禁入警戒区 ROI、目标示例框与忽略掩码，完成后一键同步更新多节点工作流。',
          targetLabel: '视频标注',
        }
      : undefined;

    streamMetaRef.current = {
      taskId: targetTaskId,
      fullText,
      visibleText: '',
      thinkingSteps: baseThinking,
      patchDetails,
      extraImages,
      extraAnnotationPrompt,
      extraToolCallout,
    };

    setStreamingReply({
      taskId: targetTaskId,
      startedAt: nowTimeLabel(),
      thinkingSteps: baseThinking,
      visibleText: '',
      fullText,
    });

    let cursor = 0;
    let tick = 0;

    streamTimerRef.current = window.setInterval(() => {
      tick += 1;
      const meta = streamMetaRef.current;
      if (!meta) return;

      // Mark tool step done after ~600ms
      const stepsNow: ThinkingStep[] =
        tick >= 8
          ? meta.thinkingSteps.map((s) => ({ ...s, status: 'done' }))
          : meta.thinkingSteps;

      if (tick >= 6) {
        cursor = Math.min(meta.fullText.length, cursor + 4);
      }

      const nextVisible = meta.fullText.slice(0, cursor);
      meta.visibleText = nextVisible;
      meta.thinkingSteps = stepsNow;

      setStreamingReply({
        taskId: meta.taskId,
        startedAt: nowTimeLabel(),
        thinkingSteps: stepsNow,
        visibleText: nextVisible,
        fullText: meta.fullText,
      });

      if (cursor >= meta.fullText.length) {
        if (streamTimerRef.current !== null) {
          window.clearInterval(streamTimerRef.current);
          streamTimerRef.current = null;
        }

        const completedMsg: ChatMessage = {
          id: `m-a-${Date.now()}`,
          role: 'agent',
          timestamp: nowTimeLabel(),
          thinkingDurationLabel: '1.3s',
          thinkingSteps: stepsNow,
          text: meta.fullText,
          images: meta.extraImages,
          annotationPrompt: meta.extraAnnotationPrompt,
          toolCallout: meta.extraToolCallout,
        };

        setTasks((prev) =>
          prev.map((t) =>
            t.id === meta.taskId
              ? {
                  ...t,
                  stage: 'pending_confirm',
                  ruleDetails: { ...t.ruleDetails, ...meta.patchDetails },
                  messages: [...t.messages, completedMsg],
                }
              : t
          )
        );
        setStreamingReply(null);
        streamMetaRef.current = null;

        // Auto-dequeue next queued message if any!
        const nextQueue = queuedByTaskRef.current[meta.taskId] ?? [];
        if (nextQueue.length > 0) {
          const [head, ...rest] = nextQueue;
          setQueuedByTask((prev) => ({ ...prev, [meta.taskId]: rest }));
          window.setTimeout(() => {
            dispatchUserAndStream(meta.taskId, head.text, head.attachment);
          }, 320);
        }
      }
    }, 75);
  };

  const dispatchUserAndStream = (
    targetTaskId: string,
    text: string,
    attachment?: { name: string; type: 'video' | 'rule' | 'image'; url?: string }
  ) => {
    const time = nowTimeLabel();
    const userImages: ChatImageItem[] | undefined =
      attachment?.type === 'image' && attachment.url
        ? [
            {
              id: `uimg-${Date.now()}`,
              src: attachment.url,
              title: attachment.name,
            },
          ]
        : undefined;

    const userMsg: ChatMessage = {
      id: `m-u-${Date.now()}`,
      role: 'user',
      timestamp: time,
      text,
      attachments: attachment
        ? [
            {
              name: attachment.name,
              type: attachment.type,
              meta: attachment.type === 'image' ? '现场截图' : '补充上传',
            },
          ]
        : undefined,
      images: userImages,
    };

    // Automatically mint a new TaskVersion whenever the user supplements a video in chat!
    let mintedVersion: TaskVersion | undefined;
    if (attachment?.type === 'video') {
      const targetSnap = tasksRef.current.find((t) => t.id === targetTaskId);
      if (targetSnap) {
        const existingVersions = targetSnap.versions ?? [];
        const prevVer = existingVersions[existingVersions.length - 1];
        const nextVerTag = bumpVersionTag(prevVer?.version ?? targetSnap.workflowVersion ?? 'v1');
        const newVideoId = `ev-chat-${Date.now()}`;
        const newAlerts = buildDemoAlerts(targetSnap.ruleDetails.dwellSeconds)
          .slice(0, 2)
          .map((a, idx) => ({
            ...a,
            id: `${newVideoId}-a${idx + 1}`,
            feedback: undefined,
            wrongReason: undefined,
          }));

        const newVideo: EvalVideoEntry = {
          id: newVideoId,
          name: attachment.name,
          sourceStage: 'chat_supplement',
          sourceNote: `会话补视频 · ${nextVerTag} 引入`,
          videoUrl: attachment.url,
          posterSrc: '/frames/alert-forklift-2.jpg',
          durationSec: 76,
          alerts: newAlerts,
          groundTruths: [
            {
              id: `${newVideoId}-gt1`,
              startSec: 7,
              endSec: 20,
              label: '真值：越线未戴帽参考',
              polarity: 'positive',
              note: '结合历史规则口径自动对齐的参考真值区间',
              bbox: { x: 55.8, y: 33, w: 10.6, h: 25.5 },
            },
          ],
        };

        const baseM = prevVer?.metrics ?? {
          primaryScore: 85.0,
          precision: 83.2,
          recall: 86.9,
          fpPerHour: 2.0,
          avgLatencyMs: 74,
        };
        const nextPrecision = Math.min(98.2, Number((baseM.precision + 1.8).toFixed(1)));
        const nextRecall = Math.min(98.8, Number((baseM.recall + 1.2).toFixed(1)));
        const nextF1 = Number(
          ((2 * nextPrecision * nextRecall) / (nextPrecision + nextRecall)).toFixed(1)
        );
        const nextFp = Math.max(0.2, Number((baseM.fpPerHour - 0.2).toFixed(1)));

        const prevVideos = prevVer?.videos ?? [];
        const prevFindings = prevVer?.auditFindings ?? [];

        mintedVersion = {
          id: `ver-${nextVerTag.replace('.', '')}-${Date.now()}`,
          version: nextVerTag,
          createdAt: `今天 ${time}`,
          triggerType: 'chat_video',
          triggerSummary: `会话补视频 · 新增 ${attachment.name}（累计 ${prevVideos.length + 1} 段视频）`,
          addedVideoName: attachment.name,
          metrics: {
            primaryScore: nextF1,
            precision: nextPrecision,
            recall: nextRecall,
            fpPerHour: nextFp,
            avgLatencyMs: baseM.avgLatencyMs + 2,
          },
          videos: [...prevVideos, newVideo],
          agentSummary: `${nextVerTag} 已纳入会话新补充的视频「${attachment.name}」（共 ${
            prevVideos.length + 1
          } 段视频）并完成全量重测：主指标 F1 提升至 ${nextF1.toFixed(
            1
          )}%（准确率 ${nextPrecision.toFixed(1)}% · 召回率 ${nextRecall.toFixed(
            1
          )}%），误报频次降至 ${nextFp} 次/时。请重点复核新增视频的检测结论。`,
          analyzedAt: time,
          auditFindings: [
            {
              id: `af-${Date.now()}-new`,
              videoId: newVideoId,
              videoName: attachment.name,
              startSec: newAlerts[0].startSec,
              endSec: newAlerts[0].endSec,
              category: 'generalization',
              categoryLabel: '补视频新发现',
              title: `新补充视频「${attachment.name}」核心违规命中分析`,
              agentConclusion: `Agent 对刚补充的视频完成深度扫描：00:08–00:19 区间检出高危违规目标，置信度 ${(
                newAlerts[0].confidence * 100
              ).toFixed(1)}%，跨片段表现稳定。`,
              evidenceDetail: `来源：${nextVerTag} 会话补视频 · 已同步标注报警框与参考真值。`,
              confidence: newAlerts[0].confidence,
              frameSrc: newAlerts[0].frameSrc,
              bbox: newAlerts[0].bbox,
            },
            ...prevFindings.slice(0, 3).map((f) => ({
              ...f,
              id: `${f.id}-${nextVerTag}`,
            })),
          ],
        };
      }
    }

    setTasks((prev) =>
      prev.map((t) =>
        t.id === targetTaskId
          ? {
              ...t,
              workflowVersion: mintedVersion ? mintedVersion.version : t.workflowVersion,
              versions: mintedVersion ? [...(t.versions ?? []), mintedVersion] : t.versions,
              sampleVideoUrl:
                attachment?.type === 'video' && attachment.url
                  ? attachment.url
                  : t.sampleVideoUrl,
              updatedAt: '刚刚',
              messages: [...t.messages, userMsg],
            }
          : t
      )
    );

    if (mintedVersion) {
      showToast(
        `已自动生成新版本 ${mintedVersion.version}`,
        `已将补充视频「${attachment?.name}」纳入测评并刷新主指标趋势`
      );
    }

    startStreamingForTask(targetTaskId, text, attachment, mintedVersion);
  };

  const handleSendMessage = (
    text: string,
    attachment?: { name: string; type: 'video' | 'rule' | 'image'; url?: string }
  ) => {
    if (!activeTaskId) return;
    dispatchUserAndStream(activeTaskId, text, attachment);
  };

  const handleStopGeneration = (silent = false) => {
    if (streamTimerRef.current !== null) {
      window.clearInterval(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    const meta = streamMetaRef.current;
    if (!meta) return;

    const partial = meta.visibleText.trim() || '（思考阶段已被手动中断，尚未输出正文）';
    const msgId = `m-a-int-${Date.now()}`;
    const remaining = meta.fullText.slice(meta.visibleText.length);
    if (remaining) {
      interruptedRemainderRef.current[msgId] = meta.fullText;
    }

    const interruptedMsg: ChatMessage = {
      id: msgId,
      role: 'agent',
      timestamp: nowTimeLabel(),
      interrupted: true,
      thinkingDurationLabel: '已中断',
      thinkingSteps: meta.thinkingSteps.map((s) => ({
        ...s,
        status: s.status === 'active' ? 'error' : s.status,
      })),
      text: partial,
    };

    setTasks((prev) =>
      prev.map((t) =>
        t.id === meta.taskId
          ? {
              ...t,
              stage: 'stopped',
              messages: [...t.messages, interruptedMsg],
            }
          : t
      )
    );

    setStreamingReply(null);
    streamMetaRef.current = null;
    if (!silent) {
      showToast('已中断当前回答', '你可以继续补充指令、编辑排队消息或点击「继续生成」');
    }
  };

  const handleContinueInterrupted = (messageId: string) => {
    if (!activeTaskId) return;
    const savedFull = interruptedRemainderRef.current[messageId];
    if (!savedFull) {
      dispatchUserAndStream(activeTaskId, '请继续完成刚才中断的规则分析。');
      return;
    }
    delete interruptedRemainderRef.current[messageId];
    // Remove interrupted flag on that message and stream the complete version cleanly
    setTasks((prev) =>
      prev.map((t) =>
        t.id === activeTaskId
          ? {
              ...t,
              messages: t.messages.filter((m) => m.id !== messageId),
            }
          : t
      )
    );
    startStreamingForTask(activeTaskId, '继续完成规则分析');
  };

  const handleQueueMessage = (
    text: string,
    attachment?: { name: string; type: 'video' | 'rule' | 'image'; url?: string }
  ) => {
    if (!activeTaskId) return;
    const item: QueuedMessage = {
      id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      createdAt: nowTimeLabel(),
      attachment,
    };
    setQueuedByTask((prev) => ({
      ...prev,
      [activeTaskId]: [...(prev[activeTaskId] ?? []), item],
    }));
    showToast('已加入排队发送', '当前 Agent 回答结束后将自动按序发送');
  };

  const handleSendQueuedNow = (queueId: string) => {
    if (!activeTaskId) return;
    const list = queuedByTaskRef.current[activeTaskId] ?? [];
    const target = list.find((q) => q.id === queueId);
    if (!target) return;
    setQueuedByTask((prev) => ({
      ...prev,
      [activeTaskId]: (prev[activeTaskId] ?? []).filter((q) => q.id !== queueId),
    }));
    handleStopGeneration(true);
    window.setTimeout(() => {
      dispatchUserAndStream(activeTaskId, target.text, target.attachment);
    }, 80);
  };

  const handleRemoveQueued = (queueId: string) => {
    if (!activeTaskId) return;
    setQueuedByTask((prev) => ({
      ...prev,
      [activeTaskId]: (prev[activeTaskId] ?? []).filter((q) => q.id !== queueId),
    }));
  };

  const handleClearQueue = () => {
    if (!activeTaskId) return;
    setQueuedByTask((prev) => ({ ...prev, [activeTaskId]: [] }));
  };

  const handleAnswerQuickQuestion = (
    messageId: string,
    optionId: string,
    answerText: string
  ) => {
    if (!activeTaskId) return;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === activeTaskId
          ? {
              ...t,
              messages: t.messages.map((m) =>
                m.id === messageId && m.quickQuestion
                  ? {
                      ...m,
                      quickQuestion: {
                        ...m.quickQuestion,
                        answeredId: optionId,
                        answeredText: answerText,
                      },
                    }
                  : m
              ),
            }
          : t
      )
    );
    dispatchUserAndStream(
      activeTaskId,
      `关于边缘临时周转货箱的处理，我选择：**${answerText}**，请按此口径更新规则。`
    );
  };

  const handleSetAlertVerdict = (
    alertId: string,
    feedback: 'accurate' | 'false_positive' | undefined,
    wrongReason?: string
  ) => {
    if (!activeTask?.testRun) return;
    updateActiveTask((task) => {
      if (!task.testRun) return task;
      return {
        ...task,
        testRun: {
          ...task.testRun,
          alerts: task.testRun.alerts.map((a) =>
            a.id === alertId
              ? {
                  ...a,
                  feedback,
                  wrongReason: feedback === 'false_positive' ? wrongReason : undefined,
                }
              : a
          ),
        },
      };
    });
  };

  const handleMarkAllAccurate = () => {
    if (!activeTask?.testRun) return;
    const pendingCount = activeTask.testRun.alerts.filter((a) => !a.feedback).length;
    if (pendingCount === 0) return;
    updateActiveTask((task) => {
      if (!task.testRun) return task;
      return {
        ...task,
        testRun: {
          ...task.testRun,
          alerts: task.testRun.alerts.map((a) =>
            a.feedback ? a : { ...a, feedback: 'accurate' }
          ),
        },
      };
    });
    showToast('已批量标记准确', `已将剩余 ${pendingCount} 条待确认报警标记为「对 · 准确」`);
  };

  const handleSubmitReviewToAgent = (extraNote?: string) => {
    if (!activeTask?.testRun || activeTask.isShowcaseReadOnly) return;
    const run = activeTask.testRun;
    const accurateList = run.alerts.filter((a) => a.feedback === 'accurate');
    const wrongList = run.alerts.filter((a) => a.feedback === 'false_positive');
    const reviewedCount = accurateList.length + wrongList.length;
    if (reviewedCount < run.alerts.length) {
      showToast(
        '请先完成全部试跑确认',
        `还剩 ${run.alerts.length - reviewedCount} 条告警未标记对/错，全部确认后方可发送给 Agent`
      );
      return;
    }

    const lines: string[] = [
      `【试跑报警确认结果】试跑视频「${run.videoName}」已全部确认 ${reviewedCount}/${run.alerts.length} 条报警（对 ${accurateList.length} 条 · 错 ${wrongList.length} 条）：`,
    ];

    if (accurateList.length > 0) {
      lines.push(
        `✅ **准确命中（${accurateList.length} 条）**：${accurateList
          .map((a) => `${formatSec(a.startSec)}–${formatSec(a.endSec)} ${a.title}`)
          .join('；')}`
      );
    }

    if (wrongList.length > 0) {
      lines.push(
        `❌ **误报需优化（${wrongList.length} 条）**：${wrongList
          .map((a) => {
            const reason = a.wrongReason?.trim();
            return `${formatSec(a.startSec)}–${formatSec(a.endSec)}「${a.title}」${
              reason ? `（错误原因：${reason}）` : '（未填具体原因）'
            }`;
          })
          .join('；')}`
      );
    }

    if (extraNote && extraNote.trim()) {
      lines.push(`📝 **补充说明**：${extraNote.trim()}`);
    }

    const submittedAt = nowTimeLabel();
    updateActiveTask((task) => {
      if (!task.testRun) return task;
      return {
        ...task,
        testRun: {
          ...task.testRun,
          reviewSubmittedAt: submittedAt,
        },
      };
    });

    dispatchUserAndStream(activeTask.id, lines.join('\n'));
    showToast(
      '确认结果已发送给 Agent',
      `已提交 对 ${accurateList.length} 条 / 错 ${wrongList.length} 条复核结论，Agent 正在响应`
    );
  };

  const handleReanalyzeVersion = (versionId: string) => {
    if (!activeTask || isReanalyzing) return;
    const ver = activeTask.versions?.find((v) => v.id === versionId);
    if (!ver) return;

    setIsReanalyzing(true);
    setReanalyzeProgress(18);
    setReanalyzeStageText(`1/3 正在遍历 ${ver.version} 全部 ${ver.videos.length} 段视频并抽帧采样...`);

    window.setTimeout(() => {
      setReanalyzeProgress(56);
      setReanalyzeStageText('2/3 正在交叉比对模型报警、人工真值与历史误报特征...');
    }, 520);

    window.setTimeout(() => {
      setReanalyzeProgress(92);
      setReanalyzeStageText('3/3 正在汇总 Agent 深度分析总结与待复核条目...');
    }, 1050);

    window.setTimeout(() => {
      const time = nowTimeLabel();
      updateActiveTask((task) => ({
        ...task,
        versions: (task.versions ?? []).map((v) =>
          v.id === versionId
            ? {
                ...v,
                analyzedAt: time,
                agentSummary: `${v.version} 已于 ${time} 完成全量视频重新分析（共 ${v.videos.length} 段视频）：主指标 F1 稳定在 ${v.metrics.primaryScore.toFixed(1)}%（准确率 ${v.metrics.precision.toFixed(1)}% · 召回率 ${v.metrics.recall.toFixed(1)}%），已提炼 ${v.auditFindings.length} 条关键复核结论供你逐项确认对/错。`,
              }
            : v
        ),
      }));
      setIsReanalyzing(false);
      setReanalyzeProgress(100);
      showToast(
        `${ver.version} 重新分析完成`,
        `Agent 已刷新 ${ver.videos.length} 段视频的深度分析总结，请逐条复核`
      );
    }, 1580);
  };

  const handleSetFindingVerdict = (
    versionId: string,
    findingId: string,
    verdict: 'accurate' | 'wrong' | undefined,
    wrongReason?: string
  ) => {
    updateActiveTask((task) => ({
      ...task,
      versions: (task.versions ?? []).map((v) =>
        v.id === versionId
          ? {
              ...v,
              auditFindings: v.auditFindings.map((f) =>
                f.id === findingId
                  ? {
                      ...f,
                      verdict,
                      wrongReason: verdict === 'wrong' ? wrongReason : undefined,
                    }
                  : f
              ),
            }
          : v
      ),
    }));
  };

  const handleMarkAllFindingsAccurate = (versionId: string) => {
    const ver = activeTask?.versions?.find((v) => v.id === versionId);
    if (!ver) return;
    const pendingCount = ver.auditFindings.filter((f) => !f.verdict).length;
    if (pendingCount === 0) return;

    updateActiveTask((task) => ({
      ...task,
      versions: (task.versions ?? []).map((v) =>
        v.id === versionId
          ? {
              ...v,
              auditFindings: v.auditFindings.map((f) =>
                f.verdict ? f : { ...f, verdict: 'accurate' }
              ),
            }
          : v
      ),
    }));
    showToast('已批量确认正确', `已将 ${ver.version} 剩余 ${pendingCount} 条结论标为「对 · 准确」`);
  };

  const handleNotifyAuditToAgent = (versionId: string, extraNote?: string) => {
    if (!activeTask || activeTask.isShowcaseReadOnly) return;
    const ver = activeTask.versions?.find((v) => v.id === versionId);
    if (!ver) return;

    const okList = ver.auditFindings.filter((f) => f.verdict === 'accurate');
    const wrongList = ver.auditFindings.filter((f) => f.verdict === 'wrong');
    const reviewedCount = okList.length + wrongList.length;
    if (reviewedCount === 0) return;

    const lines: string[] = [
      `【最优方案复核结果通知】已完成 ${reviewedCount}/${ver.auditFindings.length} 条 Agent 分析结论的人工复核（对 ${okList.length} 条 · 错 ${wrongList.length} 条）：`,
    ];

    if (okList.length > 0) {
      lines.push(
        `✅ **认同准确（${okList.length} 条）**：${okList
          .map((f) => `${f.categoryLabel}·${f.title}`)
          .join('；')}`
      );
    }

    if (wrongList.length > 0) {
      lines.push(
        `❌ **结论有误需修正（${wrongList.length} 条）**：${wrongList
          .map((f) => {
            const r = f.wrongReason?.trim();
            return `${f.videoName} ${formatSec(f.startSec)}–${formatSec(f.endSec)}「${f.title}」${
              r ? `（错误原因：${r}）` : '（未填具体原因）'
            }`;
          })
          .join('；')}`
      );
    }

    if (extraNote && extraNote.trim()) {
      lines.push(`📝 **补充复核说明**：${extraNote.trim()}`);
    }

    const notifiedAt = nowTimeLabel();
    updateActiveTask((task) => ({
      ...task,
      versions: (task.versions ?? []).map((v) =>
        v.id === versionId ? { ...v, reviewNotifiedAt: notifiedAt } : v
      ),
    }));

    dispatchUserAndStream(activeTask.id, lines.join('\n'));
    showToast(
      `已将 ${ver.version} 复核结果通知给 Agent`,
      `已提交 对 ${okList.length} 条 / 错 ${wrongList.length} 条结论，Agent 正在响应`
    );
  };

  const handleExportZip = async () => {
    if (!activeTask) return;
    const result = await exportWorkflowZip(activeTask);
    showToast(
      `已导出 ${result.filename}`,
      `压缩包包含 ${result.files.length} 个文件：${result.files.join('、')}`
    );
  };

  return (
    <div className="app-shell">
      <Sidebar
        tasks={tasks}
        activeTaskId={mainView === 'task' ? activeTaskId : null}
        isNewTaskActive={mainView === 'new_task'}
        currentUser={currentUser}
        collapsed={sidebarCollapsed}
        theme={theme}
        onGoHome={() => {
          setMainView('welcome');
          setNewTaskPresetId(null);
        }}
        onToggleTheme={() => {
          const next = theme === 'light' ? 'dark' : 'light';
          setTheme(next);
          showToast(
            next === 'dark' ? '已切换至暖炭深色模式' : '已切换至暖纸白浅色模式',
            next === 'dark'
              ? '低眩光暖炭黑中控配色，适合夜间监控室长时间复核'
              : 'Claude 暖纸白 + 陶土橙主视觉，告警与真值色彩严格隔离'
          );
        }}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        onSelectTask={handleSelectTask}
        onNewTask={() => {
          setNewTaskPresetId(null);
          setMainView('new_task');
        }}
        onSwitchRole={handleSwitchRole}
        onRenameTask={handleRenameTask}
        onDeleteTask={handleDeleteTask}
        onTogglePinTask={handleTogglePinTask}
        onDuplicateTask={handleDuplicateTask}
        onChangeTaskStatus={handleChangeTaskStatus}
      />

      <div className="main-area">
        {mainView === 'welcome' ? (
          <WelcomeHome
            currentUser={currentUser}
            visibleTasks={visibleTasks}
            onCreateNewTask={(presetId) => {
              setActiveShowcaseCaseId(null);
              setNewTaskPresetId(presetId ?? null);
              setMainView('new_task');
            }}
            onOpenShowcaseCase={handleOpenShowcaseCase}
            onSelectTask={handleSelectTask}
          />
        ) : mainView === 'new_task' || !activeTask ? (
          <NewTaskEmptyState
            key={newTaskPresetId ?? 'blank-new-task'}
            builtInCategories={builtInCategories}
            existingTasks={visibleTasks}
            onCreateTask={handleCreateTask}
            onToast={showToast}
            initialPresetId={newTaskPresetId}
          />
        ) : (
          (() => {
            const visibleOpenTabs = (openTabsByTask[activeTask.id] ?? []).filter(
              (t) => !(userRole !== 'admin' && t === 'docs')
            );
            const showWorkbench = workspaceOpen && visibleOpenTabs.length > 0;
            const resolvedTab: WorkspaceTab = visibleOpenTabs.includes(activeTab)
              ? activeTab
              : visibleOpenTabs[0] ?? 'workflow';

            const TAB_META: Record<
              WorkspaceTab,
              { label: string; icon: React.ReactNode; count?: number; title?: string }
            > = {
              annotate: {
                label: '标注中心',
                icon: <Crosshair size={13} />,
                count: activeTask.annotations.length > 0 ? activeTask.annotations.length : undefined,
              },
              workflow: {
                label: '工作流',
                icon: <GitBranch size={13} />,
              },
              test: {
                label: '试跑',
                icon: <PlayCircle size={13} />,
                count: activeTask.testRun ? activeTask.testRun.alerts.length : undefined,
              },
              review: {
                label: '评测与复核',
                icon: <ClipboardCheck size={13} />,
              },
              deploy: {
                label: '交付部署',
                icon: <PackageCheck size={13} />,
              },
              docs: {
                label: '文档记录',
                icon: <FileClock size={13} />,
                title: '仅管理员可见',
              },
            };

            return (
              <>
                <ChatPane
                  task={activeTask}
                  userRole={userRole}
                  workspaceOpen={showWorkbench}
                  openTabCount={visibleOpenTabs.length}
                  streamingReply={streamingReply}
                  queuedMessages={queuedByTask[activeTask.id] ?? []}
                  onBackToWelcome={() => {
                    setMainView('welcome');
                    setActiveShowcaseCaseId(null);
                  }}
                  onToggleWorkspace={() => {
                    if (visibleOpenTabs.length === 0) return;
                    setWorkspaceOpen((v) => !v);
                  }}
                  onOpenWorkspaceTab={(tab, options) => {
                    if (tab === 'annotate' && options?.annotateMode) {
                      setAnnotateMode(options.annotateMode);
                      setAnnotateModeNonce((n) => n + 1);
                    }
                    openWorkspaceTab(tab);
                  }}
                  onJumpToAlert={(alertId) => {
                    openWorkspaceTab('test');
                    setFocusedAlertId(alertId);
                  }}
                  onTriggerTrialVideo={(video) => {
                    runTestSimulation(
                      video.name,
                      video.url,
                      activeTask.testRun?.groundTruths ?? DEFAULT_DEMO_GROUND_TRUTHS,
                      video.durationSec ?? 80
                    );
                  }}
                  onUpdateRuleOption={handleUpdateRuleOption}
                  onUpdateRuleCustomAnswer={handleUpdateRuleCustomAnswer}
                  onSubmitRuleControl={handleSubmitRuleControl}
                  onReopenRuleControl={handleReopenRuleControl}
                  onAnswerQuickQuestion={handleAnswerQuickQuestion}
                  onSendMessage={handleSendMessage}
                  onStopGeneration={() => handleStopGeneration(false)}
                  onContinueInterrupted={handleContinueInterrupted}
                  onQueueMessage={handleQueueMessage}
                  onSendQueuedNow={handleSendQueuedNow}
                  onRemoveQueued={handleRemoveQueued}
                  onClearQueue={handleClearQueue}
                />

                {showWorkbench && (
                  <aside className="workspace-pane" aria-label="智能巡检工作台">
                    <header className="workspace-header workspace-dynamic-header">
                      <div className="workspace-tabs workbench-dynamic-tabs" role="tablist">
                        {visibleOpenTabs.map((tabKey) => {
                          const meta = TAB_META[tabKey];
                          const isActive = resolvedTab === tabKey;
                          return (
                            <div
                              key={tabKey}
                              role="tab"
                              tabIndex={0}
                              aria-selected={isActive}
                              title={meta.title}
                              className={`workspace-tab closable-tab ${isActive ? 'active' : ''}`}
                              onClick={() => setActiveTab(tabKey)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  setActiveTab(tabKey);
                                }
                              }}
                            >
                              {meta.icon}
                              <span>{meta.label}</span>
                              {typeof meta.count === 'number' && (
                                <span className="tab-count">{meta.count}</span>
                              )}
                              {!activeTask.isShowcaseReadOnly && (
                                <button
                                  type="button"
                                  className="tab-close-btn"
                                  aria-label={`关闭${meta.label}`}
                                  title={`关闭${meta.label}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    closeWorkspaceTab(tabKey);
                                  }}
                                >
                                  <X size={11} />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </header>

                    {activeTask.isShowcaseReadOnly && (
                      <div className="readonly-workbench-strip" role="status">
                        <span>只读案例工作台 · 可切换页签浏览全部演示内容，所有操作已锁定</span>
                      </div>
                    )}

                    <div
                      className={`workspace-body ${
                        activeTask.isShowcaseReadOnly ? 'readonly-workbench' : ''
                      }`}
                    >
                      {resolvedTab === 'annotate' && (
                        <AnnotationWorkspace
                          task={activeTask}
                          initialMode={annotateMode}
                          modeTriggerNonce={annotateModeNonce}
                          onSelectFrame={(frameId) =>
                            updateActiveTask((t) => ({ ...t, activeFrameId: frameId }))
                          }
                          onAddAnnotation={(box) =>
                            updateActiveTask((t) => ({
                              ...t,
                              annotations: [...t.annotations, box],
                            }))
                          }
                          onUpdateAnnotationLabel={(id, label) =>
                            updateActiveTask((t) => ({
                              ...t,
                              annotations: t.annotations.map((a) =>
                                a.id === id ? { ...a, label } : a
                              ),
                            }))
                          }
                          onDeleteAnnotation={(id) =>
                            updateActiveTask((t) => ({
                              ...t,
                              annotations: t.annotations.filter((a) => a.id !== id),
                            }))
                          }
                          onUndoAnnotation={() =>
                            updateActiveTask((t) => ({
                              ...t,
                              annotations: t.annotations.slice(0, -1),
                            }))
                          }
                          onConfirmAnnotations={handleConfirmAnnotations}
                        />
                      )}

                      {resolvedTab === 'workflow' && (
                        <WorkflowCanvas
                          task={activeTask}
                          onCompileWorkflow={() => {
                            updateActiveTask((t) => ({
                              ...t,
                              workflowReady: true,
                              stage: 'pending_confirm',
                            }));
                            showToast('工作流已生成', '已开启实时数据流推演展示');
                          }}
                        />
                      )}

                      {resolvedTab === 'test' && (
                        <TestResultsWorkspace
                          task={activeTask}
                          focusedAlertId={focusedAlertId}
                          isTesting={isTesting}
                          testProgress={testProgress}
                          testStageText={testStageText}
                          onUpdateTestMedia={handleUpdateTestMedia}
                          onRunConfiguredTest={handleRunConfiguredTest}
                          onSelectAlert={(alertId) => setFocusedAlertId(alertId)}
                          onSetAlertVerdict={handleSetAlertVerdict}
                          onMarkAllAccurate={handleMarkAllAccurate}
                          onSubmitReviewToAgent={handleSubmitReviewToAgent}
                          onToast={showToast}
                          readOnly={Boolean(activeTask.isShowcaseReadOnly)}
                        />
                      )}

                      {resolvedTab === 'review' && (
                        <EvaluationReviewWorkspace
                          task={activeTask}
                          isReanalyzing={isReanalyzing}
                          reanalyzeStageText={reanalyzeStageText}
                          reanalyzeProgress={reanalyzeProgress}
                          onReanalyzeVersion={handleReanalyzeVersion}
                          onSetFindingVerdict={handleSetFindingVerdict}
                          onMarkAllFindingsAccurate={handleMarkAllFindingsAccurate}
                          onNotifyAuditToAgent={handleNotifyAuditToAgent}
                          readOnly={Boolean(activeTask.isShowcaseReadOnly)}
                        />
                      )}

                      {resolvedTab === 'deploy' && (
                        <DeployWorkspace
                          task={activeTask}
                          onToast={showToast}
                          readOnly={Boolean(activeTask.isShowcaseReadOnly)}
                        />
                      )}

                      {resolvedTab === 'docs' && userRole === 'admin' && (
                        <AgentLogsWorkspace
                          task={activeTask}
                          userRole={userRole}
                          onToast={showToast}
                        />
                      )}
                    </div>
                  </aside>
                )}
              </>
            );
          })()
        )}
      </div>

      {toast && (
        <div className="toast-banner" role="status" aria-live="polite">
          <CheckCircle2 size={17} style={{ color: '#6fd1a6', flexShrink: 0, marginTop: 1 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600 }}>{toast.title}</div>
            <div style={{ fontSize: 12, color: '#cbc7be', marginTop: 2 }}>{toast.detail}</div>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            style={{
              border: 'none',
              background: 'transparent',
              color: '#a8a399',
              padding: 2,
            }}
            aria-label="关闭提示"
          >
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
};
