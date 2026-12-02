import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  AlertTriangle,
  CheckCircle2,
  Check,
  X,
  Maximize2,
  Sparkles,
  Film,
  Send,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  Eye,
  EyeOff,
  MessageSquarePlus,
  Pencil,
  RotateCcw,
} from 'lucide-react';
import type {
  AlertInterval,
  GroundTruthSegment,
  MediaAssetItem,
  MediaSourceMode,
  TaskItem,
} from '../types';
import { formatSec } from '../utils/zipExport';
import { MediaGroundTruthStudio } from './MediaGroundTruthStudio';

interface TestResultsWorkspaceProps {
  task: TaskItem;
  focusedAlertId: string | null;
  isTesting: boolean;
  testProgress: number;
  testStageText: string;
  onUpdateTestMedia: (patch: {
    sourceMode?: MediaSourceMode;
    assets?: MediaAssetItem[];
    groundTruthFileName?: string;
  }) => void;
  onRunConfiguredTest: () => void;
  onSelectAlert: (alertId: string) => void;
  onSetAlertVerdict: (
    alertId: string,
    feedback: 'accurate' | 'false_positive' | undefined,
    wrongReason?: string
  ) => void;
  onMarkAllAccurate: () => void;
  onSubmitReviewToAgent: () => void;
  onToast: (title: string, detail: string) => void;
}

