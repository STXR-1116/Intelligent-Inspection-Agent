import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Upload,
  CheckCircle2,
  ArrowRight,
  RotateCcw,
  X,
  Film,
  FileJson,
  ChevronDown,
  ChevronUp,
  Trash2,
} from 'lucide-react';
import type {
  GroundTruthSegment,
  MediaAssetItem,
  NewTaskDraftPayload,
  TaskItem,
} from '../types';
import {
  UnifiedUploadModal,
  type UnifiedHistoryItem,
  type UploadFileCategory,
} from './UnifiedUploadModal';

interface NewTaskEmptyStateProps {
  builtInCategories: string[];
  existingTasks: TaskItem[];
  onCreateTask: (payload: NewTaskDraftPayload) => void;
  onToast: (title: string, detail: string) => void;
  initialPresetId?: string | null;
}

interface SelectedGroundTruthFile {
  name: string;
  origin: '本地上传' | '历史文件';
  sizeLabel: string;
  format: string;
  segments: GroundTruthSegment[];
  matchedVideoNames?: string[];
  sourceTaskTitle?: string;
}

const KEYWORD_CATEGORY_RULES: Array<{
  category: string;
  keywords: RegExp;
}> = [
  { category: '仓库装卸区安全', keywords: /装卸|月台|安全帽|禁入|黄线|仓库/i },
  { category: '人车防碰撞预警', keywords: /叉车|人车|碰撞|通道|行人距离/i },
  { category: '消防与通道合规', keywords: /消防|通道|占道|堆物|逃生门|禁停/i },
  { category: '明火与烟雾监测', keywords: /明火|烟雾|起火|火情|抽烟/i },
  { category: '产线劳保规范穿戴', keywords: /反光衣|护目镜|手套|工服|产线|劳保/i },
  { category: '周界越界入侵', keywords: /围墙|翻越|周界|闯入园区|夜间入侵/i },
];

function autoSelectBusinessCategory(
  sourceText: string,
  builtInCategories: string[]
): string {
  const hit = KEYWORD_CATEGORY_RULES.find(
    (r) => builtInCategories.includes(r.category) && r.keywords.test(sourceText)
  );
  if (hit) return hit.category;
  if (/冷链|冷库|保温门|温控/i.test(sourceText)) return '冷链门禁与温控合规';
  return '其他';
}

