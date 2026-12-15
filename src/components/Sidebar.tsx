import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Sliders,
  TrendingUp,
  X,
} from 'lucide-react';

export type PageId = 'executive' | 'predictive' | 'simulator';

interface SidebarProps {
  activePage: PageId;
  onSelectPage: (page: PageId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: PageId; label: string; icon: typeof BarChart3 }[] = [
  { id: 'executive', label: 'Executive Dashboard', icon: BarChart3 },
  { id: 'predictive', label: 'Predictive Analytics', icon: TrendingUp },
  { id: 'simulator', label: 'Employee Attrition Simulator', icon: Sliders },
];

export function Sidebar({
  activePage,
  onSelectPage,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const renderBrand = (showText: boolean) => (
    <div className="flex items-center gap-3 min-w-0">
      <div className="w-9 h-9 rounded-lg bg-[#FF6B00] flex items-center justify-center shrink-0">
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="text-white"
        >
          <path
            d="M12.5 2.5C12.5 2.5 18.5 7.2 18.5 13C18.5 16.59 15.59 19.5 12 19.5C8.41 19.5 5.5 16.59 5.5 13C5.5 10.4 7.1 8.1 8.6 6.7C8.4 8.5 9.4 9.9 10.7 10.2C9.9 7.8 10.7 4.7 12.5 2.5Z"
            fill="currentColor"
          />
          <path d="M5 21.5H19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </div>
      {showText && (
        <div className="min-w-0">
          <div className="font-display font-bold text-[15px] leading-tight tracking-tight text-[#171717] dark:text-[#F8F9FC] truncate">
            Forge Oil &amp; Gas
          </div>
          <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
            Workforce Intelligence
          </div>
        </div>
      )}
    </div>
  );

  const renderNav = (showLabels: boolean, isMobile = false) => (
    <nav className="flex-1 px-3 py-5 space-y-1.5" aria-label="Primary Navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activePage === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onSelectPage(item.id);
              if (isMobile) onCloseMobile();
            }}
            title={!showLabels ? item.label : undefined}
            className={`w-full flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF6B00] ${
              isActive
                ? 'bg-[#FFF0E5] text-[#FF6B00] dark:bg-[#FF6B00]/15 dark:text-[#FF8C42]'
                : 'text-neutral-600 hover:bg-neutral-100 hover:text-[#171717] dark:text-neutral-300 dark:hover:bg-neutral-800/80 dark:hover:text-white'
            } ${!showLabels ? 'justify-center px-0' : ''}`}
          >
            <Icon className="w-[18px] h-[18px] shrink-0" />
            {showLabels && <span className="truncate">{item.label}</span>}
          </button>
        );
      })}
    </nav>
  );

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 bg-white dark:bg-[#171717] border-r border-neutral-200 dark:border-neutral-800 transition-all duration-200 ${
          collapsed ? 'w-[76px]' : 'w-[264px]'
        }`}
      >
        <div className="h-16 px-4 flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800">
          {renderBrand(!collapsed)}
          {!collapsed && (
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Collapse sidebar"
              className="p-1.5 rounded-md text-neutral-500 hover:text-[#171717] hover:bg-neutral-100 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-neutral-800 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="px-3 pt-3 flex justify-center">
            <button
              type="button"
              onClick={onToggleCollapse}
              aria-label="Expand sidebar"
              className="p-2 rounded-md text-neutral-500 hover:text-[#171717] hover:bg-neutral-100 dark:text-neutral-400 dark:hover:text-white dark:hover:bg-neutral-800 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {renderNav(!collapsed)}

        {!collapsed && (
          <div className="px-4 py-4 border-t border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400 space-y-1">
            <div className="font-medium text-[#171717] dark:text-neutral-200">
              Calgary, Alberta HQ
            </div>
            <div>Synthetic demonstration dataset</div>
          </div>
        )}
      </aside>

      {/* Mobile slide-over sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[280px] max-w-[82vw] bg-white dark:bg-[#171717] h-full flex flex-col border-r border-neutral-200 dark:border-neutral-800">
            <div className="h-16 px-4 flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800">
              {renderBrand(true)}
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="p-2 rounded-md text-neutral-500 hover:text-[#171717] dark:text-neutral-400 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNav(true, true)}
            <div className="px-4 py-4 border-t border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400">
              Calgary, Alberta · Synthetic demo data
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
