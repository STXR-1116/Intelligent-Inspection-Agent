import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  Link2,
  Play,
  Pause,
  Plus,
  Trash2,
  Download,
  Code2,
  Film,
  Crosshair,
  Clock,
  CheckCircle2,
  Sparkles,
  X,
  FileJson,
} from 'lucide-react';
import type {
  GroundTruthSegment,
  MediaAssetItem,
  MediaSourceMode,
} from '../types';
import { formatSec } from '../utils/zipExport';
import {
  applyGroundTruthToAssets,
  buildGroundTruthPayload,
  downloadGroundTruthFile,
  parseGroundTruthJson,
  type ParsedGroundTruthFile,
} from '../utils/groundTruthExport';

interface MediaGroundTruthStudioProps {
  taskName: string;
  businessCategory: string;
  sourceMode: MediaSourceMode;
  assets: MediaAssetItem[];
  onChangeSourceMode: (mode: MediaSourceMode) => void;
  onChangeAssets: (next: MediaAssetItem[]) => void;
  onChangeGroundTruthFileName: (name: string | undefined) => void;
  onExportSuccess: (filename: string, videoCount: number, annCount: number) => void;
  onImportNotice: (title: string, detail: string) => void;
}

const DEMO_LOCAL_ASSETS: MediaAssetItem[] = [
  {
    id: 'vid-sample-b3',
    name: 'B3_loading_dock_sample_01.mp4',
    sourceType: 'local',
    previewPoster: '/frames/alert-intrusion-1.jpg',
    durationSec: 80,
    sizeLabel: '24.6 MB',
    segments: [
      {
        id: 'gt-1',
        startSec: 8,
        endSec: 19,
        label: '警戒区闯入且未戴安全帽',
        polarity: 'positive',
        note: '人员跨过黄色警戒线且未佩戴安全帽，持续 11s，应触发告警',
        bbox: { x: 56.5, y: 33.5, w: 9.5, h: 24.5 },
      },
      {
        id: 'gt-2',
        startSec: 46,
        endSec: 54,
        label: '左侧拣货通道正常通行',
        polarity: 'negative',
        note: '位于忽略区域内的常规作业人员，不应误报',
        bbox: { x: 4, y: 32, w: 20, h: 52 },
      },
    ],
  },
  {
    id: 'vid-sample-a2',
    name: 'A2_forklift_aisle_sample_02.mp4',
    sourceType: 'local',
    previewPoster: '/frames/alert-forklift-2.jpg',
    durationSec: 65,
    sizeLabel: '19.2 MB',
    segments: [
      {
        id: 'gt-3',
        startSec: 22,
        endSec: 34,
        label: '叉车与行人近距交汇',
        polarity: 'positive',
        note: '行人未戴安全帽紧贴行驶叉车步行，应触发高危预警',
        bbox: { x: 58.5, y: 49.5, w: 8.5, h: 28 },
      },
    ],
  },
];

