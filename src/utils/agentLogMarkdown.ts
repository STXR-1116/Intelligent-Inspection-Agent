import type { TaskItem } from '../types';
import { TASK_STATUS_META } from './taskStatus';
import { formatSec } from './zipExport';

export type AgentLogScope = 'full' | 'trace' | 'versions';

export function buildAgentLogMarkdown(
  task: TaskItem,
  scope: AgentLogScope = 'full'
): string {
  const statusLabel = TASK_STATUS_META[task.stage]?.label ?? task.stage;
  const versions = task.versions ?? [];
  const latestVer = versions[versions.length - 1];
  const lines: string[] = [];

  lines.push(`# 智能巡检Agent 执行日志 · ${task.title}`);
  lines.push('');
  lines.push(
    `> 权限级别：\`管理员排查日志\` · 任务 ID：\`${task.id}\` · 当前版本：\`${task.workflowVersion}\` · 生成时间：\`${new Date().toISOString().slice(0, 19).replace('T', ' ')}\``
  );
  lines.push('');

  // Section 1: Metadata & Rule Parameters
  if (scope === 'full') {
    lines.push('## 1. 任务元信息与规则快照');
    lines.push('');
    lines.push('| 字段 | 当前值 |');
    lines.push('| --- | --- |');
    lines.push(`| 任务名称 | ${task.title} |`);
    lines.push(`| 业务类别 | ${task.sceneTag} |`);
    lines.push(`| 创建者 | ${task.creatorName} (\`${task.creatorId}\`) |`);
    lines.push(`| 当前状态 | ${statusLabel} |`);
    lines.push(`| 巡检目标 | ${task.inspectionGoal} |`);
    lines.push(`| 核心触发口径 | ${task.ruleDetails.triggerMode} |`);
    lines.push(
      `| 运行参数 | 停留 ≥ ${task.ruleDetails.dwellSeconds}s · 置信度 ≥ ${task.ruleDetails.confidenceThreshold} · 冷却 ${task.ruleDetails.cooldownSeconds}s · VLM 复核：${task.ruleDetails.requireVlmVerify ? '开启' : '关闭'} |`
    );
    lines.push(
      `| 云部署状态 | ${
        task.cloudDeployment?.status === 'running'
          ? `运行中（${task.cloudDeployment.deployedVersion} · \`${task.cloudDeployment.baseUrl}\`）`
          : task.cloudDeployment?.status === 'paused'
            ? `已暂停（${task.cloudDeployment.deployedVersion}）`
            : '尚未云部署'
      } |`
    );
    lines.push('');

    // Section 2: Plan Steps
    lines.push('## 2. Agent 执行计划追踪');
    lines.push('');
    task.planSteps.forEach((step, idx) => {
      const mark = step.status === 'done' ? 'x' : ' ';
      const stateTag =
        step.status === 'done'
          ? '已完成'
          : step.status === 'active'
            ? '进行中'
            : step.status === 'error'
              ? '异常'
              : '待执行';
      lines.push(`- [${mark}] **Step ${idx + 1} · ${step.title}**（${stateTag}）：${step.detail}`);
    });
    lines.push('');
  }

  // Section 3: Reasoning & Tool-Call Trace
  if (scope === 'full' || scope === 'trace') {
    lines.push(
      scope === 'full'
        ? '## 3. Agent 思维链与工具调用日志（排查核心）'
        : '## Agent 思维链与工具调用日志（仅 Trace）'
    );
    lines.push('');

    let turnIdx = 0;
    task.messages.forEach((msg) => {
      turnIdx += 1;
      const roleTag = msg.role === 'user' ? 'USER' : 'AGENT';
      lines.push(
        `### [${msg.timestamp}] Turn #${turnIdx} · ${roleTag}${msg.interrupted ? '（已手动中断）' : ''}`
      );
      lines.push('');

      if (msg.attachments && msg.attachments.length > 0) {
        lines.push(
          `- **附带输入**：${msg.attachments.map((a) => `\`${a.name}\`（${a.meta}）`).join('、')}`
        );
      }

      if (msg.thinkingSteps && msg.thinkingSteps.length > 0) {
        lines.push(
          `- **内部推理与工具调用**（共 ${msg.thinkingSteps.length} 步${
            msg.thinkingDurationLabel ? ` · 耗时 ${msg.thinkingDurationLabel}` : ''
          }）：`
        );
        msg.thinkingSteps.forEach((st, idx) => {
          const kindTag = st.kind === 'tool_call' ? `TOOL \`${st.toolName ?? 'tool'}\`` : 'REASON';
          const latency = st.latencyMs ? ` (${st.latencyMs}ms)` : '';
          lines.push(
            `  ${idx + 1}. **[${kindTag}${latency}]** ${st.title} — ${st.detail}`
          );
          if (st.inputJson) {
            lines.push('     ```json');
            lines.push(`     // IN: ${st.inputJson}`);
            if (st.outputJson) {
              lines.push(`     // OUT: ${st.outputJson}`);
            }
            lines.push('     ```');
          }
        });
      }

      const condensedText = msg.text.replace(/\n+/g, ' ').trim();
      lines.push(`- **消息正文**：${condensedText}`);
      lines.push('');
    });
  }

  // Section 4: Version Evolution & Audit Review Records
  if (scope === 'full' || scope === 'versions') {
    lines.push(
      scope === 'full'
        ? '## 4. 版本演进、主指标与复核记录'
        : '## 版本演进、主指标与复核记录'
    );
    lines.push('');

    if (versions.length > 0) {
      lines.push('| 版本 | 生成时间 | 视频数 | 主指标 F1 | 准确率 | 召回率 | 误报频次 | 生成来源 |');
      lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
      versions.forEach((v) => {
        lines.push(
          `| \`${v.version}\` | ${v.createdAt} | ${v.videos.length} 段 | **${v.metrics.primaryScore.toFixed(
            1
          )}%** | ${v.metrics.precision.toFixed(1)}% | ${v.metrics.recall.toFixed(1)}% | ${
            v.metrics.fpPerHour
          }/h | ${v.triggerSummary} |`
        );
      });
      lines.push('');

      if (latestVer) {
        lines.push(`### 最新版本 \`${latestVer.version}\` Agent 分析与人工复核明细`);
        lines.push('');
        lines.push(`> ${latestVer.agentSummary}`);
        lines.push('');
        latestVer.auditFindings.forEach((f, idx) => {
          const verdictText =
            f.verdict === 'accurate'
              ? '✅ 对（准确）'
              : f.verdict === 'wrong'
                ? `❌ 错（有误${f.wrongReason ? ` · 原因：${f.wrongReason}` : ' · 未填原因'}）`
                : '⏳ 待复核';
          lines.push(
            `${idx + 1}. **[${f.categoryLabel}] ${f.title}**（\`${f.videoName}\` ${formatSec(
              f.startSec
            )}–${formatSec(f.endSec)} · 复核：${verdictText}）`
          );
          lines.push(`   - Agent 结论：${f.agentConclusion}`);
        });
        lines.push('');
      }
    } else {
      lines.push('_当前任务暂无版本评测记录。_');
      lines.push('');
    }
  }

  // Section 5: Latest Effect Test Run & Confirmations
  if (scope === 'full' && task.testRun) {
    lines.push('## 5. 最近一次效果测试与人工确认');
    lines.push('');
    lines.push(
      `- **测试视频**：\`${task.testRun.videoName}\`（时长 ${formatSec(
        task.testRun.durationSec
      )} · 运行于 ${task.testRun.ranAt}）`
    );
    lines.push(
      `- **命中统计**：模型报警 ${task.testRun.alerts.length} 段 · VLM 过滤误报 ${
        task.testRun.filteredFalsePositives
      } 次 · 人工真值 ${task.testRun.groundTruths?.length ?? 0} 条`
    );
    if (task.testRun.reviewSubmittedAt) {
      lines.push(`- **确认回传**：已于 \`${task.testRun.reviewSubmittedAt}\` 打包发送给 Agent`);
    }
    lines.push('');
    task.testRun.alerts.forEach((al, idx) => {
      const fb =
        al.feedback === 'accurate'
          ? '对（准确）'
          : al.feedback === 'false_positive'
            ? `错（误报${al.wrongReason ? ` · ${al.wrongReason}` : ''}）`
            : '待确认';
      lines.push(
        `${idx + 1}. \`${formatSec(al.startSec)}–${formatSec(al.endSec)}\` **${al.title}**（置信度 ${(
          al.confidence * 100
        ).toFixed(1)}% · 确认结果：${fb}）`
      );
    });
    lines.push('');
  }

  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function downloadMarkdownFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