const WRONG_REASON_CHIPS = [
  '区域外目标',
  '正常合规作业',
  '光影/反光干扰',
  '停留时间过短',
  '目标类别误识',
  '遮挡/重影误检',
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

export const TestResultsWorkspace: React.FC<TestResultsWorkspaceProps> = ({
  task,
  focusedAlertId,
  isTesting,
  testProgress,
  testStageText,
  onUpdateTestMedia,
  onRunConfiguredTest,
  onSelectAlert,
  onSetAlertVerdict,
  onMarkAllAccurate,
  onSubmitReviewToAgent,
  onToast,
}) => {
  const testRun = task.testRun;
  const mediaAssets = task.testMediaAssets ?? [];
  const mediaSourceMode: MediaSourceMode = task.testMediaSourceMode ?? 'local';

  // Sub-mode: 'playback' (annotated replay + triage) vs 'media' (upload/URL + GT annotate/import)
  const [subMode, setSubMode] = useState<'playback' | 'media'>(
    testRun ? 'playback' : 'media'
  );

  // Switch automatically to playback when a fresh test run completes
  const prevRunIdRef = useRef<string | null>(testRun?.id ?? null);
  useEffect(() => {
    const nextId = testRun?.id ?? null;
    if (nextId && nextId !== prevRunIdRef.current) {
      setSubMode('playback');
    } else if (!nextId) {
      setSubMode('media');
    }
    prevRunIdRef.current = nextId;
  }, [testRun?.id, task.id]);

  // Playback & overlay toggles
  const videoRef = useRef<HTMLVideoElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playSpeed, setPlaySpeed] = useState<1 | 2>(1);
  const [currentSec, setCurrentSec] = useState(14);
  const [showAlertOverlay, setShowAlertOverlay] = useState(true);
  const [showGtOverlay, setShowGtOverlay] = useState(true);

  // Timeline hover tooltip
  const [hoverTip, setHoverTip] = useState<TimelineHoverTooltip | null>(null);

  // Alert list triage filter & optional false-positive reason dialog
  const [verdictFilter, setVerdictFilter] = useState<'all' | 'pending' | 'accurate' | 'wrong'>('all');
  const [lightboxAlert, setLightboxAlert] = useState<AlertInterval | null>(null);
  const [reasonModalAlertId, setReasonModalAlertId] = useState<string | null>(null);
  const [draftReasonTags, setDraftReasonTags] = useState<string[]>([]);
  const [draftReasonNote, setDraftReasonNote] = useState('');

  const reasonModalAlert = useMemo(
    () => testRun?.alerts.find((a) => a.id === reasonModalAlertId) ?? null,
    [testRun, reasonModalAlertId]
  );

  // Close optional reason dialog cleanly with Esc
  useEffect(() => {
    if (!reasonModalAlertId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setReasonModalAlertId(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [reasonModalAlertId]);

  const openReasonDialog = (al: AlertInterval) => {
    const existing = (al.wrongReason ?? '').trim();
    if (existing) {
      const parts = existing
        .split(/[；;]/)
        .map((p) => p.trim())
        .filter(Boolean);
      const matchedTags = parts.filter((p) => WRONG_REASON_CHIPS.includes(p));
      const freeParts = parts.filter((p) => !WRONG_REASON_CHIPS.includes(p));
      setDraftReasonTags(matchedTags);
      setDraftReasonNote(freeParts.join('；'));
    } else {
      setDraftReasonTags([]);
      setDraftReasonNote('');
    }
    setReasonModalAlertId(al.id);
  };

  const toggleDraftReasonTag = (tag: string) => {
    setDraftReasonTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleSaveReasonDialog = () => {
    if (!reasonModalAlert) return;
    const combined = [...draftReasonTags, draftReasonNote.trim()]
      .filter(Boolean)
      .join('；');
    onSetAlertVerdict(reasonModalAlert.id, 'false_positive', combined || undefined);
    setReasonModalAlertId(null);
  };

  const handleUndoWrongFromDialog = () => {
    if (!reasonModalAlert) return;
    onSetAlertVerdict(reasonModalAlert.id, undefined, undefined);
    setReasonModalAlertId(null);
  };

  const groundTruths: GroundTruthSegment[] = testRun?.groundTruths ?? [];
  const hasGroundTruth = groundTruths.length > 0;
  const positiveGts = useMemo(
    () => groundTruths.filter((g) => g.polarity === 'positive'),
    [groundTruths]
  );

  // Seek playback when an alert is focused from Chat or Alert list
  useEffect(() => {
    if (!testRun || !focusedAlertId) return;
    const hit = testRun.alerts.find((a) => a.id === focusedAlertId);
    if (!hit) return;
    const mid = Math.round((hit.startSec + hit.endSec) / 2);
    setCurrentSec(mid);
    if (testRun.videoUrl && videoRef.current) {
      videoRef.current.currentTime = Math.min(mid, videoRef.current.duration || mid);
    }
  }, [focusedAlertId, testRun]);

  // Sync native video playback rate
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playSpeed;
    }
  }, [playSpeed]);

  // Simulated playback when running on built-in demo footage
  useEffect(() => {
    if (!isPlaying || !testRun || testRun.videoUrl || subMode !== 'playback') return;
    const stepMs = playSpeed === 2 ? 250 : 500;
    const timer = window.setInterval(() => {
      setCurrentSec((prev) => {
        const next = prev + 0.5;
        return next >= testRun.durationSec ? 0 : next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [isPlaying, testRun, playSpeed, subMode]);

  const activeAlert = testRun?.alerts.find(
    (a) => currentSec >= a.startSec && currentSec <= a.endSec
  );

  const activeGt = groundTruths.find(
    (g) => currentSec >= g.startSec && currentSec <= g.endSec
  );

  const displayFrameSrc =
    activeAlert?.frameSrc ??
    testRun?.alerts.find((a) => a.id === focusedAlertId)?.frameSrc ??
    '/frames/warehouse-base.jpg';

  // Compute GT match per alert
  const alertGtMatchMap = useMemo(() => {
    const map: Record<string, GroundTruthSegment | undefined> = {};
    if (!testRun) return map;
    testRun.alerts.forEach((al) => {
      map[al.id] = positiveGts.find((gt) =>
        rangesOverlap(al.startSec, al.endSec, gt.startSec, gt.endSec)
      );
    });
    return map;
  }, [testRun, positiveGts]);

  const matchedPositiveGtCount = useMemo(() => {
    if (!testRun) return 0;
    return positiveGts.filter((gt) =>
      testRun.alerts.some((al) => rangesOverlap(al.startSec, al.endSec, gt.startSec, gt.endSec))
    ).length;
  }, [testRun, positiveGts]);

  // Review counts
  const reviewStats = useMemo(() => {
    const alerts = testRun?.alerts ?? [];
    const accurate = alerts.filter((a) => a.feedback === 'accurate').length;
    const wrong = alerts.filter((a) => a.feedback === 'false_positive').length;
    const reviewed = accurate + wrong;
    const pending = alerts.length - reviewed;
    return { total: alerts.length, accurate, wrong, reviewed, pending };
  }, [testRun]);

  const filteredAlerts = useMemo(() => {
    const alerts = testRun?.alerts ?? [];
    if (verdictFilter === 'pending') return alerts.filter((a) => !a.feedback);
    if (verdictFilter === 'accurate') return alerts.filter((a) => a.feedback === 'accurate');
    if (verdictFilter === 'wrong') return alerts.filter((a) => a.feedback === 'false_positive');
    return alerts;
  }, [testRun, verdictFilter]);

  const togglePlay = () => {
    if (testRun?.videoUrl && videoRef.current) {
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
    if (!testRun) return;
    const clamped = Math.max(0, Math.min(testRun.durationSec, sec));
    setCurrentSec(clamped);
    if (testRun.videoUrl && videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!testRun) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTo(pct * testRun.durationSec);
  };

  const jumpRelativeAlert = (dir: -1 | 1) => {
    if (!testRun || testRun.alerts.length === 0) return;
    const idx = testRun.alerts.findIndex((a) => a.id === focusedAlertId);
    const nextIdx =
      idx === -1
        ? 0
        : (idx + dir + testRun.alerts.length) % testRun.alerts.length;
    onSelectAlert(testRun.alerts[nextIdx].id);
  };

  const totalPreparedGt = mediaAssets.reduce((s, a) => s + a.segments.length, 0);

  return (
    <div className="test-workspace-root">
      {/* Top Sub-Mode Bar + Primary Run Test CTA */}
      <div className="toolbar-strip">
        <div className="segmented-control" role="tablist" aria-label="效果测试子视图">
          <button
            type="button"
            role="tab"
            aria-selected={subMode === 'playback'}
            className={`seg-btn ${subMode === 'playback' ? 'active' : ''}`}
            onClick={() => setSubMode('playback')}
            disabled={!testRun && !isTesting}
          >
            <Play size={12} />
            <span>回放与复核</span>
            {testRun && <span className="tab-count">{testRun.alerts.length}</span>}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subMode === 'media'}
            className={`seg-btn ${subMode === 'media' ? 'active' : ''}`}
            onClick={() => setSubMode('media')}
          >
            <Film size={12} />
            <span>测试素材与真值</span>
            {mediaAssets.length > 0 && <span className="tab-count">{mediaAssets.length}</span>}
          </button>
        </div>

        <button
          type="button"
          className="neutral-cta-btn"
          style={{ height: 34, padding: '0 12px', fontSize: 12.5, whiteSpace: 'nowrap' }}
          onClick={() => {
            setSubMode('playback');
            onRunConfiguredTest();
          }}
          disabled={isTesting}
        >
          <Sparkles size={13} />
          <span>
            {isTesting
              ? '运行测试中...'
              : mediaAssets.length > 0
                ? `运行测试 (${mediaAssets.length})`
                : '运行示例测试'}
          </span>
        </button>
      </div>

      {/* Live 4-Stage Execution Progress Bar */}
      {isTesting && (
        <div className="run-progress-box">
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            <span style={{ color: 'var(--accent)' }}>{testStageText}</span>
            <span className="coord-mono">{testProgress}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-bar-fill" style={{ width: `${testProgress}%` }} />
          </div>
        </div>
      )}

      {/* SUB-MODE A: Upload Test Media (Local Multi-Video / Single URL) + Video Annotation + GT File Import */}
      {subMode === 'media' && (
        <div className="panel-card" style={{ gap: 14 }}>
          <div className="panel-card-header">
            <div>
              <div className="panel-card-title">配置效果测试素材与真值（可选）</div>
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                支持本地多段视频或单个视频 URL；可直接在视频上标注真值或导入已有 .json 真值文件，跑完测试后将在时间轴双轨高亮对比
              </div>
            </div>
            {totalPreparedGt > 0 && (
              <span className="stage-pill verified">
                <span className="stage-dot" />
                已含 {totalPreparedGt} 条真值
              </span>
            )}
          </div>

          <MediaGroundTruthStudio
            taskName={task.title}
            businessCategory={task.sceneTag}
            sourceMode={mediaSourceMode}
            assets={mediaAssets}
            onChangeSourceMode={(mode) => onUpdateTestMedia({ sourceMode: mode })}
            onChangeAssets={(next) => onUpdateTestMedia({ assets: next })}
            onChangeGroundTruthFileName={(name) =>
              onUpdateTestMedia({ groundTruthFileName: name })
            }
            onExportSuccess={(filename, videoCount, annCount) =>
              onToast(
                `已导出真值文件 ${filename}`,
                `包含 ${videoCount} 段视频、共 ${annCount} 条真值标注`
              )
            }
            onImportNotice={(title, detail) => onToast(title, detail)}
          />

          <div className="inline-card-footer">
            <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
              {mediaAssets.length > 0
                ? `已就绪 ${mediaAssets.length} 段测试视频 · ${totalPreparedGt} 条真值，点击右侧即可开始效果测试`
                : '尚未上传自定义视频时，点击右侧也可一键使用内置监控片段体验效果测试'}
            </span>
            <button
              type="button"
              className="neutral-cta-btn"
              onClick={() => {
                setSubMode('playback');
                onRunConfiguredTest();
              }}
              disabled={isTesting}
            >
              <Play size={14} />
              <span>开始运行效果测试</span>
            </button>
          </div>
        </div>
      )}

      {/* SUB-MODE B: Annotated Replay Player + Dual-Lane Hover Timeline + Triage Review Deck */}
      {subMode === 'playback' && testRun && (
        <>
          {/* Compact Adaptive Metrics Strip */}
          <div className="metrics-strip">
            <div className="metric-cell">
              <div className="metric-label">模型报警区间</div>
              <div className="metric-value danger">{testRun.alerts.length} 段</div>
            </div>
            {hasGroundTruth ? (
              <>
                <div className="metric-cell">
                  <div className="metric-label">真值正样本命中</div>
                  <div className="metric-value success">
                    {matchedPositiveGtCount} / {positiveGts.length}
                  </div>
                </div>
                <div className="metric-cell">
                  <div className="metric-label">真值外告警</div>
                  <div className="metric-value" style={{ color: 'var(--warning)' }}>
                    {testRun.alerts.filter((a) => !alertGtMatchMap[a.id]).length} 段
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="metric-cell">
                  <div className="metric-label">VLM 过滤误报</div>
                  <div className="metric-value success">{testRun.filteredFalsePositives} 次</div>
                </div>
                <div className="metric-cell">
                  <div className="metric-label">平均置信度</div>
                  <div className="metric-value">
                    {(testRun.avgConfidence * 100).toFixed(1)}%
                  </div>
                </div>
              </>
            )}
            <div className="metric-cell">
              <div className="metric-label">人工确认进度</div>
              <div className="metric-value">
                {reviewStats.reviewed} / {reviewStats.total}
              </div>
            </div>
          </div>

          {/* Annotated Video Player with Toggleable Alert + Ground Truth Overlays */}
          <div className="stage-viewport">
            <div className="camera-hud">
              <div className="hud-left-stack">
                <span className="hud-pill hud-filename-pill" title={testRun.videoName}>
                  <span className="rec-dot" />
                  <span className="hud-filename-text">{testRun.videoName}</span>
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

              {/* Interactive Overlay Layer Toggles */}
              <div className="hud-layer-toggles" style={{ pointerEvents: 'auto' }}>
                <button
                  type="button"
                  className={`hud-toggle-pill ${showAlertOverlay ? 'on-alert' : ''}`}
                  onClick={() => setShowAlertOverlay((v) => !v)}
                  title="显示/隐藏模型报警框叠加层"
                >
                  {showAlertOverlay ? <Eye size={11} /> : <EyeOff size={11} />}
                  <span>报警框</span>
                </button>
                {hasGroundTruth && (
                  <button
                    type="button"
                    className={`hud-toggle-pill ${showGtOverlay ? 'on-gt' : ''}`}
                    onClick={() => setShowGtOverlay((v) => !v)}
                    title="显示/隐藏人工真值框叠加层"
                  >
                    {showGtOverlay ? <Eye size={11} /> : <EyeOff size={11} />}
                    <span>真值框</span>
                  </button>
                )}
              </div>
            </div>

            {testRun.videoUrl ? (
              <video
                ref={videoRef}
                src={testRun.videoUrl}
                onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
                playsInline
              />
            ) : (
              <img src={displayFrameSrc} alt="带标注测试视频当前播放画面" />
            )}

            {/* Synchronized Spatial Overlays (Model Alert + Ground Truth GT) */}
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

          {/* Dual-Lane Interactive Timeline (Alert Track + Ground-Truth Track) with Hover Tooltips */}
          <div className="dual-timeline-card">
            <div className="dual-timeline-controls">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={togglePlay}
                  style={{ background: 'var(--bg-subtle)' }}
                  aria-label={isPlaying ? '暂停测试视频' : '播放测试视频'}
                >
                  {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                </button>
                <button
                  type="button"
                  className="mini-action-btn"
                  onClick={() => setPlaySpeed((s) => (s === 1 ? 2 : 1))}
                  title="切换播放倍速"
                >
                  {playSpeed}x
                </button>
                <button
                  type="button"
                  className="mini-action-btn"
                  onClick={() => jumpRelativeAlert(-1)}
                  title="跳转到上一条报警区间"
                  aria-label="上一条报警"
                >
                  <ChevronLeft size={13} />
                </button>
                <button
                  type="button"
                  className="mini-action-btn"
                  onClick={() => jumpRelativeAlert(1)}
                  title="跳转到下一条报警区间"
                  aria-label="下一条报警"
                >
                  <ChevronRight size={13} />
                </button>
              </div>

              <span className="coord-mono">
                {formatSec(currentSec)} / {formatSec(testRun.durationSec)}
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

            {/* Dual Tracks Container with Floating Hover Tooltip */}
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

              {/* Lane 1: Predicted Alerts */}
              <div className="track-lane-row">
                <span className="track-lane-label">模型报警</span>
                <div className="track-lane-rail" onClick={handleScrub}>
                  {testRun.alerts.map((al) => {
                    const left = (al.startSec / testRun.durationSec) * 100;
                    const width = Math.max(
                      3.2,
                      ((al.endSec - al.startSec) / testRun.durationSec) * 100
                    );
                    const matchedGt = alertGtMatchMap[al.id];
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
                                  : '⚠ 真值中未标注该段，请确认是否误报'
                                : al.ruleNodeLabel
                            }`,
                            tone: al.severity === 'high' ? 'danger' : 'warning',
                          })
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectAlert(al.id);
                        }}
                        aria-label={`报警区间 ${formatSec(al.startSec)} 至 ${formatSec(al.endSec)} ${al.title}`}
                      />
                    );
                  })}

                  {/* Playhead needle */}
                  <span
                    className="track-playhead"
                    style={{
                      left: `${(currentSec / Math.max(1, testRun.durationSec)) * 100}%`,
                    }}
                  />
                </div>
              </div>

              {/* Lane 2: Ground Truth Intervals (if provided) */}
              {hasGroundTruth && (
                <div className="track-lane-row">
                  <span className="track-lane-label">人工真值</span>
                  <div className="track-lane-rail gt-rail" onClick={handleScrub}>
                    {groundTruths.map((gt) => {
                      const left = (gt.startSec / testRun.durationSec) * 100;
                      const width = Math.max(
                        3.2,
                        ((gt.endSec - gt.startSec) / testRun.durationSec) * 100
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
                              detail: gt.note || '点击跳转播放该真值时间段',
                              tone: gt.polarity === 'positive' ? 'success' : 'ignore',
                            })
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            seekTo(Math.round((gt.startSec + gt.endSec) / 2));
                          }}
                          aria-label={`真值区间 ${formatSec(gt.startSec)} 至 ${formatSec(gt.endSec)} ${gt.label}`}
                        />
                      );
                    })}

                    <span
                      className="track-playhead"
                      style={{
                        left: `${(currentSec / Math.max(1, testRun.durationSec)) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Alert Triage & Verdict Deck */}
          <div className="triage-section">
            <div className="triage-header-bar">
              <div className="triage-filter-pills" role="tablist" aria-label="报警确认状态筛选">
                {[
                  { id: 'all', label: `全部 (${reviewStats.total})` },
                  { id: 'pending', label: `待确认 (${reviewStats.pending})` },
                  { id: 'accurate', label: `对 (${reviewStats.accurate})` },
                  { id: 'wrong', label: `错 (${reviewStats.wrong})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={verdictFilter === tab.id}
                    className={`triage-filter-btn ${verdictFilter === tab.id ? 'active' : ''}`}
                    onClick={() => setVerdictFilter(tab.id as typeof verdictFilter)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {reviewStats.pending > 0 && (
                <button
                  type="button"
                  className="ghost-link-btn"
                  style={{ fontSize: 12 }}
                  onClick={onMarkAllAccurate}
                >
                  <Check size={12} />
                  <span>其余均标为正确</span>
                </button>
              )}
            </div>

            <div className="alert-list">
              {filteredAlerts.map((al) => {
                const isFocused = focusedAlertId === al.id || activeAlert?.id === al.id;
                const matchedGt = alertGtMatchMap[al.id];
                const isWrong = al.feedback === 'false_positive';
                const isRight = al.feedback === 'accurate';

                return (
                  <article
                    key={al.id}
                    className={`alert-card triage-card ${isFocused ? 'active' : ''} ${
                      isRight ? 'verdict-ok' : isWrong ? 'verdict-wrong' : ''
                    }`}
                    onClick={() => onSelectAlert(al.id)}
                  >
                    <button
                      type="button"
                      className="alert-shot-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLightboxAlert(al);
                      }}
                      title="放大查看告警抓拍图"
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

                        <span className="coord-mono">
                          {(al.confidence * 100).toFixed(1)}%
                        </span>
                      </div>

                      <div className="alert-title">{al.title}</div>
                      <p className="alert-desc">{al.message}</p>

                      {/* Crisp Binary Verdict Controls (对 / 错) */}
                      <div className="alert-card-foot" onClick={(e) => e.stopPropagation()}>
                        <span className="mini-tag">{al.ruleNodeLabel}</span>

                        <div className="verdict-toggle-group" role="group" aria-label="确认报警正误">
                          <button
                            type="button"
                            className={`verdict-btn ok ${isRight ? 'selected' : ''}`}
                            onClick={() =>
                              onSetAlertVerdict(
                                al.id,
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
                                onSetAlertVerdict(al.id, undefined, undefined);
                              } else {
                                // Mark as wrong immediately (reason is optional) and pop up the lightweight feedback dialog
                                onSetAlertVerdict(al.id, 'false_positive', undefined);
                                openReasonDialog({ ...al, feedback: 'false_positive', wrongReason: undefined });
                              }
                            }}
                          >
                            <X size={12} />
                            <span>错 · 误报</span>
                          </button>
                        </div>
                      </div>

                      {/* Compact Optional Reason Summary Strip when marked Wrong */}
                      {isWrong && (
                        <div
                          className="wrong-reason-strip"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {al.wrongReason?.trim() ? (
                            <>
                              <span className="wrong-reason-summary" title={al.wrongReason}>
                                <strong>误报原因：</strong>
                                {al.wrongReason}
                              </span>
                              <button
                                type="button"
                                className="wrong-reason-edit-btn"
                                onClick={() => openReasonDialog(al)}
                              >
                                <Pencil size={11} />
                                <span>编辑</span>
                              </button>
                            </>
                          ) : (
                            <>
                              <span className="wrong-reason-empty">
                                已标为误报 · 未填具体原因（选填）
                              </span>
                              <button
                                type="button"
                                className="wrong-reason-edit-btn"
                                onClick={() => openReasonDialog(al)}
                              >
                                <MessageSquarePlus size={11} />
                                <span>补充错误原因</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}

              {filteredAlerts.length === 0 && (
                <div
                  className="panel-card"
                  style={{ padding: 18, textAlign: 'center', color: 'var(--ink-muted)', fontSize: 12.5 }}
                >
                  当前筛选状态下暂无报警记录
                </div>
              )}
            </div>
          </div>

          {/* Batch Confirmation & Send-to-Agent Bar */}
          <div className="review-submit-card">
            <div className="review-submit-info">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <SlidersHorizontal size={14} style={{ color: 'var(--accent)' }} />
                <span style={{ fontSize: 13, fontWeight: 600 }}>
                  复核确认汇总：已确认 {reviewStats.reviewed} / {reviewStats.total} 条
                </span>
                <span className="stage-pill verified" style={{ fontSize: 11 }}>
                  对 {reviewStats.accurate}
                </span>
                {reviewStats.wrong > 0 && (
                  <span className="stage-pill" style={{ background: 'var(--danger-soft)', color: 'var(--danger)', fontSize: 11 }}>
                    错 {reviewStats.wrong}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                {testRun.reviewSubmittedAt
                  ? `已于 ${testRun.reviewSubmittedAt} 将确认结果发送给智能巡检Agent，修改后可再次发送`
                  : '确认完各条报警的对/错结果后，一键打包发送给 Agent 自动优化规则与工作流'}
              </div>
            </div>

            <button
              type="button"
              className="primary-btn"
              style={{ height: 36 }}
              onClick={onSubmitReviewToAgent}
              disabled={reviewStats.reviewed === 0}
            >
              <Send size={13} />
              <span>
                {testRun.reviewSubmittedAt
                  ? '重新发送确认结果给 Agent'
                  : '将确认结果发送给 Agent'}
              </span>
            </button>
          </div>
        </>
      )}

      {/* Optional False-Positive Reason Feedback Dialog */}
      {reasonModalAlert && (
        <div
          className="reason-dialog-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reason-dialog-title"
          onClick={() => setReasonModalAlertId(null)}
        >
          <div className="reason-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="reason-dialog-head">
              <div className="reason-dialog-context">
                <div className="reason-dialog-thumb">
                  <img src={reasonModalAlert.frameSrc} alt={reasonModalAlert.title} />
                  <span
                    className="alert-shot-box"
                    style={{
                      left: `${reasonModalAlert.bbox.x}%`,
                      top: `${reasonModalAlert.bbox.y}%`,
                      width: `${reasonModalAlert.bbox.w}%`,
                      height: `${reasonModalAlert.bbox.h}%`,
                    }}
                  />
                </div>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                    <h4 id="reason-dialog-title" className="reason-dialog-title">
                      补充错误原因
                    </h4>
                    <span className="optional-pill" style={{ marginLeft: 0 }}>
                      选填 · 用于改进 Agent
                    </span>
                  </div>
                  <div className="reason-dialog-sub">
                    <span className="coord-mono">
                      {formatSec(reasonModalAlert.startSec)}–{formatSec(reasonModalAlert.endSec)}
                    </span>
                    <span>·</span>
                    <span>{reasonModalAlert.title}</span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setReasonModalAlertId(null)}
                aria-label="关闭反馈对话框"
                title="跳过并关闭（保留误报标记）"
              >
                <X size={15} />
              </button>
            </div>

            <div className="reason-dialog-body">
              <div>
                <div className="reason-field-label">快捷标签（可多选，点击即选）</div>
                <div className="wrong-reason-chips" style={{ marginTop: 6 }}>
                  {WRONG_REASON_CHIPS.map((reason) => {
                    const active = draftReasonTags.includes(reason);
                    return (
                      <button
                        key={reason}
                        type="button"
                        className={`reason-chip ${active ? 'active' : ''}`}
                        onClick={() => toggleDraftReasonTag(reason)}
                      >
                        {active && <Check size={11} />}
                        <span>{reason}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label htmlFor="wrong-reason-textarea" className="reason-field-label">
                  具体原因说明（选填）
                </label>
                <textarea
                  id="wrong-reason-textarea"
                  className="reason-dialog-textarea"
                  rows={3}
                  autoFocus
                  value={draftReasonNote}
                  onChange={(e) => setDraftReasonNote(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      handleSaveReasonDialog();
                    }
                  }}
                  placeholder="例如：这是右侧装卸口临时周转货箱，属于正常装卸作业，不需要触发占道告警..."
                />
                <div className="reason-dialog-hint">
                  不填写也可直接跳过，该条记录已标记为「错 · 误报」；支持 Ctrl/⌘ + Enter 快速保存。
                </div>
              </div>
            </div>

            <div className="reason-dialog-foot">
              <button
                type="button"
                className="ghost-link-btn"
                style={{ fontSize: 12, color: 'var(--ink-muted)' }}
                onClick={handleUndoWrongFromDialog}
              >
                <RotateCcw size={12} />
                <span>撤销标错</span>
              </button>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="secondary-btn"
                  style={{ height: 34, fontSize: 12.5 }}
                  onClick={() => setReasonModalAlertId(null)}
                >
                  {reasonModalAlert.wrongReason ? '取消' : '跳过，不填原因'}
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  style={{ height: 34, fontSize: 12.5 }}
                  onClick={handleSaveReasonDialog}
                  disabled={
                    draftReasonTags.length === 0 &&
                    draftReasonNote.trim().length === 0 &&
                    !reasonModalAlert.wrongReason
                  }
                >
                  <Check size={13} />
                  <span>
                    {draftReasonTags.length === 0 &&
                    draftReasonNote.trim().length === 0 &&
                    reasonModalAlert.wrongReason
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
      {lightboxAlert && (
        <div
          className="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="告警抓拍大图"
          onClick={() => setLightboxAlert(null)}
        >
          <div className="lightbox-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="lightbox-head">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className={`alert-time-range ${lightboxAlert.severity}`}>
                  {formatSec(lightboxAlert.startSec)} – {formatSec(lightboxAlert.endSec)}
                </span>
                <strong style={{ fontSize: 14 }}>{lightboxAlert.title}</strong>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setLightboxAlert(null)}
                aria-label="关闭大图"
              >
                <X size={16} />
              </button>
            </div>
            <div className="lightbox-media-stage">
              <img src={lightboxAlert.frameSrc} alt={lightboxAlert.title} />
              <div
                className="bbox-item"
                style={{
                  left: `${lightboxAlert.bbox.x}%`,
                  top: `${lightboxAlert.bbox.y}%`,
                  width: `${lightboxAlert.bbox.w}%`,
                  height: `${lightboxAlert.bbox.h}%`,
                }}
              >
                <span className="bbox-tag">
                  {lightboxAlert.bbox.label} · {(lightboxAlert.confidence * 100).toFixed(1)}%
                </span>
              </div>
            </div>
            <div className="lightbox-caption">{lightboxAlert.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};
