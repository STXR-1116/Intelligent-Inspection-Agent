import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  FileText,
  Upload,
  CheckCircle2,
  ArrowRight,
  Wand2,
  ShieldCheck,
  User,
  FolderPlus,
  RotateCcw,
  ChevronDown,
  AlertCircle,
  X,
  Compass,
} from 'lucide-react';
import type {
  CategoryMode,
  MediaAssetItem,
  MediaSourceMode,
  NewTaskDraftPayload,
  UserRole,
} from '../types';
import { MediaGroundTruthStudio } from './MediaGroundTruthStudio';

interface NewTaskEmptyStateProps {
  userRole: UserRole;
  onChangeUserRole: (role: UserRole) => void;
  builtInCategories: string[];
  onAddBuiltInCategory: (name: string) => void;
  onCreateTask: (payload: NewTaskDraftPayload) => void;
  onToast: (title: string, detail: string) => void;
  initialPresetId?: string | null;
}

interface AgentClassifyResult {
  matched: boolean;
  category: string;
  suggestedNewName?: string;
  reason: string;
  confidence: number;
  adminConfirmedNew?: boolean;
  adminRejectedNew?: boolean;
}

const KEYWORD_CATEGORY_RULES: Array<{
  category: string;
  keywords: RegExp;
  reason: string;
}> = [
  {
    category: '仓库装卸区安全',
    keywords: /装卸|月台|安全帽|禁入|黄线|仓库/i,
    reason: '检测到关键词：装卸月台、安全帽、警戒区',
  },
  {
    category: '人车防碰撞预警',
    keywords: /叉车|人车|碰撞|通道|行人距离/i,
    reason: '检测到关键词：叉车行驶、人车混行、防碰撞预警',
  },
  {
    category: '消防与通道合规',
    keywords: /消防|通道|占道|堆物|逃生门|禁停/i,
    reason: '检测到关键词：消防门、通道堆物、占道滞留',
  },
  {
    category: '明火与烟雾监测',
    keywords: /明火|烟雾|起火|火情|抽烟/i,
    reason: '检测到关键词：明火、烟雾异常监测',
  },
  {
    category: '产线劳保规范穿戴',
    keywords: /反光衣|护目镜|手套|工服|产线|劳保/i,
    reason: '检测到关键词：产线作业与劳保穿戴合规',
  },
  {
    category: '周界越界入侵',
    keywords: /围墙|翻越|周界|闯入园区|夜间入侵/i,
    reason: '检测到关键词：园区周界、翻越与入侵监测',
  },
];

interface QuickPreset {
  id: string;
  badge: string;
  title: string;
  requirement: string;
  assets: MediaAssetItem[];
  supplement: string;
}

