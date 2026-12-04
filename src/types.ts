export type TaskStage =
  | 'not_started'
  | 'queued'
  | 'working'
  | 'pending_confirm'
  | 'stopped'
  | 'error';

export type TaskGroupBy = 'createdAt' | 'category' | 'status' | 'creator';

export interface CurrentUser {
  id: string;
  name: string;
  role: UserRole;
  title: string;
}

export type WorkspaceTab = 'annotate' | 'workflow' | 'test' | 'review' | 'deploy' | 'docs';

export type AnnotationKind = 'roi' | 'target' | 'ignore';

export type UserRole = 'admin' | 'member';

export type CategoryMode = 'manual' | 'agent_auto';

export type MediaSourceMode = 'local' | 'url';

export interface GroundTruthSegment {
  id: string;
  startSec: number;
  endSec: number;
  label: string;
  polarity: 'positive' | 'negative';
  note: string;
  bbox?: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
}

export interface MediaAssetItem {
  id: string;
  name: string;
  sourceType: MediaSourceMode;
  url?: string;
  previewPoster: string;
  durationSec: number;
  sizeLabel: string;
  segments: GroundTruthSegment[];
  originLabel?: '本地上传' | '平台视频库';
}

export interface NewTaskDraftPayload {
  title: string;
  requirementText: string;
  requirementFile?: {
    name: string;
    sizeLabel: string;
    extractedPreview?: string;
  };
  categoryMode: CategoryMode;
  sceneTag: string;
  isCustomCategory?: boolean;
  mediaSourceMode: MediaSourceMode;
  mediaAssets: MediaAssetItem[];
  groundTruthFileName?: string;
  supplementNotes: string;
}

