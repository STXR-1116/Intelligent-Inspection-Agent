import React, { useMemo, useState } from 'react';
import {
  Archive,
  Cloud,
  Download,
  Copy,
  Check,
  Eye,
  EyeOff,
  FileCode2,
  ShieldCheck,
  Code2,
} from 'lucide-react';
import type { TaskItem } from '../types';
import { buildRulesYaml, exportWorkflowZip } from '../utils/zipExport';
import { copyTextToClipboard } from '../utils/agentLogMarkdown';

interface DeployWorkspaceProps {
  task: TaskItem;
  onToast: (title: string, detail: string) => void;
}

type CodeLang = 'curl' | 'python' | 'node';

function maskApiKey(key: string): string {
  if (key.length <= 12) return '••••••••••••';
  return `${key.slice(0, 10)}••••••••••••${key.slice(-4)}`;
}

function nowTimeLabel(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const DeployWorkspace: React.FC<DeployWorkspaceProps> = ({
  task,
  onToast,
}) => {
  const versions = task.versions ?? [];
  const latestVersionTag =
    versions[versions.length - 1]?.version ?? task.workflowVersion ?? 'v1';

  const [selectedVersion, setSelectedVersion] = useState<string>(latestVersionTag);
  const [previewFile, setPreviewFile] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [lastExported, setLastExported] = useState<{
    filename: string;
    at: string;
  } | null>(null);

  const [showFullKey, setShowFullKey] = useState(false);
  const [codeLang, setCodeLang] = useState<CodeLang>('curl');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const resolvedVersion = useMemo(() => {
    if (versions.length === 0) return task.workflowVersion;
    return versions.some((v) => v.version === selectedVersion)
      ? selectedVersion
      : latestVersionTag;
  }, [versions, selectedVersion, latestVersionTag, task.workflowVersion]);

  const activeVersionObj = versions.find((v) => v.version === resolvedVersion);
  const safeSlug = task.id.replace(/[^a-zA-Z0-9_-]/g, '-');
  const baseUrl =
    task.cloudDeployment?.baseUrl ??
    `https://api.inspect-agent.cloud/v1/tasks/${safeSlug}`;
  const apiKey =
    task.cloudDeployment?.apiKey ??
    `sk-insp-${safeSlug.slice(-6)}-8e41c7b902f5a3c1`;

  const flashCopied = async (id: string, text: string, label: string) => {
    const ok = await copyTextToClipboard(text);
    if (ok) {
      setCopiedKey(id);
      onToast(`已复制${label}`, text.length > 64 ? `${text.slice(0, 64)}...` : text);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === id ? null : prev));
      }, 1800);
    }
  };

  const artifactFiles = useMemo(
    () => [
      {
        name: 'workflow.json',
        desc: '6 节点编排图与参数',
        preview: JSON.stringify(
          {
            schema: 'sentinel.workflow/v1',
            version: resolvedVersion,
            task_id: task.id,
            nodes: 6,
            vlm_verify: task.ruleDetails.requireVlmVerify,
            dwell_seconds: task.ruleDetails.dwellSeconds,
          },
          null,
          2
        ),
      },
      {
        name: 'rules.yaml',
        desc: '巡检报警规则配置',
        preview: buildRulesYaml({ ...task, workflowVersion: resolvedVersion }),
      },
      {
        name: 'roi_annotations.json',
        desc: `${task.annotations.length} 处空间标注坐标`,
        preview: JSON.stringify(
          {
            coordinateSpace: 'normalized_percent_0_to_100',
            count: task.annotations.length,
            items: task.annotations,
          },
          null,
          2
        ),
      },
      {
        name: 'test_verification_report.json',
        desc: '评测与验证报告',
        preview: JSON.stringify(
          {
            version: resolvedVersion,
            primaryScoreF1: activeVersionObj?.metrics.primaryScore ?? 94.2,
            precision: activeVersionObj?.metrics.precision ?? 92.8,
            recall: activeVersionObj?.metrics.recall ?? 95.7,
          },
          null,
          2
        ),
      },
      {
        name: 'README.md',
        desc: '成果物说明文档',
        preview: `# ${task.title} (${resolvedVersion})\n\n解压压缩包后可按说明接入本地巡检推理服务。`,
      },
    ],
    [task, resolvedVersion, activeVersionObj]
  );

  const apiEndpoints = useMemo(
    () => [
      {
        id: 'ep-video',
        method: 'POST' as const,
        label: '视频巡检分析接口',
        url: `${baseUrl}/infer/video`,
        note: '传入视频 URL 或片段，返回告警时间段、抓拍图与复核结果',
      },
      {
        id: 'ep-frame',
        method: 'POST' as const,
        label: '单帧图片检测接口',
        url: `${baseUrl}/infer/frame`,
        note: '实时提交监控画面帧，返回目标框、属性及越界状态',
      },
      {
        id: 'ep-stream',
        method: 'POST' as const,
        label: 'RTSP 实时监控流订阅接口',
        url: `${baseUrl}/streams/subscribe`,
        note: '接入现场摄像头 RTSP 地址并配置告警回调 Webhook',
      },
    ],
    [baseUrl]
  );

  const apiCodeSnippet = useMemo(() => {
    const keyDisplay = showFullKey ? apiKey : maskApiKey(apiKey);
    if (codeLang === 'python') {
      return `import requests

resp = requests.post(
    "${baseUrl}/infer/video",
    headers={"Authorization": "Bearer ${keyDisplay}"},
    json={
        "video_url": "https://storage.internal/cams/b3_dock_live.mp4",
        "version": "${resolvedVersion}",
    },
    timeout=30,
)
print(resp.json())`;
    }
    if (codeLang === 'node') {
      return `const res = await fetch("${baseUrl}/infer/video", {
  method: "POST",
  headers: {
    "Authorization": "Bearer ${keyDisplay}",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    video_url: "https://storage.internal/cams/b3_dock_live.mp4",
    version: "${resolvedVersion}",
  }),
});
console.log(await res.json());`;
    }
    return `curl -X POST "${baseUrl}/infer/video" \\
  -H "Authorization: Bearer ${keyDisplay}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "video_url": "https://storage.internal/cams/b3_dock_live.mp4",
    "version": "${resolvedVersion}"
  }'`;
  }, [codeLang, baseUrl, apiKey, showFullKey, resolvedVersion]);

  const handleExportLocalZip = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const res = await exportWorkflowZip(task, { versionTag: resolvedVersion });
      setLastExported({ filename: res.filename, at: nowTimeLabel() });
      onToast(
        `已导出成果物 ${res.filename}`,
        `包含 ${res.files.length} 个交付文件，可直接用于本地部署`
      );
    } finally {
      setIsExporting(false);
    }
  };

  const activePreview = artifactFiles.find((f) => f.name === previewFile);

  return (
    <div className="deploy-workspace-root">
      {/* Compact Release Version Selector */}
      <div className="deploy-release-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span className="eval-version-chip latest">{resolvedVersion}</span>
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
            当前交付版本
          </span>
          {activeVersionObj && (
            <span className="eval-delta-pill up">
              主指标 F1 {activeVersionObj.metrics.primaryScore.toFixed(1)}%
            </span>
          )}
        </div>

        {versions.length > 0 && (
          <div className="eval-ver-quick-switch" role="group" aria-label="选择交付版本">
            {[...versions].reverse().map((v) => (
              <button
                key={v.id}
                type="button"
                className={`eval-ver-pill-btn ${v.version === resolvedVersion ? 'active' : ''}`}
                onClick={() => setSelectedVersion(v.version)}
              >
                {v.version}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 1. Local Deployment: Direct Artifact Export (.zip) */}
      <section className="panel-card deploy-section-card" aria-label="本地部署导出成果物">
        <div className="deploy-section-head">
          <div className="deploy-section-title-group">
            <span className="deploy-section-icon local">
              <Archive size={15} />
            </span>
            <div>
              <div className="panel-card-title">本地部署 · 导出成果物</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 1 }}>
                将当前版本的编排配置、规则与评测报告打包为压缩包，直接用于本地部署
              </div>
            </div>
          </div>

          <button
            type="button"
            className="primary-btn"
            style={{ height: 34, padding: '0 13px', fontSize: 12.5, whiteSpace: 'nowrap' }}
            onClick={handleExportLocalZip}
            disabled={isExporting}
          >
            <Download size={13} />
            <span>{isExporting ? '正在打包...' : '导出成果物 (.zip)'}</span>
          </button>
        </div>

        {/* Compact Clickable Artifact Chips */}
        <div className="deploy-artifact-chips">
          {artifactFiles.map((file) => {
            const isOpen = previewFile === file.name;
            return (
              <button
                key={file.name}
                type="button"
                className={`deploy-artifact-chip ${isOpen ? 'active' : ''}`}
                onClick={() => setPreviewFile(isOpen ? null : file.name)}
                title={`${file.desc}（点击预览内容）`}
              >
                <FileCode2 size={12} />
                <span className="coord-mono">{file.name}</span>
              </button>
            );
          })}
        </div>

        {activePreview && (
          <div className="deploy-file-preview">
            <div className="deploy-code-head">
              <span className="coord-mono">
                {activePreview.name} · {activePreview.desc}
              </span>
              <button
                type="button"
                className="deploy-copy-mini"
                onClick={() => setPreviewFile(null)}
              >
                收起
              </button>
            </div>
            <pre className="deploy-code-pre">{activePreview.preview}</pre>
          </div>
        )}

        {lastExported && (
          <div className="deploy-export-footnote">
            最近已于 <span className="coord-mono">{lastExported.at}</span> 导出{' '}
            <span className="coord-mono">{lastExported.filename}</span>
          </div>
        )}
      </section>

      {/* 2. Cloud Deployment: Direct API Endpoints & Call Example */}
      <section className="panel-card deploy-section-card" aria-label="云部署 API 接口">
        <div className="deploy-section-head">
          <div className="deploy-section-title-group">
            <span className="deploy-section-icon cloud">
              <Cloud size={15} />
            </span>
            <div>
              <div className="panel-card-title">云部署 · API 接口</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 1 }}>
                复制下方接口地址与调用凭证，直接集成至业务系统发起云端巡检
              </div>
            </div>
          </div>
          <span className="mini-tag coord-mono">REST · JSON</span>
        </div>

        {/* API Endpoints */}
        <div className="deploy-endpoint-list">
          {apiEndpoints.map((ep) => (
            <div key={ep.id} className="deploy-endpoint-row">
              <div className="deploy-ep-top">
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
                  <span className={`deploy-http-badge ${ep.method.toLowerCase()}`}>
                    {ep.method}
                  </span>
                  <span className="deploy-ep-label">{ep.label}</span>
                </div>
                <button
                  type="button"
                  className="deploy-copy-btn"
                  onClick={() => flashCopied(ep.id, ep.url, ep.label + '地址')}
                >
                  {copiedKey === ep.id ? <Check size={11} /> : <Copy size={11} />}
                  <span>{copiedKey === ep.id ? '已复制' : '复制地址'}</span>
                </button>
              </div>
              <div className="deploy-ep-url coord-mono">{ep.url}</div>
              <div className="deploy-ep-note">{ep.note}</div>
            </div>
          ))}
        </div>

        {/* API Key Strip */}
        <div className="deploy-apikey-bar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0, flex: 1 }}>
            <ShieldCheck size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <span style={{ fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap' }}>
              API Key
            </span>
            <code className="deploy-apikey-val">
              {showFullKey ? apiKey : maskApiKey(apiKey)}
            </code>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
            <button
              type="button"
              className="mini-action-btn"
              style={{ height: 26 }}
              onClick={() => setShowFullKey((v) => !v)}
              title={showFullKey ? '隐藏密钥' : '明文显示密钥'}
              aria-label={showFullKey ? '隐藏密钥' : '显示密钥'}
            >
              {showFullKey ? <EyeOff size={12} /> : <Eye size={12} />}
            </button>
            <button
              type="button"
              className="mini-action-btn"
              style={{ height: 26, display: 'inline-flex', alignItems: 'center', gap: 4 }}
              onClick={() => flashCopied('api-key', apiKey, 'API Key')}
            >
              {copiedKey === 'api-key' ? <Check size={11} /> : <Copy size={11} />}
              <span>{copiedKey === 'api-key' ? '已复制' : '复制'}</span>
            </button>
          </div>
        </div>

        {/* Clean Multi-Language API Snippet */}
        <div className="deploy-code-box">
          <div className="deploy-code-head">
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Code2 size={12} />
              <span>调用示例</span>
              <div className="deploy-lang-tabs" role="tablist">
                {(['curl', 'python', 'node'] as CodeLang[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    role="tab"
                    aria-selected={codeLang === lang}
                    className={`deploy-lang-tab ${codeLang === lang ? 'active' : ''}`}
                    onClick={() => setCodeLang(lang)}
                  >
                    {lang === 'curl' ? 'cURL' : lang === 'python' ? 'Python' : 'Node.js'}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              className="deploy-copy-mini"
              onClick={() => flashCopied('api-code', apiCodeSnippet, '调用示例代码')}
            >
              {copiedKey === 'api-code' ? <Check size={11} /> : <Copy size={11} />}
              <span>{copiedKey === 'api-code' ? '已复制' : '复制代码'}</span>
            </button>
          </div>
          <pre className="deploy-code-pre">{apiCodeSnippet}</pre>
        </div>
      </section>
    </div>
  );
};