const QUICK_PRESETS: QuickPreset[] = [
  {
    id: 'preset-dock',
    badge: '命中内置类别',
    title: 'B3 装卸月台未戴安全帽与禁区闯入',
    requirement:
      '当作业人员进入 B3 装卸月台黄黑警戒区，且未佩戴安全帽持续超过 5 秒时触发高危告警；忽略左侧正常拣货通道人员，同一目标 60 秒内不重复推送。',
    assets: [
      {
        id: 'pre-v1',
        name: 'B3_loading_dock_sample_01.mp4',
        sourceType: 'local',
        previewPoster: '/frames/alert-intrusion-1.jpg',
        durationSec: 80,
        sizeLabel: '24.6 MB',
        segments: [
          {
            id: 'pre-gt-1',
            startSec: 8,
            endSec: 19,
            label: '未戴安全帽闯入警戒区',
            polarity: 'positive',
            note: '典型正样本：无帽人员进入黄线区停留 11 秒',
            bbox: { x: 56.5, y: 33.5, w: 9.5, h: 24.5 },
          },
        ],
      },
      {
        id: 'pre-v2',
        name: 'A2_forklift_aisle_sample_02.mp4',
        sourceType: 'local',
        previewPoster: '/frames/alert-forklift-2.jpg',
        durationSec: 65,
        sizeLabel: '19.2 MB',
        segments: [
          {
            id: 'pre-gt-2',
            startSec: 22,
            endSec: 34,
            label: '叉车旁行人未戴帽',
            polarity: 'positive',
            note: '通道内人车交汇且行人未戴安全帽',
            bbox: { x: 58.5, y: 49.5, w: 8.5, h: 28 },
          },
        ],
      },
    ],
    supplement: '相机安装高度 4.2m 广角俯拍，早高峰 08:30–10:00 阳光斜射反光较强，需注意降误报。',
  },
  {
    id: 'preset-forklift',
    badge: '命中内置类别',
    title: 'A2 主通道叉车行人近距交汇预警',
    requirement:
      '监控 A2 货架主通道，当行驶中的叉车与步行人员横向间距小于 2.0 米且持续超过 3 秒，或行人未佩戴安全帽跨入黄线警戒区时立即触发高危预警；过滤静止停靠车辆。',
    assets: [
      {
        id: 'pre-fk-1',
        name: 'A2_forklift_aisle_sample_02.mp4',
        sourceType: 'local',
        previewPoster: '/frames/alert-forklift-2.jpg',
        durationSec: 72,
        sizeLabel: '21.8 MB',
        segments: [
          {
            id: 'pre-gt-fk',
            startSec: 29,
            endSec: 43,
            label: '叉车近距交汇且行人未戴帽',
            polarity: 'positive',
            note: '通道人车横向间距约 1.6m，高危碰撞风险',
            bbox: { x: 58.5, y: 49.5, w: 8.5, h: 28 },
          },
        ],
      },
    ],
    supplement: '主通道纵深较长，需区分静止装货叉车与行驶中叉车。',
  },
  {
    id: 'preset-coldchain',
    badge: '触发模式三 · 建议新建类别',
    title: '冷链冷库保温门未关闭异常监测',
    requirement:
      '监控冷链生鲜冷库 2 号保温滑升门：当门体开启超过 90 秒且门口无冷链推车进出、同时门帘缝隙出现明显冷雾外溢时，触发冷量流失异常告警并通知冷库值守员。',
    assets: [
      {
        id: 'pre-cold-1',
        name: 'ColdChain_door02_sample.mp4',
        sourceType: 'local',
        previewPoster: '/frames/warehouse-base.jpg',
        durationSec: 120,
        sizeLabel: '31.4 MB',
        segments: [
          {
            id: 'pre-gt-cold',
            startSec: 15,
            endSec: 108,
            label: '保温门超时未关且无人作业',
            polarity: 'positive',
            note: '滑升门持续敞开超 90 秒，无叉车或推车通过',
            bbox: { x: 74, y: 20, w: 22, h: 60 },
          },
        ],
      },
    ],
    supplement: '夜间冷库门口照明偏暗，需结合红外补光画面验证门体开合状态。',
  },
];

function inferNewCategoryName(text: string): string {
  if (/冷链|冷库|保温门|温控/i.test(text)) return '冷链门禁与温控合规';
  if (/光伏|热斑|电站/i.test(text)) return '光伏巡检与设备异常';
  if (/餐饮|后厨|鼠患|口罩/i.test(text)) return '明厨亮灶卫生合规';
  if (/医疗|手术|病房/i.test(text)) return '医疗场所安全监管';
  return '自定义垂直场景监测';
}

