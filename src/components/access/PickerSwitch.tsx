import { Switch } from '@clickhouse/click-ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type * as t from '@/types';
import { useLocalize } from '@/hooks';
import { updateGroupFn } from '@/server';
import { notifyError } from '@/utils';

/** Shows or hides a group in LibreChat's people picker, right from its row. */
export function PickerSwitch({ group, visibleByDefault, canManage }: t.PickerSwitchProps) {
  const localize = useLocalize();
  const queryClient = useQueryClient();

  /** Stays pending until the list is refetched, so the switch never falls back to the old value. */
  const mutation = useMutation({
    mutationFn: (visibleInPeoplePicker: boolean) =>
      updateGroupFn({ data: { id: group.id, visibleInPeoplePicker } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['groups'] }),
    onError: (err: Error) => notifyError(err.message),
  });

  const checked = mutation.isPending
    ? mutation.variables
    : (group.visibleInPeoplePicker ?? visibleByDefault);
  const followsDefault = group.visibleInPeoplePicker == null && !mutation.isPending;
  const label = localize(
    followsDefault ? 'com_access_picker_label_default' : 'com_access_picker_label',
  );

  /** A disabled switch would drop keyboard focus, so a click during a save is ignored instead. */
  const toggle = (next: boolean) => {
    if (!mutation.isPending) mutation.mutate(next);
  };

  return (
    <div className="flex shrink-0 items-center gap-2 text-xs text-(--cui-color-text-muted)">
      <span aria-hidden="true">{label}</span>
      <Switch
        checked={checked}
        onCheckedChange={toggle}
        disabled={!canManage}
        aria-busy={mutation.isPending || undefined}
        aria-label={`${label}: ${group.name}`}
      />
    </div>
  );
}
