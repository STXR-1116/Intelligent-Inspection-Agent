import JSZip from 'jszip';
import type { TaskItem, WorkflowNode, WorkflowEdge } from '../types';

export function buildWorkflowGraph(task: TaskItem): {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
} {
  const roiCount = task.annotations.filter((a) => a.kind === 'roi').length;
  const ignoreCount = task.annotations.filter((a) => a.kind === 'ignore').length;
  const targetCount = task.annotations.filter((a) => a.kind === 'target').length;

  const nodes: WorkflowNode[] = [
    {
      id: 'node-ingest',
      step: 1,
      category: 'input',
      title: '视频流接入与抽帧',
      subtitle: 'RTSP / MP4',
      summary: `采样 5 FPS · 来源 ${task.sampleVideoName}`,
      x: 18,
      y: 14,
      params: {
        sampleFps: 5,
        resolution: '1920x1080',
        decoder: 'Hardware H.264',
        bufferSeconds: 15,
      },
    },
    {
      id: 'node-detect',
      step: 2,
      category: 'detect',
      title: '视觉目标与属性检测',
      subtitle: 'Detector + Attrs',
      summary: `置信度 ≥ ${task.ruleDetails.confidenceThreshold.toFixed(2)} · 含 ${targetCount} 类参考目标`,
      x: 326,
      y: 14,
      params: {
        model: 'Sentinel-Det-v4.2',
        confidenceThreshold: task.ruleDetails.confidenceThreshold,
        classes: task.ruleDetails.triggerMode,
        tracker: 'ByteTrack-ReID',
      },
    },
    {
      id: 'node-roi',
      step: 3,
      category: 'spatial',
      title: '空间区域 ROI 判定',
      subtitle: 'Spatial Filter',
      summary: `${roiCount} 个警戒区 · ${ignoreCount} 个忽略掩码`,
      x: 18,
      y: 172,
      params: {
        roiZoneCount: roiCount,
        ignoreMaskCount: ignoreCount,
        overlapRatio: 0.35,
        anchorPoint: 'foot_center',
      },
    },
    {
      id: 'node-temporal',
      step: 4,
      category: 'temporal',
      title: '时序停留与冷却控制',
      subtitle: 'State Machine',
      summary: `持续 ≥ ${task.ruleDetails.dwellSeconds}s · 冷却 ${task.ruleDetails.cooldownSeconds}s`,
      x: 326,
      y: 172,
      params: {
        dwellSeconds: task.ruleDetails.dwellSeconds,
        cooldownSeconds: task.ruleDetails.cooldownSeconds,
        gapToleranceSec: 1.5,
        mergeWindowSec: 8,
      },
    },
    {
      id: 'node-vlm',
      step: 5,
      category: 'verify',
      title: '多模态二次复核',
      subtitle: 'VLM Gate',
      summary: task.ruleDetails.requireVlmVerify
        ? '已开启 · 过滤光影遮挡与合规作业'
        : '已关闭 · 仅使用规则引擎直出',
      x: 18,
      y: 330,
      params: {
        enabled: task.ruleDetails.requireVlmVerify,
        model: 'Vision-Verifier-2.5',
        cropPadding: '18%',
        maxLatencyMs: 650,
      },
    },
    {
      id: 'node-alert',
      step: 6,
      category: 'output',
      title: '告警证据打包与推送',
      subtitle: 'Clip & Webhook',
      summary: `输出截图 + 片段 · ${task.ruleDetails.alertChannels.join(' / ')}`,
      x: 326,
      y: 330,
      params: {
        snapshotFormat: 'JPEG 90%',
        clipPreRollSec: 4,
        clipPostRollSec: 6,
        channels: task.ruleDetails.alertChannels.join(', '),
      },
    },
  ];

  const edges: WorkflowEdge[] = [
    { id: 'e1', from: 'node-ingest', to: 'node-detect', label: '帧序列' },
    { id: 'e2', from: 'node-detect', to: 'node-roi', label: 'BBox 轨迹' },
    { id: 'e3', from: 'node-detect', to: 'node-temporal', label: 'Track ID' },
    { id: 'e4', from: 'node-roi', to: 'node-vlm', label: '命中事件' },
    { id: 'e5', from: 'node-temporal', to: 'node-vlm', label: '超时触发' },
    { id: 'e6', from: 'node-vlm', to: 'node-alert', label: '复核通过' },
  ];

  return { nodes, edges };
}

export function buildRulesYaml(task: TaskItem): string {
  const rois = task.annotations
    .map(
      (a) =>
        `  - id: ${a.id}\n    kind: ${a.kind}\n    label: "${a.label}"\n    frame: ${a.frameId}\n    bbox_pct: [${a.x.toFixed(1)}, ${a.y.toFixed(1)}, ${a.w.toFixed(1)}, ${a.h.toFixed(1)}]`
    )
    .join('\n');

  return `# 智能巡检Agent Alert Workflow Specification
version: "${task.workflowVersion}"
task_id: "${task.id}"
name: "${task.title}"
scene: "${task.sceneTag}"

rule:
  trigger_mode: "${task.ruleDetails.triggerMode}"
  dwell_seconds: ${task.ruleDetails.dwellSeconds}
  confidence_threshold: ${task.ruleDetails.confidenceThreshold}
  cooldown_seconds: ${task.ruleDetails.cooldownSeconds}
  vlm_second_pass: ${task.ruleDetails.requireVlmVerify}
  channels:
${task.ruleDetails.alertChannels.map((c) => `    - "${c}"`).join('\n')}

annotations:
${rois || '  []'}
`;
}

