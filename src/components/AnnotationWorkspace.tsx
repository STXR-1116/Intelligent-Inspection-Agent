import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Crosshair,
  MousePointer2,
  Square,
  ShieldOff,
  Trash2,
  Undo2,
  Check,
  Camera,
  Film,
} from 'lucide-react';
import type { AnnotationBox, AnnotationKind, TaskItem } from '../types';
import { formatSec } from '../utils/zipExport';

interface AnnotationWorkspaceProps {
  task: TaskItem;
  onSelectFrame: (frameId: string) => void;
  onAddAnnotation: (box: AnnotationBox) => void;
  onUpdateAnnotationLabel: (id: string, label: string) => void;
  onDeleteAnnotation: (id: string) => void;
  onUndoAnnotation: () => void;
  onConfirmAnnotations: () => void;
}

const KIND_META: Record<AnnotationKind, { label: string; defaultName: string }> = {
  roi: { label: '禁入警戒区', defaultName: '自定义警戒区 ROI' },
  target: { label: '目标示例', defaultName: '违规目标示例' },
  ignore: { label: '忽略区域', defaultName: '忽略掩码区域' },
};

export const AnnotationWorkspace: React.FC<AnnotationWorkspaceProps> = ({
  task,
  onSelectFrame,
  onAddAnnotation,
  onUpdateAnnotationLabel,
  onDeleteAnnotation,
  onUndoAnnotation,
  onConfirmAnnotations,
}) => {
  const [viewMode, setViewMode] = useState<'annotate' | 'video'>('annotate');
  const [activeTool, setActiveTool] = useState<'select' | AnnotationKind>('roi');
  const [selectedBoxId, setSelectedBoxId] = useState<string | null>(
    task.annotations[0]?.id ?? null
  );

  // Simulated or real video playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState<number>(14);
  const videoRef = useRef<HTMLVideoElement>(null);

  // Interactive box drawing state
  const stageRef = useRef<HTMLDivElement>(null);
  const [draftBox, setDraftBox] = useState<{
    startX: number;
    startY: number;
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  const activeFrame =
    task.frames.find((f) => f.id === task.activeFrameId) ?? task.frames[0];

  const frameAnnotations = task.annotations.filter(
    (a) => a.frameId === activeFrame.id
  );

  useEffect(() => {
    setSelectedBoxId(frameAnnotations[0]?.id ?? null);
  }, [task.id, activeFrame.id]);

  // Simulated video playback timer when no local video blob is attached
  useEffect(() => {
    if (!isPlaying || viewMode !== 'video' || task.sampleVideoUrl) return;
    const timer = window.setInterval(() => {
      setCurrentSec((prev) => {
        const next = prev + 0.5;
        return next >= task.sampleDurationSec ? 0 : next;
      });
    }, 500);
    return () => window.clearInterval(timer);
  }, [isPlaying, viewMode, task.sampleDurationSec, task.sampleVideoUrl]);

  // Pick visual frame based on currentSec during simulated video playback
  const videoPreviewFrame = (() => {
    if (task.frames.length === 1) return task.frames[0];
    const ratio = currentSec / Math.max(1, task.sampleDurationSec);
    const idx = Math.min(task.frames.length - 1, Math.floor(ratio * task.frames.length));
    return task.frames[idx] ?? activeFrame;
  })();

  const togglePlay = () => {
    if (task.sampleVideoUrl && videoRef.current) {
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

  const handleCaptureCurrentFrame = () => {
    setIsPlaying(false);
    if (task.sampleVideoUrl && videoRef.current) {
      videoRef.current.pause();
    }
    onSelectFrame(videoPreviewFrame.id);
    setViewMode('annotate');
    setActiveTool('roi');
  };

  const getRelativePct = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    const x = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    return { x, y };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (viewMode !== 'annotate' || activeTool === 'select') return;
    if ((e.target as HTMLElement).closest('.bbox-tag')) return;
    const pt = getRelativePct(e.clientX, e.clientY);
    setDraftBox({ startX: pt.x, startY: pt.y, x: pt.x, y: pt.y, w: 0, h: 0 });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draftBox) return;
    const pt = getRelativePct(e.clientX, e.clientY);
    const x = Math.min(draftBox.startX, pt.x);
    const y = Math.min(draftBox.startY, pt.y);
    const w = Math.abs(pt.x - draftBox.startX);
    const h = Math.abs(pt.y - draftBox.startY);
    setDraftBox({ ...draftBox, x, y, w, h });
  };

  const handlePointerUp = () => {
    if (!draftBox || activeTool === 'select') return;
    if (draftBox.w >= 2.5 && draftBox.h >= 2.5) {
      const sameKindCount = task.annotations.filter((a) => a.kind === activeTool).length + 1;
      const newBox: AnnotationBox = {
        id: `ann-${Date.now()}`,
        frameId: activeFrame.id,
        label: `${KIND_META[activeTool].defaultName} #${sameKindCount}`,
        kind: activeTool,
        x: Number(draftBox.x.toFixed(1)),
        y: Number(draftBox.y.toFixed(1)),
        w: Number(draftBox.w.toFixed(1)),
        h: Number(draftBox.h.toFixed(1)),
      };
      onAddAnnotation(newBox);
      setSelectedBoxId(newBox.id);
    }
    setDraftBox(null);
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const sec = pct * task.sampleDurationSec;
    setCurrentSec(sec);
    if (task.sampleVideoUrl && videoRef.current) {
      videoRef.current.currentTime = sec;
    }
  };

  return (
    <>
      {/* Top Mode & Drawing Tools Bar */}
      <div className="toolbar-strip">
        <div className="tool-group" role="tablist" aria-label="视图模式">
          <button
            type="button"
            className={`draw-tool-btn ${viewMode === 'annotate' ? 'active' : ''}`}
            onClick={() => setViewMode('annotate')}
          >
            <Crosshair size={13} />
            <span>关键帧标注</span>
          </button>
          <button
            type="button"
            className={`draw-tool-btn ${viewMode === 'video' ? 'active' : ''}`}
            onClick={() => setViewMode('video')}
          >
            <Film size={13} />
            <span>示例视频播放</span>
          </button>
        </div>

        {viewMode === 'annotate' ? (
          <div className="tool-group" aria-label="标注绘制工具">
            <button
              type="button"
              className={`draw-tool-btn ${activeTool === 'roi' ? 'active roi' : ''}`}
              onClick={() => setActiveTool('roi')}
            >
              <Square size={13} />
              <span>禁入区 ROI</span>
            </button>
            <button
              type="button"
              className={`draw-tool-btn ${activeTool === 'target' ? 'active target' : ''}`}
              onClick={() => setActiveTool('target')}
            >
              <Crosshair size={13} />
              <span>目标示例</span>
            </button>
            <button
              type="button"
              className={`draw-tool-btn ${activeTool === 'ignore' ? 'active ignore' : ''}`}
              onClick={() => setActiveTool('ignore')}
            >
              <ShieldOff size={13} />
              <span>忽略区</span>
            </button>
            <button
              type="button"
              className={`draw-tool-btn ${activeTool === 'select' ? 'active' : ''}`}
              onClick={() => setActiveTool('select')}
              title="选择标注框"
            >
              <MousePointer2 size={13} />
            </button>
          </div>
        ) : (
          <button type="button" className="secondary-btn" onClick={handleCaptureCurrentFrame}>
            <Camera size={14} />
            <span>截取当前帧进入标注</span>
          </button>
        )}
      </div>

      {/* Main Media / Interactive Canvas Viewport */}
      <div
        ref={stageRef}
        className={`stage-viewport ${viewMode === 'annotate' && activeTool !== 'select' ? 'drawing' : ''}`}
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
              ? `${formatSec(currentSec)} / ${formatSec(task.sampleDurationSec)}`
              : `帧时刻 ${activeFrame.timeLabel} · ${
                  activeTool === 'select' ? '选择模式' : `拖拽绘制${KIND_META[activeTool].label}`
                }`}
          </span>
        </div>

        {viewMode === 'video' && task.sampleVideoUrl ? (
          <video
            ref={videoRef}
            src={task.sampleVideoUrl}
            onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
            playsInline
          />
        ) : (
          <img
            src={viewMode === 'video' ? videoPreviewFrame.src : activeFrame.src}
            alt={activeFrame.title}
            draggable={false}
          />
        )}

        {/* Interactive Annotation Overlays */}
        {viewMode === 'annotate' && (
          <div className="annotation-layer">
            {frameAnnotations.map((box) => {
              const isSelected = box.id === selectedBoxId;
              return (
                <div
                  key={box.id}
                  className={`bbox-item ${box.kind} ${isSelected ? 'selected' : ''}`}
                  style={{
                    left: `${box.x}%`,
                    top: `${box.y}%`,
                    width: `${box.w}%`,
                    height: `${box.h}%`,
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedBoxId(box.id);
                  }}
                >
                  <span className="bbox-tag">
                    <span>{box.label}</span>
                  </span>
                </div>
              );
            })}

            {draftBox && draftBox.w > 0.5 && draftBox.h > 0.5 && (
              <div
                className={`bbox-item ${activeTool === 'select' ? 'roi' : activeTool}`}
                style={{
                  left: `${draftBox.x}%`,
                  top: `${draftBox.y}%`,
                  width: `${draftBox.w}%`,
                  height: `${draftBox.h}%`,
                }}
              >
                <span className="bbox-tag">
                  {draftBox.w.toFixed(0)}% × {draftBox.h.toFixed(0)}%
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Video Player Controls OR Frame Selector Strip */}
      {viewMode === 'video' ? (
        <div className="video-controls-bar">
          <button
            type="button"
            className="icon-btn"
            onClick={togglePlay}
            aria-label={isPlaying ? '暂停播放' : '开始播放'}
            style={{ background: 'var(--bg-subtle)' }}
          >
            {isPlaying ? <Pause size={15} /> : <Play size={15} />}
          </button>

          <div className="scrubber-track" onClick={handleScrub}>
            <div className="scrubber-rail">
              <div
                className="scrubber-fill"
                style={{
                  width: `${(currentSec / Math.max(1, task.sampleDurationSec)) * 100}%`,
                }}
              />
              <div
                className="scrubber-thumb"
                style={{
                  left: `${(currentSec / Math.max(1, task.sampleDurationSec)) * 100}%`,
                }}
              />
            </div>
          </div>

          <span className="coord-mono">
            {formatSec(currentSec)} / {formatSec(task.sampleDurationSec)}
          </span>
        </div>
      ) : (
        <div className="frame-strip">
          {task.frames.map((fr) => {
            const countOnFrame = task.annotations.filter((a) => a.frameId === fr.id).length;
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
                  <span>{countOnFrame > 0 ? `${countOnFrame} 处标注` : '未标注'}</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Annotations Inspector & Confirm Bar */}
      <div className="panel-card">
        <div className="panel-card-header">
          <span className="panel-card-title">
            当前帧已标注区域（{frameAnnotations.length} / 总计 {task.annotations.length} 处）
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
          {frameAnnotations.map((box) => (
            <div
              key={box.id}
              className={`ann-row ${box.id === selectedBoxId ? 'selected' : ''}`}
              onClick={() => setSelectedBoxId(box.id)}
            >
              <span className={`ann-kind-badge ${box.kind}`}>{KIND_META[box.kind].label}</span>
              <input
                type="text"
                className="ann-label-input"
                value={box.label}
                onChange={(e) => onUpdateAnnotationLabel(box.id, e.target.value)}
                aria-label="标注名称"
              />
              <span className="coord-mono">
                [{box.x.toFixed(0)}, {box.y.toFixed(0)}, {box.w.toFixed(0)}×{box.h.toFixed(0)}]
              </span>
              <button
                type="button"
                className="icon-btn"
                style={{ width: 26, height: 26 }}
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteAnnotation(box.id);
                }}
                aria-label={`删除标注 ${box.label}`}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}

          {frameAnnotations.length === 0 && (
            <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', padding: '6px 2px' }}>
              直接在上方画面上按住鼠标左键拖拽，即可框选禁入区 ROI、目标示例或忽略区域。
            </div>
          )}
        </div>

        <div className="inline-card-footer">
          <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
            标注坐标将自动写入 Workflow 空间判定节点
          </span>
          <button
            type="button"
            className="primary-btn"
            onClick={onConfirmAnnotations}
            disabled={task.annotations.length === 0}
          >
            <Check size={15} />
            <span>确认标注并同步给 Agent</span>
          </button>
        </div>
      </div>
    </>
  );
};
