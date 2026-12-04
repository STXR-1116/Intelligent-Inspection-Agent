import type { PlanStep, TaskItem } from '../types';

const FIXED_SIX_TEMPLATES: Array<{
  key: string;
  title: string;
  defaultDetail: string;
  doneDuration: string;
  elapsedDuration: string;
  remainingDuration: string;
  estimatedDuration: string;
}> = [
  {
    key: 'inspect-data',
    title: '看数据',
    defaultDetail: '解析任务需求描述、抽帧读取视频素材并校验真值区间',
    doneDuration: '38s',
    elapsedDuration: '21s',
    remainingDuration: '18s',
    estimatedDuration: '40s',
  },
  {
    key: 'confirm-criteria',
    title: '看图确认判据',
    defaultDetail: '结合关键帧确认触发口径、停留阈值与空间警戒区 / 忽略区',
    doneDuration: '1m 12s',
    elapsedDuration: '45s',
    remainingDuration: '30s',
    estimatedDuration: '1m 15s',
  },
  {
    key: 'build-and-run',
    title: '搭流程并跑',
    defaultDetail: '编排多节点视觉巡检工作流并对测试视频完成试跑推理',
    doneDuration: '1m 46s',
    elapsedDuration: '54s',
    remainingDuration: '50s',
    estimatedDuration: '1m 45s',
  },
  {
    key: 'user-confirm',
    title: '用户确认结果',
    defaultDetail: '用户在「试跑」与「评测与复核」中核验命中结果并反馈误报',
    doneDuration: '2m 05s',
    elapsedDuration: '1m 10s',
    remainingDuration: '55s',
    estimatedDuration: '2m 00s',
  },
  {
    key: 'refine',
    title: '改正',
    defaultDetail: '依据人工确认结果与补充说明调优阈值、掩码与 VLM 排误策略',
    doneDuration: '1m 18s',
    elapsedDuration: '36s',
    remainingDuration: '42s',
    estimatedDuration: '1m 20s',
  },
  {
    key: 'deliver',
    title: '交付',
    defaultDetail: '锁定 Agent 优选最佳方案并封装离线部署成果包（.zip）',
    doneDuration: '24s',
    elapsedDuration: '12s',
    remainingDuration: '15s',
    estimatedDuration: '25s',
  },
];

/**
 * Normalizes any task's execution plan into the canonical 6-step inspection workflow:
 * 看数据 -> 看图确认判据 -> 搭流程并跑 -> 用户确认结果 -> 改正 -> 交付
 * with per-step completion duration, elapsed + remaining time, or estimated duration.
 */
export function buildCanonicalSixPlanSteps(task: TaskItem): PlanStep[] {
  let activeIndex = 1; // 0..5, or 6 meaning all 6 steps done
  let errorAtIndex = -1;

  if (task.id === 'task-full-showcase' || task.isShowcaseReadOnly) {
    activeIndex = 6; // All 6 steps completed
  } else if (task.stage === 'not_started' || task.stage === 'queued') {
    activeIndex = 0;
  } else if (task.stage === 'error') {
    activeIndex = 2;
    errorAtIndex = 2;
  } else if (task.testRun?.reviewSubmittedAt) {
    activeIndex = 4; // User confirmed -> refining
  } else if (task.testRun) {
    activeIndex = 3; // Waiting for user confirmation of trial results
  } else if (task.workflowReady) {
    activeIndex = 2; // Building & running
  } else {
    activeIndex = 1; // Confirming visual criteria on keyframes
  }

  return FIXED_SIX_TEMPLATES.map((tpl, idx) => {
    let status: PlanStep['status'] = 'pending';
    if (errorAtIndex === idx) {
      status = 'error';
    } else if (idx < activeIndex) {
      status = 'done';
    } else if (idx === activeIndex && activeIndex < 6) {
      status = 'active';
    }

    return {
      id: `${task.id}-${tpl.key}`,
      title: tpl.title,
      detail: tpl.defaultDetail,
      status,
      completedDuration: status === 'done' ? tpl.doneDuration : undefined,
      elapsedDuration: status === 'active' || status === 'error' ? tpl.elapsedDuration : undefined,
      remainingDuration: status === 'active' ? tpl.remainingDuration : undefined,
      estimatedDuration: status === 'pending' ? tpl.estimatedDuration : undefined,
    };
  });
}
