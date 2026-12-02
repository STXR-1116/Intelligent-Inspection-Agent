import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  TrendingUp,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  Film,
  Play,
  Pause,
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Check,
  X,
  Sparkles,
  RefreshCw,
  Send,
  Maximize2,
  MessageSquarePlus,
  Pencil,
  RotateCcw,
  ExternalLink,
  SlidersHorizontal,
  GitCommitHorizontal,
  ClipboardCheck,
} from 'lucide-react';
import type {
  AgentAuditFinding,
  EvalVideoEntry,
  GroundTruthSegment,
  TaskItem,
  TaskVersion,
} from '../types';
import { formatSec } from '../utils/zipExport';

interface EvaluationReviewWorkspaceProps {
  task: TaskItem;
  isReanalyzing: boolean;
  reanalyzeStageText: string;
  reanalyzeProgress: number;
  onReanalyzeVersion: (versionId: string) => void;
  onSetFindingVerdict: (
    versionId: string,
    findingId: string,
    verdict: 'accurate' | 'wrong' | undefined,
    wrongReason?: string
  ) => void;
  onMarkAllFindingsAccurate: (versionId: string) => void;
  onNotifyAuditToAgent: (versionId: string) => void;
}

type ChartMetricKey = 'primaryScore' | 'precision' | 'recall' | 'all';

const AUDIT_WRONG_CHIPS = [
  '业务口径理解偏差',
  '应报警但判为忽略',
  '优化建议不可接受',
  '场景边界划分错误',
  '证据帧定位不准确',
  '误报归因结论有误',
];

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return Math.max(aStart, bStart) <= Math.min(aEnd, bEnd);
}

interface TimelineHoverTooltip {
  kind: 'alert' | 'gt';
  leftPct: number;
  title: string;
  intervalText: string;
  tag: string;
  detail: string;
  tone: 'danger' | 'warning' | 'success' | 'ignore';
}

