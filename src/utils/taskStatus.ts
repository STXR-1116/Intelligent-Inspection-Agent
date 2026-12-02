import type { CurrentUser, TaskStage } from '../types';

export const DEMO_USERS: Record<'admin' | 'member', CurrentUser> = {
  admin: {
    id: 'user-zhang',
    name: '张三',
    role: 'admin',
    title: '系统管理员',
  },
  member: {
    id: 'user-li',
    name: '李四',
    role: 'member',
    title: '普通用户',
  },
};

export interface TaskStatusMeta {
  key: TaskStage;
  label: string;
  shortHint: string;
  order: number;
}

export const TASK_STATUS_META: Record<TaskStage, TaskStatusMeta> = {
  pending_confirm: {
    key: 'pending_confirm',
    label: '待确认',
    shortHint: '等待人工确认规则细节或标注',
    order: 1,
  },
  working: {
    key: 'working',
    label: '工作中',
    shortHint: 'Agent 正在解析或执行编排',
    order: 2,
  },
  queued: {
    key: 'queued',
    label: '排队中',
    shortHint: '等待视觉算力队列调度',
    order: 3,
  },
  error: {
    key: 'error',
    label: '出错了',
    shortHint: '视频解码或规则执行异常',
    order: 4,
  },
  not_started: {
    key: 'not_started',
    label: '未开始',
    shortHint: '任务已创建，尚未启动分析',
    order: 5,
  },
  stopped: {
    key: 'stopped',
    label: '已停止',
    shortHint: '已手动终止或归档停止',
    order: 6,
  },
};

export function formatTaskStatusLabel(stage: TaskStage, queueAheadCount?: number): string {
  if (stage === 'queued' && typeof queueAheadCount === 'number' && queueAheadCount > 0) {
    return `排队中（前面 ${queueAheadCount} 个）`;
  }
  return TASK_STATUS_META[stage].label;
}

export const CREATED_BUCKET_LABELS: Record<
  'today' | 'yesterday' | 'week' | 'earlier',
  { label: string; order: number }
> = {
  today: { label: '今天', order: 1 },
  yesterday: { label: '昨天', order: 2 },
  week: { label: '近 7 天', order: 3 },
  earlier: { label: '更早', order: 4 },
};

/**
 * Lightweight fuzzy match: supports both direct substring, multi-token match,
 * and ordered character subsequence matching (e.g. "b3帽" -> "B3 装卸区禁入与未戴安全帽报警").
 */
export function fuzzyMatchScore(query: string, fields: string[]): number {
  const clean = query.trim().toLowerCase();
  if (!clean) return 1;

  const haystack = fields.join(' ').toLowerCase();
  const compactHay = haystack.replace(/\s+/g, '');

  // 1. Exact substring hit gets highest score
  if (haystack.includes(clean) || compactHay.includes(clean.replace(/\s+/g, ''))) {
    return 100;
  }

  // 2. Space-separated tokens all present
  const tokens = clean.split(/\s+/).filter(Boolean);
  if (tokens.length > 1 && tokens.every((t) => haystack.includes(t))) {
    return 80;
  }

  // 3. Ordered character subsequence match across compact text
  const compactQuery = clean.replace(/\s+/g, '');
  let qi = 0;
  let consecutive = 0;
  let maxConsecutive = 0;
  for (let hi = 0; hi < compactHay.length && qi < compactQuery.length; hi += 1) {
    if (compactHay[hi] === compactQuery[qi]) {
      qi += 1;
      consecutive += 1;
      if (consecutive > maxConsecutive) maxConsecutive = consecutive;
    } else {
      consecutive = 0;
    }
  }
  if (qi === compactQuery.length) {
    return 40 + maxConsecutive * 5;
  }

  return 0;
}
