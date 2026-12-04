import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  MousePointer2,
  Square,
  Trash2,
  Undo2,
  Check,
  Film,
  Image as ImageIcon,
  ChevronDown,
  Plus,
  Tag,
  SkipBack,
  SkipForward,
  LocateFixed,
  CornerDownRight,
} from 'lucide-react';
import type { AnnotationBox, TaskItem } from '../types';

interface AnnotationWorkspaceProps {
  task: TaskItem;
  initialMode?: 'image' | 'video';
  modeTriggerNonce?: number;
  onSelectFrame: (frameId: string) => void;
  onAddAnnotation: (box: AnnotationBox) => void;
  onUpdateAnnotationLabel: (id: string, label: string) => void;
  onDeleteAnnotation: (id: string) => void;
  onUndoAnnotation: () => void;
  onConfirmAnnotations: () => void;
}

/** 视频目标框标注记录：目标框 + 时间区间 + 目标标签 */
interface VideoBoxRecord {
  id: string;
  label: string;
  startSec: number;
  endSec: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

const DEFAULT_LABELS = ['人员', '未戴安全帽人员', '叉车', '车辆', '堆放货物'];
const LABEL_PALETTE = ['#C96442', '#3E7C6B', '#4F6FA8', '#B5832A', '#8A5A9E', '#2F7F95'];
const MIN_SPAN = 0.3;

/** 同一标签始终映射同一颜色，便于在画面与时间轴之间对应 */
const labelColor = (label: string) => {
  let hash = 0;
  for (let i = 0; i < label.length; i += 1) hash = (hash * 31 + label.charCodeAt(i)) >>> 0;
  return LABEL_PALETTE[hash % LABEL_PALETTE.length];
};

const fmtTime = (sec: number) => {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = safe - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
};

const parseTime = (raw: string): number | null => {
  const text = raw.trim();
  if (!text) return null;
  if (text.includes(':')) {
    const [m, s] = text.split(':');
    const mv = Number(m);
    const sv = Number(s);
    if (Number.isNaN(mv) || Number.isNaN(sv)) return null;
    return mv * 60 + sv;
  }
  const v = Number(text);
  return Number.isNaN(v) ? null : v;
};

const round1 = (v: number) => Math.round(v * 10) / 10;

/** 组件卸载（切换 tab）后保留视频标注记录 */
const VIDEO_RECORD_CACHE = new Map<string, VideoBoxRecord[]>();

const seedVideoRecords = (task: TaskItem): VideoBoxRecord[] => {
  const segs = (
    task.testMediaAssets?.[0]?.segments?.length
      ? task.testMediaAssets[0].segments
      : task.testRun?.groundTruths ?? []
  ).filter((s) => s.polarity === 'positive');
  const targetLabels = Array.from(
    new Set(task.annotations.filter((a) => a.kind === 'target').map((a) => a.label))
  );
  return segs.slice(0, 4).map((s, i) => {
    const bbox = s.bbox as (typeof s.bbox & { label?: string }) | undefined;
    const fallbackLabel = bbox?.label ? bbox.label.split(' · ')[0] : '人员';
    const duration = Math.max(1, task.sampleDurationSec);
    const start = Math.min(duration - 1, Math.max(0, s.startSec));
    const end = Math.min(duration, s.endSec > s.startSec ? s.endSec : s.startSec + 4);
    return {
      id: `vbox-${task.id}-${i}`,
      label: targetLabels[i % Math.max(1, targetLabels.length)] ?? fallbackLabel,
      startSec: start,
      endSec: end,
      x: bbox?.x ?? 38 + i * 9,
      y: bbox?.y ?? 34,
      w: bbox?.w ?? 10,
      h: bbox?.h ?? 26,
    };
  });
};

/** 贪心分配时间轴泳道，保证重叠区间不互相遮挡 */
const assignLanes = (records: VideoBoxRecord[]) => {
  const sorted = [...records].sort((a, b) => a.startSec - b.startSec);
  const laneEnds: number[] = [];
  const laneOf = new Map<string, number>();
  sorted.forEach((r) => {
    let lane = laneEnds.findIndex((end) => end <= r.startSec + 0.05);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(r.endSec);
    } else {
      laneEnds[lane] = r.endSec;
    }
    laneOf.set(r.id, lane);
  });
  return { laneOf, laneCount: Math.max(1, laneEnds.length) };
};

