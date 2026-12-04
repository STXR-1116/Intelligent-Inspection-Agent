import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Upload,
  FolderOpen,
  ArrowRight,
  ChevronLeft,
  X,
  Image as ImageIcon,
  Video,
  FileText,
  Search,
  Check,
} from 'lucide-react';
import type { GroundTruthSegment } from '../types';

export type UploadFileCategory = 'image' | 'video' | 'file';

export interface UnifiedHistoryItem {
  id: string;
  name: string;
  category: UploadFileCategory;
  previewSrc?: string;
  sizeLabel: string;
  metaLabel: string;
  uploadedAt: string;
  sourceTask: string;
  durationSec?: number;
  segments?: GroundTruthSegment[];
  matchedVideoNames?: string[];
  extractedPreview?: string;
}

export const PLATFORM_HISTORY_FILES: UnifiedHistoryItem[] = [
  // 图片
  {
    id: 'hist-img-1',
    name: 'B3_dock_helmet_violation_0014.jpg',
    category: 'image',
    previewSrc: '/frames/alert-intrusion-1.jpg',
    sizeLabel: '412 KB',
    metaLabel: '1920×1080',
    uploadedAt: '今天 14:16',
    sourceTask: 'B3 装卸区禁入与未戴安全帽报警',
  },
  {
    id: 'hist-img-2',
    name: 'A2_forklift_near_miss_0038.jpg',
    category: 'image',
    previewSrc: '/frames/alert-forklift-2.jpg',
    sizeLabel: '386 KB',
    metaLabel: '1920×1080',
    uploadedAt: '今天 12:12',
    sourceTask: '全流程案例 · 园区人车混行巡检',
  },
  {
    id: 'hist-img-3',
    name: 'East_exit_blocked_0052.jpg',
    category: 'image',
    previewSrc: '/frames/photo-f9436500-960.webp',
    sizeLabel: '358 KB',
    metaLabel: '1920×1080',
    uploadedAt: '昨天 16:48',
    sourceTask: '东侧月台通道堆物占道监测',
  },
  {
    id: 'hist-img-4',
    name: 'Warehouse_dock_baseline.jpg',
    category: 'image',
    previewSrc: '/frames/warehouse-base.jpg',
    sizeLabel: '340 KB',
    metaLabel: '1920×1080',
    uploadedAt: '12-01 18:05',
    sourceTask: '冷链保温门超时未关监测',
  },

  // 视频
  {
    id: 'hist-vid-1',
    name: 'B3_loading_dock_sample_01.mp4',
    category: 'video',
    previewSrc: '/frames/alert-intrusion-1.jpg',
    sizeLabel: '24.6 MB',
    metaLabel: '01:20 · 1080p',
    durationSec: 80,
    uploadedAt: '今天 14:10',
    sourceTask: 'B3 装卸区禁入与未戴安全帽报警',
  },
  {
    id: 'hist-vid-2',
    name: 'Park_A2_morning_test.mp4',
    category: 'video',
    previewSrc: '/frames/alert-forklift-2.jpg',
    sizeLabel: '24.8 MB',
    metaLabel: '01:20 · 1080p',
    durationSec: 80,
    uploadedAt: '今天 12:11',
    sourceTask: '全流程案例 · 园区人车混行巡检',
  },
  {
    id: 'hist-vid-3',
    name: 'East_dock_fire_exit_03.mp4',
    category: 'video',
    previewSrc: '/frames/photo-f9436500-960.webp',
    sizeLabel: '28.4 MB',
    metaLabel: '01:35 · 1080p',
    durationSec: 95,
    uploadedAt: '昨天 16:45',
    sourceTask: '东侧月台通道堆物占道监测',
  },
  {
    id: 'hist-vid-4',
    name: 'ColdChain_door02_sample.mp4',
    category: 'video',
    previewSrc: '/frames/warehouse-base.jpg',
    sizeLabel: '31.4 MB',
    metaLabel: '02:00 · 1440p',
    durationSec: 120,
    uploadedAt: '12-01 18:05',
    sourceTask: '冷链保温门超时未关监测',
  },

  // 文件（真值文件 / 规范文档）
  {
    id: 'hist-file-1',
    name: 'B3_dock_safety_ground_truth.json',
    category: 'file',
    sizeLabel: '4.2 KB',
    metaLabel: 'JSON 真值文件',
    uploadedAt: '今天 14:16',
    sourceTask: 'B3 装卸区禁入与未戴安全帽报警',
    matchedVideoNames: ['B3_loading_dock_sample_01.mp4'],
    segments: [
      {
        id: 'lib-gt-b3-1',
        startSec: 8,
        endSec: 19,
        label: '未戴安全帽闯入警戒区',
        polarity: 'positive',
        note: '黄黑警戒区内人员未戴安全帽持续停留 11 秒',
        bbox: { x: 56.5, y: 33.5, w: 9.5, h: 24.5 },
      },
      {
        id: 'lib-gt-b3-2',
        startSec: 36,
        endSec: 47,
        label: '装卸区人员越线未戴帽',
        polarity: 'positive',
        note: '第二次违规闯入，正样本命中',
        bbox: { x: 54.0, y: 32.0, w: 10.5, h: 25.0 },
      },
      {
        id: 'lib-gt-b3-3',
        startSec: 58,
        endSec: 66,
        label: '左侧通道合规作业人员',
        polarity: 'negative',
        note: '负样本：处于忽略区外侧正常拣货，不应触发告警',
      },
    ],
  },
  {
    id: 'hist-file-2',
    name: '园区人车防碰撞安防巡检规范.md',
    category: 'file',
    sizeLabel: '12.4 KB',
    metaLabel: 'Markdown 规范',
    uploadedAt: '今天 12:02',
    sourceTask: '全流程案例 · 园区人车混行巡检',
    extractedPreview:
      '监控物流园区 A2 主通道与 B3 装卸月台：行驶中叉车与未戴安全帽行人横向间距 < 2.0m 且持续 ≥ 3s，或人员未戴帽越入黄黑警戒区持续 ≥ 5s 时触发高危告警。',
  },
  {
    id: 'hist-file-3',
    name: 'Park_A2_mixed_traffic_gt.json',
    category: 'file',
    sizeLabel: '3.8 KB',
    metaLabel: 'JSON 真值文件',
    uploadedAt: '今天 12:05',
    sourceTask: '全流程案例 · 园区人车混行巡检',
    matchedVideoNames: ['Park_A2_morning_test.mp4'],
    segments: [
      {
        id: 'lib-gt-a2-1',
        startSec: 29,
        endSec: 43,
        label: '叉车近距交汇且行人未戴帽',
        polarity: 'positive',
        note: '通道人车横向间距约 1.6m，高危碰撞风险',
        bbox: { x: 58.5, y: 49.5, w: 8.5, h: 28 },
      },
      {
        id: 'lib-gt-a2-2',
        startSec: 52,
        endSec: 60,
        label: '静止停靠叉车旁装货',
        polarity: 'negative',
        note: '负样本：静止停靠车辆不应误报',
      },
    ],
  },
  {
    id: 'hist-file-4',
    name: '装卸月台告警阈值与排误清单.pdf',
    category: 'file',
    sizeLabel: '648 KB',
    metaLabel: 'PDF 规范文档',
    uploadedAt: '昨天 10:20',
    sourceTask: '东侧月台通道堆物占道监测',
    extractedPreview:
      '东侧月台消防通道严禁长期堆放托盘与纸箱，静态占道持续超过 10 秒且周边无人作业时触发告警。',
  },
];