export const EvaluationReviewWorkspace: React.FC<EvaluationReviewWorkspaceProps> = ({
  task,
  isReanalyzing,
  reanalyzeStageText,
  reanalyzeProgress,
  onReanalyzeVersion,
  onSetFindingVerdict,
  onMarkAllFindingsAccurate,
  onNotifyAuditToAgent,
}) => {
  const versions: TaskVersion[] = task.versions ?? [];

  // Level 1 (null) vs Level 2 (specific versionId)
  const [selectedVersionId, setSelectedVersionId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<'eval' | 'audit'>('eval');

  // Reset detail navigation cleanly when switching to a different task
  const prevTaskIdRef = useRef<string>(task.id);
  useEffect(() => {
    if (prevTaskIdRef.current !== task.id) {
      setSelectedVersionId(null);
      setDetailTab('eval');
      prevTaskIdRef.current = task.id;
    }
  }, [task.id]);

  // Overview Trend Chart state
  const [chartMetric, setChartMetric] = useState<ChartMetricKey>('primaryScore');
  const [hoveredVersionId, setHoveredVersionId] = useState<string | null>(null);

  const selectedVersion = useMemo(
    () => versions.find((v) => v.id === selectedVersionId) ?? null,
    [versions, selectedVersionId]
  );

  // Version Detail -> Evaluation Playback state
  const [selectedVideoId, setSelectedVideoId] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playSpeed, setPlaySpeed] = useState<1 | 2>(1);
  const [currentSec, setCurrentSec] = useState(14);
  const [showAlertOverlay, setShowAlertOverlay] = useState(true);
  const [showGtOverlay, setShowGtOverlay] = useState(true);
  const [hoverTip, setHoverTip] = useState<TimelineHoverTooltip | null>(null);
  const [focusedAlertId, setFocusedAlertId] = useState<string | null>(null);

  // Version Detail -> Audit Review state
  const [auditFilter, setAuditFilter] = useState<'all' | 'pending' | 'accurate' | 'wrong'>('all');
  const [lightboxItem, setLightboxItem] = useState<{
    title: string;
    timeRange: string;
    severity?: 'high' | 'medium';
    frameSrc: string;
    caption: string;
    bbox?: { x: number; y: number; w: number; h: number; label: string };
  } | null>(null);

  // Optional Wrong Reason Feedback Dialog for Audit Review
  const [reasonModalFindingId, setReasonModalFindingId] = useState<string | null>(null);
  const [draftReasonTags, setDraftReasonTags] = useState<string[]>([]);
  const [draftReasonNote, setDraftReasonNote] = useState('');

  // Sync active video when entering a version
  useEffect(() => {
    if (!selectedVersion) return;
    const first = selectedVersion.videos[0];
    if (!first) return;
    setSelectedVideoId((prev) =>
      prev && selectedVersion.videos.some((v) => v.id === prev) ? prev : first.id
    );
    const firstAlert = first.alerts[0];
    setCurrentSec(
      firstAlert ? Math.round((firstAlert.startSec + firstAlert.endSec) / 2) : 8
    );
    setFocusedAlertId(firstAlert?.id ?? null);
    setIsPlaying(false);
  }, [selectedVersion?.id]);

  const activeVideo: EvalVideoEntry | null = useMemo(() => {
    if (!selectedVersion) return null;
    return (
      selectedVersion.videos.find((v) => v.id === selectedVideoId) ??
      selectedVersion.videos[0] ??
      null
    );
  }, [selectedVersion, selectedVideoId]);

  const reasonModalFinding: AgentAuditFinding | null = useMemo(
    () =>
      selectedVersion?.auditFindings.find((f) => f.id === reasonModalFindingId) ?? null,
    [selectedVersion, reasonModalFindingId]
  );

  useEffect(() => {
    if (!reasonModalFindingId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setReasonModalFindingId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reasonModalFindingId]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = playSpeed;
  }, [playSpeed]);

  // Simulated playback when running on demo footage (no blob URL)
  useEffect(() => {
    if (
      !isPlaying ||
      !activeVideo ||
      activeVideo.videoUrl ||
      !selectedVersion ||
      detailTab !== 'eval'
    ) {
      return;
    }
    const stepMs = playSpeed === 2 ? 250 : 500;
    const timer = window.setInterval(() => {
      setCurrentSec((prev) => {
        const next = prev + 0.5;
        return next >= activeVideo.durationSec ? 0 : next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, activeVideo, playSpeed, selectedVersion, detailTab]);

  // Compute version trend chart geometry (SVG 500 x 176)
  const chartData = useMemo(() => {
    const W = 500;
    const H = 176;
    const padL = 40;
    const padR = 26;
    const padT = 24;
    const padB = 30;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;
    const minVal = 65;
    const maxVal = 100;

    const toY = (val: number) => {
      const clamped = Math.max(minVal, Math.min(maxVal, val));
      return padT + innerH - ((clamped - minVal) / (maxVal - minVal)) * innerH;
    };

    const points = versions.map((v, idx) => {
      const x =
        versions.length === 1
          ? padL + innerW / 2
          : padL + (idx / (versions.length - 1)) * innerW;
      return {
        version: v,
        idx,
        x,
        yPrimary: toY(v.metrics.primaryScore),
        yPrecision: toY(v.metrics.precision),
        yRecall: toY(v.metrics.recall),
      };
    });

    const buildLine = (key: 'yPrimary' | 'yPrecision' | 'yRecall') =>
      points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p[key].toFixed(1)}`).join(' ');

    const activeKey: 'yPrimary' | 'yPrecision' | 'yRecall' =
      chartMetric === 'precision'
        ? 'yPrecision'
        : chartMetric === 'recall'
          ? 'yRecall'
          : 'yPrimary';

    const mainLinePath = buildLine(activeKey);
    const areaPath =
      points.length >= 2
        ? `${mainLinePath} L ${points[points.length - 1].x.toFixed(1)} ${(padT + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padT + innerH).toFixed(1)} Z`
        : '';

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      innerH,
      ticks: [100, 90, 80, 70],
      toY,
      points,
      activeKey,
      mainLinePath,
      areaPath,
      precisionPath: buildLine('yPrecision'),
      recallPath: buildLine('yRecall'),
    };
  }, [versions, chartMetric]);

  const latestVersion = versions[versions.length - 1] ?? null;
  const firstVersion = versions[0] ?? null;
  const totalDeltaPrimary =
    latestVersion && firstVersion && versions.length > 1
      ? Number((latestVersion.metrics.primaryScore - firstVersion.metrics.primaryScore).toFixed(1))
      : null;

  const hoveredChartPoint = useMemo(() => {
    if (!hoveredVersionId) return null;
    return chartData.points.find((p) => p.version.id === hoveredVersionId) ?? null;
  }, [chartData.points, hoveredVersionId]);

  const selectVideoAndSeek = (video: EvalVideoEntry, targetSec?: number, alertId?: string) => {
    setSelectedVideoId(video.id);
    setIsPlaying(false);
    const firstAlert = video.alerts[0];
    const sec =
      targetSec !== undefined
        ? targetSec
        : firstAlert
          ? Math.round((firstAlert.startSec + firstAlert.endSec) / 2)
          : 6;
    setCurrentSec(sec);
    setFocusedAlertId(alertId ?? firstAlert?.id ?? null);
    if (video.videoUrl && videoRef.current) {
      videoRef.current.currentTime = sec;
    }
  };

  const togglePlay = () => {
    if (activeVideo?.videoUrl && videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play();
        setIsPlaying(true);
      } else {
        videoRef.current.pause();
        setIsPlaying(false);
      }
    } else {
      setIsPlaying((v) => !v);
    }
  };

  const seekTo = (sec: number) => {
    if (!activeVideo) return;
    const clamped = Math.max(0, Math.min(activeVideo.durationSec, sec));
    setCurrentSec(clamped);
    if (activeVideo.videoUrl && videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!activeVideo) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTo(pct * activeVideo.durationSec);
  };

  const jumpRelativeAlert = (dir: -1 | 1) => {
    if (!activeVideo || activeVideo.alerts.length === 0) return;
    const idx = activeVideo.alerts.findIndex((a) => a.id === focusedAlertId);
    const nextIdx =
      idx === -1 ? 0 : (idx + dir + activeVideo.alerts.length) % activeVideo.alerts.length;
    const hit = activeVideo.alerts[nextIdx];
    setFocusedAlertId(hit.id);
    seekTo(Math.round((hit.startSec + hit.endSec) / 2));
  };

  // Optional Reason Dialog helpers for Audit Review
  const openReasonDialog = (finding: AgentAuditFinding) => {
    const existing = (finding.wrongReason ?? '').trim();
    if (existing) {
      const parts = existing
        .split(/[；;]/)
        .map((p) => p.trim())
        .filter(Boolean);
      setDraftReasonTags(parts.filter((p) => AUDIT_WRONG_CHIPS.includes(p)));
      setDraftReasonNote(parts.filter((p) => !AUDIT_WRONG_CHIPS.includes(p)).join('；'));
    } else {
      setDraftReasonTags([]);
      setDraftReasonNote('');
    }
    setReasonModalFindingId(finding.id);
  };

  const toggleDraftTag = (tag: string) => {
    setDraftReasonTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSaveReason = () => {
    if (!selectedVersion || !reasonModalFinding) return;
    const combined = [...draftReasonTags, draftReasonNote.trim()]
      .filter(Boolean)
      .join('；');
    onSetFindingVerdict(selectedVersion.id, reasonModalFinding.id, 'wrong', combined || undefined);
    setReasonModalFindingId(null);
  };

  const handleUndoWrong = () => {
    if (!selectedVersion || !reasonModalFinding) return;
    onSetFindingVerdict(selectedVersion.id, reasonModalFinding.id, undefined, undefined);
    setReasonModalFindingId(null);
  };

  // Jump from an Audit Finding directly to its evidence video & timestamp inside "评测结果"
  const handleJumpFindingToVideo = (finding: AgentAuditFinding) => {
    if (!selectedVersion) return;
    const targetVideo =
      selectedVersion.videos.find((v) => v.id === finding.videoId) ??
      selectedVersion.videos.find((v) => v.name === finding.videoName) ??
      selectedVersion.videos[0];
    if (!targetVideo) return;
    const matchedAlert = targetVideo.alerts.find((a) =>
      rangesOverlap(a.startSec, a.endSec, finding.startSec, finding.endSec)
    );
    setDetailTab('eval');
    selectVideoAndSeek(
      targetVideo,
      Math.round((finding.startSec + finding.endSec) / 2),
      matchedAlert?.id
    );
  };

  // =========================================================================
  // LEVEL 1: OVERVIEW (主指标变化趋势图 + 版本列表)
  // =========================================================================
  if (!selectedVersion) {
    const newestFirst = [...versions].reverse();

    return (
      <div className="eval-workspace-root">
        {/* Top Overview Banner */}
        <div className="eval-overview-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="eval-version-chip latest">
              <GitCommitHorizontal size={12} />
              <span>当前 {latestVersion?.version ?? task.workflowVersion}</span>
            </span>
            <span style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>
              共 {versions.length} 个任务版本
            </span>
            {totalDeltaPrimary !== null && (
              <span
                className={`eval-delta-pill ${totalDeltaPrimary >= 0 ? 'up' : 'down'}`}
              >
                <TrendingUp size={11} />
                <span>
                  主指标 F1 {totalDeltaPrimary >= 0 ? '+' : ''}
                  {totalDeltaPrimary.toFixed(1)}%
                </span>
              </span>
            )}
          </div>
          <span className="eval-version-tip">
            在会话中点击「补视频」将自动生成新版本
          </span>
        </div>

        {/* 1. Primary Metric Trend Chart (主指标变化) */}
        <section className="panel-card eval-chart-card" aria-label="主指标变化趋势图">
          <div className="eval-chart-header">
            <div>
              <div className="panel-card-title">主指标变化</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 1 }}>
                追踪同一任务随版本迭代（对话补视频 / 规则调优）的核心性能变化，点击节点可直达版本详情
              </div>
            </div>

            <div className="eval-metric-tabs" role="tablist" aria-label="指标维度切换">
              {[
                { id: 'primaryScore', label: 'F1 主指标' },
                { id: 'precision', label: '准确率' },
                { id: 'recall', label: '召回率' },
                { id: 'all', label: '全指标对比' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={chartMetric === m.id}
                  className={`eval-metric-tab ${chartMetric === m.id ? 'active' : ''}`}
                  onClick={() => setChartMetric(m.id as ChartMetricKey)}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div
            className="eval-chart-stage"
            onMouseLeave={() => setHoveredVersionId(null)}
          >
            {/* Floating Hover Tooltip on Version Node */}
            {hoveredChartPoint && (() => {
              const v = hoveredChartPoint.version;
              const prevV =
                hoveredChartPoint.idx > 0 ? versions[hoveredChartPoint.idx - 1] : null;
              const deltaF1 = prevV
                ? Number((v.metrics.primaryScore - prevV.metrics.primaryScore).toFixed(1))
                : null;
              const leftPct = Math.max(
                24,
                Math.min(76, (hoveredChartPoint.x / chartData.W) * 100)
              );
              return (
                <div
                  className="eval-chart-tooltip"
                  style={{ left: `${leftPct}%` }}
                  role="tooltip"
                >
                  <div className="tt-head">
                    <span className="tt-tag warning">
                      {v.version}
                      {v.id === latestVersion?.id ? ' · 当前' : ''}
                    </span>
                    <span className="coord-mono tt-time">{v.createdAt}</span>
                  </div>
                  <div className="tt-title">
                    主指标 F1 {v.metrics.primaryScore.toFixed(1)}%
                    {deltaF1 !== null && (
                      <span style={{ color: deltaF1 >= 0 ? '#82e4b8' : '#ffa3a6', marginLeft: 6 }}>
                        ({deltaF1 >= 0 ? '+' : ''}
                        {deltaF1}%)
                      </span>
                    )}
                  </div>
                  <div className="eval-tt-grid">
                    <span>准确率 {v.metrics.precision.toFixed(1)}%</span>
                    <span>召回率 {v.metrics.recall.toFixed(1)}%</span>
                    <span>误报 {v.metrics.fpPerHour}/h</span>
                    <span>视频 {v.videos.length} 段</span>
                  </div>
                  <div className="tt-detail">{v.triggerSummary}</div>
                </div>
              );
            })()}

            <svg
              viewBox={`0 0 ${chartData.W} ${chartData.H}`}
              className="eval-trend-svg"
              role="img"
              aria-label="跨版本主指标变化折线图"
            >
              <defs>
                <linearGradient id="evalAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines & Y-Axis Labels */}
              {chartData.ticks.map((tick) => {
                const y = chartData.toY(tick);
                return (
                  <g key={tick}>
                    <line
                      x1={chartData.padL}
                      y1={y}
                      x2={chartData.W - chartData.padR}
                      y2={y}
                      className="eval-grid-line"
                    />
                    <text x={chartData.padL - 8} y={y + 3.5} className="eval-axis-text" textAnchor="end">
                      {tick}%
                    </text>
                  </g>
                );
              })}

              {/* Area Fill */}
              {chartData.areaPath && (
                <path d={chartData.areaPath} fill="url(#evalAreaGrad)" />
              )}

              {/* Optional Comparison Overlay Curves in 'all' mode */}
              {chartMetric === 'all' && chartData.points.length >= 2 && (
                <>
                  <path d={chartData.precisionPath} className="eval-line-precision" />
                  <path d={chartData.recallPath} className="eval-line-recall" />
                </>
              )}

              {/* Main Metric Line */}
              {chartData.points.length >= 2 && (
                <path
                  d={chartData.mainLinePath}
                  className={`eval-line-main ${
                    chartMetric === 'precision'
                      ? 'mode-precision'
                      : chartMetric === 'recall'
                        ? 'mode-recall'
                        : ''
                  }`}
                />
              )}

              {/* Interactive Version Nodes */}
              {chartData.points.map((pt) => {
                const yVal = pt[chartData.activeKey];
                const metricNum =
                  chartMetric === 'precision'
                    ? pt.version.metrics.precision
                    : chartMetric === 'recall'
                      ? pt.version.metrics.recall
                      : pt.version.metrics.primaryScore;
                const isHovered = hoveredVersionId === pt.version.id;
                const isLatest = pt.version.id === latestVersion?.id;

                return (
                  <g
                    key={pt.version.id}
                    className="eval-node-group"
                    onMouseEnter={() => setHoveredVersionId(pt.version.id)}
                    onClick={() => {
                      setSelectedVersionId(pt.version.id);
                      setDetailTab('eval');
                    }}
                  >
                    {/* Vertical guide line on hover */}
                    {isHovered && (
                      <line
                        x1={pt.x}
                        y1={chartData.padT}
                        x2={pt.x}
                        y2={chartData.padT + chartData.innerH}
                        className="eval-hover-guide"
                      />
                    )}

                    {/* Outer halo */}
                    <circle
                      cx={pt.x}
                      cy={yVal}
                      r={isHovered ? 11 : isLatest ? 8.5 : 6.5}
                      className={`eval-node-halo ${isHovered ? 'active' : ''}`}
                    />
                    {/* Core point */}
                    <circle
                      cx={pt.x}
                      cy={yVal}
                      r={isHovered ? 5.2 : 4.2}
                      className={`eval-node-dot ${isLatest ? 'latest' : ''}`}
                    />

                    {/* Metric value label above node */}
                    <text
                      x={pt.x}
                      y={yVal - 11}
                      textAnchor="middle"
                      className={`eval-node-val ${isHovered || isLatest ? 'strong' : ''}`}
                    >
                      {metricNum.toFixed(1)}%
                    </text>

                    {/* X-axis version tag */}
                    <text
                      x={pt.x}
                      y={chartData.H - 8}
                      textAnchor="middle"
                      className={`eval-axis-ver ${isLatest ? 'latest' : ''}`}
                    >
                      {pt.version.version}
                    </text>

                    {/* Generous invisible hit area for effortless hover & click */}
                    <circle cx={pt.x} cy={yVal} r={20} fill="transparent" />
                  </g>
                );
              })}
            </svg>

            {chartMetric === 'all' && (
              <div className="eval-chart-legend">
                <span className="legend-item">
                  <span className="eval-leg-line main" />
                  F1 主指标
                </span>
                <span className="legend-item">
                  <span className="eval-leg-line recall" />
                  召回率 (Recall)
                </span>
                <span className="legend-item">
                  <span className="eval-leg-line precision" />
                  准确率 (Precision)
                </span>
              </div>
            )}
          </div>
        </section>

        {/* 2. Version List (版本列表) */}
        <section className="eval-version-list-section" aria-label="任务版本列表">
          <div className="panel-card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span className="panel-card-title">版本列表</span>
              <span className="tab-count">{versions.length}</span>
            </div>
            <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
              点击具体版本查看带标注评测视频与 Agent 复核
            </span>
          </div>

          <div className="eval-version-list">
            {newestFirst.map((ver) => {
              const origIdx = versions.findIndex((v) => v.id === ver.id);
              const prevVer = origIdx > 0 ? versions[origIdx - 1] : null;
              const delta = prevVer
                ? Number((ver.metrics.primaryScore - prevVer.metrics.primaryScore).toFixed(1))
                : null;
              const isLatest = ver.id === latestVersion?.id;
              const totalFindings = ver.auditFindings.length;
              const reviewedFindings = ver.auditFindings.filter((f) => Boolean(f.verdict)).length;
              const pendingFindings = totalFindings - reviewedFindings;

              return (
                <article
                  key={ver.id}
                  className={`eval-version-card ${isLatest ? 'is-latest' : ''}`}
                  onClick={() => {
                    setSelectedVersionId(ver.id);
                    setDetailTab('eval');
                  }}
                >
                  <div className="eval-vc-top">
                    <div className="eval-vc-id-row">
                      <span className={`eval-version-chip ${isLatest ? 'latest' : ''}`}>
                        {ver.version}
                      </span>
                      {isLatest && <span className="eval-latest-tag">当前版本</span>}
                      <span className="eval-vc-time">{ver.createdAt}</span>
                      <span className="mini-tag">
                        <Film size={10} style={{ marginRight: 3, verticalAlign: '-1px' }} />
                        {ver.videos.length} 段视频
                      </span>
                    </div>

                    <div className="eval-vc-status-row">
                      {ver.reviewNotifiedAt ? (
                        <span className="stage-pill verified" style={{ fontSize: 11 }}>
                          已复核通知
                        </span>
                      ) : pendingFindings > 0 ? (
                        <span className="eval-pending-pill">
                          待复核 {pendingFindings}/{totalFindings}
                        </span>
                      ) : (
                        <span className="stage-pill verified" style={{ fontSize: 11 }}>
                          复核完成
                        </span>
                      )}
                      <span className="eval-vc-enter">
                        <span>详情</span>
                        <ChevronRight size={13} />
                      </span>
                    </div>
                  </div>

                  <div className="eval-vc-trigger">{ver.triggerSummary}</div>

                  <div className="eval-vc-metrics-grid">
                    <div className="eval-vc-metric primary">
                      <span className="eval-vc-m-label">主指标 F1</span>
                      <div className="eval-vc-m-val-row">
                        <strong className="coord-mono">
                          {ver.metrics.primaryScore.toFixed(1)}%
                        </strong>
                        {delta !== null && (
                          <span className={`eval-mini-delta ${delta >= 0 ? 'up' : 'down'}`}>
                            {delta >= 0 ? '+' : ''}
                            {delta.toFixed(1)}%
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="eval-vc-metric">
                      <span className="eval-vc-m-label">准确率</span>
                      <strong className="coord-mono">{ver.metrics.precision.toFixed(1)}%</strong>
                    </div>

                    <div className="eval-vc-metric">
                      <span className="eval-vc-m-label">召回率</span>
                      <strong className="coord-mono">{ver.metrics.recall.toFixed(1)}%</strong>
                    </div>

                    <div className="eval-vc-metric">
                      <span className="eval-vc-m-label">误报频次</span>
                      <strong className="coord-mono">{ver.metrics.fpPerHour} 次/时</strong>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  // =========================================================================
  // LEVEL 2: VERSION DETAIL (评测结果 + 复核)
  // =========================================================================
  const groundTruths: GroundTruthSegment[] = activeVideo?.groundTruths ?? [];
  const hasGroundTruth = groundTruths.length > 0;
  const positiveGts = groundTruths.filter((g) => g.polarity === 'positive');

  const activeAlert = activeVideo?.alerts.find(
    (a) => currentSec >= a.startSec && currentSec <= a.endSec
  );
  const activeGt = groundTruths.find(
    (g) => currentSec >= g.startSec && currentSec <= g.endSec
  );
  const displayFrameSrc =
    activeAlert?.frameSrc ??
    activeVideo?.alerts.find((a) => a.id === focusedAlertId)?.frameSrc ??
    activeVideo?.posterSrc ??
    '/frames/warehouse-base.jpg';

  const auditStats = (() => {
    const list = selectedVersion.auditFindings;
    const accurate = list.filter((f) => f.verdict === 'accurate').length;
    const wrong = list.filter((f) => f.verdict === 'wrong').length;
    const reviewed = accurate + wrong;
    return {
      total: list.length,
      accurate,
      wrong,
      reviewed,
      pending: list.length - reviewed,
    };
  })();

  const filteredFindings = selectedVersion.auditFindings.filter((f) => {
    if (auditFilter === 'pending') return !f.verdict;
    if (auditFilter === 'accurate') return f.verdict === 'accurate';
    if (auditFilter === 'wrong') return f.verdict === 'wrong';
    return true;
  });

  return (
    <div className="eval-workspace-root">
      {/* Sticky-style Version Detail Navigation Bar */}
      <div className="eval-detail-nav">
        <button
          type="button"
          className="eval-back-btn"
          onClick={() => setSelectedVersionId(null)}
        >
          <ArrowLeft size={14} />
          <span>返回版本列表</span>
        </button>

        <div className="eval-ver-quick-switch" role="group" aria-label="快速切换任务版本">
          {[...versions].reverse().map((v) => (
            <button
              key={v.id}
              type="button"
              className={`eval-ver-pill-btn ${v.id === selectedVersion.id ? 'active' : ''}`}
              onClick={() => setSelectedVersionId(v.id)}
            >
              {v.version}
            </button>
          ))}
        </div>
      </div>

      {/* Compact Version Context & Performance Strip */}
      <div className="eval-detail-banner">
        <div className="eval-detail-banner-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
            <span className="eval-version-chip latest">{selectedVersion.version}</span>
            <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
              {selectedVersion.triggerSummary}
            </span>
          </div>
          <span className="coord-mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
            {selectedVersion.createdAt}
          </span>
        </div>

        <div className="eval-banner-kpis">
          <span>
            主指标 F1 <strong>{selectedVersion.metrics.primaryScore.toFixed(1)}%</strong>
          </span>
          <span>
            准确率 <strong>{selectedVersion.metrics.precision.toFixed(1)}%</strong>
          </span>
          <span>
            召回率 <strong>{selectedVersion.metrics.recall.toFixed(1)}%</strong>
          </span>
          <span>
            误报频次 <strong>{selectedVersion.metrics.fpPerHour} 次/时</strong>
          </span>
        </div>
      </div>

      {/* 2-Function Segmented Switch: 评测结果 | 复核 */}
      <div className="toolbar-strip">
        <div className="segmented-control" role="tablist" aria-label="版本详情功能切换">
          <button
            type="button"
            role="tab"
            aria-selected={detailTab === 'eval'}
            className={`seg-btn ${detailTab === 'eval' ? 'active' : ''}`}
            onClick={() => setDetailTab('eval')}
          >
            <Film size={12} />
            <span>评测结果</span>
            <span className="tab-count">{selectedVersion.videos.length}</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={detailTab === 'audit'}
            className={`seg-btn ${detailTab === 'audit' ? 'active' : ''}`}
            onClick={() => setDetailTab('audit')}
          >
            <ClipboardCheck size={12} />
            <span>复核</span>
            <span className="tab-count">{selectedVersion.auditFindings.length}</span>
          </button>
        </div>

        {detailTab === 'audit' && (
          <button
            type="button"
            className="secondary-btn"
            style={{ height: 32, fontSize: 12, whiteSpace: 'nowrap' }}
            onClick={() => onReanalyzeVersion(selectedVersion.id)}
            disabled={isReanalyzing}
          >
            <RefreshCw size={12} className={isReanalyzing ? 'wf-spin' : ''} />
            <span>{isReanalyzing ? 'Agent 分析中...' : '重新分析视频'}</span>
          </button>
        )}
      </div>

      {/* ================================================================= */}
      {/* DETAIL FUNCTION 1: 评测结果 (Annotated Videos from Creation + Chat) */}
      {/* ================================================================= */}
      {detailTab === 'eval' && activeVideo && (
        <>
          {/* Video Playlist Selector (Created + Chat Supplemented Videos) */}
          <div className="eval-video-playlist" role="list" aria-label="本版本评测视频列表">
            {selectedVersion.videos.map((vid, idx) => {
              const isSelected = vid.id === activeVideo.id;
              const gtCount = vid.groundTruths?.length ?? 0;
              return (
                <button
                  key={vid.id}
                  type="button"
                  role="listitem"
                  className={`eval-video-pill ${isSelected ? 'active' : ''}`}
                  onClick={() => selectVideoAndSeek(vid)}
                >
                  <img src={vid.posterSrc} alt={vid.name} className="eval-video-thumb" />
                  <div className="eval-video-meta">
                    <div className="eval-video-name" title={vid.name}>
                      #{idx + 1} {vid.name}
                    </div>
                    <div className="eval-video-sub">
                      <span
                        className={`eval-src-tag ${
                          vid.sourceStage === 'chat_supplement' ? 'chat' : 'created'
                        }`}
                      >
                        {vid.sourceStage === 'chat_supplement' ? '会话补视频' : '创建素材'}
                      </span>
                      <span className="coord-mono">
                        {vid.alerts.length} 报警{gtCount > 0 ? ` · ${gtCount} 真值` : ''}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 16:9 Annotated Video Stage (Model Alert Bbox + Ground Truth Bbox) */}
          <div className="stage-viewport">
            <div className="camera-hud">
              <div className="hud-left-stack">
                <span className="hud-pill hud-filename-pill" title={activeVideo.name}>
                  <span className="rec-dot" />
                  <span className="hud-filename-text">{activeVideo.name}</span>
                </span>
                {activeAlert && showAlertOverlay && (
                  <span
                    className="hud-pill"
                    style={{ background: 'rgba(198, 59, 59, 0.9)', color: '#fff' }}
                  >
                    <AlertTriangle size={11} />
                    <span>模型报警</span>
                  </span>
                )}
                {activeGt && showGtOverlay && (
                  <span
                    className="hud-pill"
                    style={{
                      background:
                        activeGt.polarity === 'positive'
                          ? 'rgba(36, 115, 83, 0.9)'
                          : 'rgba(63, 98, 130, 0.9)',
                      color: '#fff',
                    }}
                  >
                    <CheckCircle2 size={11} />
                    <span>{activeGt.polarity === 'positive' ? '真值正样本' : '真值负样本'}</span>
                  </span>
                )}
              </div>

              <div className="hud-layer-toggles" style={{ pointerEvents: 'auto' }}>
                <button
                  type="button"
                  className={`hud-toggle-pill ${showAlertOverlay ? 'on-alert' : ''}`}
                  onClick={() => setShowAlertOverlay((v) => !v)}
                >
                  {showAlertOverlay ? <Eye size={11} /> : <EyeOff size={11} />}
                  <span>报警框</span>
                </button>
                {hasGroundTruth && (
                  <button
                    type="button"
                    className={`hud-toggle-pill ${showGtOverlay ? 'on-gt' : ''}`}
                    onClick={() => setShowGtOverlay((v) => !v)}
                  >
                    {showGtOverlay ? <Eye size={11} /> : <EyeOff size={11} />}
                    <span>真值框</span>
                  </button>
                )}
              </div>
            </div>

            {activeVideo.videoUrl ? (
              <video
                ref={videoRef}
                src={activeVideo.videoUrl}
                onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
                playsInline
              />
            ) : (
              <img src={displayFrameSrc} alt={`版本 ${selectedVersion.version} 带标注评测画面`} />
            )}

            <div className="annotation-layer" style={{ pointerEvents: 'none' }}>
              {showGtOverlay && activeGt?.bbox && (
                <div
                  className={`bbox-item gt-overlay-box ${
                    activeGt.polarity === 'negative' ? 'ignore' : 'gt-positive'
                  }`}
                  style={{
                    left: `${activeGt.bbox.x}%`,
                    top: `${activeGt.bbox.y}%`,
                    width: `${activeGt.bbox.w}%`,
                    height: `${activeGt.bbox.h}%`,
                  }}
                >
                  <span className="bbox-tag gt-bottom-tag">{activeGt.label}</span>
                </div>
              )}

              {showAlertOverlay && activeAlert && (
                <div
                  className="bbox-item"
                  style={{
                    left: `${activeAlert.bbox.x}%`,
                    top: `${activeAlert.bbox.y}%`,
                    width: `${activeAlert.bbox.w}%`,
                    height: `${activeAlert.bbox.h}%`,
                  }}
                >
                  <span className="bbox-tag">
                    {activeAlert.bbox.label} · {(activeAlert.confidence * 100).toFixed(1)}%
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Dual-Lane Interactive Timeline (Same craft as Effect Test) */}
          <div className="dual-timeline-card">
            <div className="dual-timeline-controls">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={togglePlay}
                  style={{ background: 'var(--bg-subtle)' }}
                  aria-label={isPlaying ? '暂停评测视频' : '播放评测视频'}
                >
                  {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <button
                  type="button"
                  className="mini-action-btn"
                  onClick={() => setPlaySpeed((s) => (s === 1 ? 2 : 1))}
                >
                  {playSpeed}x
                </button>
                <button
                  type="button"
                  className="mini-action-btn"
                  onClick={() => jumpRelativeAlert(-1)}
                  aria-label="上一条报警"
                >
                  <ChevronLeft size={13} />
                </button>
                <button
                  type="button"
                  className="mini-action-btn"
                  onClick={() => jumpRelativeAlert(1)}
                  aria-label="下一条报警"
                >
                  <ChevronRight size={13} />
                </button>
              </div>

              <span className="coord-mono">
                {formatSec(currentSec)} / {formatSec(activeVideo.durationSec)}
              </span>
            </div>

            <div className="timeline-legend">
              <span className="legend-item">
                <span className="legend-swatch alert-high" />
                高危报警
              </span>
              <span className="legend-item">
                <span className="legend-swatch alert-med" />
                中危报警
              </span>
              {hasGroundTruth && (
                <>
                  <span className="legend-item">
                    <span className="legend-swatch gt-pos" />
                    真值正样本
                  </span>
                  <span className="legend-item">
                    <span className="legend-swatch gt-neg" />
                    真值负样本
                  </span>
                </>
              )}
            </div>

            <div className="dual-tracks-area" onMouseLeave={() => setHoverTip(null)}>
              {hoverTip && (
                <div
                  className={`timeline-hover-tooltip ${hoverTip.tone}`}
                  style={{
                    left: `${Math.max(22, Math.min(78, hoverTip.leftPct))}%`,
                  }}
                  role="tooltip"
                >
                  <div className="tt-head">
                    <span className={`tt-tag ${hoverTip.tone}`}>{hoverTip.tag}</span>
                    <span className="coord-mono tt-time">{hoverTip.intervalText}</span>
                  </div>
                  <div className="tt-title">{hoverTip.title}</div>
                  <div className="tt-detail">{hoverTip.detail}</div>
                </div>
              )}

              {/* Lane 1: Model Alerts */}
              <div className="track-lane-row">
                <span className="track-lane-label">模型报警</span>
                <div className="track-lane-rail" onClick={handleScrub}>
                  {activeVideo.alerts.map((al) => {
                    const left = (al.startSec / activeVideo.durationSec) * 100;
                    const width = Math.max(
                      3.2,
                      ((al.endSec - al.startSec) / activeVideo.durationSec) * 100
                    );
                    const matchedGt = positiveGts.find((gt) =>
                      rangesOverlap(al.startSec, al.endSec, gt.startSec, gt.endSec)
                    );
                    const isFocused = focusedAlertId === al.id || activeAlert?.id === al.id;
                    return (
                      <button
                        key={al.id}
                        type="button"
                        className={`lane-seg alert-${al.severity} ${isFocused ? 'active' : ''}`}
                        style={{ left: `${left}%`, width: `${width}%` }}
                        onMouseEnter={() =>
                          setHoverTip({
                            kind: 'alert',
                            leftPct: left + width / 2,
                            tag: al.severity === 'high' ? '模型报警 · 高危' : '模型报警 · 中危',
                            intervalText: `${formatSec(al.startSec)}–${formatSec(al.endSec)} (${
                              al.endSec - al.startSec
                            }s)`,
                            title: al.title,
                            detail: `置信度 ${(al.confidence * 100).toFixed(1)}% · ${
                              hasGroundTruth
                                ? matchedGt
                                  ? '✓ 与真值正样本重叠命中'
                                  : '⚠ 真值中未标注该段'
                                : al.ruleNodeLabel
                            }`,
                            tone: al.severity === 'high' ? 'danger' : 'warning',
                          })
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          setFocusedAlertId(al.id);
                          seekTo(Math.round((al.startSec + al.endSec) / 2));
                        }}
                        aria-label={`报警区间 ${formatSec(al.startSec)} 至 ${formatSec(al.endSec)}`}
                      />
                    );
                  })}
                  <span
                    className="track-playhead"
                    style={{
                      left: `${(currentSec / Math.max(1, activeVideo.durationSec)) * 100}%`,
                    }}
                  />
                </div>
              </div>

              {/* Lane 2: Ground Truths (when present) */}
              {hasGroundTruth && (
                <div className="track-lane-row">
                  <span className="track-lane-label">人工真值</span>
                  <div className="track-lane-rail gt-rail" onClick={handleScrub}>
                    {groundTruths.map((gt) => {
                      const left = (gt.startSec / activeVideo.durationSec) * 100;
                      const width = Math.max(
                        3.2,
                        ((gt.endSec - gt.startSec) / activeVideo.durationSec) * 100
                      );
                      const isActiveNow = activeGt?.id === gt.id;
                      return (
                        <button
                          key={gt.id}
                          type="button"
                          className={`lane-seg gt-${gt.polarity} ${isActiveNow ? 'active' : ''}`}
                          style={{ left: `${left}%`, width: `${width}%` }}
                          onMouseEnter={() =>
                            setHoverTip({
                              kind: 'gt',
                              leftPct: left + width / 2,
                              tag:
                                gt.polarity === 'positive'
                                  ? '人工真值 · 应报警'
                                  : '人工真值 · 忽略负样本',
                              intervalText: `${formatSec(gt.startSec)}–${formatSec(gt.endSec)} (${
                                gt.endSec - gt.startSec
                              }s)`,
                              title: gt.label,
                              detail: gt.note,
                              tone: gt.polarity === 'positive' ? 'success' : 'ignore',
                            })
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            seekTo(Math.round((gt.startSec + gt.endSec) / 2));
                          }}
                          aria-label={`真值区间 ${formatSec(gt.startSec)} 至 ${formatSec(gt.endSec)}`}
                        />
                      );
                    })}
                    <span
                      className="track-playhead"
                      style={{
                        left: `${(currentSec / Math.max(1, activeVideo.durationSec)) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Per-Video Detection Interval Breakdown */}
          <div className="panel-card" style={{ gap: 10 }}>
            <div className="panel-card-header">
              <span className="panel-card-title">
                本段视频评测命中明细（{activeVideo.alerts.length} 条报警
                {hasGroundTruth ? ` · ${groundTruths.length} 条真值` : ''}）
              </span>
              <button
                type="button"
                className="ghost-link-btn"
                style={{ fontSize: 12 }}
                onClick={() => setDetailTab('audit')}
              >
                <span>前往 Agent 复核总结</span>
                <ChevronRight size={13} />
              </button>
            </div>

            <div className="alert-list">
              {activeVideo.alerts.map((al) => {
                const matchedGt = positiveGts.find((gt) =>
                  rangesOverlap(al.startSec, al.endSec, gt.startSec, gt.endSec)
                );
                const isFocused = focusedAlertId === al.id || activeAlert?.id === al.id;
                return (
                  <div
                    key={al.id}
                    className={`alert-card eval-readonly-alert ${isFocused ? 'active' : ''}`}
                    onClick={() => {
                      setFocusedAlertId(al.id);
                      seekTo(Math.round((al.startSec + al.endSec) / 2));
                    }}
                  >
                    <button
                      type="button"
                      className="alert-shot-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLightboxItem({
                          title: al.title,
                          timeRange: `${formatSec(al.startSec)} – ${formatSec(al.endSec)}`,
                          severity: al.severity,
                          frameSrc: al.frameSrc,
                          caption: al.message,
                          bbox: al.bbox,
                        });
                      }}
                      title="放大查看告警帧"
                    >
                      <img src={al.frameSrc} alt={al.title} />
                      <span
                        className="alert-shot-box"
                        style={{
                          left: `${al.bbox.x}%`,
                          top: `${al.bbox.y}%`,
                          width: `${al.bbox.w}%`,
                          height: `${al.bbox.h}%`,
                        }}
                      />
                      <span className="img-zoom-hint" style={{ width: 20, height: 20 }}>
                        <Maximize2 size={10} />
                      </span>
                    </button>

                    <div className="alert-card-content">
                      <div className="alert-card-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className={`alert-time-range ${al.severity}`}>
                            {formatSec(al.startSec)}–{formatSec(al.endSec)} ·{' '}
                            {al.endSec - al.startSec}s
                          </span>
                          {hasGroundTruth && (
                            <span
                              className={`gt-align-badge ${matchedGt ? 'match' : 'mismatch'}`}
                            >
                              {matchedGt ? '✓ 与真值一致' : '⚠ 无对应真值'}
                            </span>
                          )}
                        </div>
                        <span className="coord-mono">{(al.confidence * 100).toFixed(1)}%</span>
                      </div>
                      <div className="alert-title">{al.title}</div>
                      <p className="alert-desc">{al.message}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* DETAIL FUNCTION 2: 复核 (Agent Re-Analysis Summary + Human Review) */}
      {/* ================================================================= */}
      {detailTab === 'audit' && (
        <>
          {/* Live Re-analysis Progress Bar */}
          {isReanalyzing && (
            <div className="run-progress-box">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12.5,
                  fontWeight: 500,
                }}
              >
                <span style={{ color: 'var(--accent)' }}>{reanalyzeStageText}</span>
                <span className="coord-mono">{reanalyzeProgress}%</span>
              </div>
              <div className="progress-track">
                <div className="progress-bar-fill" style={{ width: `${reanalyzeProgress}%` }} />
              </div>
            </div>
          )}

          {/* Agent Executive Re-Analysis Summary Card */}
          <div className="eval-agent-summary-card">
            <div className="eval-agent-summary-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                <span className="eval-agent-spark-badge">
                  <Sparkles size={12} />
                </span>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
                  Agent 深度分析总结 · {selectedVersion.version}
                </span>
              </div>
              <span className="coord-mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                分析于 {selectedVersion.analyzedAt}
              </span>
            </div>
            <p className="eval-agent-summary-body">{selectedVersion.agentSummary}</p>
          </div>

          {/* Audit Review Filter Bar */}
          <div className="triage-header-bar">
            <div className="triage-filter-pills" role="tablist" aria-label="复核结论筛选">
              {[
                { id: 'all', label: `全部 (${auditStats.total})` },
                { id: 'pending', label: `待复核 (${auditStats.pending})` },
                { id: 'accurate', label: `对 (${auditStats.accurate})` },
                { id: 'wrong', label: `错 (${auditStats.wrong})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={auditFilter === t.id}
                  className={`triage-filter-btn ${auditFilter === t.id ? 'active' : ''}`}
                  onClick={() => setAuditFilter(t.id as typeof auditFilter)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {auditStats.pending > 0 && (
              <button
                type="button"
                className="ghost-link-btn"
                style={{ fontSize: 12 }}
                onClick={() => onMarkAllFindingsAccurate(selectedVersion.id)}
              >
                <Check size={12} />
                <span>其余均确认正确</span>
              </button>
            )}
          </div>

          {/* Agent Audit Conclusion Cards */}
          <div className="alert-list">
            {filteredFindings.map((finding) => {
              const isRight = finding.verdict === 'accurate';
              const isWrong = finding.verdict === 'wrong';

              return (
                <article
                  key={finding.id}
                  className={`eval-audit-card ${
                    isRight ? 'verdict-ok' : isWrong ? 'verdict-wrong' : ''
                  }`}
                >
                  <div className="eval-audit-main">
                    <button
                      type="button"
                      className="alert-shot-btn"
                      onClick={() =>
                        setLightboxItem({
                          title: finding.title,
                          timeRange: `${formatSec(finding.startSec)} – ${formatSec(finding.endSec)}`,
                          frameSrc: finding.frameSrc,
                          caption: finding.agentConclusion,
                          bbox: finding.bbox,
                        })
                      }
                      title="放大查看分析证据帧"
                    >
                      <img src={finding.frameSrc} alt={finding.title} />
                      {finding.bbox && (
                        <span
                          className="alert-shot-box"
                          style={{
                            left: `${finding.bbox.x}%`,
                            top: `${finding.bbox.y}%`,
                            width: `${finding.bbox.w}%`,
                            height: `${finding.bbox.h}%`,
                          }}
                        />
                      )}
                      <span className="img-zoom-hint" style={{ width: 20, height: 20 }}>
                        <Maximize2 size={10} />
                      </span>
                    </button>

                    <div className="alert-card-content">
                      <div className="alert-card-head">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className={`eval-cat-badge cat-${finding.category}`}>
                            {finding.categoryLabel}
                          </span>
                          <span className="coord-mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                            {formatSec(finding.startSec)}–{formatSec(finding.endSec)}
                          </span>
                        </div>

                        <button
                          type="button"
                          className="eval-locate-video-btn"
                          onClick={() => handleJumpFindingToVideo(finding)}
                          title={`跳转到视频 ${finding.videoName} 对应片段`}
                        >
                          <ExternalLink size={11} />
                          <span>定位视频</span>
                        </button>
                      </div>

                      <div className="alert-title">{finding.title}</div>
                      <p className="alert-desc">{finding.agentConclusion}</p>
                      <div className="eval-evidence-line">
                        <Film size={11} style={{ flexShrink: 0 }} />
                        <span>
                          {finding.videoName} · {finding.evidenceDetail}
                        </span>
                      </div>

                      {/* Binary Human Verdict Controls */}
                      <div className="alert-card-foot">
                        <span className="coord-mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                          置信度 {(finding.confidence * 100).toFixed(1)}%
                        </span>

                        <div className="verdict-toggle-group" role="group" aria-label="复核Agent分析结论">
                          <button
                            type="button"
                            className={`verdict-btn ok ${isRight ? 'selected' : ''}`}
                            onClick={() =>
                              onSetFindingVerdict(
                                selectedVersion.id,
                                finding.id,
                                isRight ? undefined : 'accurate',
                                undefined
                              )
                            }
                          >
                            <Check size={12} />
                            <span>对 · 准确</span>
                          </button>

                          <button
                            type="button"
                            className={`verdict-btn wrong ${isWrong ? 'selected' : ''}`}
                            onClick={() => {
                              if (isWrong) {
                                onSetFindingVerdict(
                                  selectedVersion.id,
                                  finding.id,
                                  undefined,
                                  undefined
                                );
                              } else {
                                onSetFindingVerdict(
                                  selectedVersion.id,
                                  finding.id,
                                  'wrong',
                                  undefined
                                );
                                openReasonDialog({
                                  ...finding,
                                  verdict: 'wrong',
                                  wrongReason: undefined,
                                });
                              }
                            }}
                          >
                            <X size={12} />
                            <span>错 · 有误</span>
                          </button>
                        </div>
                      </div>

                      {/* Compact Optional Wrong Reason Summary Strip */}
                      {isWrong && (
                        <div className="wrong-reason-strip">
                          {finding.wrongReason?.trim() ? (
                            <>
                              <span className="wrong-reason-summary" title={finding.wrongReason}>
                                <strong>错误原因：</strong>
                                {finding.wrongReason}
                              </span>
                              <button
                                type="button"
                                className="wrong-reason-edit-btn"
                                onClick={() => openReasonDialog(finding)}
                              >
                                <Pencil size={11} />
                                <span>编辑</span>
                              </button>
                            </>
                          ) : (
                            <>
                              <span className="wrong-reason-empty">
                                已标为有误 · 未填具体原因（选填）
                              </span>
                              <button
                                type="button"
                                className="wrong-reason-edit-btn"
                                onClick={() => openReasonDialog(finding)}
                              >
                                <MessageSquarePlus size={11} />
                                <span>补充错误原因</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}

            {filteredFindings.length === 0 && (
              <div
                className="panel-card"
                style={{ padding: 18, textAlign: 'center', color: 'var(--ink-muted)', fontSize: 12.5 }}
              >
                当前筛选状态下暂无复核条目
              </div>
            )}
          </div>

          {/* Bottom Notify-Agent Action Card */}
          <div className="review-submit-card">
            <div className="review-submit-info">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <SlidersHorizontal size={14} style={{ color: 'var(--accent)' }} />
                <span style={{ fontSize: 13, fontWeight: 600 }}>
                  {selectedVersion.version} 复核进度：已复核 {auditStats.reviewed} /{' '}
                  {auditStats.total} 条
                </span>
                <span className="stage-pill verified" style={{ fontSize: 11 }}>
                  对 {auditStats.accurate}
                </span>
                {auditStats.wrong > 0 && (
                  <span
                    className="stage-pill"
                    style={{
                      background: 'var(--danger-soft)',
                      color: 'var(--danger)',
                      fontSize: 11,
                    }}
                  >
                    错 {auditStats.wrong}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                {selectedVersion.reviewNotifiedAt
                  ? `已于 ${selectedVersion.reviewNotifiedAt} 将复核结果通知给智能巡检Agent，修改后可再次通知`
                  : '完成各条分析结论的对/错复核后，一键通知 Agent 固化正确策略或修正偏差'}
              </div>
            </div>

            <button
              type="button"
              className="primary-btn"
              style={{ height: 36 }}
              onClick={() => onNotifyAuditToAgent(selectedVersion.id)}
              disabled={auditStats.reviewed === 0}
            >
              <Send size={13} />
              <span>
                {selectedVersion.reviewNotifiedAt
                  ? '重新通知 Agent'
                  : '将复核结果通知给 Agent'}
              </span>
            </button>
          </div>
        </>
      )}

      {/* Optional Wrong Reason Feedback Dialog (Consistent UX with Effect Test) */}
      {reasonModalFinding && (
        <div
          className="reason-dialog-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-reason-dialog-title"
          onClick={() => setReasonModalFindingId(null)}
        >
          <div className="reason-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="reason-dialog-head">
              <div className="reason-dialog-context">
                <div className="reason-dialog-thumb">
                  <img src={reasonModalFinding.frameSrc} alt={reasonModalFinding.title} />
                  {reasonModalFinding.bbox && (
                    <span
                      className="alert-shot-box"
                      style={{
                        left: `${reasonModalFinding.bbox.x}%`,
                        top: `${reasonModalFinding.bbox.y}%`,
                        width: `${reasonModalFinding.bbox.w}%`,
                        height: `${reasonModalFinding.bbox.h}%`,
                      }}
                    />
                  )}
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <h4 id="audit-reason-dialog-title" className="reason-dialog-title">
                      补充复核错误原因
                    </h4>
                    <span className="optional-pill" style={{ marginLeft: 0 }}>
                      选填 · 用于改进 Agent
                    </span>
                  </div>
                  <div className="reason-dialog-sub">
                    <span className="coord-mono">
                      {formatSec(reasonModalFinding.startSec)}–{formatSec(reasonModalFinding.endSec)}
                    </span>
                    <span>·</span>
                    <span>{reasonModalFinding.title}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setReasonModalFindingId(null)}
                aria-label="关闭反馈对话框"
              >
                <X size={15} />
              </button>
            </div>

            <div className="reason-dialog-body">
              <div>
                <div className="reason-field-label">快捷标签（可多选，点击即选）</div>
                <div className="wrong-reason-chips" style={{ marginTop: 6 }}>
                  {AUDIT_WRONG_CHIPS.map((tag) => {
                    const active = draftReasonTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        className={`reason-chip ${active ? 'active' : ''}`}
                        onClick={() => toggleDraftTag(tag)}
                      >
                        {active && <Check size={11} />}
                        <span>{tag}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="audit-wrong-textarea" className="reason-field-label">
                  具体原因说明（选填）
                </label>
                <textarea
                  id="audit-wrong-textarea"
                  className="reason-dialog-textarea"
                  rows={3}
                  autoFocus
                  value={draftReasonNote}
                  onChange={(e) => setDraftReasonNote(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveReason();
                    }
                  }}
                  placeholder="例如：该处货箱确实占用了安全通道，不能纳入忽略区，应保持告警..."
                />
                <div className="reason-dialog-hint">
                  不填写也可直接跳过，该条结论已标记为「错 · 有误」；支持 Ctrl/⌘ + Enter 快速保存。
                </div>
              </div>
            </div>

            <div className="reason-dialog-foot">
              <button
                type="button"
                className="ghost-link-btn"
                style={{ fontSize: 12, color: 'var(--ink-muted)' }}
                onClick={handleUndoWrong}
              >
                <RotateCcw size={12} />
                <span>撤销标错</span>
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="secondary-btn"
                  style={{ height: 34, fontSize: 12.5 }}
                  onClick={() => setReasonModalFindingId(null)}
                >
                  {reasonModalFinding.wrongReason ? '取消' : '跳过，不填原因'}
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  style={{ height: 34, fontSize: 12.5 }}
                  onClick={handleSaveReason}
                  disabled={
                    draftReasonTags.length === 0 &&
                    draftReasonNote.trim().length === 0 &&
                    !reasonModalFinding.wrongReason
                  }
                >
                  <Check size={13} />
                  <span>
                    {draftReasonTags.length === 0 &&
                    draftReasonNote.trim().length === 0 &&
                    reasonModalFinding.wrongReason
                      ? '清空原因'
                      : '保存错误原因'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Frame Zoom Lightbox */}
      {lightboxItem && (
        <div
          className="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="证据帧大图"
          onClick={() => setLightboxItem(null)}
        >
          <div className="lightbox-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className={`alert-time-range ${lightboxItem.severity ?? 'high'}`}>
                  {lightboxItem.timeRange}
                </span>
                <strong style={{ fontSize: 14 }}>{lightboxItem.title}</strong>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setLightboxItem(null)}
                aria-label="关闭大图"
              >
                <X size={16} />
              </button>
            </div>
            <div className="lightbox-media-stage">
              <img src={lightboxItem.frameSrc} alt={lightboxItem.title} />
              {lightboxItem.bbox && (
                <div
                  className="bbox-item"
                  style={{
                    left: `${lightboxItem.bbox.x}%`,
                    top: `${lightboxItem.bbox.y}%`,
                    width: `${lightboxItem.bbox.w}%`,
                    height: `${lightboxItem.bbox.h}%`,
                  }}
                >
                  <span className="bbox-tag">{lightboxItem.bbox.label}</span>
                </div>
              )}
            </div>
            <div className="lightbox-caption">{lightboxItem.caption}</div>
          </div>
        </div>
      )}
    </div>
  );
};
