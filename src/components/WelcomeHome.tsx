import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  ArrowRight,
  Pause,
  Play,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  GitBranch,
  Film,
  Rocket,
  Clock,
  FolderOpen,
} from 'lucide-react';
import type { CurrentUser, TaskItem } from '../types';
import { TASK_STATUS_META, formatTaskStatusLabel } from '../utils/taskStatus';

interface WelcomeHomeProps {
  currentUser: CurrentUser;
  visibleTasks: TaskItem[];
  onCreateNewTask: (presetId?: string) => void;
  onSelectTask: (taskId: string) => void;
}

interface ReelStage {
  id: string;
  step: string;
  shortLabel: string;
  headline: string;
  camera: string;
  timecode: string;
  frameSrc: string;
  promptText?: string;
  showScanline?: boolean;
  showRoiPoly?: boolean;
  alertBox?: {
    x: number;
    y: number;
    w: number;
    h: number;
    label: string;
  };
  gtBox?: {
    x: number;
    y: number;
    w: number;
    h: number;
    label: string;
  };
  ignoreBox?: {
    x: number;
    y: number;
    w: number;
    h: number;
    label: string;
  };
  hudStatus: string;
  hudTone: 'accent' | 'danger' | 'success';
  showMiniTimeline?: boolean;
  footnote: string;
}

const REEL_STAGES: ReelStage[] = [
  {
    id: 'parse',
    step: '01',
    shortLabel: '需求解析',
    headline: '解析巡检口径 · 自动抽取警戒区',
    camera: 'CAM-B3-DOCK · 1080P',
    timecode: '00:14',
    frameSrc: '/frames/alert-intrusion-1.jpg',
    promptText: '“人员进入 B3 黄线警戒区且未戴安全帽 ≥ 5s 触发高危告警”',
    showScanline: true,
    showRoiPoly: true,
    hudStatus: '语义扫描与 ROI 识别',
    hudTone: 'accent',
    footnote: '自动提取触发条件、停留阈值与空间 ROI 区域',
  },
  {
    id: 'detect',
    step: '02',
    shortLabel: '目标锁定',
    headline: '空间越界判定 · 属性实时锁定',
    camera: 'CAM-B3-DOCK · 1080P',
    timecode: '00:14',
    frameSrc: '/frames/alert-intrusion-1.jpg',
    showRoiPoly: true,
    alertBox: {
      x: 56.5,
      y: 33.5,
      w: 9.5,
      h: 24.5,
      label: '未戴安全帽 · 越线 11s · 96.4%',
    },
    hudStatus: '高危告警命中',
    hudTone: 'danger',
    footnote: '多节点 Workflow 串联检测、轨迹追踪与时序停留状态机',
  },
  {
    id: 'verify',
    step: '03',
    shortLabel: '复核排误',
    headline: 'VLM 二次复核 · 跨场景稳健排误',
    camera: 'CAM-A2-AISLE · 1080P',
    timecode: '00:38',
    frameSrc: '/frames/alert-forklift-2.jpg',
    alertBox: {
      x: 58.5,
      y: 49.5,
      w: 8.5,
      h: 28,
      label: '近叉车 1.6m · 未戴帽 · 94.1%',
    },
    ignoreBox: {
      x: 3,
      y: 26,
      w: 22,
      h: 58,
      label: '忽略区 · 已拦截 2 次误报',
    },
    hudStatus: 'VLM 复核通过 ✓',
    hudTone: 'success',
    footnote: '多模态复核过滤反光、遮挡与正常合规作业干扰',
  },
  {
    id: 'eval',
    step: '04',
    shortLabel: '评测交付',
    headline: '双轨真值对照 · 一键离线/云端交付',
    camera: 'CAM-B3-DOCK · v3',
    timecode: '00:14',
    frameSrc: '/frames/alert-intrusion-1.jpg',
    alertBox: {
      x: 56.5,
      y: 33.5,
      w: 9.5,
      h: 24.5,
      label: '模型报警 · 96.4%',
    },
    gtBox: {
      x: 55.6,
      y: 32.8,
      w: 11.2,
      h: 26.2,
      label: '人工真值 · 正样本命中',
    },
    hudStatus: '主指标 F1 94.2% · 可交付',
    hudTone: 'success',
    showMiniTimeline: true,
    footnote: '支持离线 ZIP 压缩包导出与云端 API 接入',
  },
];

