import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Film,
  X,
  ChevronDown,
  ChevronRight,
  Layers,
  MoreHorizontal,
  Pencil,
  Trash2,
  Pin,
  Copy,
  Square,
  Play,
  ShieldCheck,
  User,
  Check,
  AlertTriangle,
  Clock,
  Tag,
  Activity,
  Users,
  Sun,
  Moon,
} from 'lucide-react';
import type { CurrentUser, TaskGroupBy, TaskItem, TaskStage, UserRole } from '../types';
import {
  CREATED_BUCKET_LABELS,
  TASK_STATUS_META,
  formatTaskStatusLabel,
  fuzzyMatchScore,
} from '../utils/taskStatus';

interface SidebarProps {
  tasks: TaskItem[];
  activeTaskId: string | null;
  isNewTaskActive?: boolean;
  currentUser: CurrentUser;
  collapsed: boolean;
  theme: 'light' | 'dark';
  onGoHome: () => void;
  onToggleTheme: () => void;
  onToggleCollapse: () => void;
  onSelectTask: (taskId: string) => void;
  onNewTask: () => void;
  onSwitchRole: (role: UserRole) => void;
  onRenameTask: (taskId: string, nextTitle: string) => void;
  onDeleteTask: (taskId: string) => void;
  onTogglePinTask: (taskId: string) => void;
  onDuplicateTask: (taskId: string) => void;
  onChangeTaskStatus: (taskId: string, nextStage: TaskStage) => void;
}

const GROUP_OPTIONS: Array<{
  value: TaskGroupBy;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ size?: number | string }>;
}> = [
  { value: 'createdAt', label: '按创建时间', shortLabel: '创建时间', icon: Clock },
  { value: 'category', label: '按业务类别', shortLabel: '业务类别', icon: Tag },
  { value: 'status', label: '按任务状态', shortLabel: '任务状态', icon: Activity },
  { value: 'creator', label: '按创建者', shortLabel: '创建者', icon: Users },
];

