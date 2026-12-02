import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Code2,
  GitBranch,
  Play,
  Pause,
  Sparkles,
  Film,
  ScanEye,
  Crosshair,
  Timer,
  Brain,
  BellRing,
  CheckCircle2,
  Activity,
} from 'lucide-react';
import type { TaskItem, WorkflowNode } from '../types';
import { buildRulesYaml, buildWorkflowGraph } from '../utils/zipExport';

interface WorkflowCanvasProps {
  task: TaskItem;
  onCompileWorkflow: () => void;
}

const STAGE_W = 504;
const STAGE_H = 516;
const NODE_W = 216;
const NODE_H = 114;

/** 5-phase pipeline cycle reflecting real parallel execution of Step 3 & Step 4 */
const PIPELINE_PHASES: Array<{
  activeNodes: string[];
  activeEdges: string[];
  doneNodes: string[];
  label: string;
  latencyLabel: string;
}> = [
  {
    activeNodes: ['node-ingest'],
    activeEdges: ['e1'],
    doneNodes: [],
    label: 'STEP 01 · 视频流解码与 5 FPS 关键帧抽取',
    latencyLabel: '18ms',
  },
  {
    activeNodes: ['node-detect'],
    activeEdges: ['e2', 'e3'],
    doneNodes: ['node-ingest'],
    label: 'STEP 02 · 目标检测、安全帽属性与 ByteTrack 跟踪',
    latencyLabel: '42ms',
  },
  {
    activeNodes: ['node-roi', 'node-temporal'],
    activeEdges: ['e4', 'e5'],
    doneNodes: ['node-ingest', 'node-detect'],
    label: 'STEP 03 & 04 · 并行执行 ROI 空间越界判定与时序停留计时',
    latencyLabel: '54ms',
  },
  {
    activeNodes: ['node-vlm'],
    activeEdges: ['e6'],
    doneNodes: ['node-ingest', 'node-detect', 'node-roi', 'node-temporal'],
    label: 'STEP 05 · VLM 多模态二次复核过滤光照与合规误报',
    latencyLabel: '518ms',
  },
  {
    activeNodes: ['node-alert'],
    activeEdges: [],
    doneNodes: ['node-ingest', 'node-detect', 'node-roi', 'node-temporal', 'node-vlm'],
    label: 'STEP 06 · 抓拍证据截图、截取前后片段并触发告警推送',
    latencyLabel: '642ms',
  },
];

const NODE_LAYOUT: Record<string, { x: number; y: number }> = {
  'node-ingest': { x: 12, y: 18 },
  'node-detect': { x: 276, y: 18 },
  'node-roi': { x: 12, y: 196 },
  'node-temporal': { x: 276, y: 196 },
  'node-vlm': { x: 12, y: 376 },
  'node-alert': { x: 276, y: 376 },
};

const NODE_ICON: Record<WorkflowNode['category'], React.ComponentType<{ size?: number | string }>> =
  {
    input: Film,
    detect: ScanEye,
    spatial: Crosshair,
    temporal: Timer,
    verify: Brain,
    output: BellRing,
  };

function getNodeMetricTag(node: WorkflowNode, task: TaskItem): string {
  switch (node.category) {
    case 'input':
      return '5 FPS · H.264';
    case 'detect':
      return `Conf ≥ ${task.ruleDetails.confidenceThreshold.toFixed(2)}`;
    case 'spatial': {
      const roi = task.annotations.filter((a) => a.kind === 'roi').length;
      const ign = task.annotations.filter((a) => a.kind === 'ignore').length;
      return `ROI ${roi} · 掩码 ${ign}`;
    }
    case 'temporal':
      return `停留 ≥ ${task.ruleDetails.dwellSeconds}s`;
    case 'verify':
      return task.ruleDetails.requireVlmVerify ? 'VLM 已启用' : '直通模式';
    case 'output':
      return `${task.ruleDetails.alertChannels.length} 路推送`;
  }
}

