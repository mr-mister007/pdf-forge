import {
  FileSpreadsheet,
  FileText,
  FolderKanban,
  LayoutGrid,
  Lock,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  ScanText,
  Scissors,
  Settings,
  Sparkles,
  Sun,
  UserCheck,
} from 'lucide-react';
import type { DocumentInfo } from '../types/pdf';
import { BrandLogo } from './BrandLogo';

export type NavSection = 'workspace' | 'editor' | 'organizer' | 'forms' | 'tools';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  documents: DocumentInfo[];
  activeDoc: DocumentInfo | null;
  onSelectDocument: (doc: DocumentInfo) => void;
  onUploadClick: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  workspacesEnabled: boolean;
  onOpenPreferences: () => void;
  workspaceUser: string;
  onChangeWorkspaceUser: (workspace: string) => void;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  documents,
  activeDoc,
  onSelectDocument,
  onUploadClick,
  darkMode,
  onToggleDarkMode,
  collapsed,
  onToggleCollapsed,
  workspacesEnabled,
  onOpenPreferences,
  workspaceUser,
  onChangeWorkspaceUser,
}: SidebarProps) {
  const navItems: {
    id: NavSection;
    label: string;
    icon: typeof LayoutGrid;
    badge?: number | string;
    disabled?: boolean;
  }[] = [
    { id: 'workspace', label: 'My PDFs', icon: LayoutGrid, badge: documents.length || undefined },
    { id: 'editor', label: 'PDF Editor', icon: FileText, disabled: !activeDoc },
    {
      id: 'organizer',
      label: 'Split & Merge',
      icon: Scissors,
      badge: activeDoc ? activeDoc.pageCount : undefined,
      disabled: !activeDoc,
    },
    { id: 'forms', label: 'Form Fields', icon: FileSpreadsheet, disabled: !activeDoc },
    { id: 'tools', label: 'Tools & Convert', icon: ScanText },
  ];

  return (
    <aside
      className={`${
        collapsed ? 'w-[72px]' : 'w-62'
      } bg-white dark:bg-[#14161B] border-r border-neutral-200/90 dark:border-neutral-800/90 flex flex-col justify-between shrink-0 select-none transition-all duration-200`}
    >
      <div className={`${collapsed ? 'p-3' : 'p-4'} space-y-5 overflow-y-auto`}>
        <div
          className={`pt-1 flex items-center ${
            collapsed ? 'flex-col gap-2' : 'justify-between px-1.5'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size={30} className="shrink-0 shadow-xs rounded-[9px]" />
            {!collapsed && (
              <div className="min-w-0">
                <span className="text-[15px] font-semibold tracking-tight text-neutral-900 dark:text-white block leading-none truncate">
                  PDF Studio
                </span>
                <span className="text-[10px] text-neutral-400 dark:text-neutral-500 font-medium">
                  Self-Hosted Suite
                </span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleCollapsed}
            title={collapsed ? 'Expand sidebar (Ctrl/Cmd+B)' : 'Collapse sidebar (Ctrl/Cmd+B)'}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition shrink-0"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={item.disabled}
                onClick={() => onSelectSection(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center ${
                  collapsed ? 'justify-center px-0 py-2.5' : 'justify-between px-3 py-2'
                } rounded-xl text-[13px] transition relative ${
                  isActive
                    ? 'bg-neutral-100 dark:bg-neutral-800/80 text-neutral-900 dark:text-white font-medium'
                    : 'text-neutral-500 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 hover:text-neutral-900 dark:hover:text-neutral-100'
                } disabled:opacity-35 disabled:pointer-events-none`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 ${
                      isActive
                        ? 'text-neutral-900 dark:text-white'
                        : 'text-neutral-400 dark:text-neutral-500'
                    }`}
                  />
                  {!collapsed && item.label}
                </span>
                {!collapsed && item.badge !== undefined && (
                  <span className="text-[11px] font-medium px-1.5 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 border border-neutral-200/80 dark:border-neutral-700/80 tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800/80">
          <div
            className={`mb-2 flex items-center ${
              collapsed ? 'justify-center' : 'justify-between px-3'
            }`}
          >
            {!collapsed && (
              <span className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500 tracking-wide uppercase">
                Documents
              </span>
            )}
            <button
              type="button"
              onClick={onUploadClick}
              title="Upload PDF"
              className="p-1 rounded-md text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          {documents.length === 0 ? (
            !collapsed && (
              <p className="px-3 text-xs text-neutral-400 dark:text-neutral-500">
                No PDFs uploaded yet
              </p>
            )
          ) : (
            <div className="space-y-0.5">
              {documents.slice(0, 8).map((doc) => {
                const selected = activeDoc?.id === doc.id;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => onSelectDocument(doc)}
                    title={collapsed ? `${doc.filename} (${doc.pageCount}p)` : undefined}
                    className={`w-full flex items-center ${
                      collapsed ? 'justify-center px-0 py-2' : 'justify-between px-3 py-1.5'
                    } rounded-lg text-xs transition ${
                      selected
                        ? 'bg-neutral-100 dark:bg-neutral-800/80 text-neutral-900 dark:text-white font-medium'
                        : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800/40 hover:text-neutral-900 dark:hover:text-neutral-100'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FolderKanban
                        className={`w-3.5 h-3.5 shrink-0 ${
                          selected
                            ? 'text-neutral-900 dark:text-white'
                            : 'text-neutral-400 dark:text-neutral-500'
                        }`}
                      />
                      {!collapsed && <span className="truncate">{doc.filename}</span>}
                    </span>
                    {!collapsed && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-neutral-400 dark:text-neutral-500 ml-2 shrink-0">
                        {doc.encrypted && <Lock className="w-2.5 h-2.5 text-amber-500" />}
                        {doc.pageCount}p
                      </span>
                    )}
                  </button>
                );
              })}
              {!collapsed && documents.length > 8 && (
                <button
                  type="button"
                  onClick={() => onSelectSection('workspace')}
                  className="w-full text-left px-3 py-1.5 text-[11px] font-medium text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition"
                >
                  View all {documents.length} PDFs →
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <div
        className={`${
          collapsed ? 'p-3' : 'p-4'
        } border-t border-neutral-100 dark:border-neutral-800/80 space-y-3`}
      >
        {!collapsed && workspacesEnabled && (
          <div className="space-y-1">
            <label
              title="Type a folder name to keep separate sets of PDFs"
              className="text-[10px] font-medium uppercase tracking-wider text-neutral-400 dark:text-neutral-500 flex items-center gap-1 px-1"
            >
              <UserCheck className="w-3 h-3" />
              Folder / Workspace
            </label>
            <input
              type="text"
              value={workspaceUser}
              onChange={(e) => onChangeWorkspaceUser(e.target.value)}
              placeholder="default"
              aria-label="Workspace user"
              className="w-full rounded-xl bg-neutral-100 dark:bg-[#0F1115] border border-neutral-200/70 dark:border-neutral-800 px-2.5 py-1.5 text-xs text-neutral-800 dark:text-neutral-200 outline-none focus:border-neutral-400 dark:focus:border-neutral-600"
            />
          </div>
        )}

        {collapsed ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={onToggleDarkMode}
              title={darkMode ? 'Switch to Light mode' : 'Switch to Dark mode'}
              className="w-full flex items-center justify-center p-2 rounded-xl bg-neutral-100 dark:bg-[#0F1115] border border-neutral-200/70 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:opacity-90 transition"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenPreferences}
              title="Preferences"
              aria-label="Preferences"
              className="w-full flex items-center justify-center p-2 rounded-xl text-neutral-500 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between bg-neutral-100 dark:bg-[#0F1115] p-1 rounded-xl border border-neutral-200/70 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => darkMode && onToggleDarkMode()}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-medium transition ${
                !darkMode
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Light
            </button>
            <button
              type="button"
              onClick={() => !darkMode && onToggleDarkMode()}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-medium transition ${
                darkMode
                  ? 'bg-[#1F222A] text-white shadow-xs'
                  : 'text-neutral-500 hover:text-neutral-900'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Dark
            </button>
          </div>
        )}

        <div
          className={`flex items-center ${
            collapsed ? 'justify-center' : 'justify-between gap-2 px-1.5 py-1'
          }`}
          title={collapsed ? 'PDF Engine Ready Locally' : undefined}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-8 h-8 rounded-full bg-[#F5F4EC] dark:bg-[#1E2028] border border-neutral-200 dark:border-neutral-700 flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-neutral-700 dark:text-amber-300" />
              {collapsed && (
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#14161B]" />
              )}
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100 truncate">
                  PDF Engine
                </div>
                <div className="text-[11px] text-neutral-400 dark:text-neutral-500 flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  Ready Locally
                </div>
              </div>
            )}
          </div>
          {!collapsed && (
            <button
              type="button"
              onClick={onOpenPreferences}
              title="Preferences & Optional Workspaces"
              aria-label="Preferences"
              className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition shrink-0"
            >
              <Settings className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
