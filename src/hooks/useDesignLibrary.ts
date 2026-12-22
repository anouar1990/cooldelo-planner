import { create } from 'zustand';
import { supabase } from '../lib/supabase';
import { sanitizePostgrestSearch } from '../lib/htmlEscape';

export interface Design {
    id: string;
    title: string;
    description: string | null;
    category: string | null;
    tags: string[];
    thumbnail_url: string | null;
    file_url?: string | null;
    file_type: string;
    file_size?: number | null;
    file_id?: string | null;
    downloads_count: number;
    created_at: string;
    updated_at: string;
}

export const DESIGN_SEARCH_DEBOUNCE_MS = 300;

export function isFreeSampleDesign(design?: Design | null): boolean {
    if (!design) return false;
    if ((design as any).is_premium === false) return true;
    return Array.isArray(design.tags) && design.tags.some((t) => String(t).toLowerCase() === 'free');
}

interface DesignLibraryState {
    designs: Design[];
    loading: boolean;
    error: string | null;
    hasMore: boolean;
    page: number;
    searchQuery: string;
    selectedCategory: string | null;
    selectedFileType: string | null;
    sortBy: 'newest' | 'downloads' | 'alphabetical';
    
    // Actions
    setSearchQuery: (query: string) => void;
    cancelPendingSearch: () => void;
    setSelectedCategory: (category: string | null) => void;
    setSelectedFileType: (type: string | null) => void;
    setSortBy: (sort: 'newest' | 'downloads' | 'alphabetical') => void;
    fetchDesigns: (reset?: boolean) => Promise<void>;
    incrementDownload: (id: string) => Promise<void>;
    bumpLocalDownloadCount: (id: string) => void;
}

// Schema-verified columns from 20260609_create_design_library.sql (omits file_url & unmigrated is_premium).
const DESIGN_CATALOG_COLUMNS =
    'id, title, description, category, tags, thumbnail_url, file_type, downloads_count, created_at, updated_at';

const ITEMS_PER_PAGE = 50;

let searchDebounceTimer: ReturnType<typeof setTimeout> | null = null;
let latestFetchSeq = 0;

function clearSearchDebounceTimer() {
    if (searchDebounceTimer !== null) {
        clearTimeout(searchDebounceTimer);
        searchDebounceTimer = null;
    }
}