export const WorkflowCanvas: React.FC<WorkflowCanvasProps> = ({
  task,
  onCompileWorkflow,
}) => {
  const [viewMode, setViewMode] = useState<'graph' | 'yaml' | 'json'>('graph');
  const [zoom, setZoom] = useState<number>(1);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [phaseIdx, setPhaseIdx] = useState<number>(0);
  const [frameCounter, setFrameCounter] = useState<number>(1042);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [replayKey, setReplayKey] = useState<number>(0);
  const [fitScale, setFitScale] = useState<number>(1);
  const canvasScrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = canvasScrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const updateFit = () => {
      const avail = el.clientWidth - 20;
      if (avail > 0) {
        setFitScale(Math.min(1, avail / STAGE_W));
      }
    };
    updateFit();
    const ro = new ResizeObserver(updateFit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [viewMode, task.workflowReady]);

  const effectiveScale = Number((fitScale * zoom).toFixed(3));

  const { nodes: rawNodes, edges } = useMemo(() => buildWorkflowGraph(task), [task]);

  const nodes = useMemo(
    () =>
      rawNodes.map((n) => ({
        ...n,
        x: NODE_LAYOUT[n.id]?.x ?? n.x,
        y: NODE_LAYOUT[n.id]?.y ?? n.y,
      })),
    [rawNodes]
  );

  // Live animated pipeline simulation loop (pausable!)
  useEffect(() => {
    if (!task.workflowReady || !isPlaying || viewMode !== 'graph') return;
    const stepMs = speed === 2 ? 780 : 1450;
    const timer = window.setInterval(() => {
      setPhaseIdx((prev) => {
        const next = (prev + 1) % PIPELINE_PHASES.length;
        if (next === 0) {
          setFrameCounter((f) => f + 1);
        }
        return next;
      });
    }, stepMs);
    return () => window.clearInterval(timer);
  }, [task.workflowReady, isPlaying, speed, viewMode]);

  const currentPhase = PIPELINE_PHASES[phaseIdx];

  // Ambient focus spotlight coordinates following active pipeline node
  const spotlightPos = useMemo(() => {
    const focusId = hoveredNodeId ?? currentPhase.activeNodes[0];
    const target = nodes.find((n) => n.id === focusId) ?? nodes[0];
    return {
      x: target.x + NODE_W / 2,
      y: target.y + NODE_H / 2,
    };
  }, [hoveredNodeId, currentPhase, nodes]);

  const relatedEdgeIds = useMemo(() => {
    if (!hoveredNodeId) return null;
    return new Set(
      edges
        .filter((e) => e.from === hoveredNodeId || e.to === hoveredNodeId)
        .map((e) => e.id)
    );
  }, [hoveredNodeId, edges]);

  const yamlPreview = useMemo(() => buildRulesYaml(task), [task]);
  const jsonPreview = useMemo(
    () =>
      JSON.stringify(
        {
          version: task.workflowVersion,
          ruleParameters: task.ruleDetails,
          annotationsCount: task.annotations.length,
          nodes: nodes.map(({ id, step, title, params }) => ({ id, step, title, params })),
          edges,
        },
        null,
        2
      ),
    [task, nodes, edges]
  );

  if (!task.workflowReady) {
    return (
      <div
        className="panel-card wf-empty-card"
        style={{ padding: 36, alignItems: 'center', textAlign: 'center', gap: 14 }}
      >
        <div className="wf-empty-emblem">
          <GitBranch size={22} />
        </div>
        <div style={{ fontSize: 15.5, fontWeight: 600 }}>工作流尚未生成</div>
        <div style={{ fontSize: 13, color: 'var(--ink-secondary)', maxWidth: 400 }}>
          在左侧与智能巡检Agent 完成规则口径确认后，系统会自动将业务规则编排为可视化工作流；你也可以先预览初版编排结构。
        </div>
        <button type="button" className="primary-btn" onClick={onCompileWorkflow}>
          <Sparkles size={15} />
          <span>立即生成工作流展示</span>
        </button>
      </div>
    );
  }

  return (
    <div className="wf-showcase-root">
      {/* Top Showcase Toolbar (Pure Display & Animation Playback Controls) */}
      <div className="toolbar-strip">
        <div className="tool-group" role="tablist" aria-label="工作流展示视图">
          <button
            type="button"
            className={`draw-tool-btn ${viewMode === 'graph' ? 'active' : ''}`}
            onClick={() => setViewMode('graph')}
          >
            <GitBranch size={13} />
            <span>动态编排图</span>
          </button>
          <button
            type="button"
            className={`draw-tool-btn ${viewMode === 'yaml' ? 'active' : ''}`}
            onClick={() => setViewMode('yaml')}
          >
            <Code2 size={13} />
            <span>rules.yaml</span>
          </button>
          <button
            type="button"
            className={`draw-tool-btn ${viewMode === 'json' ? 'active' : ''}`}
            onClick={() => setViewMode('json')}
          >
            <Code2 size={13} />
            <span>workflow.json</span>
          </button>
        </div>

        {viewMode === 'graph' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <div className="tool-group" aria-label="数据流推演动画控制">
              <button
                type="button"
                className={`draw-tool-btn ${isPlaying ? 'active' : ''}`}
                onClick={() => setIsPlaying((v) => !v)}
                title={isPlaying ? '暂停数据流推演动画' : '播放数据流推演动画'}
              >
                {isPlaying ? <Pause size={12} /> : <Play size={12} />}
                <span>{isPlaying ? '暂停推演' : '播放推演'}</span>
              </button>
              <button
                type="button"
                className="draw-tool-btn"
                onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
                title="切换推演速率"
              >
                <span className="coord-mono" style={{ color: 'inherit' }}>
                  {speed}x
                </span>
              </button>
              <button
                type="button"
                className="draw-tool-btn"
                onClick={() => {
                  setPhaseIdx(0);
                  setReplayKey((k) => k + 1);
                  setIsPlaying(true);
                }}
                title="重播入场与全链路推演"
                aria-label="重播动画"
              >
                <RotateCcw size={12} />
              </button>
            </div>

            <div className="tool-group" aria-label="画布缩放">
              <button
                type="button"
                className="draw-tool-btn"
                onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.1).toFixed(2))))}
                aria-label="缩小画布"
              >
                <ZoomOut size={13} />
              </button>
              <span className="coord-mono" style={{ padding: '0 4px' }}>
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                className="draw-tool-btn"
                onClick={() => setZoom((z) => Math.min(1.15, Number((z + 0.1).toFixed(2))))}
                aria-label="放大画布"
              >
                <ZoomIn size={13} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Animated Canvas or Read-Only Code Showcase */}
      {viewMode === 'graph' ? (
        <div className="workflow-canvas-frame wf-showcase-canvas">
          {/* Top-left subtle version pill & live frame ticker */}
          <div className="wf-canvas-overlay-meta">
            <span className="wf-version-badge">
              <span className={`wf-live-dot ${isPlaying ? 'running' : ''}`} />
              <span>Workflow {task.workflowVersion} · 6 节点只读编排视图</span>
            </span>
            <span className="coord-mono wf-frame-badge">FRAME #{frameCounter}</span>
          </div>

          <div ref={canvasScrollRef} className="wf-canvas-scroll-area">
            <div
              key={replayKey}
              className="workflow-graph-stage"
              style={{
                width: STAGE_W * effectiveScale,
                height: STAGE_H * effectiveScale,
              }}
            >
              <div
                className="wf-stage-inner"
                style={{
                  width: STAGE_W,
                  height: STAGE_H,
                  transform: `scale(${effectiveScale})`,
                }}
              >
              {/* Soft Ambient Radial Spotlight Tracking Active Pipeline Stage */}
              <div
                className="wf-ambient-spotlight"
                style={{
                  transform: `translate(${spotlightPos.x - 190}px, ${spotlightPos.y - 190}px)`,
                }}
                aria-hidden="true"
              />

              <svg className="workflow-edges-svg" viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}>
                <defs>
                  <marker
                    id="wf-arrow-muted"
                    markerWidth="8"
                    markerHeight="8"
                    refX="7"
                    refY="4"
                    orient="auto"
                  >
                    <path d="M0,1 L7,4 L0,7 z" fill="var(--border-strong)" />
                  </marker>
                  <marker
                    id="wf-arrow-active"
                    markerWidth="8"
                    markerHeight="8"
                    refX="7"
                    refY="4"
                    orient="auto"
                  >
                    <path d="M0,1 L7,4 L0,7 z" fill="var(--accent)" />
                  </marker>
                  <filter id="wf-orb-glow" x="-60%" y="-60%" width="220%" height="220%">
                    <feGaussianBlur stdDeviation="2.8" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {edges.map((edge, idx) => {
                  const src = nodes.find((n) => n.id === edge.from);
                  const dst = nodes.find((n) => n.id === edge.to);
                  if (!src || !dst) return null;

                  const sameRow = Math.abs(src.y - dst.y) < 20;
                  let d = '';
                  let lx = 0;
                  let ly = 0;

                  if (sameRow) {
                    const x1 = src.x + NODE_W;
                    const y1 = src.y + NODE_H / 2;
                    const x2 = dst.x - 5;
                    const y2 = dst.y + NODE_H / 2;
                    d = `M ${x1} ${y1} L ${x2} ${y2}`;
                    lx = (x1 + x2) / 2;
                    ly = y1 - 14;
                  } else {
                    const x1 = src.x + NODE_W / 2;
                    const y1 = src.y + NODE_H;
                    const x2 = dst.x + NODE_W / 2;
                    const y2 = dst.y - 5;
                    const midY = (y1 + y2) / 2;
                    d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
                    lx = x1 === x2 ? x1 + 48 : (x1 + x2) / 2;
                    ly = midY;
                  }

                  const isActiveEdge = currentPhase.activeEdges.includes(edge.id);
                  const isHoveredRel = relatedEdgeIds ? relatedEdgeIds.has(edge.id) : false;
                  const isDimmed = Boolean(relatedEdgeIds && !isHoveredRel);
                  const highlight = isHoveredRel || (!hoveredNodeId && isActiveEdge);
                  const labelWidth = edge.label ? edge.label.length * 10 + 18 : 0;
                  const durStr = speed === 2 ? '0.85s' : '1.4s';

                  return (
                    <g
                      key={edge.id}
                      className={`wf-edge-group ${highlight ? 'is-active' : ''} ${
                        isDimmed ? 'is-dimmed' : ''
                      }`}
                    >
                      {/* Base smooth path with draw-in entrance */}
                      <path
                        id={`wf-path-${edge.id}`}
                        d={d}
                        className="edge-path wf-edge-draw"
                        style={{ animationDelay: `${idx * 70 + 160}ms` }}
                        markerEnd={highlight ? 'url(#wf-arrow-active)' : 'url(#wf-arrow-muted)'}
                      />

                      {/* Animated flowing dash overlay */}
                      {isPlaying && (
                        <path
                          d={d}
                          className={`edge-path-pulse ${highlight ? 'strong' : 'subtle'}`}
                        />
                      )}

                      {/* Travelling luminous data packet orb along active edge */}
                      {isPlaying && highlight && (
                        <circle
                          r="4.2"
                          fill="var(--accent)"
                          filter="url(#wf-orb-glow)"
                          className="wf-signal-orb"
                        >
                          <animateMotion
                            dur={durStr}
                            repeatCount="indefinite"
                            path={d}
                          />
                        </circle>
                      )}

                      {edge.label && (
                        <g className="wf-edge-label-pill">
                          <rect
                            x={lx - labelWidth / 2}
                            y={ly - 10}
                            width={labelWidth}
                            height={20}
                            rx={6}
                            fill={highlight ? 'var(--accent-soft)' : 'var(--bg-surface)'}
                            stroke={highlight ? 'var(--accent-border)' : 'var(--border-hairline)'}
                            strokeWidth="1"
                          />
                          <text
                            x={lx}
                            y={ly + 4}
                            textAnchor="middle"
                            fontSize="11"
                            fontWeight={highlight ? '600' : '500'}
                            fill={highlight ? 'var(--accent)' : 'var(--ink-secondary)'}
                            fontFamily="var(--font-sans)"
                          >
                            {edge.label}
                          </text>
                        </g>
                      )}
                    </g>
                  );
                })}
              </svg>

              {/* Animated Read-Only Showcase Nodes */}
              {nodes.map((node, idx) => {
                const Icon = NODE_ICON[node.category];
                const isActive = currentPhase.activeNodes.includes(node.id);
                const isDone = currentPhase.doneNodes.includes(node.id);
                const isHovered = hoveredNodeId === node.id;
                const isDimmed =
                  hoveredNodeId !== null &&
                  !isHovered &&
                  !edges.some(
                    (e) =>
                      (e.from === hoveredNodeId && e.to === node.id) ||
                      (e.to === hoveredNodeId && e.from === node.id)
                  );

                return (
                  <div
                    key={node.id}
                    className={`wf-node wf-showcase-node ${node.category} ${
                      isActive ? 'is-running' : ''
                    } ${isDone ? 'is-done' : ''} ${isHovered ? 'is-hovered' : ''} ${
                      isDimmed ? 'is-dimmed' : ''
                    }`}
                    style={{
                      left: node.x,
                      top: node.y,
                      animationDelay: `${idx * 65}ms`,
                    }}
                    onMouseEnter={() => setHoveredNodeId(node.id)}
                    onMouseLeave={() => setHoveredNodeId(null)}
                    tabIndex={0}
                    onFocus={() => setHoveredNodeId(node.id)}
                    onBlur={() => setHoveredNodeId(null)}
                    role="article"
                    aria-label={`步骤 ${node.step} ${node.title}`}
                  >
                    {/* Animated Top Progress Shimmer when active */}
                    <span className="wf-node-shimmer" aria-hidden="true" />

                    {/* Connection Ports */}
                    {node.step > 1 && <span className="wf-port port-in" aria-hidden="true" />}
                    {node.step < 6 && <span className="wf-port port-out" aria-hidden="true" />}

                    <div className="wf-node-head">
                      <span className="wf-node-id-group">
                        <span className={`wf-node-icon-box ${node.category}`}>
                          <Icon size={13} />
                        </span>
                        <span className="wf-node-step">0{node.step}</span>
                      </span>

                      <span className="wf-node-metric-pill">
                        {isActive && <span className="wf-node-live-ping" />}
                        {isDone && !isActive && (
                          <CheckCircle2 size={11} style={{ color: 'var(--success)' }} />
                        )}
                        <span>{getNodeMetricTag(node, task)}</span>
                      </span>
                    </div>

                    <div className="wf-node-title">{node.title}</div>
                    <div className="wf-node-summary">{node.summary}</div>
                  </div>
                );
              })}
              </div>
            </div>
          </div>

          {/* Live Read-Only Telemetry Ticker Strip (Bottom of Canvas, Zero Editable Controls) */}
          <div className="wf-telemetry-bar" aria-live="polite">
            <div className="wf-telemetry-left">
              <Activity size={14} style={{ color: 'var(--accent)', flexShrink: 0 }} />
              <span className="wf-telemetry-step">
                {hoveredNodeId
                  ? `节点概览：${
                      nodes.find((n) => n.id === hoveredNodeId)?.title ?? ''
                    } · ${nodes.find((n) => n.id === hoveredNodeId)?.summary ?? ''}`
                  : currentPhase.label}
              </span>
            </div>
            <div className="wf-telemetry-right">
              <span className="coord-mono">
                {isPlaying ? `推演耗时 ${currentPhase.latencyLabel}` : '推演已暂停'}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <pre className="code-block wf-code-full">
          {viewMode === 'yaml' ? yamlPreview : jsonPreview}
        </pre>
      )}
    </div>
  );
};