export async function exportWorkflowZip(
  task: TaskItem,
  options?: { versionTag?: string; targetProfile?: 'docker' | 'edge' | 'python' }
): Promise<{
  filename: string;
  files: string[];
}> {
  const versionTag = options?.versionTag ?? task.workflowVersion;
  const targetProfile = options?.targetProfile ?? 'docker';
  const zip = new JSZip();
  const graph = buildWorkflowGraph(task);
  const yamlText = buildRulesYaml({ ...task, workflowVersion: versionTag });

  const workflowJson = {
    schema: 'sentinel.workflow/v1',
    version: versionTag,
    targetProfile,
    exportedAt: new Date().toISOString(),
    task: {
      id: task.id,
      title: task.title,
      scene: task.sceneTag,
      sampleVideo: task.sampleVideoName,
      businessRuleBrief: task.ruleDocumentText,
    },
    ruleParameters: task.ruleDetails,
    graph,
  };

  const annotationsJson = {
    taskId: task.id,
    version: versionTag,
    coordinateSpace: 'normalized_percent_0_to_100',
    count: task.annotations.length,
    items: task.annotations,
  };

  const dockerComposeYml = `version: "3.9"
services:
  inspect-agent-runtime:
    image: registry.inspect-agent.local/runtime:${versionTag}-${targetProfile}
    container_name: inspect-${task.id}
    restart: unless-stopped
    ports:
      - "8080:8080"
    volumes:
      - ./workflow.json:/app/config/workflow.json:ro
      - ./rules.yaml:/app/config/rules.yaml:ro
      - ./roi_annotations.json:/app/config/roi_annotations.json:ro
    environment:
      - TASK_ID=${task.id}
      - WORKFLOW_VERSION=${versionTag}
      - VLM_VERIFY=${task.ruleDetails.requireVlmVerify ? 'true' : 'false'}
`;

  const testReportJson = task.testRun
    ? {
        runId: task.testRun.id,
        testVideo: task.testRun.videoName,
        durationSeconds: task.testRun.durationSec,
        ranAt: task.testRun.ranAt,
        summary: {
          alertCount: task.testRun.alerts.length,
          filteredFalsePositives: task.testRun.filteredFalsePositives,
          avgConfidence: task.testRun.avgConfidence,
        },
        alerts: task.testRun.alerts.map((a) => ({
          id: a.id,
          interval: `${formatSec(a.startSec)} - ${formatSec(a.endSec)}`,
          startSec: a.startSec,
          endSec: a.endSec,
          severity: a.severity,
          title: a.title,
          message: a.message,
          ruleNode: a.ruleNodeLabel,
          confidence: a.confidence,
          feedback: a.feedback ?? 'unreviewed',
          wrongReason: a.wrongReason,
        })),
      }
    : { status: 'not_tested_yet', alerts: [] };

  const readmeMd = `# ${task.title} (${versionTag})

本离线交付压缩包由 **智能巡检Agent** 自动生成，可直接用于本地容器 / 边缘设备部署。

## 包含文件
- \`workflow.json\`：完整的 6 节点有向无环图编排定义与参数
- \`rules.yaml\`：人类可读的巡检报警规则配置清单
- \`roi_annotations.json\`：经确认的警戒区、目标示例与忽略区域归一化坐标
- \`test_verification_report.json\`：测试视频验证区间、置信度与人工复核报告
- \`docker-compose.yml\`：本地一键拉起推理服务编排文件（目标环境：${targetProfile}）

## 本地快速启动
\`\`\`bash
unzip ${task.id}-${versionTag}-workflow.zip -d inspect-${versionTag}
cd inspect-${versionTag}
docker compose up -d
curl http://127.0.0.1:8080/health
\`\`\`

## 规则摘要
- **触发条件**：${task.ruleDetails.triggerMode}
- **持续停留阈值**：≥ ${task.ruleDetails.dwellSeconds} 秒
- **检测置信度**：≥ ${task.ruleDetails.confidenceThreshold}
- **告警冷却时间**：${task.ruleDetails.cooldownSeconds} 秒
- **多模态复核**：${task.ruleDetails.requireVlmVerify ? '开启' : '关闭'}
- **推送渠道**：${task.ruleDetails.alertChannels.join('、')}
`;

  zip.file('workflow.json', JSON.stringify(workflowJson, null, 2));
  zip.file('rules.yaml', yamlText);
  zip.file('roi_annotations.json', JSON.stringify(annotationsJson, null, 2));
  zip.file('test_verification_report.json', JSON.stringify(testReportJson, null, 2));
  zip.file('docker-compose.yml', dockerComposeYml);
  zip.file('README.md', readmeMd);

  const blob = await zip.generateAsync({ type: 'blob' });
  const safeSlug = task.id.replace(/[^a-zA-Z0-9_-]/g, '-');
  const filename = `${safeSlug}-${versionTag}-deploy.zip`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return {
    filename,
    files: [
      'workflow.json',
      'rules.yaml',
      'roi_annotations.json',
      'test_verification_report.json',
      'docker-compose.yml',
      'README.md',
    ],
  };
}

export function formatSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
