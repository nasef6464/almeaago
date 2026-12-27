import { useCallback, useEffect, useReducer, useRef, type SetStateAction } from 'react';

import { contentClient } from '../../../content/api/content-client';
import type { FoundationTopicSummary } from '../../../content/api/content-types';
import type { PathsManagerSubjectTab } from '../../components/pathsManagerUrlState';
import { readScopedPages } from '../../components/readScopedPages';
import { resolveSetStateAction } from './taxonomyStateUtils';

interface FoundationWorkspaceState {
  foundationTopics: FoundationTopicSummary[];
  foundationLoading: boolean;
  foundationError: string;
  loadedScope: string;
  foundationSearch: string;
  editingFoundationTopicId: string | null;
  isCreatingFoundationTopic: boolean;
  foundationParentTopicId: string;
  expandedFoundationTopics: Set<string>;
}

type FoundationAction =
  | { type: 'patch'; patch: (prev: FoundationWorkspaceState) => Partial<FoundationWorkspaceState> }
  | { type: 'resetScope' };

const initialState: FoundationWorkspaceState = {
  foundationTopics: [],
  foundationLoading: false,
  foundationError: '',
  loadedScope: '',
  foundationSearch: '',
  editingFoundationTopicId: null,
  isCreatingFoundationTopic: false,
  foundationParentTopicId: '',
  expandedFoundationTopics: new Set(),
};

function reducer(state: FoundationWorkspaceState, action: FoundationAction): FoundationWorkspaceState {
  if (action.type === 'resetScope') {
    return {
      ...state,
      isCreatingFoundationTopic: false,
      editingFoundationTopicId: null,
      foundationParentTopicId: '',
      foundationTopics: [],
      foundationError: '',
      loadedScope: '',
      expandedFoundationTopics: new Set(),
    };
  }
  return { ...state, ...action.patch(state) };
}

export type FoundationTopicsLoader = (
  params: { pathId: string; subjectId: string; page: number; limit: number },
  signal?: AbortSignal,
) => Promise<{ items?: FoundationTopicSummary[]; hasMore?: boolean }>;

interface UseTaxonomyFoundationWorkspaceOptions {
  selectedPathId: string | null;
  selectedSubjectId: string | null;
  subjectTab: PathsManagerSubjectTab;
  foundationLoader?: FoundationTopicsLoader;
}

export function useTaxonomyFoundationWorkspace({
  selectedPathId,
  selectedSubjectId,
  subjectTab,
  foundationLoader = (params, signal) => contentClient.foundation(params, signal),
}: UseTaxonomyFoundationWorkspaceOptions) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const foundationRequest = useRef<AbortController | null>(null);
  const foundationScope = useRef('');
  const loaderRef = useRef(foundationLoader);
  loaderRef.current = foundationLoader;
  foundationScope.current = JSON.stringify([selectedPathId, selectedSubjectId]);

  const setFoundationTopics = useCallback((next: SetStateAction<FoundationTopicSummary[]>) => {
    dispatch({ type: 'patch', patch: (prev) => ({ foundationTopics: resolveSetStateAction(prev.foundationTopics, next) }) });
  }, []);
  const setFoundationLoading = useCallback((next: SetStateAction<boolean>) => {
    dispatch({ type: 'patch', patch: (prev) => ({ foundationLoading: resolveSetStateAction(prev.foundationLoading, next) }) });
  }, []);
  const setFoundationSearch = useCallback((next: SetStateAction<string>) => {
    dispatch({ type: 'patch', patch: (prev) => ({ foundationSearch: resolveSetStateAction(prev.foundationSearch, next) }) });
  }, []);
  const setEditingFoundationTopicId = useCallback((next: SetStateAction<string | null>) => {
    dispatch({ type: 'patch', patch: (prev) => ({ editingFoundationTopicId: resolveSetStateAction(prev.editingFoundationTopicId, next) }) });
  }, []);
  const setIsCreatingFoundationTopic = useCallback((next: SetStateAction<boolean>) => {
    dispatch({ type: 'patch', patch: (prev) => ({ isCreatingFoundationTopic: resolveSetStateAction(prev.isCreatingFoundationTopic, next) }) });
  }, []);
  const setFoundationParentTopicId = useCallback((next: SetStateAction<string>) => {
    dispatch({ type: 'patch', patch: (prev) => ({ foundationParentTopicId: resolveSetStateAction(prev.foundationParentTopicId, next) }) });
  }, []);
  const setExpandedFoundationTopics = useCallback((next: SetStateAction<Set<string>>) => {
    dispatch({ type: 'patch', patch: (prev) => ({ expandedFoundationTopics: resolveSetStateAction(prev.expandedFoundationTopics, next) }) });
  }, []);

  const loadSubjectFoundation = useCallback((subjectId: string, pathId: string) => {
    const scope = JSON.stringify([pathId, subjectId]);
    if (foundationScope.current !== scope) return;
    foundationRequest.current?.abort();
    const controller = new AbortController();
    foundationRequest.current = controller;
    dispatch({ type: 'patch', patch: () => ({ foundationLoading: true, foundationTopics: [], foundationError:'', loadedScope:'' }) });
    const isCurrent = () => !controller.signal.aborted && foundationRequest.current===controller && foundationScope.current === scope;
    readScopedPages(page => loaderRef.current({ pathId, subjectId, page, limit: 100 }, controller.signal),controller.signal)
      .then((items) => {
        if (!isCurrent()) return;
        if(items.some(item=>item.pathId!==pathId||item.subjectId!==subjectId)) throw new Error('الموضوعات لا تطابق المادة المحددة.');
        const mainIds = items.filter((t) => !t.parentTopicId).map((t) => t.id);
        dispatch({ type: 'patch', patch: () => ({ foundationTopics: items, loadedScope:scope, expandedFoundationTopics: new Set(mainIds) }) });
      })
      .catch((e) => {
        if (isCurrent()) dispatch({ type: 'patch', patch: () => ({ foundationTopics: [], loadedScope:scope, foundationError:e instanceof Error?e.message:'تعذر تحميل التأسيس.' }) });
      })
      .finally(() => {
        if (isCurrent()) dispatch({ type: 'patch', patch: () => ({ foundationLoading: false }) });
      });
  }, []);

  useEffect(() => {
    dispatch({ type: 'resetScope' });
  }, [selectedSubjectId, selectedPathId]);

  useEffect(() => {
    if (selectedSubjectId && selectedPathId && (subjectTab === 'foundation' || subjectTab === 'skills')) {
      loadSubjectFoundation(selectedSubjectId, selectedPathId);
    }
    return () => foundationRequest.current?.abort();
  }, [selectedSubjectId, selectedPathId, subjectTab, loadSubjectFoundation]);

  return {
    ...state,
    foundationTopics: state.loadedScope===foundationScope.current?state.foundationTopics:[],
    foundationError: state.loadedScope===foundationScope.current?state.foundationError:'',
    foundationLoading: state.foundationLoading || Boolean(selectedPathId&&selectedSubjectId&&state.loadedScope!==foundationScope.current),
    setFoundationTopics,
    setFoundationLoading,
    setFoundationSearch,
    setEditingFoundationTopicId,
    setIsCreatingFoundationTopic,
    setFoundationParentTopicId,
    setExpandedFoundationTopics,
    foundationRequest,
    foundationScope,
    loadSubjectFoundation,
  };
}