export interface AnnotationBox {
  id: string;
  frameId: string;
  label: string;
  kind: AnnotationKind;
  /** Normalized percentages 0..100 */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface VideoFrame {
  id: string;
  timeSec: number;
  timeLabel: string;
  title: string;
  src: string;
  cameraLabel: string;
}

export interface RuleOptionItem {
  id: string;
  label: string;
  hint?: string;
}

export interface RuleOptionGroup {
  id: string;
  title: string;
  description: string;
  options: RuleOptionItem[];
  selectedId: string;
}

export interface RuleDetailState {
  dwellSeconds: number;
  triggerMode: string;
  confidenceThreshold: number;
  cooldownSeconds: number;
  requireVlmVerify: boolean;
  alertChannels: string[];
}

export interface WorkflowNode {
  id: string;
  step: number;
  category: 'input' | 'detect' | 'spatial' | 'temporal' | 'verify' | 'output';
  title: string;
  subtitle: string;
  summary: string;
  x: number;
  y: number;
  params: Record<string, string | number | boolean>;
}

export interface WorkflowEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface AlertInterval {
  id: string;
  startSec: number;
  endSec: number;
  severity: 'high' | 'medium';
  title: string;
  message: string;
  ruleNodeId: string;
  ruleNodeLabel: string;
  confidence: number;
  frameSrc: string;
  bbox: {
    x: number;
    y: number;
    w: number;
    h: number;
    label: string;
  };
  feedback?: 'accurate' | 'false_positive';
  wrongReason?: string;
}

export interface TestRunResult {
  id: string;
  videoName: string;
  videoUrl?: string;
  durationSec: number;
  ranAt: string;
  filteredFalsePositives: number;
  avgConfidence: number;
  alerts: AlertInterval[];
  groundTruths?: GroundTruthSegment[];
  reviewSubmittedAt?: string;
}

export interface ThinkingStep {
  id?: string;
  kind?: 'reasoning' | 'tool_call';
  title: string;
  detail: string;
  status: 'done' | 'active' | 'error';
  toolName?: string;
  latencyMs?: number;
  inputJson?: string;
  outputJson?: string;
}

export interface ChatImageItem {
  id: string;
  src: string;
  title: string;
  timeLabel?: string;
  caption?: string;
  bbox?: {
    x: number;
    y: number;
    w: number;
    h: number;
    label: string;
    kind?: 'roi' | 'target' | 'ignore';
  };
}

export interface PlanStep {
  id: string;
  title: string;
  detail: string;
  status: 'done' | 'active' | 'pending' | 'error';
  completedDuration?: string;
  elapsedDuration?: string;
  remainingDuration?: string;
  estimatedDuration?: string;
}

export interface QueuedMessage {
  id: string;
  text: string;
  createdAt: string;
  attachment?: {
    name: string;
    type: 'video' | 'rule' | 'image';
    url?: string;
  };
}

export interface MessageAttachment {
  name: string;
  type: 'video' | 'rule' | 'image';
  meta: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'agent';
  timestamp: string;
  text: string;
  interrupted?: boolean;
  thinkingDurationLabel?: string;
  thinkingSteps?: ThinkingStep[];
  attachments?: MessageAttachment[];
  images?: ChatImageItem[];
  ruleControl?: {
    controlId: string;
    submitted: boolean;
    customAnswer?: string;
    groups: RuleOptionGroup[];
  };
  quickQuestion?: {
    questionId: string;
    prompt: string;
    allowCustom?: boolean;
    options: Array<{ id: string; label: string; hint?: string }>;
    answeredId?: string;
    answeredText?: string;
  };
  annotationSummary?: {
    count: number;
    labels: string[];
    frameSrc: string;
  };
  annotationPrompt?: {
    title: string;
    summary: string;
    targetLabel?: string;
    completed?: boolean;
    mediaKind?: 'image' | 'video';
  };
  toolCallout?: {
    tab: WorkspaceTab;
    action?: 'open_tab' | 'upload_trial_video';
    badge?: string;
    title: string;
    summary: string;
    ctaLabel: string;
    adminOnly?: boolean;
  };
  suggestedNextSteps?: Array<{
    id: string;
    label: string;
    prompt?: string;
    targetTab?: WorkspaceTab;
  }>;
  workflowCard?: {
    version: string;
    nodeCount: number;
    title?: string;
    badge?: string;
    ctaLabel?: string;
    summary: string;
  };
  testSummaryCard?: {
    videoName: string;
    alertCount: number;
    title?: string;
    badge?: string;
    summary?: string;
    ctaLabel?: string;
    intervals: Array<{
      alertId: string;
      label: string;
      severity: 'high' | 'medium';
    }>;
  };
}

export interface EvalVideoEntry {
  id: string;
  name: string;
  sourceStage: 'created' | 'chat_supplement';
  sourceNote: string;
  videoUrl?: string;
  posterSrc: string;
  durationSec: number;
  alerts: AlertInterval[];
  groundTruths?: GroundTruthSegment[];
}

export interface AgentAuditFinding {
  id: string;
  videoId: string;
  videoName: string;
  startSec: number;
  endSec: number;
  category: 'hit_confirm' | 'generalization' | 'fp_suppressed' | 'tuning_advice';
  categoryLabel: string;
  title: string;
  agentConclusion: string;
  evidenceDetail: string;
  confidence: number;
  frameSrc: string;
  bbox?: {
    x: number;
    y: number;
    w: number;
    h: number;
    label: string;
  };
  verdict?: 'accurate' | 'wrong';
  wrongReason?: string;
}

export interface TaskVersionMetrics {
  /** Primary metric F1 score (0..100) */
  primaryScore: number;
  precision: number;
  recall: number;
  fpPerHour: number;
  avgLatencyMs: number;
}

export interface TaskVersion {
  id: string;
  version: string;
  createdAt: string;
  triggerType: 'initial' | 'chat_video' | 'rule_tune';
  triggerSummary: string;
  addedVideoName?: string;
  metrics: TaskVersionMetrics;
  videos: EvalVideoEntry[];
  agentSummary: string;
  analyzedAt: string;
  auditFindings: AgentAuditFinding[];
  reviewNotifiedAt?: string;
}

export interface CloudDeploymentInfo {
  status: 'running' | 'paused' | 'not_deployed';
  deployedVersion: string;
  region: string;
  replicas: number;
  baseUrl: string;
  apiKey: string;
  deployedAt: string;
  avgLatencyMs: number;
}

export interface TaskItem {
  id: string;
  title: string;
  inspectionGoal: string;
  sceneTag: string;
  stage: TaskStage;
  queueAheadCount?: number;
  planSteps: PlanStep[];
  creatorId: string;
  creatorName: string;
  createdAtIso: string;
  createdBucket: 'today' | 'yesterday' | 'week' | 'earlier';
  pinned?: boolean;
  isShowcaseReadOnly?: boolean;
  errorReason?: string;
  updatedAt: string;
  sampleVideoName: string;
  sampleVideoUrl?: string;
  sampleDurationSec: number;
  ruleDocumentText: string;
  frames: VideoFrame[];
  activeFrameId: string;
  annotations: AnnotationBox[];
  ruleDetails: RuleDetailState;
  workflowVersion: string;
  workflowReady: boolean;
  testMediaSourceMode?: MediaSourceMode;
  testMediaAssets?: MediaAssetItem[];
  testGroundTruthFileName?: string;
  testRun: TestRunResult | null;
  versions?: TaskVersion[];
  cloudDeployment?: CloudDeploymentInfo;
  messages: ChatMessage[];
}