export const AnnotationWorkspace: React.FC<AnnotationWorkspaceProps> = ({
  task,
  initialMode = 'image',
  modeTriggerNonce = 0,
  onSelectFrame,
  onAddAnnotation,
  onUpdateAnnotationLabel,
  onDeleteAnnotation,
  onUndoAnnotation,
  onConfirmAnnotations,
}) => {
  const duration = Math.max(1, task.sampleDurationSec);
  const [viewMode, setViewMode] = useState<'image' | 'video'>(initialMode);
  const [activeTool, setActiveTool] = useState<'select' | 'box'>('box');

  useEffect(() => {
    setViewMode(initialMode);
  }, [initialMode, modeTriggerNonce, task.id]);

  /* ---------------- 标签 ---------------- */
  const [videoRecords, setVideoRecords] = useState<VideoBoxRecord[]>(
    () => VIDEO_RECORD_CACHE.get(task.id) ?? seedVideoRecords(task)
  );
  useEffect(() => {
    setVideoRecords(VIDEO_RECORD_CACHE.get(task.id) ?? seedVideoRecords(task));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);
  useEffect(() => {
    VIDEO_RECORD_CACHE.set(task.id, videoRecords);
  }, [task.id, videoRecords]);

  const imageTargets = task.annotations.filter((a) => a.kind === 'target');

  const labelOptions = useMemo(
    () =>
      Array.from(
        new Set([
          ...imageTargets.map((a) => a.label),
          ...videoRecords.map((r) => r.label),
          ...DEFAULT_LABELS,
        ])
      ).filter(Boolean),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [task.annotations, videoRecords]
  );

  const [activeLabel, setActiveLabel] = useState<string>(
    () => imageTargets[0]?.label ?? DEFAULT_LABELS[0]
  );
  const [labelMenuOpen, setLabelMenuOpen] = useState(false);
  const [customLabel, setCustomLabel] = useState('');
  const labelMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!labelMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!labelMenuRef.current?.contains(e.target as Node)) setLabelMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setLabelMenuOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [labelMenuOpen]);

  const commitCustomLabel = () => {
    const v = customLabel.trim();
    if (!v) return;
    setActiveLabel(v);
    setCustomLabel('');
    setLabelMenuOpen(false);
    setActiveTool('box');
  };

  /* ---------------- 图片标注 ---------------- */
  const activeFrame = task.frames.find((f) => f.id === task.activeFrameId) ?? task.frames[0];
  const frameTargets = imageTargets.filter((a) => a.frameId === activeFrame.id);
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(frameTargets[0]?.id ?? null);

  useEffect(() => {
    setSelectedBoxId(frameTargets[0]?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id, activeFrame.id]);

  /* ---------------- 视频播放 ---------------- */
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState<number>(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

  useEffect(() => {
    setCurrentSec(videoRecords[0]?.startSec ?? 0);
    setSelectedRecordId(videoRecords[0]?.id ?? null);
    setIsPlaying(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task.id]);

  useEffect(() => {
    if (!isPlaying || viewMode !== 'video' || task.sampleVideoUrl) return;
    const timer = window.setInterval(() => {
      setCurrentSec((prev) => {
        const next = round1(prev + 0.1);
        return next >= duration ? 0 : next;
      });
    }, 100);
    return () => window.clearInterval(timer);
  }, [isPlaying, viewMode, duration, task.sampleVideoUrl]);

  useEffect(() => {
    if (viewMode !== 'video') {
      setIsPlaying(false);
      videoRef.current?.pause();
    }
  }, [viewMode]);

  const videoPreviewFrame = (() => {
    if (task.frames.length === 1) return task.frames[0];
    const idx = Math.min(task.frames.length - 1, Math.floor((currentSec / duration) * task.frames.length));
    return task.frames[idx] ?? activeFrame;
  })();

  const seek = (sec: number) => {
    const clamped = Math.max(0, Math.min(duration, round1(sec)));
    setCurrentSec(clamped);
    if (task.sampleVideoUrl && videoRef.current) videoRef.current.currentTime = clamped;
  };

  const pause = () => {
    setIsPlaying(false);
    videoRef.current?.pause();
  };

  const togglePlay = () => {
    if (task.sampleVideoUrl && videoRef.current) {
      if (videoRef.current.paused) {
        videoRef.current.play();
        setIsPlaying(true);
      } else {
        pause();
      }
    } else {
      setIsPlaying((v) => !v);
    }
  };

  const updateRecord = (id: string, patch: Partial<VideoBoxRecord>) => {
    setVideoRecords((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const next = { ...r, ...patch };
        next.startSec = round1(Math.max(0, Math.min(next.startSec, duration - MIN_SPAN)));
        next.endSec = round1(Math.min(duration, Math.max(next.endSec, next.startSec + MIN_SPAN)));
        return next;
      })
    );
  };

  const jumpToRecord = (rec: VideoBoxRecord) => {
    pause();
    setSelectedRecordId(rec.id);
    seek(rec.startSec);
  };

  const visibleRecords = videoRecords.filter(
    (r) => currentSec >= r.startSec && currentSec <= r.endSec
  );
  const selectedRecord = videoRecords.find((r) => r.id === selectedRecordId) ?? null;
  const ghostRecord =
    selectedRecord && !visibleRecords.some((r) => r.id === selectedRecord.id) ? selectedRecord : null;

  /* ---------------- 画框（图片 / 视频通用） ---------------- */
  const stageRef = useRef<HTMLDivElement>(null);
  const [draftBox, setDraftBox] = useState<{
    startX: number;
    startY: number;
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  const getRelativePct = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeTool !== 'box') return;
    if ((e.target as HTMLElement).closest('.bbox-tag')) return;
    if (viewMode === 'video') pause();
    const pt = getRelativePct(e.clientX, e.clientY);
    setDraftBox({ startX: pt.x, startY: pt.y, x: pt.x, y: pt.y, w: 0, h: 0 });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draftBox) return;
    const pt = getRelativePct(e.clientX, e.clientY);
    setDraftBox({
      ...draftBox,
      x: Math.min(draftBox.startX, pt.x),
      y: Math.min(draftBox.startY, pt.y),
      w: Math.abs(pt.x - draftBox.startX),
      h: Math.abs(pt.y - draftBox.startY),
    });
  };

  const handlePointerUp = () => {
    if (!draftBox) return;
    if (draftBox.w >= 2 && draftBox.h >= 2) {
      const geom = {
        x: Number(draftBox.x.toFixed(1)),
        y: Number(draftBox.y.toFixed(1)),
        w: Number(draftBox.w.toFixed(1)),
        h: Number(draftBox.h.toFixed(1)),
      };
      if (viewMode === 'image') {
        const newBox: AnnotationBox = {
          id: `ann-${Date.now()}`,
          frameId: activeFrame.id,
          label: activeLabel,
          kind: 'target',
          ...geom,
        };
        onAddAnnotation(newBox);
        setSelectedBoxId(newBox.id);
      } else {
        const start = round1(Math.min(currentSec, duration - MIN_SPAN));
        const rec: VideoBoxRecord = {
          id: `vbox-${Date.now()}`,
          label: activeLabel,
          startSec: start,
          endSec: round1(Math.min(duration, start + 3)),
          ...geom,
        };
        setVideoRecords((prev) => [...prev, rec]);
        setSelectedRecordId(rec.id);
      }
    }
    setDraftBox(null);
  };

  /* ---------------- 时间轴（拖动播放头 / 微调区间端点） ---------------- */
  const timelineRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<
    | { kind: 'scrub' }
    | { kind: 'edge'; id: string; edge: 'start' | 'end' }
    | null
  >(null);

  const secFromClientX = (clientX: number) => {
    const rect = timelineRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    return Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * duration;
  };

  const onTimelinePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    const handle = target.closest<HTMLElement>('[data-edge]');
    const bar = target.closest<HTMLElement>('[data-record]');
    if (handle) {
      const id = handle.dataset.record ?? handle.closest<HTMLElement>('[data-record]')?.dataset.record;
      if (!id) return;
      pause();
      setSelectedRecordId(id);
      dragRef.current = { kind: 'edge', id, edge: handle.dataset.edge as 'start' | 'end' };
    } else if (bar) {
      const rec = videoRecords.find((r) => r.id === bar.dataset.record);
      if (rec) jumpToRecord(rec);
      return;
    } else {
      dragRef.current = { kind: 'scrub' };
      seek(secFromClientX(e.clientX));
    }
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onTimelinePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const sec = round1(secFromClientX(e.clientX));
    if (drag.kind === 'scrub') {
      seek(sec);
    } else {
      const rec = videoRecords.find((r) => r.id === drag.id);
      if (!rec) return;
      if (drag.edge === 'start') updateRecord(rec.id, { startSec: Math.min(sec, rec.endSec - MIN_SPAN) });
      else updateRecord(rec.id, { endSec: Math.max(sec, rec.startSec + MIN_SPAN) });
      seek(sec);
    }
  };

  const onTimelinePointerUp = () => {
    dragRef.current = null;
  };

  const { laneOf, laneCount } = assignLanes(videoRecords);
  const tickStep = duration <= 30 ? 5 : duration <= 90 ? 10 : duration <= 240 ? 30 : 60;
  const ticks: number[] = [];
  for (let t = 0; t <= duration + 0.001; t += tickStep) ticks.push(t);
  const pct = (sec: number) => `${(sec / duration) * 100}%`;
  const sortedRecords = [...videoRecords].sort((a, b) => a.startSec - b.startSec);

  /* ---------------- 渲染 ---------------- */
  const renderBox = (
    key: string,
    geom: { x: number; y: number; w: number; h: number },
    label: string,
    opts: { selected?: boolean; ghost?: boolean; onClick?: () => void; meta?: string }
  ) => {
    const color = labelColor(label);
    const tagPos = [
      geom.y < 8 ? 'tag-inside' : '',
      geom.x + geom.w > 62 ? 'tag-right' : '',
    ].join(' ');
    return (
      <div
        key={key}
        className={`tbox ${tagPos} ${opts.selected ? 'selected' : ''} ${opts.ghost ? 'ghost' : ''}`}
        style={
          {
            left: `${geom.x}%`,
            top: `${geom.y}%`,
            width: `${geom.w}%`,
            height: `${geom.h}%`,
            '--tbox-color': color,
          } as React.CSSProperties
        }
        onPointerDown={(e) => {
          if (activeTool === 'select') e.stopPropagation();
        }}
        onClick={(e) => {
          e.stopPropagation();
          opts.onClick?.();
        }}
      >
        <span className="bbox-tag tbox-tag" title={opts.meta ? `${label} · ${opts.meta}` : label}>
          <span className="tbox-tag-text">{label}</span>
          {opts.meta && <span className="tbox-tag-meta">{opts.meta}</span>}
        </span>
      </div>
    );
  };

  return (
    <div className="annx">
      {/* 顶部：模式切换 + 目标框工具 + 标签 */}
      <div className="toolbar-strip annx-toolbar">
        <div className="segmented-control compact" role="tablist" aria-label="标注中心模式切换">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'image'}
            className={`seg-btn ${viewMode === 'image' ? 'active' : ''}`}
            onClick={() => setViewMode('image')}
          >
            <ImageIcon size={13} />
            <span>图片标注</span>
            <span className="annx-count">{imageTargets.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'video'}
            className={`seg-btn ${viewMode === 'video' ? 'active' : ''}`}
            onClick={() => setViewMode('video')}
          >
            <Film size={13} />
            <span>视频标注</span>
            <span className="annx-count">{videoRecords.length}</span>
          </button>
        </div>

        <div className="annx-tools">
          <div className="annx-toolset" role="group" aria-label="标注工具">
            <button
              type="button"
              className={`annx-tool ${activeTool === 'box' ? 'active' : ''}`}
              onClick={() => setActiveTool('box')}
              title="目标框（拖拽绘制）"
            >
              <Square size={13} />
              <span>目标框</span>
            </button>
            <button
              type="button"
              className={`annx-tool icon-only ${activeTool === 'select' ? 'active' : ''}`}
              onClick={() => setActiveTool('select')}
              title="选择"
              aria-label="选择模式"
            >
              <MousePointer2 size={13} />
            </button>
          </div>

          <div className="annx-label-picker" ref={labelMenuRef}>
            <button
              type="button"
              className="annx-label-btn"
              onClick={() => setLabelMenuOpen((v) => !v)}
              aria-haspopup="listbox"
              aria-expanded={labelMenuOpen}
            >
              <span className="annx-dot" style={{ background: labelColor(activeLabel) }} />
              <span className="annx-label-key">标签</span>
              <span className="annx-label-val" title={activeLabel}>{activeLabel}</span>
              <ChevronDown size={13} />
            </button>
            {labelMenuOpen && (
              <div className="annx-label-menu" role="listbox">
                <div className="annx-label-menu-title">新目标框使用的标签</div>
                {labelOptions.map((l) => (
                  <button
                    key={l}
                    type="button"
                    role="option"
                    aria-selected={l === activeLabel}
                    className={`annx-label-opt ${l === activeLabel ? 'active' : ''}`}
                    onClick={() => {
                      setActiveLabel(l);
                      setLabelMenuOpen(false);
                      setActiveTool('box');
                    }}
                  >
                    <span className="annx-dot" style={{ background: labelColor(l) }} />
                    <span className="annx-label-opt-text" title={l}>{l}</span>
                    {l === activeLabel && <Check size={13} />}
                  </button>
                ))}
                <div className="annx-label-new">
                  <input
                    type="text"
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && commitCustomLabel()}
                    placeholder="新增目标标签…"
                    aria-label="新增目标标签"
                  />
                  <button type="button" onClick={commitCustomLabel} disabled={!customLabel.trim()}>
                    <Plus size={13} />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 画面：图片关键帧 或 直接在视频播放画面上标注 */}
      <div
        ref={stageRef}
        className={`stage-viewport ${activeTool === 'box' ? 'drawing' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      >
        <div className="camera-hud">
          <span className="hud-pill">
            <span className="rec-dot" />
            {viewMode === 'video' ? task.sampleVideoName : activeFrame.cameraLabel}
          </span>
          <span className="hud-pill">
            {viewMode === 'video'
              ? `${fmtTime(currentSec)} / ${fmtTime(duration)} · ${visibleRecords.length} 个目标`
              : `关键帧 ${activeFrame.timeLabel}`}
          </span>
        </div>

        {viewMode === 'video' && task.sampleVideoUrl ? (
          <video
            ref={videoRef}
            src={task.sampleVideoUrl}
            onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
            onEnded={() => setIsPlaying(false)}
            playsInline
          />
        ) : (
          <img
            src={viewMode === 'video' ? videoPreviewFrame.src : activeFrame.src}
            alt={activeFrame.title}
            draggable={false}
          />
        )}

        <div className="annotation-layer">
          {viewMode === 'image'
            ? frameTargets.map((box) =>
                renderBox(box.id, box, box.label, {
                  selected: box.id === selectedBoxId,
                  onClick: () => setSelectedBoxId(box.id),
                })
              )
            : [
                ...visibleRecords.map((r) =>
                  renderBox(r.id, r, r.label, {
                    selected: r.id === selectedRecordId,
                    meta: `${fmtTime(r.startSec)}–${fmtTime(r.endSec)}`,
                    onClick: () => setSelectedRecordId(r.id),
                  })
                ),
                ...(ghostRecord
                  ? [
                      renderBox(`ghost-${ghostRecord.id}`, ghostRecord, ghostRecord.label, {
                        ghost: true,
                        meta: '不在当前时刻',
                        onClick: () => jumpToRecord(ghostRecord),
                      }),
                    ]
                  : []),
              ]}

          {draftBox && draftBox.w > 0.5 && draftBox.h > 0.5 && (
            <div
              className="tbox drafting"
              style={
                {
                  left: `${draftBox.x}%`,
                  top: `${draftBox.y}%`,
                  width: `${draftBox.w}%`,
                  height: `${draftBox.h}%`,
                  '--tbox-color': labelColor(activeLabel),
                } as React.CSSProperties
              }
            >
              <span className="bbox-tag tbox-tag">
                <span className="tbox-tag-text">{activeLabel}</span>
                {viewMode === 'video' && <span className="tbox-tag-meta">起 {fmtTime(currentSec)}</span>}
              </span>
            </div>
          )}
        </div>

        {viewMode === 'video' && activeTool === 'box' && !draftBox && (
          <div className="annx-stage-hint">
            {isPlaying ? '拖拽画框时将自动暂停在当前时刻' : `在画面上拖拽，以 ${fmtTime(currentSec)} 为起点标注「${activeLabel}」`}
          </div>
        )}
      </div>

      {viewMode === 'image' ? (
        <>
          <div className="frame-strip">
            {task.frames.map((fr) => {
              const countOnFrame = imageTargets.filter((a) => a.frameId === fr.id).length;
              return (
                <button
                  key={fr.id}
                  type="button"
                  className={`frame-thumb-btn ${fr.id === activeFrame.id ? 'active' : ''}`}
                  onClick={() => onSelectFrame(fr.id)}
                >
                  <div className="frame-thumb-img-wrap">
                    <img src={fr.src} alt={fr.title} />
                  </div>
                  <div className="frame-thumb-meta">
                    <span className="coord-mono">{fr.timeLabel}</span>
                    <span>{countOnFrame > 0 ? `${countOnFrame} 个目标框` : '未标注'}</span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="panel-card">
            <div className="panel-card-header">
              <span className="panel-card-title">
                目标框（当前图片 {frameTargets.length} · 共 {imageTargets.length}）
              </span>
              <button
                type="button"
                className="secondary-btn"
                style={{ height: 28, fontSize: 12 }}
                onClick={onUndoAnnotation}
                disabled={task.annotations.length === 0}
              >
                <Undo2 size={13} />
                <span>撤销</span>
              </button>
            </div>

            <div className="ann-list">
              {frameTargets.map((box) => (
                <div
                  key={box.id}
                  className={`annx-row ${box.id === selectedBoxId ? 'selected' : ''}`}
                  onClick={() => setSelectedBoxId(box.id)}
                >
                  <span className="annx-dot lg" style={{ background: labelColor(box.label) }} />
                  <input
                    type="text"
                    className="annx-row-label"
                    list="annx-label-options"
                    value={box.label}
                    onChange={(e) => onUpdateAnnotationLabel(box.id, e.target.value)}
                    title={box.label}
                    aria-label="目标标签"
                  />
                  <span className="coord-mono annx-row-coord">
                    {box.x.toFixed(0)}, {box.y.toFixed(0)} · {box.w.toFixed(0)}×{box.h.toFixed(0)}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    style={{ width: 26, height: 26 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteAnnotation(box.id);
                    }}
                    aria-label={`删除目标框 ${box.label}`}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              ))}

              {frameTargets.length === 0 && (
                <div className="annx-empty">
                  在上方图片上按住拖拽即可画出目标框，标签取自工具栏中当前选中的「{activeLabel}」。
                </div>
              )}
            </div>

            <div className="inline-card-footer">
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>目标框坐标与标签将同步给 Agent</span>
              <button
                type="button"
                className="primary-btn"
                onClick={onConfirmAnnotations}
                disabled={imageTargets.length === 0}
              >
                <Check size={15} />
                <span>确认图片标注并同步给 Agent</span>
              </button>
            </div>
          </div>
        </>
      ) : (
        <>
          {/* 播放控制 + 带标注区间的时间轴 */}
          <div className="vt-panel">
            <div className="vt-controls">
              <button
                type="button"
                className="vt-play"
                onClick={togglePlay}
                aria-label={isPlaying ? '暂停' : '播放'}
              >
                {isPlaying ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <button type="button" className="vt-step" onClick={() => seek(currentSec - 1)} title="后退 1 秒" aria-label="后退 1 秒">
                <SkipBack size={13} />
              </button>
              <button type="button" className="vt-step" onClick={() => seek(currentSec + 1)} title="前进 1 秒" aria-label="前进 1 秒">
                <SkipForward size={13} />
              </button>
              <span className="vt-clock coord-mono">
                <strong>{fmtTime(currentSec)}</strong> / {fmtTime(duration)}
              </span>
              <span className="vt-legend">点击色条跳转 · 拖动色条两端微调区间</span>
            </div>

            <div
              ref={timelineRef}
              className="vt-timeline"
              style={{ '--vt-lanes': laneCount } as React.CSSProperties}
              onPointerDown={onTimelinePointerDown}
              onPointerMove={onTimelinePointerMove}
              onPointerUp={onTimelinePointerUp}
              onPointerCancel={onTimelinePointerUp}
            >
              <div className="vt-ruler">
                {ticks.map((t) => (
                  <span key={t} className="vt-tick" style={{ left: pct(t) }}>
                    <span className="vt-tick-label">{fmtTime(t).slice(0, 5)}</span>
                  </span>
                ))}
              </div>
              <div className="vt-lanes">
                {videoRecords.map((r) => {
                  const lane = laneOf.get(r.id) ?? 0;
                  const color = labelColor(r.label);
                  const isSel = r.id === selectedRecordId;
                  return (
                    <div
                      key={r.id}
                      data-record={r.id}
                      className={`vt-bar ${isSel ? 'selected' : ''}`}
                      style={
                        {
                          left: pct(r.startSec),
                          width: pct(r.endSec - r.startSec),
                          top: `${lane * 26 + 4}px`,
                          '--bar-color': color,
                        } as React.CSSProperties
                      }
                      title={`${r.label} · ${fmtTime(r.startSec)}–${fmtTime(r.endSec)}`}
                    >
                      <span className="vt-edge start" data-edge="start" data-record={r.id} />
                      {(r.endSec - r.startSec) / duration >= 0.07 && (
                        <span className="vt-bar-label">{r.label}</span>
                      )}
                      <span className="vt-edge end" data-edge="end" data-record={r.id} />
                    </div>
                  );
                })}
                {videoRecords.length === 0 && <div className="vt-lanes-empty">暂无标注区间</div>}
              </div>
              <div className="vt-playhead" style={{ left: pct(currentSec) }}>
                <span className="vt-playhead-knob" />
              </div>
            </div>
          </div>

          {/* 标注记录：目标标签 + 时间区间（可微调） */}
          <div className="panel-card">
            <div className="panel-card-header">
              <span className="panel-card-title">标注记录（{videoRecords.length}）</span>
              <span className="annx-header-hint">
                <Tag size={12} />
                新记录默认时长 3 秒，可在下方微调
              </span>
            </div>

            <div className="ann-list">
              {sortedRecords.map((r) => {
                const isSel = r.id === selectedRecordId;
                const isLive = currentSec >= r.startSec && currentSec <= r.endSec;
                return (
                  <div
                    key={r.id}
                    className={`vrec-row ${isSel ? 'selected' : ''}`}
                    onClick={() => setSelectedRecordId(r.id)}
                  >
                    <span className="annx-dot lg" style={{ background: labelColor(r.label) }} />
                    <input
                      type="text"
                      className="annx-row-label vrec-label"
                      list="annx-label-options"
                      value={r.label}
                      onChange={(e) => updateRecord(r.id, { label: e.target.value })}
                      title={r.label}
                      aria-label="目标标签"
                    />
                    <div className="vrec-range">
                      <TimeField
                        label="起"
                        value={r.startSec}
                        onChange={(v) => updateRecord(r.id, { startSec: Math.min(v, r.endSec - MIN_SPAN) })}
                        onUseCurrent={() => updateRecord(r.id, { startSec: Math.min(currentSec, r.endSec - MIN_SPAN) })}
                      />
                      <span className="vrec-arrow">→</span>
                      <TimeField
                        label="止"
                        value={r.endSec}
                        onChange={(v) => updateRecord(r.id, { endSec: Math.max(v, r.startSec + MIN_SPAN) })}
                        onUseCurrent={() => updateRecord(r.id, { endSec: Math.max(currentSec, r.startSec + MIN_SPAN) })}
                      />
                      <span className="vrec-span coord-mono">{(r.endSec - r.startSec).toFixed(1)}s</span>
                    </div>
                    <button
                      type="button"
                      className={`vrec-jump ${isLive ? 'live' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        jumpToRecord(r);
                      }}
                      title="跳转到区间起点"
                    >
                      <CornerDownRight size={12} />
                      <span>{isLive ? '播放中' : '跳转'}</span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 26, height: 26 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setVideoRecords((prev) => prev.filter((x) => x.id !== r.id));
                        if (selectedRecordId === r.id) setSelectedRecordId(null);
                      }}
                      aria-label={`删除标注记录 ${r.label}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}

              {videoRecords.length === 0 && (
                <div className="annx-empty">
                  播放到目标出现的时刻，直接在视频画面上拖拽画出目标框，即生成一条带时间区间的标注记录。
                </div>
              )}
            </div>

            <div className="inline-card-footer">
              <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>目标框、时间区间与标签将同步给 Agent</span>
              <button
                type="button"
                className="primary-btn"
                onClick={onConfirmAnnotations}
                disabled={videoRecords.length === 0}
              >
                <Check size={15} />
                <span>确认视频标注并同步给 Agent</span>
              </button>
            </div>
          </div>
        </>
      )}

      <datalist id="annx-label-options">
        {labelOptions.map((l) => (
          <option key={l} value={l} />
        ))}
      </datalist>
    </div>
  );
};

/** 时间点微调：±0.1s 步进、直接输入 mm:ss.s、取当前播放时刻 */
const TimeField: React.FC<{
  label: string;
  value: number;
  onChange: (v: number) => void;
  onUseCurrent: () => void;
}> = ({ label, value, onChange, onUseCurrent }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const v = parseTime(draft);
    if (v !== null) onChange(v);
    setDraft(null);
  };
  return (
    <div className="tfield" onClick={(e) => e.stopPropagation()}>
      <span className="tfield-key">{label}</span>
      <button type="button" className="tfield-step" onClick={() => onChange(value - 0.1)} aria-label={`${label}点提前 0.1 秒`}>
        −
      </button>
      <input
        className="tfield-input coord-mono"
        value={draft ?? fmtTime(value)}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur();
          if (e.key === 'Escape') setDraft(null);
        }}
        aria-label={`${label}点时间`}
      />
      <button type="button" className="tfield-step" onClick={() => onChange(value + 0.1)} aria-label={`${label}点延后 0.1 秒`}>
        +
      </button>
      <button type="button" className="tfield-now" onClick={onUseCurrent} title={`将${label}点设为当前播放时刻`} aria-label={`将${label}点设为当前播放时刻`}>
        <LocateFixed size={12} />
      </button>
    </div>
  );
};
