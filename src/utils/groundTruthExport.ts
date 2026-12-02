import type { GroundTruthSegment, MediaAssetItem } from '../types';
import { formatSec } from './zipExport';

export interface GroundTruthExportPayload {
  schema: 'sentinel.ground-truth/v1';
  exportedAt: string;
  taskName: string;
  businessCategory: string;
  totalVideos: number;
  totalAnnotations: number;
  videos: Array<{
    videoId: string;
    name: string;
    sourceType: 'local' | 'url';
    sourceUrl?: string;
    durationSec: number;
    groundTruths: Array<{
      id: string;
      interval: string;
      startSec: number;
      endSec: number;
      label: string;
      sampleType: 'alert_positive' | 'hard_negative';
      note: string;
      bboxPct?: {
        x: number;
        y: number;
        w: number;
        h: number;
      };
    }>;
  }>;
}

export function buildGroundTruthPayload(params: {
  taskName: string;
  businessCategory: string;
  assets: MediaAssetItem[];
}): GroundTruthExportPayload {
  const totalAnnotations = params.assets.reduce((acc, v) => acc + v.segments.length, 0);

  return {
    schema: 'sentinel.ground-truth/v1',
    exportedAt: new Date().toISOString(),
    taskName: params.taskName.trim() || '未命名智能巡检任务',
    businessCategory: params.businessCategory || '未分类',
    totalVideos: params.assets.length,
    totalAnnotations,
    videos: params.assets.map((asset) => ({
      videoId: asset.id,
      name: asset.name,
      sourceType: asset.sourceType,
      sourceUrl: asset.sourceType === 'url' ? asset.url : undefined,
      durationSec: asset.durationSec,
      groundTruths: asset.segments.map((seg) => ({
        id: seg.id,
        interval: `${formatSec(seg.startSec)} - ${formatSec(seg.endSec)}`,
        startSec: Number(seg.startSec.toFixed(1)),
        endSec: Number(seg.endSec.toFixed(1)),
        label: seg.label,
        sampleType: seg.polarity === 'positive' ? 'alert_positive' : 'hard_negative',
        note: seg.note,
        bboxPct: seg.bbox
          ? {
              x: Number(seg.bbox.x.toFixed(1)),
              y: Number(seg.bbox.y.toFixed(1)),
              w: Number(seg.bbox.w.toFixed(1)),
              h: Number(seg.bbox.h.toFixed(1)),
            }
          : undefined,
      })),
    })),
  };
}

export function downloadGroundTruthFile(params: {
  taskName: string;
  businessCategory: string;
  assets: MediaAssetItem[];
}): { filename: string; payload: GroundTruthExportPayload } {
  const payload = buildGroundTruthPayload(params);
  const slug =
    (params.taskName.trim() || 'vision-task')
      .replace(/[^\u4e00-\u9fa5a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || 'vision-task';

  const filename = `${slug}-ground-truth.json`;
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return { filename, payload };
}

export interface ParsedGroundTruthFile {
  fileName: string;
  videos: Array<{
    name: string;
    segments: GroundTruthSegment[];
  }>;
  totalVideos: number;
  totalAnnotations: number;
}

export function parseGroundTruthJson(
  fileName: string,
  rawText: string
): { ok: true; data: ParsedGroundTruthFile } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return { ok: false, error: '文件不是有效的 JSON 格式，请上传本系统导出的真值 .json 文件。' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: '真值文件结构无效，缺少根节点对象。' };
  }

  const root = parsed as Record<string, unknown>;
  if (!Array.isArray(root.videos)) {
    return { ok: false, error: '真值文件缺少 videos 数组字段，请确认文件格式正确。' };
  }

  const videos: ParsedGroundTruthFile['videos'] = [];
  let totalAnnotations = 0;

  root.videos.forEach((v, vIdx) => {
    if (!v || typeof v !== 'object') return;
    const vObj = v as Record<string, unknown>;
    const vName = typeof vObj.name === 'string' ? vObj.name : `video_${vIdx + 1}.mp4`;
    const rawItems = Array.isArray(vObj.groundTruths)
      ? vObj.groundTruths
      : Array.isArray(vObj.segments)
        ? vObj.segments
        : [];

    const segments: GroundTruthSegment[] = [];
    rawItems.forEach((item, sIdx) => {
      if (!item || typeof item !== 'object') return;
      const seg = item as Record<string, unknown>;
      const startSec = Number(seg.startSec ?? 0);
      const endSec = Number(seg.endSec ?? Math.max(startSec + 5, 5));
      if (Number.isNaN(startSec) || Number.isNaN(endSec)) return;

      const sampleType = seg.sampleType ?? seg.polarity;
      const polarity: 'positive' | 'negative' =
        sampleType === 'hard_negative' || sampleType === 'negative' ? 'negative' : 'positive';

      const rawBox = (seg.bboxPct ?? seg.bbox) as Record<string, unknown> | undefined;
      const bbox =
        rawBox &&
        typeof rawBox.x === 'number' &&
        typeof rawBox.y === 'number' &&
        typeof rawBox.w === 'number' &&
        typeof rawBox.h === 'number'
          ? { x: rawBox.x, y: rawBox.y, w: rawBox.w, h: rawBox.h }
          : undefined;

      segments.push({
        id: `gt-imp-${Date.now()}-${vIdx}-${sIdx}`,
        startSec: Math.max(0, startSec),
        endSec: Math.max(startSec + 1, endSec),
        label: typeof seg.label === 'string' && seg.label.trim() ? seg.label.trim() : `导入真值 #${sIdx + 1}`,
        polarity,
        note: typeof seg.note === 'string' ? seg.note : '',
        bbox,
      });
    });

    totalAnnotations += segments.length;
    videos.push({ name: vName, segments });
  });

  if (videos.length === 0) {
    return { ok: false, error: '真值文件中未解析出任何视频条目。' };
  }

  return {
    ok: true,
    data: {
      fileName,
      videos,
      totalVideos: videos.length,
      totalAnnotations,
    },
  };
}

export function applyGroundTruthToAssets(
  assets: MediaAssetItem[],
  gtFile: ParsedGroundTruthFile
): { nextAssets: MediaAssetItem[]; matchedVideos: number; appliedCount: number } {
  if (assets.length === 0) {
    return { nextAssets: assets, matchedVideos: 0, appliedCount: 0 };
  }

  let matchedVideos = 0;
  let appliedCount = 0;
  const usedGtIndices = new Set<number>();

  const nextAssets = assets.map((asset, idx) => {
    // 1. Try exact filename match first (case-insensitive)
    let matchIdx = gtFile.videos.findIndex(
      (gv, i) => !usedGtIndices.has(i) && gv.name.toLowerCase() === asset.name.toLowerCase()
    );
    // 2. Fallback to positional mapping if filename differs (common when re-testing on renamed clips)
    if (matchIdx === -1 && idx < gtFile.videos.length && !usedGtIndices.has(idx)) {
      matchIdx = idx;
    }

    if (matchIdx === -1) return asset;

    usedGtIndices.add(matchIdx);
    const matched = gtFile.videos[matchIdx];
    matchedVideos += 1;
    appliedCount += matched.segments.length;

    const clonedSegments = matched.segments.map((s, sIdx) => ({
      ...s,
      id: `gt-imp-${asset.id}-${sIdx}-${Date.now()}`,
      bbox: s.bbox ? { ...s.bbox } : undefined,
    }));

    return {
      ...asset,
      segments: clonedSegments,
    };
  });

  return { nextAssets, matchedVideos, appliedCount };
}