export const NewTaskEmptyState: React.FC<NewTaskEmptyStateProps> = ({
  userRole,
  onChangeUserRole,
  builtInCategories,
  onAddBuiltInCategory,
  onCreateTask,
  onToast,
  initialPresetId,
}) => {
  // Section 1: Task Name
  const [taskName, setTaskName] = useState('');

  // Section 2: Requirement Description (Text + Optional Uploaded File)
  const [requirementText, setRequirementText] = useState('');
  const [reqFile, setReqFile] = useState<{
    name: string;
    sizeLabel: string;
    extractedPreview?: string;
  } | null>(null);
  const [showFilePreview, setShowFilePreview] = useState(false);
  const reqFileInputRef = useRef<HTMLInputElement>(null);

  // Section 3: Business Category (3 modes)
  const [categoryMode, setCategoryMode] = useState<CategoryMode>('agent_auto');
  const [manualCategory, setManualCategory] = useState<string>(builtInCategories[0] ?? '仓库装卸区安全');
  const [isClassifying, setIsClassifying] = useState(false);
  const [agentClassify, setAgentClassify] = useState<AgentClassifyResult | null>(null);
  const [newCategoryDraft, setNewCategoryDraft] = useState('');

  // Section 4: Test Media + Annotation + Ground Truth
  const [mediaSourceMode, setMediaSourceMode] = useState<MediaSourceMode>('local');
  const [mediaAssets, setMediaAssets] = useState<MediaAssetItem[]>([]);
  const [groundTruthFileName, setGroundTruthFileName] = useState<string | undefined>(undefined);

  // Section 5: Supplement Notes (Optional)
  const [supplementNotes, setSupplementNotes] = useState('');

  // Preset tracking & clean reset key for nested media studio
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [formResetKey, setFormResetKey] = useState(0);

  // Active section highlight for sticky outline
  const [activeAnchor, setActiveAnchor] = useState<string>('sec-1');

  const combinedRequirementSource = useMemo(() => {
    return `${taskName} ${requirementText} ${reqFile?.extractedPreview ?? ''} ${reqFile?.name ?? ''}`.trim();
  }, [taskName, requirementText, reqFile]);

  const effectiveCategory = useMemo(() => {
    if (categoryMode === 'manual') return manualCategory;
    if (!agentClassify) return '';
    if (agentClassify.matched) return agentClassify.category;
    if (userRole === 'admin') {
      if (agentClassify.adminConfirmedNew) return agentClassify.category;
      if (agentClassify.adminRejectedNew) return '其他';
      return '';
    }
    return '其他';
  }, [categoryMode, manualCategory, agentClassify, userRole]);

  const runAgentClassification = (overrideSource?: string) => {
    const source = (overrideSource ?? combinedRequirementSource).trim();
    if (!source) {
      onToast('请先填写需求描述或上传需求文件', 'Agent 需要基于需求内容判断匹配的业务类别');
      return;
    }

    setCategoryMode('agent_auto');
    setIsClassifying(true);

    window.setTimeout(() => {
      const hit = KEYWORD_CATEGORY_RULES.find(
        (r) => builtInCategories.includes(r.category) && r.keywords.test(source)
      );

      if (hit) {
        setAgentClassify({
          matched: true,
          category: hit.category,
          reason: hit.reason,
          confidence: 0.94,
        });
      } else {
        const suggested = inferNewCategoryName(source);
        setNewCategoryDraft(suggested);
        setAgentClassify({
          matched: false,
          category: '其他',
          suggestedNewName: suggested,
          reason: '现有内置业务类别均未覆盖该场景的核心监控对象与异常判定口径',
          confidence: 0.42,
        });
      }
      setIsClassifying(false);
    }, 420);
  };

  const handleReqFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const sizeLabel =
      file.size < 1024 * 1024
        ? `${Math.max(1, Math.round(file.size / 1024))} KB`
        : `${(file.size / (1024 * 1024)).toFixed(1)} MB`;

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
      sizeLabel,
      extractedPreview:
        preview || `文档《${file.name}》已挂载，创建任务后将由 Agent 自动读取全文并拆解规则要点。`,
    });

    if (!taskName.trim()) {
      setTaskName(file.name.replace(/\.[^.]+$/, ''));
    }
    e.target.value = '';
  };

  const handleConfirmNewCategory = () => {
    const clean = newCategoryDraft.trim();
    if (!clean) return;
    onAddBuiltInCategory(clean);
    setManualCategory(clean);
    setAgentClassify((prev) =>
      prev
        ? {
            ...prev,
            category: clean,
            adminConfirmedNew: true,
            adminRejectedNew: false,
          }
        : prev
    );
    onToast('已新建内置业务类别', `「${clean}」已加入内置类别列表并自动选中`);
  };

  const handleRejectNewCategory = () => {
    setAgentClassify((prev) =>
      prev
        ? {
            ...prev,
            category: '其他',
            adminConfirmedNew: false,
            adminRejectedNew: true,
          }
        : prev
    );
  };

  const applyPreset = (preset: QuickPreset) => {
    setActivePresetId(preset.id);
    setTaskName(preset.title);
    setRequirementText(preset.requirement);
    setReqFile(null);
    setShowFilePreview(false);
    setMediaSourceMode('local');
    setMediaAssets(preset.assets.map((a) => ({ ...a, segments: a.segments.map((s) => ({ ...s })) })));
    setSupplementNotes(preset.supplement);
    runAgentClassification(`${preset.title} ${preset.requirement}`);
  };

  useEffect(() => {
    if (!initialPresetId) return;
    const hit = QUICK_PRESETS.find((p) => p.id === initialPresetId);
    if (hit) {
      applyPreset(hit);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPresetId]);

  const hasAnyFormContent = Boolean(
    taskName.trim() ||
      requirementText.trim() ||
      reqFile ||
      agentClassify ||
      mediaAssets.length > 0 ||
      groundTruthFileName ||
      supplementNotes.trim() ||
      activePresetId
  );

  const handleReset = () => {
    setActivePresetId(null);
    setTaskName('');
    setRequirementText('');
    setReqFile(null);
    setShowFilePreview(false);
    setCategoryMode('agent_auto');
    setManualCategory(builtInCategories[0] ?? '仓库装卸区安全');
    setIsClassifying(false);
    setAgentClassify(null);
    setNewCategoryDraft('');
    setMediaSourceMode('local');
    setMediaAssets([]);
    setGroundTruthFileName(undefined);
    setSupplementNotes('');
    setActiveAnchor('sec-1');
    setFormResetKey((k) => k + 1);
    onToast('已重置表单', '所有任务字段、需求文件与测试素材均已清空');
  };

  const sec1Done = taskName.trim().length > 0;
  const sec2Done = requirementText.trim().length > 0 || reqFile !== null;
  const sec3Done = Boolean(effectiveCategory);
  const sec4Done = mediaAssets.length > 0;
  const totalGtCount = mediaAssets.reduce((s, a) => s + a.segments.length, 0);

  const canSubmit = sec1Done && sec2Done && sec3Done && sec4Done;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) {
      onToast('请先补全必填项', '需填写任务名、需求描述、确认业务类别并至少上传 1 段测试素材');
      return;
    }
    onCreateTask({
      title: taskName.trim(),
      requirementText: requirementText.trim(),
      requirementFile: reqFile ?? undefined,
      categoryMode,
      sceneTag: effectiveCategory || '其他',
      isCustomCategory: Boolean(agentClassify?.adminConfirmedNew),
      mediaSourceMode,
      mediaAssets,
      groundTruthFileName,
      supplementNotes: supplementNotes.trim(),
    });
  };

  const scrollToSection = (id: string) => {
    setActiveAnchor(id);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main className="new-task-page">
      {/* Top Editorial Header */}
      <header className="nt-topbar">
        <div>
          <h1 className="nt-heading">新建智能巡检任务</h1>
          <p className="nt-subheading">
            填写任务目标与规则文档，由 Agent 辅助识别业务类别，并可上传多段示例视频完成真值标注与导出
          </p>
        </div>

        <div className="nt-topbar-right">
          <div className="role-switcher" title="切换预览管理员与普通用户在「新建类别」场景下的权限差异">
            <span className="role-switcher-label">当前角色</span>
            <div className="segmented-control compact">
              <button
                type="button"
                className={`seg-btn ${userRole === 'admin' ? 'active' : ''}`}
                onClick={() => onChangeUserRole('admin')}
              >
                <ShieldCheck size={12} />
                <span>管理员</span>
              </button>
              <button
                type="button"
                className={`seg-btn ${userRole === 'member' ? 'active' : ''}`}
                onClick={() => onChangeUserRole('member')}
              >
                <User size={12} />
                <span>普通用户</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Scrollable Form Workspace with Left Sticky Step Outline */}
      <div className="nt-body-scroll">
        <div className="nt-layout">
          {/* Left Sticky Outline Rail */}
          <aside className="nt-outline-rail" aria-label="表单步骤导航">
            <div className="nt-outline-title">任务配置清单</div>
            <nav className="nt-outline-list">
              {[
                { id: 'sec-1', num: '01', label: '任务名称', done: sec1Done, req: true },
                { id: 'sec-2', num: '02', label: '需求描述', done: sec2Done, req: true },
                {
                  id: 'sec-3',
                  num: '03',
                  label: '业务类别',
                  done: sec3Done,
                  req: true,
                  meta: effectiveCategory || undefined,
                },
                {
                  id: 'sec-4',
                  num: '04',
                  label: '测试素材与真值',
                  done: sec4Done,
                  req: true,
                  meta:
                    mediaAssets.length > 0
                      ? totalGtCount > 0
                        ? `${mediaAssets.length} 视频 · ${totalGtCount} 真值`
                        : `${mediaAssets.length} 视频（真值可选）`
                      : groundTruthFileName
                        ? '已选真值，待传视频'
                        : undefined,
                },
                {
                  id: 'sec-5',
                  num: '05',
                  label: '补充说明',
                  done: supplementNotes.trim().length > 0,
                  req: false,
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

            {/* Quick Wayfinder Scenarios */}
            <div className="nt-preset-box">
              <div className="nt-preset-head">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Compass size={13} />
                  <span>一键体验场景</span>
                </span>
                <button
                  type="button"
                  className="nt-preset-reset-btn"
                  onClick={handleReset}
                  disabled={!hasAnyFormContent}
                  title="清空当前表单所有内容"
                >
                  <RotateCcw size={11} />
                  <span>重置表单</span>
                </button>
              </div>
              {QUICK_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`nt-preset-btn ${activePresetId === p.id ? 'active' : ''}`}
                  onClick={() => applyPreset(p)}
                >
                  <span className="nt-preset-badge">{p.badge}</span>
                  <span className="nt-preset-name">{p.title}</span>
                </button>
              ))}
            </div>
          </aside>

          {/* Right Form Sections */}
          <form id="new-task-form" className="nt-form-column" onSubmit={handleSubmit}>
            {/* 1. 任务名 */}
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

            {/* 2. 需求描述（输入框 + 上传描述文件由 Agent 自动读取） */}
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
                    可直接输入业务报警口径，或上传需求说明文档交由 Agent 自行读取解析（支持两者同时提供）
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

              <input
                ref={reqFileInputRef}
                type="file"
                accept=".md,.txt,.pdf,.doc,.docx,.json,.yaml,.yml"
                hidden
                onChange={handleReqFileUpload}
              />

              {reqFile ? (
                <div className="spec-file-card">
                  <div className="spec-file-main">
                    <div className="drop-card-icon" style={{ color: 'var(--success)', borderColor: 'var(--success-border)' }}>
                      <FileText size={16} />
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <strong style={{ fontSize: 13 }}>{reqFile.name}</strong>
                        <span className="coord-mono">{reqFile.sizeLabel}</span>
                        <span className="stage-pill verified">
                          <span className="stage-dot" />
                          Agent 将自动读取
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--ink-secondary)', marginTop: 2 }}>
                        创建任务后 Agent 会自动解析文档内容并与示例视频对齐报警细节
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
                  onClick={() => reqFileInputRef.current?.click()}
                >
                  <Upload size={15} style={{ color: 'var(--accent)' }} />
                  <span style={{ fontWeight: 500, color: 'var(--ink-primary)' }}>
                    上传需求描述文件（由 Agent 自行读取）
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--ink-muted)' }}>
                    支持 Markdown / TXT / PDF / Word / YAML
                  </span>
                </button>
              )}
            </section>

            {/* 3. 业务类别（3种模式：手动下拉 / Agent 自动匹配内置 / Agent 无匹配时管理员新建 vs 普通用户选其他） */}
            <section id="sec-3" className="nt-section-card" onFocus={() => setActiveAnchor('sec-3')}>
              <div className="nt-sec-head">
                <div>
                  <div className="nt-sec-title-row">
                    <span className="nt-sec-num">03</span>
                    <h2 className="nt-sec-title">
                      业务类别 <span className="req-star">*</span>
                    </h2>
                  </div>
                  <p className="nt-sec-desc">
                    支持下拉手选内置类别，或交由 Agent 根据需求描述自动匹配；若无合适内置类别，管理员可当场新建，普通用户将归入「其他」
                  </p>
                </div>
              </div>

              <div className="category-mode-row">
                <div className="segmented-control" role="tablist" aria-label="业务类别选择模式">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={categoryMode === 'manual'}
                    className={`seg-btn ${categoryMode === 'manual' ? 'active' : ''}`}
                    onClick={() => setCategoryMode('manual')}
                  >
                    <ChevronDown size={13} />
                    <span>下拉选择内置类别</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={categoryMode === 'agent_auto'}
                    className={`seg-btn ${categoryMode === 'agent_auto' ? 'active' : ''}`}
                    onClick={() => {
                      setCategoryMode('agent_auto');
                      if (!agentClassify && combinedRequirementSource) {
                        runAgentClassification();
                      }
                    }}
                  >
                    <Wand2 size={13} />
                    <span>由 Agent 根据需求自动识别</span>
                  </button>
                </div>

                {categoryMode === 'agent_auto' && (
                  <button
                    type="button"
                    className="secondary-btn"
                    style={{ borderColor: 'var(--accent-border)', color: 'var(--accent)' }}
                    onClick={() => runAgentClassification()}
                    disabled={isClassifying}
                  >
                    <Sparkles size={13} />
                    <span>{isClassifying ? 'Agent 分析中...' : '根据当前需求重新识别'}</span>
                  </button>
                )}
              </div>

              {categoryMode === 'manual' ? (
                <div className="manual-category-box">
                  <label className="gt-mini-label" htmlFor="builtin-category-select">
                    选择内置业务类别（共 {builtInCategories.length} 类）
                  </label>
                  <select
                    id="builtin-category-select"
                    className="form-select"
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value)}
                  >
                    {builtInCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="agent-category-panel">
                  {isClassifying ? (
                    <div className="agent-cat-loading">
                      <Sparkles size={15} style={{ color: 'var(--accent)' }} />
                      <span>Agent 正在阅读需求描述并比对 {builtInCategories.length} 个内置业务类别...</span>
                    </div>
                  ) : !agentClassify ? (
                    <div className="agent-cat-empty">
                      <div style={{ fontSize: 13, color: 'var(--ink-secondary)' }}>
                        填写上方的「需求描述」或上传需求文档后，点击右侧按钮，Agent 会自动为你匹配最合适的内置业务类别。
                      </div>
                      <button
                        type="button"
                        className="primary-btn"
                        style={{ height: 34, fontSize: 12.5 }}
                        onClick={() => runAgentClassification()}
                      >
                        <Wand2 size={14} />
                        <span>立即让 Agent 自动识别类别</span>
                      </button>
                    </div>
                  ) : agentClassify.matched ? (
                    /* Mode 2: Agent Matched a Built-in Category */
                    <div className="agent-cat-result matched">
                      <div className="agent-cat-result-top">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />
                          <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                            Agent 已自动匹配内置类别：
                            <span style={{ color: 'var(--accent)', marginLeft: 4 }}>
                              {agentClassify.category}
                            </span>
                          </span>
                        </div>
                        <span className="coord-mono">
                          置信度 {(agentClassify.confidence * 100).toFixed(0)}%
                        </span>
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                        判断依据：{agentClassify.reason}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                        <button
                          type="button"
                          className="ghost-link-btn"
                          onClick={() => {
                            setManualCategory(agentClassify.category);
                            setCategoryMode('manual');
                          }}
                        >
                          不满意？切回下拉框手动修改
                        </button>
                      </div>
                    </div>
                  ) : userRole === 'admin' ? (
                    /* Mode 3A: No Built-in Match + Admin Role => Propose Creating a New Category */
                    <div className="agent-cat-result propose-new">
                      <div className="agent-cat-result-top">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <FolderPlus size={16} style={{ color: 'var(--accent)' }} />
                          <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                            {agentClassify.adminConfirmedNew
                              ? `已新建并选用业务类别：「${agentClassify.category}」`
                              : agentClassify.adminRejectedNew
                                ? '已暂不新建类别，本次任务归入「其他」'
                                : '未找到合适的内置业务类别 · 建议管理员新建类别'}
                          </span>
                        </div>
                        <span className="stage-pill workflow_ready">
                          <span className="stage-dot" />
                          管理员权限
                        </span>
                      </div>

                      <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                        {agentClassify.adminConfirmedNew
                          ? '新类别已写入内置业务类别库并自动选中，后续新建任务也可以在下拉框中直接复用。'
                          : agentClassify.adminRejectedNew
                            ? '本次任务已归入「其他」，如需变更可随时重新确认新建或切换至下拉框手动选择。'
                            : `${agentClassify.reason}。你可以直接确认新建以下内置类别供后续任务复用，或暂归入「其他」：`}
                      </div>

                      {!agentClassify.adminConfirmedNew && (
                        <div className="propose-new-controls">
                          <input
                            type="text"
                            className="form-input"
                            style={{ flex: 1 }}
                            value={newCategoryDraft}
                            onChange={(e) => setNewCategoryDraft(e.target.value)}
                            placeholder="输入建议新建的业务类别名称..."
                            aria-label="新建业务类别名称"
                          />
                          <button
                            type="button"
                            className="primary-btn"
                            style={{ height: 36 }}
                            onClick={handleConfirmNewCategory}
                            disabled={!newCategoryDraft.trim()}
                          >
                            <FolderPlus size={14} />
                            <span>新建并选用此类别</span>
                          </button>
                          <button
                            type="button"
                            className="secondary-btn"
                            style={{ height: 36 }}
                            onClick={handleRejectNewCategory}
                          >
                            归入「其他」
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Mode 3B: No Built-in Match + Regular User => Auto Fallback to "其他" */
                    <div className="agent-cat-result fallback-other">
                      <div className="agent-cat-result-top">
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <AlertCircle size={16} style={{ color: 'var(--warning)' }} />
                          <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                            未匹配到现有内置类别 · 已自动归入「其他」
                          </span>
                        </div>
                        <span className="stage-pill annotating">
                          <span className="stage-dot" />
                          普通用户视角
                        </span>
                      </div>
                      <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
                        {agentClassify.reason}。普通用户可直接以 <strong>「其他」</strong> 类别继续创建任务（如需沉淀为新的内置类别，可联系管理员配置，或点击右上角切换「管理员」视角预览新建流程）。
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* 4. 测试素材（必填：多本地视频 / 单URL）+ 真值文件导入/标注（可选） */}
            <section id="sec-4" className="nt-section-card" onFocus={() => setActiveAnchor('sec-4')}>
              <div className="nt-sec-head">
                <div>
                  <div className="nt-sec-title-row">
                    <span className="nt-sec-num">04</span>
                    <h2 className="nt-sec-title">
                      测试素材 <span className="req-star">*</span>
                      <span className="optional-pill">真值文件 / 标注可选</span>
                    </h2>
                  </div>
                  <p className="nt-sec-desc">
                    请至少上传 1 段本地示例视频或提供 1 个视频 URL；可同步导入已有真值文件免去重复标注，或在预览区直接标注后导出真值文件复用
                  </p>
                </div>
              </div>

              <MediaGroundTruthStudio
                key={formResetKey}
                taskName={taskName}
                businessCategory={effectiveCategory || '未分类'}
                sourceMode={mediaSourceMode}
                assets={mediaAssets}
                onChangeSourceMode={setMediaSourceMode}
                onChangeAssets={setMediaAssets}
                onChangeGroundTruthFileName={setGroundTruthFileName}
                onExportSuccess={(filename, videoCount, annCount) =>
                  onToast(
                    `已导出真值文件 ${filename}`,
                    `包含 ${videoCount} 段视频、共 ${annCount} 条真值标注信息`
                  )
                }
                onImportNotice={(title, detail) => onToast(title, detail)}
              />
            </section>

            {/* 5. 补充说明（选填） */}
            <section id="sec-5" className="nt-section-card" onFocus={() => setActiveAnchor('sec-5')}>
              <div className="nt-sec-head">
                <div>
                  <div className="nt-sec-title-row">
                    <span className="nt-sec-num">05</span>
                    <h2 className="nt-sec-title">
                      补充说明 <span className="optional-pill">选填</span>
                    </h2>
                  </div>
                  <p className="nt-sec-desc">
                    可记录摄像头机位视角、夜间光照条件、业务方特殊验收要求等任务备注信息
                  </p>
                </div>
              </div>

              <textarea
                className="form-textarea"
                rows={3}
                value={supplementNotes}
                onChange={(e) => setSupplementNotes(e.target.value)}
                placeholder="例如：该点位夜间 20:00 后切红外黑白模式；早班交接班期间允许班组长短暂进入警戒区..."
                aria-label="补充说明"
              />
            </section>
          </form>
        </div>
      </div>

      {/* Sticky Bottom Submission & Readiness Bar */}
      <footer className="nt-submit-bar">
        <div className="nt-submit-summary">
          <span className={`nt-check-chip ${sec1Done ? 'ok' : ''}`}>
            {sec1Done ? '✓' : '○'} 任务名
          </span>
          <span className={`nt-check-chip ${sec2Done ? 'ok' : ''}`}>
            {sec2Done ? '✓' : '○'} 需求描述
          </span>
          <span className={`nt-check-chip ${sec3Done ? 'ok' : ''}`}>
            {sec3Done ? `✓ 类别：${effectiveCategory}` : '○ 待确认类别'}
          </span>
          <span className={`nt-check-chip ${sec4Done ? 'ok' : ''}`}>
            {sec4Done
              ? totalGtCount > 0
                ? `✓ ${mediaAssets.length} 段素材 · ${totalGtCount} 条真值`
                : `✓ ${mediaAssets.length} 段素材（未标真值）`
              : '○ 待上传测试素材'}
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
            <span>创建任务并进入 Agent 对话</span>
            <ArrowRight size={15} />
          </button>
        </div>
      </footer>
    </main>
  );
};
