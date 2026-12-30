import { useCallback, useReducer, useRef, type SetStateAction } from 'react';

import { taxonomyAdminClient, type TaxonomyStatus } from '../../api/taxonomy-admin-client';
import { statusLabels, taxonomyDeleteTypeLabel } from './taxonomyAdminLabels';
import { resolveSetStateAction } from './taxonomyStateUtils';
import {
  executeArchiveDeleteTarget,
  executeConfirmDeleteTarget,
  executePatchStatus,
  executeTogglePathSetting,
  executeToggleVisibility,
  type TaxonomyDeleteConfirm,
  type TaxonomyEntityType,
  type TaxonomyPathSettingKey,
  type TaxonomyRunFn,
  type TaxonomyStatusActionClient,
  type TaxonomyVisibilityEntityType,
} from './taxonomyStatusActionExecutor';

interface StatusActionsState {
  deleteConfirm: TaxonomyDeleteConfirm | null;
}

type StatusAction = {
  type: 'setDeleteConfirm';
  next: SetStateAction<TaxonomyDeleteConfirm | null>;
};

function reducer(state: StatusActionsState, action: StatusAction): StatusActionsState {
  return { deleteConfirm: resolveSetStateAction(state.deleteConfirm, action.next) };
}

interface UseTaxonomyStatusActionsOptions {
  selectedPathId: string | null;
  applyPathSetting: (pathId: string, key: TaxonomyPathSettingKey, value: boolean) => void;
  run: TaxonomyRunFn;
  setError: (message: string) => void;
  setNotice: (message: string) => void;
  setSelectedSubjectId: (next: string | null) => void;
  client?: TaxonomyStatusActionClient;
}

const LABELS = {
  statusLabels,
  deleteTypeLabel: taxonomyDeleteTypeLabel,
};

export function useTaxonomyStatusActions({
  selectedPathId,
  applyPathSetting,
  run,
  setError,
  setNotice,
  setSelectedSubjectId,
  client = taxonomyAdminClient,
}: UseTaxonomyStatusActionsOptions) {
  const [state, dispatch] = useReducer(reducer, { deleteConfirm: null });
  const taxonomyConfirmInFlight = useRef(false);
  const pathScope = useRef({id: selectedPathId});
  if (pathScope.current.id !== selectedPathId) pathScope.current = {id:selectedPathId};

  const setDeleteConfirm = useCallback((next: SetStateAction<TaxonomyDeleteConfirm | null>) => {
    dispatch({ type: 'setDeleteConfirm', next });
  }, []);

  const buildDeps = () => ({
    client,
    run,
    labels: LABELS,
    inFlight: taxonomyConfirmInFlight,
    deleteConfirm: state.deleteConfirm,
    setDeleteConfirm: (next: TaxonomyDeleteConfirm | null) => dispatch({ type: 'setDeleteConfirm', next }),
    setNotice,
    setSelectedSubjectId,
  });

  const patchStatus = (type: TaxonomyEntityType, id: string, status: TaxonomyStatus) =>
    executePatchStatus({ client, run, labels: LABELS }, type, id, status);

  const requestStatus = (type: TaxonomyEntityType, id: string, name: string, status: TaxonomyStatus) => {
    if (status === 'archived') {
      setError('');
      dispatch({ type: 'setDeleteConfirm', next: { open: true, type, id, name } });
      return;
    }
    void patchStatus(type, id, status);
  };

  const toggleVisibility = (type: TaxonomyVisibilityEntityType, id: string, isVisible?: boolean) =>
    executeToggleVisibility({ client, run }, type, id, isVisible);

  const togglePathSetting = (key: TaxonomyPathSettingKey, currentVal?: boolean) => {
    if (!selectedPathId) return Promise.resolve(false);
    const scope = pathScope.current;
    return executeTogglePathSetting({
      client,
      run,
      isCurrentPath: () => pathScope.current === scope,
      applyConfirmed: applyPathSetting,
    }, selectedPathId, key, currentVal);
  };

  const archiveDeleteTarget = async () => {
    await executeArchiveDeleteTarget(buildDeps());
  };
  const confirmDeleteTarget = async () => {
    await executeConfirmDeleteTarget(buildDeps());
  };

  const cancelDeleteDialog = () => {
    setError('');
    dispatch({ type: 'setDeleteConfirm', next: null });
  };

  return {
    deleteConfirm: state.deleteConfirm,
    setDeleteConfirm,
    taxonomyConfirmInFlight,
    patchStatus,
    requestStatus,
    toggleVisibility,
    togglePathSetting,
    archiveDeleteTarget,
    confirmDeleteTarget,
    cancelDeleteDialog,
  };
}