const QUICK_START_SCENES = [
  {
    id: 'preset-dock',
    tag: '仓库装卸区安全',
    title: '装卸月台禁入与未戴安全帽',
    desc: '自动划定黄黑警戒区与左侧忽略通道，联动检测人员越线与安全帽佩戴合规性。',
    frameSrc: '/frames/alert-intrusion-1.jpg',
    meta: '含 2 段示例视频 · 预置真值',
  },
  {
    id: 'preset-forklift',
    tag: '人车防碰撞预警',
    title: '主通道叉车行人近距交汇预警',
    desc: '测算移动叉车与步行人员的横向安全间距，过滤静止停靠车辆与正常作业干扰。',
    frameSrc: '/frames/alert-forklift-2.jpg',
    meta: '人车测距 · 跨机位泛化',
  },
  {
    id: 'preset-coldchain',
    tag: '自定义垂直场景',
    title: '冷链保温门超时未关异常监测',
    desc: '体验 Agent 自动归纳全新业务类别，结合时间停留阈值与门体状态精准告警。',
    frameSrc: '/frames/warehouse-base.jpg',
    meta: 'Agent 智能建类体验',
  },
];

export const WelcomeHome: React.FC<WelcomeHomeProps> = ({
  currentUser,
  visibleTasks,
  onCreateNewTask,
  onSelectTask,
}) => {
  const [stageIdx, setStageIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  // Respect user OS reduced-motion preference cleanly
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq?.matches) {
      setStageIdx(3);
      setIsPaused(true);
    }
  }, []);

  // Choreographed 3.4s stage cycle (pauses cleanly when user clicks Pause or tab is hidden)
  useEffect(() => {
    if (isPaused) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setStageIdx((prev) => (prev + 1) % REEL_STAGES.length);
    }, 3400);
    return () => window.clearInterval(timer);
  }, [isPaused]);

  const currentStage = REEL_STAGES[stageIdx];
  const recentTasks = useMemo(() => visibleTasks.slice(0, 3), [visibleTasks]);
  const latestTask = visibleTasks[0] ?? null;

  return (
    <main className="welcome-scroll" aria-label="智能巡检Agent 欢迎首页">
      <div className="welcome-inner">
        {/* =============================================================== */}
        {/* HERO: Editorial Copy + Live Animated Autonomous Inspection Reel */}
        {/* =============================================================== */}
        <section className="welcome-hero" aria-labelledby="welcome-hero-heading">
          {/* Left Column: Choreographed Editorial Entrance */}
          <div className="welcome-hero-copy">
            <div className="welcome-eyebrow welcome-rise-1">
              <span className="welcome-live-ring" aria-hidden="true" />
              <span>智能巡检Agent · 视觉规则自编排工作台</span>
            </div>

            <h1 id="welcome-hero-heading" className="welcome-h1">
              <span className="welcome-line-mask">
                <span className="welcome-line-inner delay-1">用自然语言与监控画面，</span>
              </span>
              <span className="welcome-line-mask">
                <span className="welcome-line-inner delay-2">
                  编排可验证的<em>视觉巡检</em>
                </span>
              </span>
            </h1>

            <p className="welcome-lead welcome-rise-2">
              输入业务需求或上传现场片段，Agent 自动完成判定口径澄清、多节点工作流编排、模型报警与真值双轨对照评测，并一键输出离线包或云端 API。
            </p>

            <div className="welcome-cta-row welcome-rise-3">
              <button
                type="button"
                className="primary-btn welcome-cta-primary"
                onClick={() => onCreateNewTask()}
              >
                <Plus size={15} />
                <span>新建智能巡检任务</span>
                <ArrowRight size={14} className="welcome-btn-arrow" />
              </button>

              {latestTask ? (
                <button
                  type="button"
                  className="neutral-cta-btn welcome-cta-secondary"
                  onClick={() => onSelectTask(latestTask.id)}
                  title={`进入最近任务：${latestTask.title}`}
                >
                  <span>继续最近任务</span>
                  <ArrowRight size={13} className="welcome-btn-arrow" />
                </button>
              ) : (
                <button
                  type="button"
                  className="neutral-cta-btn welcome-cta-secondary"
                  onClick={() => onCreateNewTask('preset-dock')}
                >
                  <Sparkles size={13} />
                  <span>一键体验示例任务</span>
                </button>
              )}
            </div>

            {/* Open-Ground Fact Strip (No heavy box chrome) */}
            <div className="welcome-facts-strip welcome-rise-4">
              <div className="welcome-fact-item">
                <strong className="coord-mono">多节点</strong>
                <span>可视化自动编排</span>
              </div>
              <span className="welcome-fact-sep" aria-hidden="true" />
              <div className="welcome-fact-item">
                <strong className="coord-mono">双轨对照</strong>
                <span>报警与真值精准对齐</span>
              </div>
              <span className="welcome-fact-sep" aria-hidden="true" />
              <div className="welcome-fact-item">
                <strong className="coord-mono">v1 → v3+</strong>
                <span>补视频迭代趋势追踪</span>
              </div>
            </div>
          </div>

          {/* Right Column: Live Choreographed CCTV Inspection Showcase */}
          <div className="welcome-stage-col welcome-stage-enter">
            <div className="welcome-stage-shell">
              {/* Top Telemetry Chrome */}
              <div className="welcome-stage-topbar">
                <div className="welcome-stage-cam">
                  <span className="rec-dot" />
                  <span className="coord-mono">{currentStage.camera}</span>
                  <span className="welcome-stage-divider">·</span>
                  <span className="coord-mono">{currentStage.timecode}</span>
                </div>
                <span className={`welcome-stage-pill tone-${currentStage.hudTone}`}>
                  {currentStage.hudTone === 'danger' ? (
                    <AlertTriangle size={11} />
                  ) : currentStage.hudTone === 'success' ? (
                    <CheckCircle2 size={11} />
                  ) : (
                    <Sparkles size={11} />
                  )}
                  <span>{currentStage.hudStatus}</span>
                </span>
              </div>

              {/* 16:10 Photorealistic Animated Vision Viewport */}
              <div className="welcome-viewport">
                <img
                  key={currentStage.frameSrc}
                  src={currentStage.frameSrc}
                  alt={currentStage.headline}
                  className="welcome-viewport-img"
                />

                {/* Stage 0: Optical Laser Scanline Sweep */}
                {currentStage.showScanline && !isPaused && (
                  <div className="welcome-scanline" aria-hidden="true" />
                )}

                {/* Stage 0 & 1: Animated SVG Spatial ROI Polygon */}
                {currentStage.showRoiPoly && (
                  <svg
                    className="welcome-roi-svg"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <polygon
                      points="46,24 82,24 84,65 44,65"
                      className="welcome-roi-poly"
                    />
                  </svg>
                )}

                {/* Stage 0: Floating Natural Language Prompt Pill */}
                {currentStage.promptText && (
                  <div className="welcome-prompt-overlay">
                    <Sparkles size={12} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                    <span>{currentStage.promptText}</span>
                  </div>
                )}

                {/* Stage 2: Ignore Mask Box */}
                {currentStage.ignoreBox && (
                  <div
                    className="welcome-ov-box ignore"
                    style={{
                      left: `${currentStage.ignoreBox.x}%`,
                      top: `${currentStage.ignoreBox.y}%`,
                      width: `${currentStage.ignoreBox.w}%`,
                      height: `${currentStage.ignoreBox.h}%`,
                    }}
                  >
                    <span className="welcome-ov-tag ignore">
                      {currentStage.ignoreBox.label}
                    </span>
                  </div>
                )}

                {/* Stage 3: Forest Emerald Ground Truth Overlay */}
                {currentStage.gtBox && (
                  <div
                    className="welcome-ov-box gt"
                    style={{
                      left: `${currentStage.gtBox.x}%`,
                      top: `${currentStage.gtBox.y}%`,
                      width: `${currentStage.gtBox.w}%`,
                      height: `${currentStage.gtBox.h}%`,
                    }}
                  >
                    <span className="welcome-ov-tag gt-bottom">
                      {currentStage.gtBox.label}
                    </span>
                  </div>
                )}

                {/* Stage 1, 2, 3: Crimson Alert Target Lock-on */}
                {currentStage.alertBox && (
                  <div
                    key={`al-${currentStage.id}`}
                    className="welcome-ov-box alert"
                    style={{
                      left: `${currentStage.alertBox.x}%`,
                      top: `${currentStage.alertBox.y}%`,
                      width: `${currentStage.alertBox.w}%`,
                      height: `${currentStage.alertBox.h}%`,
                    }}
                  >
                    <span className="welcome-ov-tag alert">
                      {currentStage.alertBox.label}
                    </span>
                  </div>
                )}

                {/* Stage 3: Compact Animated Dual-Lane Timeline Preview */}
                {currentStage.showMiniTimeline && (
                  <div className="welcome-mini-timeline" aria-hidden="true">
                    <div className="wmt-row">
                      <span className="wmt-label">模型报警</span>
                      <div className="wmt-rail">
                        <span className="wmt-seg danger" style={{ left: '10%', width: '16%' }} />
                        <span className="wmt-seg danger" style={{ left: '42%', width: '15%' }} />
                        <span className="wmt-seg warn" style={{ left: '74%', width: '13%' }} />
                        <span className={`wmt-needle ${isPaused ? 'paused' : ''}`} />
                      </div>
                    </div>
                    <div className="wmt-row">
                      <span className="wmt-label">人工真值</span>
                      <div className="wmt-rail">
                        <span className="wmt-seg gt" style={{ left: '9%', width: '18%' }} />
                        <span className="wmt-seg gt" style={{ left: '41%', width: '17%' }} />
                        <span className="wmt-seg neg" style={{ left: '62%', width: '9%' }} />
                        <span className={`wmt-needle ${isPaused ? 'paused' : ''}`} />
                      </div>
                    </div>
                  </div>
                )}

                {/* Motion Rule Pause/Play Disc Control */}
                <button
                  type="button"
                  className="welcome-pause-btn"
                  onClick={() => setIsPaused((p) => !p)}
                  aria-label={isPaused ? '继续播放推演动画' : '暂停推演动画'}
                  title={isPaused ? '继续推演动画' : '暂停推演动画'}
                >
                  {isPaused ? <Play size={13} /> : <Pause size={13} />}
                </button>
              </div>

              {/* Interactive 4-Step Synchronized Pipeline Strip */}
              <div className="welcome-pipeline-strip" role="tablist" aria-label="巡检能力演示阶段">
                {REEL_STAGES.map((st, idx) => {
                  const active = idx === stageIdx;
                  const passed = idx < stageIdx;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={`welcome-pipe-step ${active ? 'active' : ''} ${
                        passed ? 'passed' : ''
                      }`}
                      onClick={() => setStageIdx(idx)}
                    >
                      <span className="welcome-pipe-num coord-mono">{st.step}</span>
                      <span className="welcome-pipe-label">{st.shortLabel}</span>
                      {active && (
                        <span
                          key={`prog-${stageIdx}-${isPaused ? 'p' : 'r'}`}
                          className={`welcome-pipe-progress ${isPaused ? 'paused' : ''}`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Concise Single-Line Stage Telemetry */}
              <div className="welcome-stage-foot">
                <strong className="welcome-stage-headline">{currentStage.headline}</strong>
                <span className="welcome-stage-note">{currentStage.footnote}</span>
              </div>
            </div>
          </div>
        </section>

        {/* =============================================================== */}
        {/* SECTION 2: Quick-Start Industrial Inspection Scenarios          */}
        {/* =============================================================== */}
        <section className="welcome-section" aria-labelledby="welcome-scenes-title">
          <div className="welcome-section-head">
            <div>
              <h2 id="welcome-scenes-title" className="welcome-section-title">
                典型巡检场景快速起步
              </h2>
              <p className="welcome-section-sub">
                任选高频工业视觉场景一键带入模板，或从空白需求描述直接开始编排
              </p>
            </div>
            <button
              type="button"
              className="ghost-link-btn"
              onClick={() => onCreateNewTask()}
            >
              <span>自定义空白任务</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="welcome-scene-grid">
            {QUICK_START_SCENES.map((scene) => (
              <button
                key={scene.id}
                type="button"
                className="welcome-scene-card"
                onClick={() => onCreateNewTask(scene.id)}
              >
                <div className="welcome-scene-media">
                  <img src={scene.frameSrc} alt={scene.title} />
                </div>
                <div className="welcome-scene-body">
                  <div className="welcome-scene-meta-row">
                    <span className="welcome-scene-tag">{scene.tag}</span>
                    <span className="welcome-scene-hint coord-mono">{scene.meta}</span>
                  </div>
                  <div className="welcome-scene-title">{scene.title}</div>
                  <p className="welcome-scene-desc">{scene.desc}</p>
                  <div className="welcome-scene-link">
                    <span>使用此模板新建任务</span>
                    <ArrowRight size={13} className="welcome-btn-arrow" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* =============================================================== */}
        {/* SECTION 3: Adaptive Recent Tasks OR Zero-Task Onboarding Guide  */}
        {/* =============================================================== */}
        <section className="welcome-section" aria-labelledby="welcome-recent-title">
          {recentTasks.length > 0 ? (
            <>
              <div className="welcome-section-head">
                <div>
                  <h2 id="welcome-recent-title" className="welcome-section-title">
                    {currentUser.role === 'admin'
                      ? `近期巡检任务（管理员视角 · 共 ${visibleTasks.length} 个）`
                      : `${currentUser.name} 的近期巡检任务（共 ${visibleTasks.length} 个）`}
                  </h2>
                  <p className="welcome-section-sub">
                    直接恢复任意任务的 Agent 会话、双轨效果测试或版本复核进度
                  </p>
                </div>
              </div>

              <div className="welcome-recent-grid">
                {recentTasks.map((t) => {
                  const statusMeta = TASK_STATUS_META[t.stage];
                  const latestVer = t.versions?.[t.versions.length - 1];
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className="welcome-recent-card"
                      onClick={() => onSelectTask(t.id)}
                    >
                      <div className="welcome-recent-top">
                        <span className={`task-status-pill ${t.stage}`}>
                          <span className={`status-indicator ${t.stage}`} />
                          <span>{formatTaskStatusLabel(t.stage, t.queueAheadCount)}</span>
                        </span>
                        <span className="coord-mono welcome-recent-ver">
                          {t.workflowVersion}
                        </span>
                      </div>

                      <div className="welcome-recent-title">{t.title}</div>
                      <div className="welcome-recent-goal">{t.inspectionGoal}</div>

                      <div className="welcome-recent-foot">
                        <span className="welcome-recent-meta">
                          <Clock size={11} />
                          <span>{t.updatedAt}</span>
                          <span>·</span>
                          <span>{t.sceneTag}</span>
                        </span>
                        <span className="welcome-recent-go">
                          {latestVer ? (
                            <span className="coord-mono">
                              F1 {latestVer.metrics.primaryScore.toFixed(1)}%
                            </span>
                          ) : (
                            <span>{statusMeta.label}</span>
                          )}
                          <ArrowRight size={12} className="welcome-btn-arrow" />
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="welcome-empty-guide">
              <div className="welcome-empty-head">
                <div className="welcome-empty-icon">
                  <FolderOpen size={18} />
                </div>
                <div>
                  <h2 id="welcome-recent-title" className="welcome-section-title">
                    还没有巡检任务？三步启动你的首个 Agent
                  </h2>
                  <p className="welcome-section-sub">
                    无需编写检测算法代码，从一段现场监控视频开始即可完成全流程交付
                  </p>
                </div>
              </div>

              <div className="welcome-steps-row">
                <div className="welcome-step-card">
                  <span className="welcome-step-idx coord-mono">01</span>
                  <div className="welcome-step-icon">
                    <Film size={15} />
                  </div>
                  <strong>输入需求并上传素材</strong>
                  <span>支持文本或规范文档解析，上传多段本地视频或监控 URL 及可选真值</span>
                </div>
                <div className="welcome-step-card">
                  <span className="welcome-step-idx coord-mono">02</span>
                  <div className="welcome-step-icon">
                    <GitBranch size={15} />
                  </div>
                  <strong>对话编排与双轨复核</strong>
                  <span>Agent 自动构建多节点工作流，通过报警/真值双轨时间轴精准调优</span>
                </div>
                <div className="welcome-step-card">
                  <span className="welcome-step-idx coord-mono">03</span>
                  <div className="welcome-step-icon">
                    <Rocket size={15} />
                  </div>
                  <strong>一键导出或云端 API 接入</strong>
                  <span>导出离线压缩包本地部署，或直接调用云端 REST API 接入监控流</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={() => onCreateNewTask()}
                >
                  <Plus size={14} />
                  <span>立即创建首个巡检任务</span>
                </button>
                <span className="welcome-empty-role-note">
                  <ShieldCheck size={12} />
                  <span>当前账号：{currentUser.name}（{currentUser.title}）</span>
                </span>
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
};
