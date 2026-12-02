import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  Copy,
  Check,
  Download,
  FileText,
  Code2,
  Search,
  X,
  Lock,
} from 'lucide-react';
import type { TaskItem, UserRole } from '../types';
import {
  buildAgentLogMarkdown,
  copyTextToClipboard,
  downloadMarkdownFile,
  type AgentLogScope,
} from '../utils/agentLogMarkdown';

interface AgentLogsWorkspaceProps {
  task: TaskItem;
  userRole: UserRole;
  onToast: (title: string, detail: string) => void;
}

/** Lightweight inline Markdown parser supporting **bold**, `code`, and optional search highlight */
function renderInlineMd(text: string, query: string): React.ReactNode {
  const tokenRegex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = text.split(tokenRegex);

  const highlightText = (raw: string, keyPrefix: string) => {
    if (!query.trim()) return raw;
    const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const splitRe = new RegExp(`(${escaped})`, 'gi');
    const segs = raw.split(splitRe);
    return segs.map((seg, i) =>
      i % 2 === 1 ? (
        <mark key={`${keyPrefix}-h-${i}`} className="log-search-mark">
          {seg}
        </mark>
      ) : (
        seg
      )
    );
  };

  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={`b-${idx}`}>
          {highlightText(part.slice(2, -2), `b-${idx}`)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return (
        <code key={`c-${idx}`} className="md-inline-code">
          {highlightText(part.slice(1, -1), `c-${idx}`)}
        </code>
      );
    }
    return <React.Fragment key={`t-${idx}`}>{highlightText(part, `t-${idx}`)}</React.Fragment>;
  });
}