function formatSec(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${Math.max(1, bytes)} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const FALLBACK_POSTERS = [
  '/frames/alert-intrusion-1.jpg',
  '/frames/alert-forklift-2.jpg',
  '/frames/photo-f9436500-960.webp',
  '/frames/warehouse-base.jpg',
];

function parseGroundTruthContent(text: string, fileName: string): GroundTruthSegment[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  if (/\.json$/i.test(fileName) || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      const rawList: Array<Record<string, unknown>> = [];

      if (Array.isArray(parsed)) {
        rawList.push(...parsed);
      } else if (parsed && typeof parsed === 'object') {
        if (Array.isArray(parsed.videos)) {
          parsed.videos.forEach((v: Record<string, unknown>) => {
            if (Array.isArray(v.groundTruths))
              rawList.push(...(v.groundTruths as Array<Record<string, unknown>>));
            if (Array.isArray(v.segments))
              rawList.push(...(v.segments as Array<Record<string, unknown>>));
          });
        }
        if (Array.isArray(parsed.groundTruths)) rawList.push(...parsed.groundTruths);
        if (Array.isArray(parsed.segments)) rawList.push(...parsed.segments);
        if (Array.isArray(parsed.annotations)) rawList.push(...parsed.annotations);
      }

      if (rawList.length > 0) {
        return rawList.slice(0, 24).map((item, idx) => ({
          id: String(item.id ?? `gt-imp-${Date.now()}-${idx}`),
          startSec: Number(item.startSec ?? item.start ?? idx * 12 + 5),
          endSec: Number(item.endSec ?? item.end ?? idx * 12 + 16),
          label: String(item.label ?? item.name ?? `真值事件 #${idx + 1}`),
          polarity: item.polarity === 'negative' ? 'negative' : 'positive',
          note: String(item.note ?? item.description ?? '由真值文件解析'),
        }));
      }
    } catch {
      // Fall through to synthesized summary
    }
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const count = Math.max(1, Math.min(4, lines.length > 1 ? lines.length - 1 : 2));
  return Array.from({ length: count }).map((_, idx) => ({
    id: `gt-local-${Date.now()}-${idx}`,
    startSec: idx * 18 + 6,
    endSec: idx * 18 + 16,
    label: idx === count - 1 && count > 1 ? '合规作业对照段' : `目标违规真值片段 #${idx + 1}`,
    polarity: idx === count - 1 && count > 1 ? 'negative' : 'positive',
    note: `解析自 ${fileName}`,
  }));
}

type UploadTarget = 'req' | 'video' | 'gt' | null;

export const NewTaskEmptyState: React.FC<NewTaskEmptyStateProps> = ({
  builtInCategories,
  existingTasks,
  onCreateTask,
  onToast,
  initialPresetId,
}) => {
  // 01. Task Name
  const [taskName, setTaskName] = useState('');

  // 02. Requirement Description (Text + Optional Uploaded File)
  const [requirementText, setRequirementText] = useState('');
  const [reqFile, setReqFile] = useState<{
    name: string;
    sizeLabel: string;
    extractedPreview?: string;
  } | null>(null);
  const [showFilePreview, setShowFilePreview] = useState(false);

  // 03. Test Media (Videos + Optional Ground Truth — both powered by UnifiedUploadModal)
  const [mediaAssets, setMediaAssets] = useState<MediaAssetItem[]>([]);
  const [isDragOverVideo, setIsDragOverVideo] = useState(false);
  const [selectedGt, setSelectedGt] = useState<SelectedGroundTruthFile | null>(null);
  const [showGtDetails, setShowGtDetails] = useState(false);

  // Single Unified Upload Modal Target
  const [uploadTarget, setUploadTarget] = useState<UploadTarget>(null);
  const [activeAnchor, setActiveAnchor] = useState<string>('sec-1');

  useEffect(() => {
    if (!initialPresetId) return;
    setActiveAnchor('sec-1');
  }, [initialPresetId]);

  // Extra history items derived from existing tasks
  const extraHistoryItems = useMemo<UnifiedHistoryItem[]>(() => {
    const extras: UnifiedHistoryItem[] = [];
    existingTasks.forEach((t) => {
      if (t.sampleVideoName) {
        extras.push({
          id: `task-vid-${t.id}`,
          name: t.sampleVideoName,
          category: 'video',
          previewSrc: t.frames[0]?.src ?? '/frames/warehouse-base.jpg',
          sizeLabel: '23.4 MB',
          metaLabel: `${formatSec(t.sampleDurationSec || 80)} · 1080p`,
          durationSec: t.sampleDurationSec || 80,
          uploadedAt: t.updatedAt,
          sourceTask: t.title,
        });
      }
      if (t.testGroundTruthFileName) {
        const segs =
          t.testMediaAssets?.flatMap((a) => a.segments) ?? t.testRun?.groundTruths ?? [];
        extras.push({
          id: `task-gt-${t.id}`,
          name: t.testGroundTruthFileName,
          category: 'file',
          sizeLabel: '3.6 KB',
          metaLabel: 'JSON 真值文件',
          uploadedAt: t.updatedAt,
          sourceTask: t.title,
          matchedVideoNames: [t.sampleVideoName],
          segments: segs,
        });
      }
    });
    return extras;
  }, [existingTasks]);

  const addLocalVideoFiles = (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    if (fileArr.length === 0) return;

    const existingNames = new Set(mediaAssets.map((a) => a.name));
    const added: MediaAssetItem[] = [];

    fileArr.forEach((file, idx) => {
      if (existingNames.has(file.name)) return;
      existingNames.add(file.name);
      const posterIdx = (mediaAssets.length + idx) % FALLBACK_POSTERS.length;
      added.push({
        id: `local-v-${Date.now()}-${idx}`,
        name: file.name,
        sourceType: 'local',
        url: URL.createObjectURL(file),
        previewPoster: FALLBACK_POSTERS[posterIdx],
        durationSec: 65 + ((mediaAssets.length + idx) % 4) * 15,
        sizeLabel: formatFileSize(file.size),
        segments: [],
        originLabel: '本地上传',
      });
    });

    if (added.length > 0) {
      setMediaAssets((prev) => [...prev, ...added]);
      onToast(
        `已添加 ${added.length} 段测试视频`,
        added.length === 1 ? added[0].name : `${added[0].name} 等 ${added.length} 个文件`
      );
    } else {
      onToast('视频已在列表中', '所选视频已添加到当前任务');
    }
  };

  const handleVideoDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOverVideo(false);
    if (e.dataTransfer.files?.length) {
      addLocalVideoFiles(e.dataTransfer.files);
    }
  };

  const handleLocalReqFile = async (files: FileList) => {
    const file = files[0];
    if (!file) return;
    let preview = '';
    if (/\.(txt|md|json|yaml|yml|csv)$/i.test(file.name)) {
      try {
        preview = (await file.text()).trim().slice(0, 1500);
      } catch {
        preview = '';
      }
    }
    setReqFile({
      name: file.name,
      sizeLabel: formatFileSize(file.size),
      extractedPreview:
        preview || `文档《${file.name}》已挂载，提交任务后将由 Agent 自动读取全文并拆解规则要点。`,
    });
    if (!taskName.trim()) {
      setTaskName(file.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleLocalGtFiles = async (files: FileList) => {
    const file = files[0];
    if (!file) return;
    let text = '';
    try {
      text = await file.text();
    } catch {
      text = '';
    }
    const segments = parseGroundTruthContent(text, file.name);
    const ext = file.name.split('.').pop()?.toUpperCase() || 'JSON';
    setSelectedGt({
      name: file.name,
      origin: '本地上传',
      sizeLabel: formatFileSize(file.size),
      format: ext,
      segments,
    });
    setShowGtDetails(false);
    onToast('已上传真值文件', `${file.name}（解析 ${segments.length} 条真值区间）`);
  };

  const handleSelectHistoryForTarget = (items: UnifiedHistoryItem[]) => {
    if (items.length === 0) return;

    if (uploadTarget === 'req') {
      const first = items[0];
      setReqFile({
        name: first.name,
        sizeLabel: first.sizeLabel,
        extractedPreview:
          first.extractedPreview ||
          `已复用历史文件《${first.name}》，提交任务后将由 Agent 自动读取解析。`,
      });
      if (!taskName.trim()) {
        setTaskName(first.name.replace(/\.[^.]+$/, ''));
      }
      onToast('已关联历史需求文件', first.name);
      return;
    }

    if (uploadTarget === 'video') {
      const existingNames = new Set(mediaAssets.map((a) => a.name));
      const added: MediaAssetItem[] = items
        .filter((item) => !existingNames.has(item.name))
        .map((item) => ({
          id: `hist-v-${item.id}-${Date.now()}`,
          name: item.name,
          sourceType: 'local',
          previewPoster: item.previewSrc ?? '/frames/warehouse-base.jpg',
          durationSec: item.durationSec ?? 80,
          sizeLabel: item.sizeLabel,
          segments: [],
          originLabel: '平台视频库',
        }));
      if (added.length > 0) {
        setMediaAssets((prev) => [...prev, ...added]);
        onToast(`已添加 ${added.length} 段历史视频`, added.map((a) => a.name).join('、'));
      }
      return;
    }

    if (uploadTarget === 'gt') {
      const picked = items[0];
      const ext = picked.name.split('.').pop()?.toUpperCase() || 'JSON';
      const fallbackSegs: GroundTruthSegment[] = picked.segments?.length
        ? picked.segments
        : [
            {
              id: `gt-hist-${Date.now()}`,
              startSec: 8,
              endSec: 19,
              label: '目标违规真值片段',
              polarity: 'positive',
              note: `复用自历史文件 ${picked.name}`,
            },
          ];
      setSelectedGt({
        name: picked.name,
        origin: '历史文件',
        sizeLabel: picked.sizeLabel,
        format: ext,
        segments: fallbackSegs,
        matchedVideoNames: picked.matchedVideoNames,
        sourceTaskTitle: picked.sourceTask,
      });
      setShowGtDetails(false);
      onToast('已选择历史真值文件', `${picked.name}（共 ${fallbackSegs.length} 条真值区间）`);
    }
  };

  const hasAnyFormContent = Boolean(
    taskName.trim() || requirementText.trim() || reqFile || mediaAssets.length > 0 || selectedGt
  );

  const handleReset = () => {
    setTaskName('');
    setRequirementText('');
    setReqFile(null);
    setShowFilePreview(false);
    setMediaAssets([]);
    setSelectedGt(null);
    setShowGtDetails(false);
    setActiveAnchor('sec-1');
    onToast('已重置表单', '任务名称、需求描述与测试素材均已清空');
  };

  const sec1Done = taskName.trim().length > 0;
  const sec2Done = requirementText.trim().length > 0 || reqFile !== null;
  const sec3Done = mediaAssets.length > 0;
  const canSubmit = sec1Done && sec2Done && sec3Done;

  const totalDurationSec = mediaAssets.reduce((sum, a) => sum + a.durationSec, 0);
  const gtPosCount = selectedGt?.segments.filter((s) => s.polarity === 'positive').length ?? 0;
  const gtNegCount = selectedGt?.segments.filter((s) => s.polarity === 'negative').length ?? 0;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) {
      onToast('请先补全必填项', '需填写任务名称、需求描述并至少上传 1 段测试视频');
      return;
    }

    const combinedText = `${taskName} ${requirementText} ${reqFile?.extractedPreview ?? ''} ${reqFile?.name ?? ''}`;
    const autoCategory = autoSelectBusinessCategory(combinedText, builtInCategories);

    const enrichedAssets: MediaAssetItem[] = mediaAssets.map((asset, idx) => {
      if (!selectedGt || selectedGt.segments.length === 0) {
        return { ...asset, segments: [] };
      }
      const isDirectMatch = selectedGt.matchedVideoNames?.includes(asset.name);
      const hasAnyDirectMatch = mediaAssets.some((a) =>
        selectedGt.matchedVideoNames?.includes(a.name)
      );
      const shouldAttach = isDirectMatch || (!hasAnyDirectMatch && idx === 0);
      return {
        ...asset,
        segments: shouldAttach ? selectedGt.segments.map((s) => ({ ...s })) : [],
      };
    });

    onCreateTask({
      title: taskName.trim(),
      requirementText: requirementText.trim(),
      requirementFile: reqFile ?? undefined,
      categoryMode: 'agent_auto',
      sceneTag: autoCategory,
      isCustomCategory: false,
      mediaSourceMode: 'local',
      mediaAssets: enrichedAssets,
      groundTruthFileName: selectedGt?.name,
      supplementNotes: '',
    });
  };

  const scrollToSection = (id: string) => {
    setActiveAnchor(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Modal configuration based on active upload target
  const modalConfig: {
    title: string;
    subtitle: string;
    accept: string;
    multiple: boolean;
    defaultCategory: UploadFileCategory;
    allowedCategories: UploadFileCategory[];
  } =
    uploadTarget === 'video'
      ? {
          title: '上传测试视频',
          subtitle: '支持从本地设备多选上传视频，或从平台历史文件库中复用',
          accept: 'video/*',
          multiple: true,
          defaultCategory: 'video',
          allowedCategories: ['image', 'video', 'file'],
        }
      : uploadTarget === 'gt'
        ? {
            title: '上传真值文件',
            subtitle: '支持本地导入标准真值文件（JSON / CSV / XML），或复用平台历史真值',
            accept: '.json,.csv,.xml',
            multiple: false,
            defaultCategory: 'file',
            allowedCategories: ['image', 'video', 'file'],
          }
        : {
            title: '上传需求描述文件',
            subtitle: '支持本地上传规范文档（MD / TXT / PDF / Word），或复用平台历史文件',
            accept: '.md,.txt,.pdf,.doc,.docx,.json,.yaml,.yml',
            multiple: false,
            defaultCategory: 'file',
            allowedCategories: ['image', 'video', 'file'],
          };

  return (
    <main className="new-task-page">
      <header className="nt-topbar">
        <div>
          <h1 className="nt-heading">新建智能巡检任务</h1>
          <p className="nt-subheading">
            填写巡检目标与规则描述，统一上传测试视频与可选真值文件，快速启动 Agent 编排
          </p>
        </div>
      </header>

      <div className="nt-body-scroll">
        <div className="nt-layout">
          <aside className="nt-outline-rail" aria-label="表单步骤导航">
            <div className="nt-outline-title">任务配置清单</div>
            <nav className="nt-outline-list">
              {[
                { id: 'sec-1', num: '01', label: '任务名称', done: sec1Done, req: true },
                { id: 'sec-2', num: '02', label: '需求描述', done: sec2Done, req: true },
                {
                  id: 'sec-3',
                  num: '03',
                  label: '测试素材',
                  done: sec3Done,
                  req: true,
                  meta:
                    mediaAssets.length > 0
                      ? selectedGt
                        ? `${mediaAssets.length} 段视频 · 已附真值`
                        : `${mediaAssets.length} 段视频`
                      : selectedGt
                        ? '已选真值，待传视频'
                        : undefined,
                },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nt-outline-item ${activeAnchor === item.id ? 'active' : ''}`}
                  onClick={() => scrollToSection(item.id)}
                >
                  <span className={`nt-step-dot ${item.done ? 'done' : ''}`}>
                    {item.done ? <CheckCircle2 size={13} /> : item.num}
                  </span>
                  <span className="nt-outline-text">
                    <span className="nt-outline-label">
                      {item.label}
                      {item.req && <span className="req-star">*</span>}
                    </span>
                    {item.meta && <span className="nt-outline-meta">{item.meta}</span>}
                  </span>
                </button>
              ))}
            </nav>
          </aside>

          <form id="new-task-form" className="nt-form-column" onSubmit={handleSubmit}>
            {/* 01. 任务名称 */}
            <section id="sec-1" className="nt-section-card" onFocus={() => setActiveAnchor('sec-1')}>
              <div className="nt-sec-head">
                <div className="nt-sec-title-row">
                  <span className="nt-sec-num">01</span>
                  <h2 className="nt-sec-title">
                    任务名称 <span className="req-star">*</span>
                  </h2>
                </div>
                <span className="coord-mono">{taskName.length} / 60</span>
              </div>

              <input
                type="text"
                maxLength={60}
                className="form-input form-input-lg"
                value={taskName}
                onChange={(e) => setTaskName(e.target.value)}
                placeholder="例如：B3 装卸月台未戴安全帽与禁区闯入报警"
                aria-label="任务名称"
              />
            </section>

            {/* 02. 需求描述 */}
            <section id="sec-2" className="nt-section-card" onFocus={() => setActiveAnchor('sec-2')}>
              <div className="nt-sec-head">
                <div>
                  <div className="nt-sec-title-row">
                    <span className="nt-sec-num">02</span>
                    <h2 className="nt-sec-title">
                      需求描述 <span className="req-star">*</span>
                    </h2>
                  </div>
                  <p className="nt-sec-desc">
                    输入报警触发条件、目标属性与排除场景，或上传规范文档由 Agent 自动读取解析
                  </p>
                </div>
              </div>

              <textarea
                className="form-textarea"
                rows={4}
                value={requirementText}
                onChange={(e) => setRequirementText(e.target.value)}
                placeholder="描述触发告警的具体条件、监控目标、排除场景与时序要求（如停留时长、冷却时间）..."
                aria-label="需求描述"
              />

              {reqFile ? (
                <div className="spec-file-card">
                  <div className="spec-file-main">
                    <div
                      className="drop-card-icon"
                      style={{ color: 'var(--success)', borderColor: 'var(--success-border)' }}
                    >
                      <FileText size={16} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong style={{ fontSize: 13 }}>{reqFile.name}</strong>
                        <span className="coord-mono">{reqFile.sizeLabel}</span>
                        <span className="stage-pill verified">
                          <span className="stage-dot" />
                          Agent 自动解析
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                        提交任务后将自动读取文档全文并与测试视频对齐判定口径
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      {reqFile.extractedPreview && (
                        <button
                          type="button"
                          className="secondary-btn"
                          style={{ height: 30, fontSize: 12 }}
                          onClick={() => setShowFilePreview((v) => !v)}
                        >
                          {showFilePreview ? '收起内容' : '预览片段'}
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => {
                          setReqFile(null);
                          setShowFilePreview(false);
                        }}
                        aria-label="移除需求文档"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                  {showFilePreview && reqFile.extractedPreview && (
                    <div className="spec-file-preview">{reqFile.extractedPreview}</div>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  className="inline-upload-strip"
                  onClick={() => setUploadTarget('req')}
                >
                  <Upload size={15} style={{ color: 'var(--accent)' }} />
                  <span style={{ fontWeight: 500, color: 'var(--ink-primary)' }}>
                    上传需求描述文件（由 Agent 自行读取）
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    支持本地或历史文件 · MD / TXT / PDF / Word
                  </span>
                </button>
              )}
            </section>

            {/* 03. 测试素材（统一上传弹窗：不再区分本地/历史按钮） */}
            <section id="sec-3" className="nt-section-card" onFocus={() => setActiveAnchor('sec-3')}>
              <div className="nt-sec-head">
                <div>
                  <div className="nt-sec-title-row">
                    <span className="nt-sec-num">03</span>
                    <h2 className="nt-sec-title">
                      测试素材 <span className="req-star">*</span>
                    </h2>
                  </div>
                  <p className="nt-sec-desc">
                    上传测试视频与可选真值文件，弹窗内统一支持本地上传与平台历史文件复用
                  </p>
                </div>
              </div>

              {/* 03-A: 测试视频（单一「上传视频」按钮） */}
              <div className="nt-asset-block">
                <div className="nt-asset-subhead">
                  <div className="nt-asset-subtitle">
                    <Film size={14} style={{ color: 'var(--accent)' }} />
                    <span>测试视频</span>
                    <span className="req-star">*</span>
                    {mediaAssets.length > 0 && (
                      <span className="nt-asset-count coord-mono">
                        已选 {mediaAssets.length} 段 · 共 {formatSec(totalDurationSec)}
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    className="neutral-cta-btn nt-action-btn"
                    onClick={() => setUploadTarget('video')}
                  >
                    <Upload size={13} />
                    <span>上传视频</span>
                  </button>
                </div>

                {mediaAssets.length === 0 ? (
                  <div
                    className={`nt-video-dropzone ${isDragOverVideo ? 'drag-over' : ''}`}
                    style={{ cursor: 'pointer' }}
                    onClick={() => setUploadTarget('video')}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOverVideo(true);
                    }}
                    onDragLeave={() => setIsDragOverVideo(false)}
                    onDrop={handleVideoDrop}
                  >
                    <div className="nt-dropzone-icon">
                      <Film size={18} />
                    </div>
                    <div className="nt-dropzone-copy">
                      <strong>点击上传测试视频，或直接拖拽本地视频到此处</strong>
                      <span>支持本地文件与平台历史视频多选（MP4 / MOV / AVI / MKV），至少 1 段</span>
                    </div>
                  </div>
                ) : (
                  <div className="nt-video-grid">
                    {mediaAssets.map((asset) => (
                      <div key={asset.id} className="nt-video-card">
                        <div className="nt-video-thumb">
                          <img src={asset.previewPoster} alt={asset.name} />
                          <span
                            className={`nt-origin-badge ${
                              asset.originLabel === '平台视频库' ? 'library' : 'local'
                            }`}
                          >
                            {asset.originLabel === '平台视频库' ? '历史文件' : '本地上传'}
                          </span>
                          <span className="nt-dur-badge coord-mono">
                            {formatSec(asset.durationSec)}
                          </span>
                        </div>
                        <div className="nt-video-meta">
                          <div className="nt-video-name" title={asset.name}>
                            {asset.name}
                          </div>
                          <div className="nt-video-sub coord-mono">{asset.sizeLabel}</div>
                        </div>
                        <button
                          type="button"
                          className="nt-video-remove"
                          onClick={() =>
                            setMediaAssets((prev) => prev.filter((a) => a.id !== asset.id))
                          }
                          aria-label={`移除视频 ${asset.name}`}
                          title="从本次任务移除"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="nt-asset-divider" />

              {/* 03-B: 真值文件（单一「上传真值文件」按钮） */}
              <div className="nt-asset-block">
                <div className="nt-asset-subhead">
                  <div className="nt-asset-subtitle">
                    <FileJson size={14} style={{ color: 'var(--success)' }} />
                    <span>真值文件</span>
                    <span className="optional-pill">选填</span>
                  </div>

                  <button
                    type="button"
                    className="secondary-btn nt-action-btn"
                    onClick={() => setUploadTarget('gt')}
                  >
                    <Upload size={13} />
                    <span>{selectedGt ? '更换真值文件' : '上传真值文件'}</span>
                  </button>
                </div>

                {!selectedGt ? (
                  <div className="nt-gt-empty-strip">
                    <FileJson size={15} style={{ color: 'var(--ink-muted)', flexShrink: 0 }} />
                    <span>
                      未挂载真值文件。点击「上传真值文件」可从本地导入（JSON / CSV / XML）或复用平台历史真值文件。
                    </span>
                  </div>
                ) : (
                  <div className="nt-gt-selected-card">
                    <div className="nt-gt-selected-top">
                      <div className="nt-gt-icon">
                        <FileJson size={16} />
                      </div>
                      <div className="nt-gt-info">
                        <div className="nt-gt-name-row">
                          <strong>{selectedGt.name}</strong>
                          <span className="nt-gt-origin-pill">{selectedGt.origin}</span>
                          <span className="coord-mono nt-gt-size">
                            {selectedGt.format} · {selectedGt.sizeLabel}
                          </span>
                        </div>
                        <div className="nt-gt-stats">
                          <span>共 {selectedGt.segments.length} 条真值区间</span>
                          {gtPosCount > 0 && (
                            <span className="nt-gt-stat-chip pos">正样本 {gtPosCount}</span>
                          )}
                          {gtNegCount > 0 && (
                            <span className="nt-gt-stat-chip neg">负样本 {gtNegCount}</span>
                          )}
                          {selectedGt.sourceTaskTitle && (
                            <span className="nt-gt-source">来源：{selectedGt.sourceTaskTitle}</span>
                          )}
                        </div>
                      </div>

                      <div className="nt-gt-card-actions">
                        {selectedGt.segments.length > 0 && (
                          <button
                            type="button"
                            className="ghost-link-btn"
                            onClick={() => setShowGtDetails((v) => !v)}
                          >
                            <span>{showGtDetails ? '收起明细' : '查看条目'}</span>
                            {showGtDetails ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => {
                            setSelectedGt(null);
                            setShowGtDetails(false);
                          }}
                          aria-label="移除真值文件"
                          title="移除真值文件"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    </div>

                    {showGtDetails && selectedGt.segments.length > 0 && (
                      <div className="nt-gt-preview-list">
                        {selectedGt.segments.map((seg) => (
                          <div key={seg.id} className="nt-gt-preview-row">
                            <span className="coord-mono nt-gt-time">
                              {formatSec(seg.startSec)}–{formatSec(seg.endSec)}
                            </span>
                            <span className={`gt-polarity-badge ${seg.polarity}`}>
                              {seg.polarity === 'positive' ? '正样本' : '负样本'}
                            </span>
                            <span className="nt-gt-seg-label">{seg.label}</span>
                            <span className="nt-gt-seg-note">{seg.note}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </section>
          </form>
        </div>
      </div>

      {/* Sticky Bottom Submission Bar */}
      <footer className="nt-submit-bar">
        <div className="nt-submit-summary">
          <span className={`nt-check-chip ${sec1Done ? 'ok' : ''}`}>
            {sec1Done ? '✓' : '○'} 任务名称
          </span>
          <span className={`nt-check-chip ${sec2Done ? 'ok' : ''}`}>
            {sec2Done ? '✓' : '○'} 需求描述
          </span>
          <span className={`nt-check-chip ${sec3Done ? 'ok' : ''}`}>
            {sec3Done
              ? selectedGt
                ? `✓ ${mediaAssets.length} 段视频 · 已附真值`
                : `✓ ${mediaAssets.length} 段视频（真值可选）`
              : '○ 待添加测试视频'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="secondary-btn"
            onClick={handleReset}
            disabled={!hasAnyFormContent}
          >
            <RotateCcw size={14} />
            <span>重置表单</span>
          </button>
          <button
            type="submit"
            form="new-task-form"
            className="primary-btn"
            disabled={!canSubmit}
          >
            <span>提交任务</span>
            <ArrowRight size={15} />
          </button>
        </div>
      </footer>

      {/* Unified Platform Two-Layer Upload Modal */}
      <UnifiedUploadModal
        open={uploadTarget !== null}
        title={modalConfig.title}
        subtitle={modalConfig.subtitle}
        accept={modalConfig.accept}
        multiple={modalConfig.multiple}
        defaultCategory={modalConfig.defaultCategory}
        allowedCategories={modalConfig.allowedCategories}
        extraHistoryItems={extraHistoryItems}
        onSelectLocalFiles={(files) => {
          if (uploadTarget === 'req') handleLocalReqFile(files);
          else if (uploadTarget === 'video') addLocalVideoFiles(files);
          else if (uploadTarget === 'gt') handleLocalGtFiles(files);
        }}
        onSelectHistoryItems={handleSelectHistoryForTarget}
        onClose={() => setUploadTarget(null)}
      />
    </main>
  );
};
