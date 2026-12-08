import { Star, SlidersHorizontal, ChevronDown } from 'lucide-react';

interface HomeFilterBarProps {
  ratingFilter: string;
  setRatingFilter: (val: string) => void;
  sortBy: string;
  setSortBy: (val: string) => void;
  searchTerm: string;
  activeTab: string;
  totalCount?: number;
  hideHeading?: boolean;
}

export default function HomeFilterBar({
  ratingFilter,
  setRatingFilter,
  sortBy,
  setSortBy,
  searchTerm,
  activeTab,
  totalCount,
  hideHeading = false
}: HomeFilterBarProps) {
  const isCategories = activeTab.toLowerCase() === 'categories';
  if (isCategories) return null;

  const isHomeTab = activeTab.toLowerCase() === 'all apps' || 
                    activeTab.toLowerCase() === 'all' || 
                    activeTab.toLowerCase() === 'home' || 
                    activeTab.toLowerCase() === 'apps';

  const showLeftBlock = Boolean(searchTerm) || (!isHomeTab && (!hideHeading || typeof totalCount === 'number'));

  return (
    <div className={`px-0 mb-2.5 xs:mb-3.5 mt-0.5 flex flex-wrap items-center gap-2 xs:gap-3 ${showLeftBlock ? 'justify-between' : 'justify-end'}`}>
      {showLeftBlock && (
        hideHeading && !searchTerm ? (
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
            {typeof totalCount === 'number' ? `Showing ${totalCount} ${totalCount === 1 ? 'app' : 'apps'}` : ''}
          </span>
        ) : (
          <div className="flex items-baseline gap-2 min-w-0">
            <h2 className="text-base xs:text-lg font-bold text-zinc-900 dark:text-zinc-100 m-0 truncate">
              {searchTerm ? 'Search Results' : 
               activeTab.toLowerCase() === 'top charts' ? 'Top Charts' : 
               activeTab}
            </h2>
            {typeof totalCount === 'number' && (
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                · {totalCount} {totalCount === 1 ? 'app' : 'apps'}
              </span>
            )}
          </div>
        )
      )}
      <div className="flex items-center gap-2 xs:gap-2.5 flex-wrap">
        {/* Star Rating Dropdown */}
        <div className="relative">
          <label className="sr-only">Filter by Rating</label>
          <div className="flex items-center gap-1 xs:gap-1.5 bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 rounded-xl px-2.5 xs:px-3 py-1.5 min-h-[34px] text-[11px] xs:text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer select-none whitespace-nowrap">
            <span className="flex items-center gap-1">
              <Star className="w-3 h-3 xs:w-3.5 xs:h-3.5 fill-amber-400 text-amber-400 shrink-0" />
              <span>{ratingFilter === 'all' ? 'Rating: All' : `${ratingFilter}+ Stars`}</span>
            </span>
            <select
              value={ratingFilter}
              onChange={(e) => setRatingFilter(e.target.value)}
              aria-label="Filter applications by rating"
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
            >
              <option value="all" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">All Ratings</option>
              <option value="4.5" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">4.5+ ★ Superior</option>
              <option value="4.0" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">4.0+ ★ Top Rated</option>
              <option value="3.5" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">3.5+ ★ Premium</option>
              <option value="3.0" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">3.0+ ★ Standard</option>
            </select>
            <ChevronDown className="w-3 h-3 xs:w-3.5 xs:h-3.5 text-zinc-400 shrink-0" />
          </div>
        </div>

        {/* Sort By Dropdown */}
        <div className="relative">
          <label className="sr-only">Sort by Order</label>
          <div className="flex items-center gap-1 xs:gap-1.5 bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-white/10 rounded-xl px-2.5 xs:px-3 py-1.5 min-h-[34px] text-[11px] xs:text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800/80 transition-colors cursor-pointer select-none whitespace-nowrap">
            <span className="flex items-center gap-1">
              <SlidersHorizontal className="w-3 h-3 xs:w-3.5 xs:h-3.5 text-blue-500 shrink-0" />
              <span>{
                sortBy === 'default' ? 'Recommended' : 
                sortBy === 'newest' ? 'Newest First' :
                sortBy === 'rating_desc' ? 'High Rating' : 
                'Low Rating'
              }</span>
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              aria-label="Sort applications"
              className="absolute inset-0 opacity-0 cursor-pointer w-full h-full bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
            >
              <option value="default" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">Recommended</option>
              <option value="newest" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">Newest First</option>
              <option value="rating_desc" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">Rating (Highest First)</option>
              <option value="rating_asc" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100">Rating (Lowest First)</option>
            </select>
            <ChevronDown className="w-3 h-3 xs:w-3.5 xs:h-3.5 text-zinc-400 shrink-0" />
          </div>
        </div>

        {/* Clear filters if active */}
        {(ratingFilter !== 'all' || sortBy !== 'default') && (
          <button
            type="button"
            onClick={() => {
              setRatingFilter('all');
              setSortBy('default');
            }}
            className="text-[11px] xs:text-xs font-bold text-red-500 hover:text-red-600 transition-colors px-2 py-1 cursor-pointer whitespace-nowrap"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