/** Structured block-level Markdown renderer tailored for Agent diagnostic logs */
const MarkdownLogPreview: React.FC<{ markdown: string; searchQuery: string }> = ({
  markdown,
  searchQuery,
}) => {
  const blocks = useMemo(() => {
    const rawLines = markdown.split('\n');
    const nodes: React.ReactNode[] = [];
    let i = 0;

    while (i < rawLines.length) {
      const line = rawLines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i += 1;
        continue;
      }

      // Fenced code block (possibly indented inside a list item)
      if (trimmed.startsWith('```')) {
        const lang = trimmed.slice(3).trim() || 'text';
        const codeLines: string[] = [];
        i += 1;
        while (i < rawLines.length && !rawLines[i].trim().startsWith('```')) {
          codeLines.push(rawLines[i].replace(/^\s{5}/, ''));
          i += 1;
        }
        i += 1; // skip closing ```
        nodes.push(
          <div key={`code-${i}`} className="md-code-block">
            <div className="md-code-lang">{lang}</div>
            <pre>{codeLines.join('\n')}</pre>
          </div>
        );
        continue;
      }

      // Headings
      if (trimmed.startsWith('### ')) {
        nodes.push(
          <h4 key={`h3-${i}`} className="md-h3">
            {renderInlineMd(trimmed.slice(4), searchQuery)}
          </h4>
        );
        i += 1;
        continue;
      }
      if (trimmed.startsWith('## ')) {
        nodes.push(
          <h3 key={`h2-${i}`} className="md-h2">
            {renderInlineMd(trimmed.slice(3), searchQuery)}
          </h3>
        );
        i += 1;
        continue;
      }
      if (trimmed.startsWith('# ')) {
        nodes.push(
          <h2 key={`h1-${i}`} className="md-h1">
            {renderInlineMd(trimmed.slice(2), searchQuery)}
          </h2>
        );
        i += 1;
        continue;
      }

      // Blockquote
      if (trimmed.startsWith('> ')) {
        nodes.push(
          <blockquote key={`bq-${i}`} className="md-blockquote">
            {renderInlineMd(trimmed.slice(2), searchQuery)}
          </blockquote>
        );
        i += 1;
        continue;
      }

      // Markdown Table
      if (trimmed.startsWith('|') && i + 1 < rawLines.length && rawLines[i + 1].trim().startsWith('| ---')) {
        const parseRow = (r: string) =>
          r
            .trim()
            .replace(/^\|/, '')
            .replace(/\|$/, '')
            .split('|')
            .map((c) => c.trim());

        const headers = parseRow(rawLines[i]);
        i += 2; // skip header + separator
        const bodyRows: string[][] = [];
        while (i < rawLines.length && rawLines[i].trim().startsWith('|')) {
          bodyRows.push(parseRow(rawLines[i]));
          i += 1;
        }

        nodes.push(
          <div key={`tbl-${i}`} className="md-table-wrap">
            <table className="md-table">
              <thead>
                <tr>
                  {headers.map((h, hIdx) => (
                    <th key={hIdx}>{renderInlineMd(h, searchQuery)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {bodyRows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx}>{renderInlineMd(cell, searchQuery)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
        continue;
      }

      // Checklist items
      if (/^-\s+\[(x| )\]\s+/i.test(trimmed)) {
        const items: Array<{ checked: boolean; text: string }> = [];
        while (i < rawLines.length && /^-\s+\[(x| )\]\s+/i.test(rawLines[i].trim())) {
          const m = rawLines[i].trim().match(/^-\s+\[(x| )\]\s+(.*)$/i);
          if (m) {
            items.push({ checked: m[1].toLowerCase() === 'x', text: m[2] });
          }
          i += 1;
        }
        nodes.push(
          <ul key={`chk-${i}`} className="md-checklist">
            {items.map((it, idx) => (
              <li key={idx} className={it.checked ? 'done' : ''}>
                <span className={`md-check-box ${it.checked ? 'checked' : ''}`}>
                  {it.checked ? <Check size={10} /> : null}
                </span>
                <span>{renderInlineMd(it.text, searchQuery)}</span>
              </li>
            ))}
          </ul>
        );
        continue;
      }

      // Ordered or bullet list item
      if (/^(\d+\.\s+|- )/.test(trimmed)) {
        const isSub = /^\s{2,}/.test(line);
        const content = trimmed.replace(/^(\d+\.\s+|- )/, '');
        const numMatch = trimmed.match(/^(\d+)\.\s+/);
        nodes.push(
          <div key={`li-${i}`} className={`md-list-line ${isSub ? 'sub' : ''}`}>
            <span className="md-list-marker">{numMatch ? `${numMatch[1]}.` : '•'}</span>
            <span className="md-list-text">{renderInlineMd(content, searchQuery)}</span>
          </div>
        );
        i += 1;
        continue;
      }

      // Regular paragraph
      nodes.push(
        <p key={`p-${i}`} className="md-paragraph">
          {renderInlineMd(trimmed, searchQuery)}
        </p>
      );
      i += 1;
    }

    return nodes;
  }, [markdown, searchQuery]);

  return <div className="md-doc-rendered">{blocks}</div>;
};

export const AgentLogsWorkspace: React.FC<AgentLogsWorkspaceProps> = ({
  task,
  userRole,
  onToast,
}) => {
  const [viewMode, setViewMode] = useState<'preview' | 'raw'>('preview');
  const [scope, setScope] = useState<AgentLogScope>('full');
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const markdownContent = useMemo(
    () => buildAgentLogMarkdown(task, scope),
    [task, scope]
  );

  const rawLines = useMemo(() => markdownContent.split('\n'), [markdownContent]);

  const matchCount = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return 0;
    return rawLines.filter((l) => l.toLowerCase().includes(q)).length;
  }, [rawLines, searchQuery]);

  const toolCallCount = useMemo(
    () =>
      task.messages.reduce(
        (sum, m) =>
          sum + (m.thinkingSteps?.filter((s) => s.kind === 'tool_call').length ?? 0),
        0
      ),
    [task.messages]
  );

  if (userRole !== 'admin') {
    return (
      <div className="panel-card" style={{ padding: 28, alignItems: 'center', textAlign: 'center' }}>
        <Lock size={22} style={{ color: 'var(--ink-muted)' }} />
        <div style={{ fontSize: 14, fontWeight: 600 }}>仅管理员可查看文档记录</div>
        <div style={{ fontSize: 12.5, color: 'var(--ink-secondary)' }}>
          当前任务 Agent 执行日志包含内部思维链与工具调用报文，仅向管理员角色开放排查。
        </div>
      </div>
    );
  }

  const handleCopyMarkdown = async () => {
    const ok = await copyTextToClipboard(markdownContent);
    if (ok) {
      setCopied(true);
      onToast(
        '已复制 Markdown 日志',
        `共 ${rawLines.length} 行（${markdownContent.length} 字符），可直接粘贴至排查文档或工单`
      );
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleExportMarkdown = () => {
    const safeSlug = task.id.replace(/[^a-zA-Z0-9_-]/g, '-');
    const suffix = scope === 'full' ? 'full' : scope === 'trace' ? 'trace' : 'versions';
    const filename = `${safeSlug}-${task.workflowVersion}-agent-log-${suffix}.md`;
    downloadMarkdownFile(filename, markdownContent);
    onToast(
      `已导出日志文件 ${filename}`,
      `标准 Markdown (.md) 格式，包含 ${rawLines.length} 行实时排查日志`
    );
  };

  return (
    <div className="logs-workspace-root">
      {/* Top Admin Banner & Primary Copy / Export Actions */}
      <div className="logs-header-card">
        <div className="logs-header-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span className="logs-admin-badge">
              <ShieldCheck size={12} />
              <span>仅管理员可见</span>
            </span>
            <span style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink-primary)' }}>
              Agent 执行日志（Markdown）
            </span>
          </div>

          <div className="logs-action-group">
            <button
              type="button"
              className="secondary-btn"
              style={{ height: 30, fontSize: 12, whiteSpace: 'nowrap' }}
              onClick={handleCopyMarkdown}
            >
              {copied ? <Check size={12} style={{ color: 'var(--success)' }} /> : <Copy size={12} />}
              <span>{copied ? '已复制' : '复制 Markdown'}</span>
            </button>

            <button
              type="button"
              className="neutral-cta-btn"
              style={{ height: 30, fontSize: 12, padding: '0 11px', whiteSpace: 'nowrap' }}
              onClick={handleExportMarkdown}
            >
              <Download size={12} />
              <span>导出 .md</span>
            </button>
          </div>
        </div>

        <div className="logs-meta-strip">
          <span>
            会话轮次 <strong className="coord-mono">{task.messages.length}</strong>
          </span>
          <span>
            工具调用 <strong className="coord-mono">{toolCallCount} 次</strong>
          </span>
          <span>
            任务版本 <strong className="coord-mono">{task.versions?.length ?? 1} 个</strong>
          </span>
          <span>
            日志行数 <strong className="coord-mono">{rawLines.length} 行</strong>
          </span>
        </div>
      </div>

      {/* Controls Bar: Rendered vs Raw Toggle + Scope Pills + Keyword Search */}
      <div className="logs-toolbar">
        <div className="segmented-control compact" role="tablist" aria-label="日志展示模式">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'preview'}
            className={`seg-btn ${viewMode === 'preview' ? 'active' : ''}`}
            onClick={() => setViewMode('preview')}
          >
            <FileText size={11} />
            <span>渲染预览</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === 'raw'}
            className={`seg-btn ${viewMode === 'raw' ? 'active' : ''}`}
            onClick={() => setViewMode('raw')}
          >
            <Code2 size={11} />
            <span>Markdown 原文</span>
          </button>
        </div>

        <div className="logs-scope-pills" role="group" aria-label="日志范围过滤">
          {[
            { id: 'full', label: '完整日志' },
            { id: 'trace', label: '思维链与工具' },
            { id: 'versions', label: '版本与复核' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              className={`logs-scope-btn ${scope === item.id ? 'active' : ''}`}
              onClick={() => setScope(item.id as AgentLogScope)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Log Keyword Filter Input */}
      <div className="logs-search-bar">
        <Search size={13} className="logs-search-icon" />
        <input
          type="text"
          className="logs-search-input"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="在日志中检索关键词（如 tool / VLM / v3 / 误报 / ROI）..."
          aria-label="在 Agent 日志中搜索"
        />
        {searchQuery && (
          <>
            <span className="coord-mono logs-search-count">
              {matchCount} 行命中
            </span>
            <button
              type="button"
              className="logs-search-clear"
              onClick={() => setSearchQuery('')}
              aria-label="清除搜索"
            >
              <X size={12} />
            </button>
          </>
        )}
      </div>

      {/* Document Viewport: Rendered Markdown OR Numbered Raw Markdown */}
      <div className="logs-doc-shell">
        {viewMode === 'preview' ? (
          <MarkdownLogPreview markdown={markdownContent} searchQuery={searchQuery} />
        ) : (
          <div className="logs-raw-editor" role="region" aria-label="Markdown 原文日志">
            {rawLines.map((line, idx) => {
              const hit =
                searchQuery.trim() &&
                line.toLowerCase().includes(searchQuery.trim().toLowerCase());
              return (
                <div key={idx} className={`logs-raw-line ${hit ? 'hit' : ''}`}>
                  <span className="logs-line-num">{idx + 1}</span>
                  <span className="logs-line-code">{line || ' '}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