export const useDesignLibrary = create<DesignLibraryState>((set, get) => ({
    designs: [],
    loading: false,
    error: null,
    hasMore: true,
    page: 0,
    searchQuery: '',
    selectedCategory: null,
    selectedFileType: null,
    sortBy: 'newest',

    setSearchQuery: (query) => {
        clearSearchDebounceTimer();
        set({ searchQuery: query, page: 0, hasMore: true });
        searchDebounceTimer = setTimeout(() => {
            searchDebounceTimer = null;
            get().fetchDesigns(true);
        }, DESIGN_SEARCH_DEBOUNCE_MS);
    },

    cancelPendingSearch: () => {
        clearSearchDebounceTimer();
    },
    
    setSelectedCategory: (category) => {
        clearSearchDebounceTimer();
        set({ selectedCategory: category, page: 0, hasMore: true });
        get().fetchDesigns(true);
    },
    
    setSelectedFileType: (type) => {
        clearSearchDebounceTimer();
        set({ selectedFileType: type, page: 0, hasMore: true });
        get().fetchDesigns(true);
    },
    
    setSortBy: (sort) => {
        clearSearchDebounceTimer();
        set({ sortBy: sort, page: 0, hasMore: true });
        get().fetchDesigns(true);
    },

    fetchDesigns: async (reset = false) => {
        const state = get();
        // Only guard incremental "Load More" calls; reset=true supersedes any older in-flight query
        if (!reset && (state.loading || !state.hasMore)) return;

        const requestSeq = ++latestFetchSeq;
        const querySnapshot = {
            searchQuery: state.searchQuery.trim(),
            selectedCategory: state.selectedCategory,
            selectedFileType: state.selectedFileType,
            sortBy: state.sortBy,
            currentPage: reset ? 0 : state.page,
        };

        set({ loading: true, error: null });

        try {
            const start = querySnapshot.currentPage * ITEMS_PER_PAGE;
            const end = start + ITEMS_PER_PAGE - 1;

            let query = supabase.from('designs').select(DESIGN_CATALOG_COLUMNS, { count: 'exact' });

            // Apply filters (sanitize search input to prevent PostgREST .or() filter injection)
            if (querySnapshot.searchQuery) {
                const safeSearch = sanitizePostgrestSearch(querySnapshot.searchQuery);
                if (safeSearch) {
                    query = query.or(
                        `title.ilike.%${safeSearch}%,tags.cs.{${safeSearch}}`
                    );
                }
            }
            if (querySnapshot.selectedCategory === '__free__') {
                query = query.contains('tags', ['free']);
            } else if (querySnapshot.selectedCategory) {
                query = query.eq('category', querySnapshot.selectedCategory);
            }
            if (querySnapshot.selectedFileType) {
                query = query.eq('file_type', querySnapshot.selectedFileType);
            }

            // Apply sorting
            switch (querySnapshot.sortBy) {
                case 'newest':
                    query = query.order('created_at', { ascending: false });
                    break;
                case 'downloads':
                    query = query.order('downloads_count', { ascending: false });
                    break;
                case 'alphabetical':
                    query = query.order('title', { ascending: true });
                    break;
            }

            // Pagination
            query = query.range(start, end);

            const { data, error, count } = await query;

            if (error) throw error;
            if (requestSeq !== latestFetchSeq) return;

            let fetchedDesigns = (data as Design[]) || [];
            const hasMore =
                count !== null
                    ? start + fetchedDesigns.length < count
                    : fetchedDesigns.length === ITEMS_PER_PAGE;

            // Pin Free Sample packs to the top row on initial browse so Free users discover them immediately
            if (
                reset &&
                !querySnapshot.selectedCategory &&
                !querySnapshot.searchQuery &&
                !querySnapshot.selectedFileType
            ) {
                const { data: freeRows } = await supabase
                    .from('designs')
                    .select(DESIGN_CATALOG_COLUMNS)
                    .contains('tags', ['free'])
                    .limit(10);
                if (requestSeq !== latestFetchSeq) return;
                if (Array.isArray(freeRows) && freeRows.length > 0) {
                    const freeIds = new Set(freeRows.map((f) => f.id));
                    fetchedDesigns = [
                        ...(freeRows as Design[]),
                        ...fetchedDesigns.filter((d) => !freeIds.has(d.id)),
                    ];
                }
            }

            set((prev) => ({
                designs: reset ? fetchedDesigns : [...prev.designs, ...fetchedDesigns],
                page: querySnapshot.currentPage + 1,
                hasMore,
                loading: false,
            }));
        } catch (err: any) {
            if (requestSeq !== latestFetchSeq) return;
            console.error('Error fetching designs:', err);
            set({ error: err.message, loading: false });
        }
    },

    bumpLocalDownloadCount: (id: string) => {
        set((state) => ({
            designs: state.designs.map((d) =>
                d.id === id ? { ...d, downloads_count: (d.downloads_count || 0) + 1 } : d
            ),
        }));
    },

    incrementDownload: async (id: string) => {
        try {
            const { data: { user } } = await supabase.auth.getUser();
            if (!user) throw new Error("Not authenticated");

            // Log the download
            await supabase.from('user_downloads').insert({
                user_id: user.id,
                design_id: id
            });

            // Increment count via RPC
            await supabase.rpc('increment_download_count', { target_design_id: id });

            // Update local state
            set((state) => ({
                designs: state.designs.map(d => 
                    d.id === id ? { ...d, downloads_count: d.downloads_count + 1 } : d
                )
            }));
        } catch (err: any) {
            console.error('Error incrementing download:', err);
        }
    }
}));