export const Sidebar: React.FC<SidebarProps> = ({
  tasks,
  activeTaskId,
  isNewTaskActive = false,
  currentUser,
  collapsed,
  theme,
  onGoHome,
  onToggleTheme,
  onToggleCollapse,
  onSelectTask,
  onNewTask,
  onSwitchRole,
  onRenameTask,
  onDeleteTask,
  onTogglePinTask,
  onDuplicateTask,
  onChangeTaskStatus,
}) => {
  const [query, setQuery] = useState('');
  const [groupBy, setGroupBy] = useState<TaskGroupBy>('createdAt');
  const [groupMenuOpen, setGroupMenuOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const groupDropdownRef = useRef<HTMLDivElement>(null);

  // Context menu state (fixed coords to prevent scroll clipping)
  const [openMenu, setOpenMenu] = useState<{
    taskId: string;
    top: number;
    left: number;
  } | null>(null);

  // Inline rename state
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const renameInputRef = useRef<HTMLInputElement>(null);

  // Delete confirmation modal state
  const [deletingTask, setDeletingTask] = useState<TaskItem | null>(null);

  useEffect(() => {
    if (renamingId) {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    }
  }, [renamingId]);

  useEffect(() => {
    if (!openMenu) return;
    const close = () => setOpenMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [openMenu]);

  useEffect(() => {
    if (!groupMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (groupDropdownRef.current && !groupDropdownRef.current.contains(e.target as Node)) {
        setGroupMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGroupMenuOpen(false);
    };
    window.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [groupMenuOpen]);

  // 1. Permission filter (Admin sees all; Regular user sees only own tasks)
  const permittedTasks = useMemo(() => {
    if (currentUser.role === 'admin') return tasks;
    return tasks.filter((t) => t.creatorId === currentUser.id);
  }, [tasks, currentUser]);

  // 2. Fuzzy search across title, category, creator, status label
  const searchedTasks = useMemo(() => {
    const q = query.trim();
    if (!q) return permittedTasks;
    return permittedTasks
      .map((t) => ({
        task: t,
        score: fuzzyMatchScore(q, [
          t.title,
          t.sceneTag,
          t.creatorName,
          TASK_STATUS_META[t.stage].label,
          t.sampleVideoName,
        ]),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.task);
  }, [permittedTasks, query]);

  // 3. Group tasks by selected dimension
  const groupedSections = useMemo(() => {
    const map = new Map<
      string,
      { key: string; label: string; order: number; statusKey?: TaskStage; items: TaskItem[] }
    >();

    searchedTasks.forEach((task) => {
      let key = '';
      let label = '';
      let order = 100;
      let statusKey: TaskStage | undefined;

      if (groupBy === 'createdAt') {
        const meta = CREATED_BUCKET_LABELS[task.createdBucket];
        key = task.createdBucket;
        label = meta.label;
        order = meta.order;
      } else if (groupBy === 'category') {
        key = task.sceneTag || '其他';
        label = key;
        order = key === '其他' ? 999 : 10;
      } else if (groupBy === 'status') {
        const meta = TASK_STATUS_META[task.stage];
        key = task.stage;
        label = meta.label;
        order = meta.order;
        statusKey = task.stage;
      } else {
        key = task.creatorId;
        label =
          task.creatorId === currentUser.id
            ? `${task.creatorName}（我）`
            : task.creatorName;
        order = task.creatorId === currentUser.id ? 0 : 10;
      }

      if (!map.has(key)) {
        map.set(key, { key, label, order, statusKey, items: [] });
      }
      map.get(key)!.items.push(task);
    });

    const list = Array.from(map.values()).sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order;
      return a.label.localeCompare(b.label, 'zh-CN');
    });

    // Inside each group: pinned first, then newest createdAtIso first
    list.forEach((sec) => {
      sec.items.sort((a, b) => {
        if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
        return b.createdAtIso.localeCompare(a.createdAtIso);
      });
    });

    return list;
  }, [searchedTasks, groupBy, currentUser.id]);

  const toggleGroup = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleOpenMenu = (e: React.MouseEvent<HTMLButtonElement>, taskId: string) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const menuHeight = 205;
    const top = Math.min(window.innerHeight - menuHeight - 12, rect.bottom + 4);
    const left = Math.min(window.innerWidth - 180, Math.max(12, rect.right - 156));
    setOpenMenu((prev) => (prev?.taskId === taskId ? null : { taskId, top, left }));
  };

  const startRename = (task: TaskItem) => {
    setOpenMenu(null);
    setRenamingId(task.id);
    setRenameDraft(task.title);
  };

  const commitRename = (taskId: string) => {
    const clean = renameDraft.trim();
    if (clean) {
      onRenameTask(taskId, clean);
    }
    setRenamingId(null);
  };

  const menuTask = openMenu ? tasks.find((t) => t.id === openMenu.taskId) ?? null : null;

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`} aria-label="任务导航栏">
      <div className="sidebar-header">
        {!collapsed && (
          <button
            type="button"
            className="brand-lockup brand-home-btn"
            onClick={onGoHome}
            title="返回欢迎首页"
          >
            <div className="brand-mark" aria-hidden="true">
              <Radar size={16} />
            </div>
            <span className="brand-name">智能巡检Agent</span>
          </button>
        )}
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          {!collapsed && (
            <button
              type="button"
              className="icon-btn"
              onClick={onToggleTheme}
              title={theme === 'light' ? '切换至深色中控模式' : '切换至浅色高清模式'}
              aria-label={theme === 'light' ? '切换至深色中控模式' : '切换至浅色高清模式'}
            >
              {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            </button>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleCollapse}
            title={collapsed ? '展开任务栏' : '收起任务栏'}
            aria-label={collapsed ? '展开任务栏' : '收起任务栏'}
          >
            {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>
      </div>

      <div className="sidebar-actions">
        <button
          type="button"
          className={`new-task-btn ${isNewTaskActive ? 'active' : ''}`}
          onClick={onNewTask}
          title="新建智能巡检任务"
        >
          <Plus size={16} />
          {!collapsed && <span>新建任务</span>}
        </button>

        {!collapsed && (
          <>
            <div className="sidebar-search">
              <Search size={14} className="sidebar-search-icon" aria-hidden="true" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索任务、类别、状态..."
                aria-label="模糊搜索任务列表"
              />
              {query && (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setQuery('')}
                  aria-label="清空搜索"
                  title="清空搜索"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="sidebar-controls-row">
              <span
                className={`scope-badge ${currentUser.role}`}
                title={
                  currentUser.role === 'admin'
                    ? '管理员权限：可查看所有成员创建的任务'
                    : '普通用户权限：仅展示你自己创建的任务'
                }
              >
                {currentUser.role === 'admin' ? '全部任务' : '我创建的'}
                <span className="coord-mono">
                  {query.trim()
                    ? `${searchedTasks.length}/${permittedTasks.length}`
                    : permittedTasks.length}
                </span>
              </span>

              <div className="group-dropdown" ref={groupDropdownRef}>
                <button
                  type="button"
                  className={`group-trigger-btn ${groupMenuOpen ? 'open' : ''}`}
                  onClick={() => setGroupMenuOpen((v) => !v)}
                  aria-haspopup="listbox"
                  aria-expanded={groupMenuOpen}
                  aria-label="切换任务分组维度"
                >
                  <Layers size={12} className="group-trigger-icon" />
                  <span>
                    {GROUP_OPTIONS.find((o) => o.value === groupBy)?.shortLabel ?? '创建时间'}
                  </span>
                  <ChevronDown size={12} className="group-trigger-chevron" />
                </button>

                {groupMenuOpen && (
                  <div className="group-popover-menu" role="listbox" aria-label="任务分组方式">
                    <div className="group-popover-heading">分组维度</div>
                    {GROUP_OPTIONS.map((opt) => {
                      const Icon = opt.icon;
                      const isActive = groupBy === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="option"
                          aria-selected={isActive}
                          className={`group-popover-item ${isActive ? 'active' : ''}`}
                          onClick={() => {
                            setGroupBy(opt.value);
                            setCollapsedGroups({});
                            setGroupMenuOpen(false);
                          }}
                        >
                          <span className="group-popover-item-left">
                            <Icon size={13} />
                            <span>{opt.label}</span>
                          </span>
                          {isActive && <Check size={13} className="group-popover-check" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {!collapsed ? (
        <>
          <div className="task-list" role="list" aria-label="任务列表">
            {groupedSections.map((section) => {
              const isCollapsed = Boolean(collapsedGroups[section.key]);
              return (
                <div key={section.key} className="task-group-block">
                  <button
                    type="button"
                    className="task-group-header"
                    onClick={() => toggleGroup(section.key)}
                    aria-expanded={!isCollapsed}
                  >
                    <span className="task-group-left">
                      {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                      {section.statusKey && (
                        <span className={`group-status-dot ${section.statusKey}`} />
                      )}
                      <span className="task-group-name">{section.label}</span>
                    </span>
                    <span className="task-group-count">{section.items.length}</span>
                  </button>

                  {!isCollapsed && (
                    <div className="task-group-items">
                      {section.items.map((task) => {
                        const isActive = task.id === activeTaskId;
                        const statusMeta = TASK_STATUS_META[task.stage];
                        const isRenaming = renamingId === task.id;

                        const secondaryMeta =
                          groupBy === 'createdAt'
                            ? currentUser.role === 'admin'
                              ? task.creatorName
                              : task.sceneTag
                            : groupBy === 'creator'
                              ? task.updatedAt
                              : groupBy === 'status'
                                ? currentUser.role === 'admin'
                                  ? `${task.creatorName} · ${task.sceneTag}`
                                  : task.sceneTag
                                : currentUser.role === 'admin'
                                  ? `${task.creatorName} · ${task.updatedAt}`
                                  : task.updatedAt;

                        return (
                          <div
                            key={task.id}
                            role="listitem"
                            className={`task-item ${isActive ? 'active' : ''} ${
                              openMenu?.taskId === task.id ? 'menu-open' : ''
                            }`}
                            onClick={() => {
                              if (!isRenaming) onSelectTask(task.id);
                            }}
                          >
                            <div className="task-item-top">
                              {isRenaming ? (
                                <div
                                  className="inline-rename-wrap"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <input
                                    ref={renameInputRef}
                                    type="text"
                                    className="inline-rename-input"
                                    value={renameDraft}
                                    maxLength={60}
                                    onChange={(e) => setRenameDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') commitRename(task.id);
                                      if (e.key === 'Escape') setRenamingId(null);
                                    }}
                                    onBlur={() => commitRename(task.id)}
                                    aria-label="修改任务名称"
                                  />
                                  <button
                                    type="button"
                                    className="icon-btn"
                                    style={{ width: 22, height: 22, color: 'var(--success)' }}
                                    onMouseDown={(e) => e.preventDefault()}
                                    onClick={() => commitRename(task.id)}
                                    aria-label="保存名称"
                                  >
                                    <Check size={13} />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <span className="task-item-title">
                                    {task.pinned && (
                                      <Pin
                                        size={11}
                                        className="task-pin-icon"
                                        aria-label="已置顶"
                                      />
                                    )}
                                    {task.title}
                                  </span>
                                  <button
                                    type="button"
                                    className="task-more-btn"
                                    onClick={(e) => handleOpenMenu(e, task.id)}
                                    aria-label={`任务 ${task.title} 的更多操作`}
                                    title="更多操作（改名、置顶、复制、删除）"
                                  >
                                    <MoreHorizontal size={14} />
                                  </button>
                                </>
                              )}
                            </div>

                            <div className="task-item-meta">
                              <span
                                className={`task-status-pill ${task.stage}`}
                                title={statusMeta.shortHint}
                              >
                                <span className={`status-indicator ${task.stage}`} />
                                <span>
                                  {formatTaskStatusLabel(task.stage, task.queueAheadCount)}
                                </span>
                              </span>
                              <span className="task-secondary-meta" title={secondaryMeta}>
                                {secondaryMeta}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}

            {groupedSections.length === 0 && (
              <div className="task-empty-state">
                <div style={{ fontWeight: 500, color: 'var(--ink-secondary)' }}>
                  {query.trim() ? '未搜索到匹配任务' : '当前权限下暂无任务'}
                </div>
                <div style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginTop: 4 }}>
                  {query.trim()
                    ? '支持模糊匹配任务名、业务类别、状态或创建者'
                    : '点击上方「新建任务」创建你的第一个规则任务'}
                </div>
                {query.trim() && (
                  <button
                    type="button"
                    className="ghost-link-btn"
                    style={{ marginTop: 8, fontSize: 12 }}
                    onClick={() => setQuery('')}
                  >
                    清空搜索条件
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Bottom Account & Global Role Switcher (Claude-style Account Footer) */}
          <div className="sidebar-account-footer">
            <div className="account-identity">
              <div className={`account-avatar ${currentUser.role}`}>
                {currentUser.name.slice(0, 1)}
              </div>
              <div className="account-meta">
                <div className="account-name">{currentUser.name}</div>
                <div className="account-role-hint">
                  {currentUser.role === 'admin'
                    ? '管理员 · 可见全部任务'
                    : '普通用户 · 仅见本人任务'}
                </div>
              </div>
            </div>

            <div
              className="segmented-control compact account-role-toggle"
              role="group"
              aria-label="切换全局角色视角"
            >
              <button
                type="button"
                className={`seg-btn ${currentUser.role === 'admin' ? 'active' : ''}`}
                onClick={() => onSwitchRole('admin')}
                title="切换为管理员视角（张三）"
              >
                <ShieldCheck size={11} />
                <span>管理员 · 全部</span>
              </button>
              <button
                type="button"
                className={`seg-btn ${currentUser.role === 'member' ? 'active' : ''}`}
                onClick={() => onSwitchRole('member')}
                title="切换为普通用户视角（李四）"
              >
                <User size={11} />
                <span>普通 · 本人</span>
              </button>
            </div>
          </div>
        </>
      ) : (
        <div className="task-list" style={{ alignItems: 'center', paddingTop: 10 }}>
          {permittedTasks.map((task) => (
            <button
              key={task.id}
              type="button"
              className="icon-btn"
              onClick={() => onSelectTask(task.id)}
              title={`${task.title}（${TASK_STATUS_META[task.stage].label}）`}
              aria-label={task.title}
              style={{
                background: task.id === activeTaskId ? 'var(--bg-surface)' : 'transparent',
                borderColor: task.id === activeTaskId ? 'var(--border-hairline)' : 'transparent',
                color: task.id === activeTaskId ? 'var(--accent)' : 'var(--ink-secondary)',
              }}
            >
              <Film size={16} />
            </button>
          ))}
        </div>
      )}

      {/* Floating Context Action Menu */}
      {openMenu && menuTask && (
        <div
          className="task-context-menu"
          style={{ top: openMenu.top, left: openMenu.left }}
          role="menu"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            className="ctx-menu-item"
            onClick={() => startRename(menuTask)}
          >
            <Pencil size={13} />
            <span>重命名</span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="ctx-menu-item"
            onClick={() => {
              onTogglePinTask(menuTask.id);
              setOpenMenu(null);
            }}
          >
            <Pin size={13} />
            <span>{menuTask.pinned ? '取消置顶' : '置顶任务'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            className="ctx-menu-item"
            onClick={() => {
              onDuplicateTask(menuTask.id);
              setOpenMenu(null);
            }}
          >
            <Copy size={13} />
            <span>创建副本</span>
          </button>

          {menuTask.stage === 'working' || menuTask.stage === 'queued' ? (
            <button
              type="button"
              role="menuitem"
              className="ctx-menu-item"
              onClick={() => {
                onChangeTaskStatus(menuTask.id, 'stopped');
                setOpenMenu(null);
              }}
            >
              <Square size={12} />
              <span>停止任务</span>
            </button>
          ) : (
            <button
              type="button"
              role="menuitem"
              className="ctx-menu-item"
              onClick={() => {
                onChangeTaskStatus(menuTask.id, 'working');
                setOpenMenu(null);
              }}
            >
              <Play size={13} />
              <span>{menuTask.stage === 'error' ? '重新运行' : '启动执行'}</span>
            </button>
          )}

          <div className="ctx-menu-divider" />

          <button
            type="button"
            role="menuitem"
            className="ctx-menu-item danger"
            onClick={() => {
              setDeletingTask(menuTask);
              setOpenMenu(null);
            }}
          >
            <Trash2 size={13} />
            <span>删除任务</span>
          </button>
        </div>
      )}

      {/* Clean Delete Confirmation Modal */}
      {deletingTask && (
        <div
          className="lightbox-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="确认删除任务"
          onClick={() => setDeletingTask(null)}
        >
          <div className="confirm-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="confirm-dialog-head">
              <div className="confirm-danger-icon">
                <AlertTriangle size={18} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>确认删除该任务？</h3>
                <p style={{ margin: '5px 0 0', fontSize: 13, color: 'var(--ink-secondary)' }}>
                  任务「<strong>{deletingTask.title}</strong>」及其对话记录、标注坐标与 Workflow 编排将被移除，且无法撤销。
                </p>
              </div>
            </div>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setDeletingTask(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="danger-btn"
                onClick={() => {
                  onDeleteTask(deletingTask.id);
                  setDeletingTask(null);
                }}
              >
                <Trash2 size={14} />
                <span>确认删除</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
