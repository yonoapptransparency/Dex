import React, { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useData } from '../../contexts/DataContextPublic';
import { cn } from '../../lib/utilsPublic';

interface TabProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  hideOnSearch?: boolean;
}

export const PlayStoreTabs = React.memo(({ activeTab, onTabChange, hideOnSearch }: TabProps) => {
  const { settings } = useData();
  const location = useLocation();
  const navigate = useNavigate();
  const activeTabRef = useRef<HTMLAnchorElement | null>(null);

  const tabs = React.useMemo(() => {
    let list = settings?.categories && settings.categories.length > 0 
      ? settings.categories 
      : ["All Apps", "Games", "Apps", "Entertainment"];
      
    if (list.length > 0 && !list.some(c => c.toLowerCase() === 'all' || c.toLowerCase() === 'all apps' || c.toLowerCase() === 'home' || c.toLowerCase() === 'apps')) {
      list = ["All Apps", ...list];
    }
    return list;
  }, [settings?.categories]);
  
  const uniqueTabs = React.useMemo(() => {
    const seen = new Set<string>();
    return tabs.filter(tab => {
      const lower = tab.toLowerCase();
      if (seen.has(lower)) return false;
      seen.add(lower);
      return true;
    });
  }, [tabs]);

  useEffect(() => {
    if (hideOnSearch || !activeTabRef.current) return;
    try {
      activeTabRef.current.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    } catch (_) {}
  }, [activeTab, hideOnSearch]);

  if (hideOnSearch) return null;
  
  const getTabHref = (tab: string): string => {
    const lower = tab.toLowerCase().trim();
    if (lower === 'all apps' || lower === 'all' || lower === 'home' || lower === 'apps') {
      return '/';
    }
    if (lower === 'categories') {
      return '/categories';
    }
    if (lower === 'top charts') {
      return '/?tab=Top%20Charts';
    }
    const slug = lower.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    return slug ? `/category/${slug}` : '/';
  };

  const currentPathLower = location.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const currentFullUrl = `${currentPathLower}${location.search || ''}`;

  return (
    <div className="mb-2.5 sticky top-[42px] xxs:top-[46px] xs:top-[50px] sm:top-16 z-40 bg-[var(--bg-primary)]/95 backdrop-blur-xs border-b border-zinc-200/70 dark:border-white/[0.07] py-1.5 sm:py-2 px-0">
      <div className="flex overflow-x-auto no-scrollbar gap-1.5 sm:gap-2">
        {uniqueTabs.map((tab) => {
          const isActive = activeTab.toLowerCase() === tab.toLowerCase();
          return (
            <a
              key={tab}
              ref={isActive ? activeTabRef : undefined}
              href={getTabHref(tab)}
              aria-current={isActive ? 'page' : undefined}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && e.button === 0) {
                  e.preventDefault();
                  onTabChange(tab);
                  const targetHref = getTabHref(tab);
                  if (targetHref.toLowerCase() !== currentFullUrl.toLowerCase()) {
                    navigate(targetHref);
                  }
                }
              }}
              className={cn(
                "whitespace-nowrap shrink-0 min-h-[34px] sm:min-h-[38px] px-3 xs:px-3.5 sm:px-4 py-1.5 text-xs sm:text-[13px] font-semibold transition-colors rounded-full border no-underline inline-flex items-center justify-center cursor-pointer",
                isActive
                  ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                  : "bg-zinc-100/90 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200/80 dark:border-white/10 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
              )}
            >
              {tab}
            </a>
          );
        })}
      </div>
    </div>
  );
});