const DEMO_URL_VALUE = 'https://cdn.sentinel-demo.example/streams/B3_dock_cam_01.mp4';

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const MediaGroundTruthStudio: React.FC<MediaGroundTruthStudioProps> = ({
  taskName,
  businessCategory,
  sourceMode,
  assets,
  onChangeSourceMode,
  onChangeAssets,
  onChangeGroundTruthFileName,
  onExportSuccess,
  onImportNotice,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const gtFileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const [activeAssetId, setActiveAssetId] = useState<string | null>(assets[0]?.id ?? null);
  const [urlInput, setUrlInput] = useState<string>('');
  const [urlError, setUrlError] = useState<string>('');
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // Imported ground-truth file state (optional)
  const [importedGt, setImportedGt] = useState<{
    parsed: ParsedGroundTruthFile;
    matchedVideos: number;
    appliedCount: number;
  } | null>(null);
  const [gtImportError, setGtImportError] = useState<string>('');

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(12);
  const [selectedSegId, setSelectedSegId] = useState<string | null>(null);

  // New ground-truth form state
  const [draftStart, setDraftStart] = useState<number>(10);
  const [draftEnd, setDraftEnd] = useState<number>(22);
  const [draftLabel, setDraftLabel] = useState<string>('');
  const [draftPolarity, setDraftPolarity] = useState<'positive' | 'negative'>('positive');
  const [draftNote, setDraftNote] = useState<string>('');
  const [draftBbox, setDraftBbox] = useState<{ x: number; y: number; w: number; h: number } | null>(
    null
  );
  const [drawingRect, setDrawingRect] = useState<{
    sx: number;
    sy: number;
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  const [showJsonPreview, setShowJsonPreview] = useState(false);

  const activeAsset = assets.find((a) => a.id === activeAssetId) ?? assets[0] ?? null;

  useEffect(() => {
    if (!assets.length) {
      setActiveAssetId(null);
      return;
    }
    if (!activeAssetId || !assets.some((a) => a.id === activeAssetId)) {
      setActiveAssetId(assets[0].id);
    }
  }, [assets, activeAssetId]);

  useEffect(() => {
    setIsPlaying(false);
    setSelectedSegId(activeAsset?.segments[0]?.id ?? null);
    setCurrentSec(activeAsset?.segments[0]?.startSec ?? 6);
    setDraftBbox(null);
  }, [activeAsset?.id]);

  // Simulated playback when previewing poster-backed demo videos
  const hasNativePlayableUrl = Boolean(
    activeAsset?.url && activeAsset.url.startsWith('blob:')
  );

  useEffect(() => {
    if (!isPlaying || !activeAsset || hasNativePlayableUrl) return;
    const timer = window.setInterval(() => {
      setCurrentSec((prev) => {
        const next = prev + 0.5;
        return next >= activeAsset.durationSec ? 0 : next;
      });
    }, 500);
    return () => window.clearInterval(timer);
  }, [isPlaying, activeAsset, hasNativePlayableUrl]);

  const totalAnnotations = useMemo(
    () => assets.reduce((sum, item) => sum + item.segments.length, 0),
    [assets]
  );

  const jsonPreviewText = useMemo(() => {
    if (!showJsonPreview) return '';
    return JSON.stringify(
      buildGroundTruthPayload({ taskName, businessCategory, assets }),
      null,
      2
    );
  }, [showJsonPreview, taskName, businessCategory, assets]);

  const commitAssetsWithPendingGt = (nextAssets: MediaAssetItem[]) => {
    if (importedGt && nextAssets.length > 0) {
      const applied = applyGroundTruthToAssets(nextAssets, importedGt.parsed);
      onChangeAssets(applied.nextAssets);
      setImportedGt({
        parsed: importedGt.parsed,
        matchedVideos: applied.matchedVideos,
        appliedCount: applied.appliedCount,
      });
      if (applied.appliedCount > 0) {
        onImportNotice(
          '已自动回填导入的真值标注',
          `匹配 ${applied.matchedVideos} 段视频，写入 ${applied.appliedCount} 条真值`
        );
      }
      return;
    }
    onChangeAssets(nextAssets);
  };

  const handleLocalFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const posters = [
      '/frames/alert-intrusion-1.jpg',
      '/frames/alert-forklift-2.jpg',
      '/frames/warehouse-base.jpg',
    ];
    const added: MediaAssetItem[] = Array.from(fileList).map((file, idx) => ({
      id: `vid-local-${Date.now()}-${idx}`,
      name: file.name,
      sourceType: 'local',
      url: URL.createObjectURL(file),
      previewPoster: posters[(assets.length + idx) % posters.length],
      durationSec: 60,
      sizeLabel: formatBytes(file.size),
      segments: [],
    }));
    const existingLocal = assets.filter((a) => a.sourceType === 'local');
    const next = [...existingLocal, ...added];
    commitAssetsWithPendingGt(next);
    setActiveAssetId(added[0].id);
  };

  const handleLoadDemoVideos = () => {
    onChangeSourceMode('local');
    const cloned = DEMO_LOCAL_ASSETS.map((a) => ({
      ...a,
      segments: a.segments.map((s) => ({ ...s })),
    }));
    commitAssetsWithPendingGt(cloned);
    setActiveAssetId(cloned[0].id);
  };

  const handleLoadUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setUrlError('请输入有效的视频 URL（支持 http://、https:// 或 rtsp://）');
      return;
    }
    if (!/^(https?|rtsp):\/\/.+/i.test(trimmed)) {
      setUrlError('链接格式不正确，需以 http://、https:// 或 rtsp:// 开头');
      return;
    }
    setUrlError('');
    const fileName = trimmed.split('/').pop()?.split('?')[0] || 'remote_stream_video.mp4';
    const singleAsset: MediaAssetItem = {
      id: `vid-url-${Date.now()}`,
      name: fileName,
      sourceType: 'url',
      url: trimmed,
      previewPoster: '/frames/warehouse-base.jpg',
      durationSec: 75,
      sizeLabel: '远程视频流',
      segments: [],
    };
    // URL mode strictly holds only ONE video
    commitAssetsWithPendingGt([singleAsset]);
    setActiveAssetId(singleAsset.id);
  };

  const handleImportGroundTruthFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setGtImportError('');

    try {
      const text = await file.text();
      const result = parseGroundTruthJson(file.name, text);
      if (!result.ok) {
        setGtImportError(result.error);
        e.target.value = '';
        return;
      }

      onChangeGroundTruthFileName(file.name);

      if (assets.length > 0) {
        const applied = applyGroundTruthToAssets(assets, result.data);
        onChangeAssets(applied.nextAssets);
        setImportedGt({
          parsed: result.data,
          matchedVideos: applied.matchedVideos,
          appliedCount: applied.appliedCount,
        });
        onImportNotice(
          `已导入真值文件 ${file.name}`,
          `自动匹配 ${applied.matchedVideos} 段视频，回填 ${applied.appliedCount} 条真值标注，免去重复标注`
        );
      } else {
        setImportedGt({
          parsed: result.data,
          matchedVideos: 0,
          appliedCount: 0,
        });
        onImportNotice(
          `已载入真值文件 ${file.name}`,
          `解析出 ${result.data.totalVideos} 段视频共 ${result.data.totalAnnotations} 条真值，上传测试素材后将自动匹配回填`
        );
      }
    } catch {
      setGtImportError('读取真值文件失败，请重试。');
    }

    e.target.value = '';
  };

  const handleClearImportedGt = () => {
    setImportedGt(null);
    setGtImportError('');
    onChangeGroundTruthFileName(undefined);
  };

  const handleSwitchMode = (mode: MediaSourceMode) => {
    if (mode === sourceMode) return;
    onChangeSourceMode(mode);
    setUrlError('');
    if (mode === 'url' && assets.length > 1) {
      // Keep only the first asset if switching into single-URL mode with existing URL
      const urlOnly = assets.filter((a) => a.sourceType === 'url').slice(0, 1);
      onChangeAssets(urlOnly);
    }
  };

  const handleRemoveAsset = (id: string) => {
    const next = assets.filter((a) => a.id !== id);
    onChangeAssets(next);
  };

  const togglePlay = () => {
    if (hasNativePlayableUrl && videoRef.current) {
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
    if (!activeAsset) return;
    const clamped = Math.max(0, Math.min(activeAsset.durationSec, sec));
    setCurrentSec(clamped);
    if (hasNativePlayableUrl && videoRef.current) {
      videoRef.current.currentTime = clamped;
    }
  };

  const handleScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!activeAsset) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTo(pct * activeAsset.durationSec);
  };

  const getRelPct = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeAsset) return;
    const pt = getRelPct(e.clientX, e.clientY);
    setDrawingRect({ sx: pt.x, sy: pt.y, x: pt.x, y: pt.y, w: 0, h: 0 });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drawingRect) return;
    const pt = getRelPct(e.clientX, e.clientY);
    setDrawingRect({
      ...drawingRect,
      x: Math.min(drawingRect.sx, pt.x),
      y: Math.min(drawingRect.sy, pt.y),
      w: Math.abs(pt.x - drawingRect.sx),
      h: Math.abs(pt.y - drawingRect.sy),
    });
  };

  const handlePointerUp = () => {
    if (!drawingRect) return;
    if (drawingRect.w >= 2.5 && drawingRect.h >= 2.5) {
      setDraftBbox({
        x: Number(drawingRect.x.toFixed(1)),
        y: Number(drawingRect.y.toFixed(1)),
        w: Number(drawingRect.w.toFixed(1)),
        h: Number(drawingRect.h.toFixed(1)),
      });
    }
    setDrawingRect(null);
  };

  const handleAddGroundTruth = () => {
    if (!activeAsset) return;
    const start = Math.max(0, Math.min(activeAsset.durationSec - 1, draftStart));
    const end = Math.max(start + 1, Math.min(activeAsset.durationSec, draftEnd));
    const cleanLabel =
      draftLabel.trim() ||
      (draftPolarity === 'positive' ? '告警命中真值片段' : '易误报干扰负样本');

    const newSeg: GroundTruthSegment = {
      id: `gt-${Date.now()}`,
      startSec: start,
      endSec: end,
      label: cleanLabel,
      polarity: draftPolarity,
      note:
        draftNote.trim() ||
        (draftPolarity === 'positive'
          ? '该时间区间应稳定触发业务告警'
          : '该时间区间为正常作业/环境干扰，应抑制误报'),
      bbox: draftBbox ?? undefined,
    };

    onChangeAssets(
      assets.map((a) =>
        a.id === activeAsset.id ? { ...a, segments: [...a.segments, newSeg] } : a
      )
    );
    setSelectedSegId(newSeg.id);
    setDraftLabel('');
    setDraftNote('');
    setDraftBbox(null);
    seekTo(start);
  };

  const handleDeleteSegment = (segId: string) => {
    if (!activeAsset) return;
    onChangeAssets(
      assets.map((a) =>
        a.id === activeAsset.id
          ? { ...a, segments: a.segments.filter((s) => s.id !== segId) }
          : a
      )
    );
  };

  const handleExportGroundTruth = () => {
    if (assets.length === 0) return;
    const { filename, payload } = downloadGroundTruthFile({
      taskName,
      businessCategory,
      assets,
    });
    onExportSuccess(filename, payload.totalVideos, payload.totalAnnotations);
  };

  const activeSegmentOnPlayhead = activeAsset?.segments.find(
    (s) => s.id === selectedSegId || (currentSec >= s.startSec && currentSec <= s.endSec)
  );

  return (
    <div className="media-studio">
      {/* Mode Switch: Local Multi-Video vs Single Video URL */}
      <div className="media-source-bar">
        <div className="segmented-control" role="tablist" aria-label="测试素材来源方式">
          <button
            type="button"
            role="tab"
            aria-selected={sourceMode === 'local'}
            className={`seg-btn ${sourceMode === 'local' ? 'active' : ''}`}
            onClick={() => handleSwitchMode('local')}
          >
            <Upload size={13} />
            <span>上传本地视频（支持多段）</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sourceMode === 'url'}
            className={`seg-btn ${sourceMode === 'url' ? 'active' : ''}`}
            onClick={() => handleSwitchMode('url')}
          >
            <Link2 size={13} />
            <span>提供视频 URL（仅限 1 个）</span>
          </button>
        </div>

        <button
          type="button"
          className="ghost-link-btn"
          onClick={handleLoadDemoVideos}
        >
          <Sparkles size={13} />
          <span>载入内置 2 段示例视频</span>
        </button>
      </div>

      {/* Upload Input Zone */}
      {sourceMode === 'local' ? (
        <div
          className={`media-dropzone ${isDraggingOver ? 'drag-over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingOver(true);
          }}
          onDragLeave={() => setIsDraggingOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingOver(false);
            handleLocalFiles(e.dataTransfer.files);
          }}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime"
            multiple
            hidden
            onChange={(e) => {
              handleLocalFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <div className="media-dropzone-left">
            <div className="drop-card-icon">
              <Film size={17} />
            </div>
            <div>
              <div className="drop-card-title">
                拖拽多个示例视频到此处，或点击选择本地文件
              </div>
              <div className="drop-card-sub">
                支持 MP4 / WebM / MOV 多选上传，上传后可逐段预览并标注告警真值
              </div>
            </div>
          </div>
          <button
            type="button"
            className="secondary-btn"
            onClick={() => fileInputRef.current?.click()}
          >
            <Plus size={14} />
            <span>{assets.length > 0 ? '继续添加视频' : '选择本地视频'}</span>
          </button>
        </div>
      ) : (
        <div className="url-input-panel">
          <div className="url-input-row">
            <div className="url-field-wrap">
              <Link2 size={15} className="url-field-icon" />
              <input
                type="url"
                className="form-input url-input"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  setUrlError('');
                }}
                placeholder="输入单个示例视频或回放流地址（https://... 或 rtsp://...）"
                aria-label="示例视频 URL"
              />
            </div>
            <button type="button" className="secondary-btn" onClick={() => setUrlInput(DEMO_URL_VALUE)}>
              填入示例 URL
            </button>
            <button type="button" className="primary-btn" style={{ height: 36 }} onClick={handleLoadUrl}>
              加载视频
            </button>
          </div>
          <div className="url-helper-row">
            <span className="field-hint">
              URL 模式仅支持绑定 1 个视频地址；重新加载会替换当前视频源。
            </span>
            {urlError && <span className="field-error">{urlError}</span>}
          </div>
        </div>
      )}

      {/* Optional Ground-Truth File Import Strip (Reuse Previously Exported Ground Truth) */}
      <input
        ref={gtFileInputRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={handleImportGroundTruthFile}
      />

      {importedGt ? (
        <div className="gt-imported-card">
          <div className="gt-imported-main">
            <div
              className="drop-card-icon"
              style={{ color: 'var(--success)', borderColor: 'var(--success-border)' }}
            >
              <FileJson size={16} />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: 13 }}>{importedGt.parsed.fileName}</strong>
                <span className="stage-pill verified">
                  <span className="stage-dot" />
                  {importedGt.matchedVideos > 0
                    ? `已回填 ${importedGt.matchedVideos} 段视频 · ${importedGt.appliedCount} 条真值`
                    : `待匹配 · 含 ${importedGt.parsed.totalVideos} 段视频 / ${importedGt.parsed.totalAnnotations} 条真值`}
                </span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                {importedGt.matchedVideos > 0
                  ? '已免去重复标注；你仍可在下方时间轴或画面上继续增删微调，并重新导出更新版真值文件'
                  : '上传对应测试视频后将按文件名或顺序自动匹配回填真值标注'}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className="secondary-btn"
                style={{ height: 30, fontSize: 12 }}
                onClick={() => gtFileInputRef.current?.click()}
              >
                重新导入
              </button>
              <button
                type="button"
                className="icon-btn"
                onClick={handleClearImportedGt}
                aria-label="移除真值文件"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="gt-import-strip">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
            <FileJson size={15} style={{ color: 'var(--accent)', flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--ink-primary)' }}>
                导入已有真值文件
              </span>
              <span className="optional-pill">可选</span>
              <span style={{ fontSize: 12, color: 'var(--ink-muted)', marginLeft: 8 }}>
                上传此前导出的 .json 真值文件，自动回填标注免去重复操作
              </span>
            </div>
          </div>

          <button
            type="button"
            className="secondary-btn"
            style={{ height: 30, fontSize: 12 }}
            onClick={() => gtFileInputRef.current?.click()}
          >
            <Upload size={13} />
            <span>上传真值文件 (.json)</span>
          </button>
        </div>
      )}

      {gtImportError && <div className="field-error">{gtImportError}</div>}

      {/* Uploaded Video Strip (Shows 1 or multiple videos cleanly) */}
      {assets.length > 0 && (
        <div className="video-asset-strip" role="list" aria-label="已添加的示例视频">
          {assets.map((asset, idx) => {
            const isSel = asset.id === activeAsset?.id;
            return (
              <div
                key={asset.id}
                role="listitem"
                className={`video-asset-pill ${isSel ? 'active' : ''}`}
                onClick={() => setActiveAssetId(asset.id)}
              >
                <img src={asset.previewPoster} alt={asset.name} className="video-asset-thumb" />
                <div className="video-asset-info">
                  <div className="video-asset-name" title={asset.name}>
                    #{idx + 1} {asset.name}
                  </div>
                  <div className="video-asset-meta">
                    <span>{formatSec(asset.durationSec)}</span>
                    <span>·</span>
                    <span>{asset.sizeLabel}</span>
                    <span>·</span>
                    <span
                      style={{
                        color: asset.segments.length > 0 ? 'var(--accent)' : 'var(--ink-muted)',
                        fontWeight: asset.segments.length > 0 ? 600 : 400,
                      }}
                    >
                      {asset.segments.length} 条真值
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 24, height: 24 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemoveAsset(asset.id);
                  }}
                  aria-label={`移除视频 ${asset.name}`}
                >
                  <X size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Video Preview & Interactive Ground-Truth Annotation Workbench */}
      {activeAsset && (
        <div className="gt-workbench">
          <div className="gt-workbench-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Crosshair size={14} style={{ color: 'var(--accent)' }} />
              <span style={{ fontSize: 13, fontWeight: 600 }}>
                视频预览与真值标注 · {activeAsset.name}
              </span>
              <span className="optional-pill" style={{ marginLeft: 0 }}>标注可选</span>
            </div>
            <span style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
              可直接提交，或在画面拖拽框选、记录时间区间并导出真值文件复用
            </span>
          </div>

          {/* 16:9 Interactive Preview Stage */}
          <div
            ref={stageRef}
            className="stage-viewport drawing"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
          >
            <div className="camera-hud">
              <span className="hud-pill">
                <span className="rec-dot" />
                {activeAsset.sourceType === 'url' ? 'URL 视频源' : '本地视频'} · {activeAsset.name}
              </span>
              <span className="hud-pill">
                {formatSec(currentSec)} / {formatSec(activeAsset.durationSec)}
              </span>
            </div>

            {hasNativePlayableUrl ? (
              <video
                ref={videoRef}
                src={activeAsset.url}
                onLoadedMetadata={(e) => {
                  const dur = Math.round(e.currentTarget.duration || 60);
                  if (dur > 0 && dur !== activeAsset.durationSec) {
                    onChangeAssets(
                      assets.map((a) => (a.id === activeAsset.id ? { ...a, durationSec: dur } : a))
                    );
                  }
                }}
                onTimeUpdate={(e) => setCurrentSec(e.currentTarget.currentTime)}
                playsInline
              />
            ) : (
              <img src={activeAsset.previewPoster} alt={activeAsset.name} draggable={false} />
            )}

            {/* Spatial BBox Overlay (Active Ground Truth + Draft Drawn Box) */}
            <div className="annotation-layer" style={{ pointerEvents: 'none' }}>
              {activeSegmentOnPlayhead?.bbox && !draftBbox && !drawingRect && (
                <div
                  className={`bbox-item ${
                    activeSegmentOnPlayhead.polarity === 'negative' ? 'ignore' : 'roi'
                  }`}
                  style={{
                    left: `${activeSegmentOnPlayhead.bbox.x}%`,
                    top: `${activeSegmentOnPlayhead.bbox.y}%`,
                    width: `${activeSegmentOnPlayhead.bbox.w}%`,
                    height: `${activeSegmentOnPlayhead.bbox.h}%`,
                  }}
                >
                  <span className="bbox-tag">
                    {activeSegmentOnPlayhead.polarity === 'positive' ? '告警真值' : '负样本忽略'} ·{' '}
                    {activeSegmentOnPlayhead.label}
                  </span>
                </div>
              )}

              {draftBbox && (
                <div
                  className={`bbox-item ${draftPolarity === 'negative' ? 'ignore' : 'target'} selected`}
                  style={{
                    left: `${draftBbox.x}%`,
                    top: `${draftBbox.y}%`,
                    width: `${draftBbox.w}%`,
                    height: `${draftBbox.h}%`,
                  }}
                >
                  <span className="bbox-tag">
                    待保存框选 [{draftBbox.x.toFixed(0)}, {draftBbox.y.toFixed(0)}]
                  </span>
                </div>
              )}

              {drawingRect && drawingRect.w > 0.5 && drawingRect.h > 0.5 && (
                <div
                  className={`bbox-item ${draftPolarity === 'negative' ? 'ignore' : 'target'}`}
                  style={{
                    left: `${drawingRect.x}%`,
                    top: `${drawingRect.y}%`,
                    width: `${drawingRect.w}%`,
                    height: `${drawingRect.h}%`,
                  }}
                >
                  <span className="bbox-tag">
                    {drawingRect.w.toFixed(0)}% × {drawingRect.h.toFixed(0)}%
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Video Timeline with Plotted Ground-Truth Segments */}
          <div className="video-controls-bar">
            <button
              type="button"
              className="icon-btn"
              onClick={togglePlay}
              style={{ background: 'var(--bg-subtle)' }}
              aria-label={isPlaying ? '暂停预览' : '播放预览'}
            >
              {isPlaying ? <Pause size={15} /> : <Play size={15} />}
            </button>

            <div className="scrubber-track" onClick={handleScrub}>
              <div className="scrubber-rail">
                <div
                  className="scrubber-fill"
                  style={{
                    width: `${(currentSec / Math.max(1, activeAsset.durationSec)) * 100}%`,
                  }}
                />
                {activeAsset.segments.map((seg) => {
                  const left = (seg.startSec / Math.max(1, activeAsset.durationSec)) * 100;
                  const width = Math.max(
                    3,
                    ((seg.endSec - seg.startSec) / Math.max(1, activeAsset.durationSec)) * 100
                  );
                  return (
                    <button
                      key={seg.id}
                      type="button"
                      title={`${formatSec(seg.startSec)}-${formatSec(seg.endSec)} ${seg.label}`}
                      className={`alert-segment-mark ${
                        seg.polarity === 'positive' ? 'high' : 'medium'
                      } ${selectedSegId === seg.id ? 'active' : ''}`}
                      style={{
                        left: `${left}%`,
                        width: `${width}%`,
                        border: 'none',
                        padding: 0,
                        background:
                          seg.polarity === 'negative' ? 'var(--ignore)' : undefined,
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedSegId(seg.id);
                        seekTo(seg.startSec);
                      }}
                    />
                  );
                })}
                <div
                  className="scrubber-thumb"
                  style={{
                    left: `${(currentSec / Math.max(1, activeAsset.durationSec)) * 100}%`,
                  }}
                />
              </div>
            </div>

            <span className="coord-mono">
              {formatSec(currentSec)} / {formatSec(activeAsset.durationSec)}
            </span>
          </div>

          {/* Inline Ground-Truth Entry Builder */}
          <div className="gt-editor-box">
            <div className="gt-editor-row">
              <div className="gt-time-field">
                <span className="gt-mini-label">
                  <Clock size={12} /> 起始(秒)
                </span>
                <div className="gt-time-input-group">
                  <input
                    type="number"
                    min={0}
                    max={activeAsset.durationSec}
                    value={draftStart}
                    onChange={(e) => setDraftStart(Number(e.target.value))}
                    className="form-input compact-num"
                    aria-label="真值起始秒数"
                  />
                  <button
                    type="button"
                    className="mini-action-btn"
                    onClick={() => setDraftStart(Math.floor(currentSec))}
                  >
                    取当前
                  </button>
                </div>
              </div>

              <div className="gt-time-field">
                <span className="gt-mini-label">结束(秒)</span>
                <div className="gt-time-input-group">
                  <input
                    type="number"
                    min={1}
                    max={activeAsset.durationSec}
                    value={draftEnd}
                    onChange={(e) => setDraftEnd(Number(e.target.value))}
                    className="form-input compact-num"
                    aria-label="真值结束秒数"
                  />
                  <button
                    type="button"
                    className="mini-action-btn"
                    onClick={() =>
                      setDraftEnd(Math.min(activeAsset.durationSec, Math.ceil(currentSec) + 5))
                    }
                  >
                    取当前
                  </button>
                </div>
              </div>

              <div style={{ flex: 1, minWidth: 190, display: 'flex', flexDirection: 'column' }}>
                <span className="gt-mini-label">真值事件标签</span>
                <input
                  type="text"
                  className="form-input compact-text"
                  value={draftLabel}
                  onChange={(e) => setDraftLabel(e.target.value)}
                  placeholder="例如：未戴安全帽越线、货箱占道"
                  aria-label="真值事件标签"
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="gt-mini-label">样本性质</span>
                <div className="segmented-control compact">
                  <button
                    type="button"
                    className={`seg-btn ${draftPolarity === 'positive' ? 'active' : ''}`}
                    onClick={() => setDraftPolarity('positive')}
                  >
                    应报警
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${draftPolarity === 'negative' ? 'active' : ''}`}
                    onClick={() => setDraftPolarity('negative')}
                  >
                    忽略负样本
                  </button>
                </div>
              </div>
            </div>

            <div className="gt-editor-foot">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                <input
                  type="text"
                  className="form-input compact-text"
                  style={{ flex: 1 }}
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  placeholder="可选备注：补充判定口径或排除原因..."
                  aria-label="真值标注备注"
                />
                {draftBbox && (
                  <span className="mini-tag" style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}>
                    已绑定画框 [{draftBbox.x.toFixed(0)}, {draftBbox.y.toFixed(0)}]
                    <button
                      type="button"
                      onClick={() => setDraftBbox(null)}
                      style={{ border: 'none', background: 'transparent', marginLeft: 4, color: 'inherit' }}
                    >
                      ×
                    </button>
                  </span>
                )}
              </div>

              <button
                type="button"
                className="secondary-btn"
                style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)' }}
                onClick={handleAddGroundTruth}
              >
                <Plus size={14} />
                <span>添加真值标注</span>
              </button>
            </div>
          </div>

          {/* Annotated Ground-Truth List for Active Video */}
          <div className="gt-list">
            {activeAsset.segments.map((seg) => (
              <div
                key={seg.id}
                className={`gt-row ${selectedSegId === seg.id ? 'selected' : ''}`}
                onClick={() => {
                  setSelectedSegId(seg.id);
                  seekTo(seg.startSec);
                }}
              >
                <span
                  className={`gt-polarity-badge ${seg.polarity}`}
                >
                  {seg.polarity === 'positive' ? '告警正样本' : '忽略负样本'}
                </span>
                <span className="coord-mono" style={{ fontWeight: 600, color: 'var(--ink-primary)' }}>
                  {formatSec(seg.startSec)}–{formatSec(seg.endSec)}
                </span>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 500 }}>{seg.label}</div>
                  {seg.note && (
                    <div style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>{seg.note}</div>
                  )}
                </div>
                {seg.bbox && (
                  <span className="coord-mono">
                    box[{seg.bbox.x.toFixed(0)},{seg.bbox.y.toFixed(0)}]
                  </span>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: 26, height: 26 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteSegment(seg.id);
                  }}
                  aria-label={`删除真值 ${seg.label}`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            ))}

            {activeAsset.segments.length === 0 && (
              <div style={{ fontSize: 12.5, color: 'var(--ink-muted)', padding: '6px 4px' }}>
                当前视频暂无真值标注。可在上方视频画面拖拽画框，或设置起止时间点击「添加真值标注」。
              </div>
            )}
          </div>

          {/* Ground-Truth Export Footer */}
          <div className="gt-export-bar">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
              <CheckCircle2 size={15} style={{ color: 'var(--success)' }} />
              <span>
                真值汇总：共 <strong>{assets.length}</strong> 段视频 ·{' '}
                <strong>{totalAnnotations}</strong> 条真值标注
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="secondary-btn"
                style={{ height: 32, fontSize: 12 }}
                onClick={() => setShowJsonPreview((v) => !v)}
              >
                <Code2 size={13} />
                <span>{showJsonPreview ? '收起真值预览' : '预览真值 JSON'}</span>
              </button>
              <button
                type="button"
                className="primary-btn"
                style={{ height: 32, fontSize: 12 }}
                onClick={handleExportGroundTruth}
                disabled={totalAnnotations === 0}
                title={
                  totalAnnotations > 0
                    ? '导出包含全部已上传视频真值标注的 JSON 文件'
                    : '请至少添加 1 条真值标注后再导出'
                }
              >
                <Download size={13} />
                <span>导出真值文件 (.json)</span>
              </button>
            </div>
          </div>

          {showJsonPreview && (
            <pre className="code-block" style={{ maxHeight: 240 }}>
              {jsonPreviewText}
            </pre>
          )}
        </div>
      )}
    </div>
  );
};