interface UnifiedUploadModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  accept?: string;
  multiple?: boolean;
  defaultCategory?: UploadFileCategory;
  allowedCategories?: UploadFileCategory[];
  extraHistoryItems?: UnifiedHistoryItem[];
  onSelectLocalFiles: (files: FileList) => void;
  onSelectHistoryItems: (items: UnifiedHistoryItem[]) => void;
  onClose: () => void;
}

export const UnifiedUploadModal: React.FC<UnifiedUploadModalProps> = ({
  open,
  title = '上传文件',
  subtitle = '请选择文件来源通道，支持从本地设备上传或复用平台历史文件',
  accept = 'image/*,video/*,.md,.txt,.pdf,.doc,.docx,.json,.yaml,.yml,.csv,.xml',
  multiple = true,
  defaultCategory = 'image',
  allowedCategories = ['image', 'video', 'file'],
  extraHistoryItems = [],
  onSelectLocalFiles,
  onSelectHistoryItems,
  onClose,
}) => {
  const [step, setStep] = useState<'choose' | 'history'>('choose');
  const [activeCat, setActiveCat] = useState<UploadFileCategory>(defaultCategory);
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const localInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setStep('choose');
    setActiveCat(
      allowedCategories.includes(defaultCategory)
        ? defaultCategory
        : allowedCategories[0] ?? 'image'
    );
    setSearch('');
    setSelectedIds([]);
  }, [open, defaultCategory, allowedCategories.join(',')]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const allHistoryItems = useMemo(() => {
    const map = new Map<string, UnifiedHistoryItem>();
    PLATFORM_HISTORY_FILES.forEach((item) => map.set(item.name, item));
    extraHistoryItems.forEach((item) => {
      if (!map.has(item.name)) map.set(item.name, item);
    });
    return Array.from(map.values()).filter((item) =>
      allowedCategories.includes(item.category)
    );
  }, [extraHistoryItems, allowedCategories]);

  const counts = useMemo(
    () => ({
      image: allHistoryItems.filter((i) => i.category === 'image').length,
      video: allHistoryItems.filter((i) => i.category === 'video').length,
      file: allHistoryItems.filter((i) => i.category === 'file').length,
    }),
    [allHistoryItems]
  );

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allHistoryItems.filter(
      (item) =>
        item.category === activeCat &&
        (!q ||
          item.name.toLowerCase().includes(q) ||
          item.sourceTask.toLowerCase().includes(q))
    );
  }, [allHistoryItems, activeCat, search]);

  if (!open) return null;

  const toggleItem = (id: string) => {
    if (!multiple) {
      setSelectedIds((prev) => (prev[0] === id ? [] : [id]));
      return;
    }
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleConfirmHistory = () => {
    const chosen = allHistoryItems.filter((i) => selectedIds.includes(i.id));
    if (chosen.length > 0) {
      onSelectHistoryItems(chosen);
    }
    onClose();
  };

  return (
    <div
      className="um-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="unified-upload-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <input
        ref={localInputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onSelectLocalFiles(e.target.files);
            onClose();
          }
          e.target.value = '';
        }}
      />

      <div className={`um-panel ${step === 'history' ? 'um-wide' : ''}`}>
        <header className="um-head">
          <div className="um-head-left">
            {step === 'history' && (
              <button
                type="button"
                className="um-back-btn"
                onClick={() => setStep('choose')}
              >
                <ChevronLeft size={14} />
                <span>返回</span>
              </button>
            )}
            <div>
              <h3 id="unified-upload-modal-title" className="um-title">
                {step === 'choose' ? title : '选择历史文件'}
              </h3>
              <p className="um-sub">
                {step === 'choose'
                  ? subtitle
                  : '按「图片 / 视频 / 文件」分类浏览平台已上传文件，支持多选复用'}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="关闭上传弹窗"
          >
            <X size={16} />
          </button>
        </header>

        {step === 'choose' ? (
          /* Layer 1: Choose Channel */
          <div className="um-choose-body">
            <div className="um-choose-grid">
              <button
                type="button"
                className="um-source-card"
                onClick={() => localInputRef.current?.click()}
              >
                <div className="um-source-top">
                  <span className="um-source-icon local">
                    <Upload size={20} />
                  </span>
                  <ArrowRight size={15} className="um-source-arrow" />
                </div>
                <div className="um-source-title-row">
                  <span className="um-source-title">本地文件</span>
                </div>
                <p className="um-source-desc">
                  直接打开本地文件选择器，从当前设备选取文件上传
                </p>
              </button>

              <button
                type="button"
                className="um-source-card"
                onClick={() => setStep('history')}
              >
                <div className="um-source-top">
                  <span className="um-source-icon history">
                    <FolderOpen size={20} />
                  </span>
                  <ArrowRight size={15} className="um-source-arrow" />
                </div>
                <div className="um-source-title-row">
                  <span className="um-source-title">历史文件</span>
                  <span className="um-source-count coord-mono">
                    {allHistoryItems.length} 项
                  </span>
                </div>
                <p className="um-source-desc">
                  浏览已上传至平台的图片、视频与文件，快速{multiple ? '多选' : '选择'}复用
                </p>
              </button>
            </div>

            <div className="um-choose-hint">
              提示：支持直接拖拽文件至上传区域，会话输入框同时支持 <kbd>Ctrl+V</kbd> 快捷粘贴截图
            </div>
          </div>
        ) : (
          /* Layer 2: Fixed-Size Categorized History Library */
          <>
            <div className="um-toolbar">
              <div className="segmented-control compact" role="tablist" aria-label="历史文件分类">
                {(
                  [
                    { id: 'image' as const, label: '图片', icon: ImageIcon, count: counts.image },
                    { id: 'video' as const, label: '视频', icon: Video, count: counts.video },
                    { id: 'file' as const, label: '文件', icon: FileText, count: counts.file },
                  ] as const
                )
                  .filter((t) => allowedCategories.includes(t.id))
                  .map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={activeCat === tab.id}
                        className={`seg-btn ${activeCat === tab.id ? 'active' : ''}`}
                        onClick={() => setActiveCat(tab.id)}
                      >
                        <Icon size={12} />
                        <span>{tab.label}</span>
                        <span className="coord-mono" style={{ fontSize: 10.5, opacity: 0.75 }}>
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
              </div>

              <div className="nt-modal-search">
                <Search size={14} className="nt-modal-search-icon" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="搜索历史文件名或来源任务..."
                  aria-label="搜索历史文件"
                />
                {search && (
                  <button
                    type="button"
                    className="nt-modal-clear-btn"
                    onClick={() => setSearch('')}
                    aria-label="清除搜索"
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            <div className="um-body">
              {visibleItems.length === 0 ? (
                <div className="nt-modal-empty">当前分类下未找到匹配的历史文件</div>
              ) : activeCat === 'file' ? (
                <div className="um-file-list">
                  {visibleItems.map((item) => {
                    const checked = selectedIds.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`um-file-row ${checked ? 'selected' : ''}`}
                        onClick={() => toggleItem(item.id)}
                      >
                        <span className={`um-check ${checked ? 'checked' : ''}`}>
                          {checked && <Check size={11} />}
                        </span>
                        <span className="um-file-icon">
                          <FileText size={16} />
                        </span>
                        <div className="um-file-info">
                          <div className="um-file-name">{item.name}</div>
                          <div className="um-file-sub">
                            <span>{item.metaLabel}</span>
                            <span>·</span>
                            <span>{item.sizeLabel}</span>
                            <span>·</span>
                            <span>来源：{item.sourceTask}</span>
                          </div>
                        </div>
                        <span className="coord-mono um-file-time">{item.uploadedAt}</span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="nt-lib-video-grid">
                  {visibleItems.map((item) => {
                    const checked = selectedIds.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`nt-lib-video-card ${checked ? 'selected' : ''}`}
                        onClick={() => toggleItem(item.id)}
                      >
                        <div className="nt-lib-video-thumb">
                          <img src={item.previewSrc} alt={item.name} />
                          <span className={`nt-lib-check ${checked ? 'checked' : ''}`}>
                            {checked && <Check size={12} />}
                          </span>
                          <span className="nt-dur-badge coord-mono">{item.metaLabel}</span>
                        </div>
                        <div className="nt-lib-video-body">
                          <div className="nt-lib-video-name" title={item.name}>
                            {item.name}
                          </div>
                          <div className="nt-lib-video-task" title={item.sourceTask}>
                            来源：{item.sourceTask}
                          </div>
                          <div className="nt-lib-video-meta coord-mono">
                            <span>{item.sizeLabel}</span>
                            <span>·</span>
                            <span>{item.uploadedAt}</span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <footer className="um-foot">
              <div className="nt-modal-selection-hint">
                已选择 <strong className="coord-mono">{selectedIds.length}</strong> 项历史文件
                {multiple && allowedCategories.length > 1 ? '（支持跨分类多选）' : ''}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setStep('choose')}
                >
                  上一步
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={handleConfirmHistory}
                  disabled={selectedIds.length === 0}
                >
                  确认添加{selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
                </button>
              </div>
            </footer>
          </>
        )}
      </div>
    </div>
  );
};
