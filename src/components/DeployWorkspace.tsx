import React, { useMemo, useState } from 'react';
import { Download, PackageCheck, CheckCircle2, Sparkles } from 'lucide-react';
import type { TaskItem } from '../types';
import { exportWorkflowZip } from '../utils/zipExport';

interface DeployWorkspaceProps {
  task: TaskItem;
  onToast: (title: string, detail: string) => void;
  readOnly?: boolean;
}

function nowTimeLabel(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const DeployWorkspace: React.FC<DeployWorkspaceProps> = ({
  task,
  onToast,
  readOnly = false,
}) => {
  const versions = task.versions ?? [];
  const bestResult = useMemo(() => {
    if (versions.length === 0) return null;
    return versions.reduce((best, cur) =>
      cur.metrics.primaryScore >= best.metrics.primaryScore ? cur : best
    );
  }, [versions]);

  const [isExporting, setIsExporting] = useState(false);
  const [lastExported, setLastExported] = useState<{
    filename: string;
    at: string;
  } | null>(null);

  const handleExportZip = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const res = await exportWorkflowZip(task);
      setLastExported({ filename: res.filename, at: nowTimeLabel() });
      onToast('已导出成果物', `${res.filename} 已保存至本地，可直接用于部署`);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="deploy-minimal-stage">
      <section className="deploy-hero-card" aria-label="导出成果物">
        <div className="deploy-hero-top">
          <div className="deploy-hero-emblem" aria-hidden="true">
            <PackageCheck size={24} />
          </div>
          <span className="deploy-ready-pill">
            <Sparkles size={11} />
            <span>
              {bestResult
                ? `Agent 优选最佳方案 · 构建于 ${bestResult.createdAt}`
                : '交付成果物已就绪'}
            </span>
          </span>
        </div>

        <h2 className="deploy-hero-title">导出成果物</h2>
        <p className="deploy-hero-desc">
          已基于「{task.title}」的最终巡检规则与空间配置打包完成，导出离线压缩包后即可直接部署至本地推理环境。
        </p>

        {bestResult && (
          <div className="deploy-kpi-bar" aria-label="最优方案核心指标">
            <div className="deploy-kpi-cell">
              <span className="deploy-kpi-label">主指标 F1</span>
              <strong className="deploy-kpi-val accent coord-mono">
                {bestResult.metrics.primaryScore.toFixed(1)}%
              </strong>
            </div>
            <span className="deploy-kpi-sep" aria-hidden="true" />
            <div className="deploy-kpi-cell">
              <span className="deploy-kpi-label">准确率</span>
              <strong className="deploy-kpi-val coord-mono">
                {bestResult.metrics.precision.toFixed(1)}%
              </strong>
            </div>
            <span className="deploy-kpi-sep" aria-hidden="true" />
            <div className="deploy-kpi-cell">
              <span className="deploy-kpi-label">召回率</span>
              <strong className="deploy-kpi-val coord-mono">
                {bestResult.metrics.recall.toFixed(1)}%
              </strong>
            </div>
          </div>
        )}

        <button
          type="button"
          className="primary-btn deploy-export-cta"
          onClick={handleExportZip}
          disabled={isExporting || readOnly}
        >
          <Download size={16} />
          <span>{readOnly ? '只读案例不可导出' : isExporting ? '正在打包导出...' : '导出成果物 (.zip)'}</span>
        </button>

        {lastExported && (
          <div className="deploy-exported-banner" role="status">
            <CheckCircle2 size={14} style={{ color: 'var(--success)', flexShrink: 0 }} />
            <span>
              已于 {lastExported.at} 成功导出{' '}
              <strong className="coord-mono">{lastExported.filename}</strong>
            </span>
          </div>
        )}
      </section>
    </div>
  );
};
