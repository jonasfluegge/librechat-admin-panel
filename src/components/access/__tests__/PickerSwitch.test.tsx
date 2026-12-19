import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { apiFetch } from '@/server/utils/api';
import { GroupsTab } from '../GroupsTab';
import { notifyError } from '@/utils';

const access = vi.hoisted(() => ({ canManage: true }));

vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    handler: (fn: (...args: never[]) => unknown) => fn,
    validator: () => ({ handler: (fn: (...args: never[]) => unknown) => fn }),
  }),
}));

vi.mock('@/server/utils/api', () => ({
  apiFetch: vi.fn(),
  extractApiError: async () => {
    throw new Error('refused');
  },
}));

vi.mock('@/server', () => vi.importActual('@/server/groups'));

vi.mock('@/utils', async () => ({
  ...(await vi.importActual<typeof import('@/utils')>('@/utils')),
  notifyError: vi.fn(),
}));

vi.mock('@/hooks', async () => ({
  useLocalize: () => (key: string) => key,
  useCapabilities: () => ({ hasCapability: () => access.canManage }),
  useRefreshScopes: () => vi.fn(),
  useClearButtonLabel: vi.fn(),
  useReturnFocus: (await vi.importActual<typeof import('@/hooks/dialogs')>('@/hooks/dialogs'))
    .useReturnFocus,
  useAnnouncement: (
    await vi.importActual<typeof import('@/hooks/useAnnouncement')>('@/hooks/useAnnouncement')
  ).useAnnouncement,
}));

interface Backend {
  setting?: boolean | null;
  visibleByDefault?: boolean;
  refuse?: boolean;
}

/** Serves one group and applies the PATCH sent to it, like LibreChat's admin API. */
function serve({ setting, visibleByDefault, refuse }: Backend) {
  let stored = setting;
  const sent: string[] = [];
  vi.mocked(apiFetch).mockImplementation(async (_path, init) => {
    const group = () => ({
      _id: 'g1',
      name: 'Engineering',
      source: 'entra',
      visibleInPeoplePicker: stored,
    });
    if (init?.method !== 'PATCH') {
      const list = { groups: [group()], total: 1, groupsVisibleByDefault: visibleByDefault };
      return new Response(JSON.stringify(list), { status: 200 });
    }
    sent.push(String(init.body));
    if (refuse) return new Response('{}', { status: 500 });
    stored = JSON.parse(String(init.body)).visibleInPeoplePicker;
    return new Response(JSON.stringify({ group: group() }), { status: 200 });
  });
  return sent;
}

async function open(backend: Backend) {
  const sent = serve(backend);
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <GroupsTab onCreateGroup={vi.fn()} />
    </QueryClientProvider>,
  );
  await screen.findByText('Engineering');
  return sent;
}

const NAME = /^com_access_picker_label(_default)?: Engineering$/;

describe('PickerSwitch', () => {
  beforeEach(() => {
    access.canManage = true;
    vi.mocked(notifyError).mockReset();
  });

  it.each([
    [undefined, true, true],
    [null, false, false],
    [true, false, true],
    [false, true, false],
  ])('shows setting %s with default %s as %s', async (setting, visibleByDefault, checked) => {
    await open({ setting, visibleByDefault });
    const label = setting == null ? 'com_access_picker_label_default' : 'com_access_picker_label';
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: `${label}: Engineering` })).toHaveAttribute(
      'aria-checked',
      String(checked),
    );
  });

  it('saves only the setting and shows the stored value', async () => {
    const sent = await open({ visibleByDefault: false });
    fireEvent.click(screen.getByRole('switch', { name: NAME }));
    await waitFor(() => expect(screen.getByRole('switch', { name: NAME })).toBeChecked());
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: NAME })).not.toHaveAttribute('aria-busy'),
    );
    expect(sent).toEqual([JSON.stringify({ visibleInPeoplePicker: true })]);
    expect(screen.getByRole('switch', { name: NAME })).toBeChecked();
    expect(screen.queryByText('com_access_picker_label_default')).not.toBeInTheDocument();
  });

  it('returns to the stored value and reports a refused change', async () => {
    await open({ setting: true, visibleByDefault: true, refuse: true });
    fireEvent.click(screen.getByRole('switch', { name: NAME }));
    await waitFor(() => expect(notifyError).toHaveBeenCalledWith('refused'));
    expect(screen.getByRole('switch', { name: NAME })).toBeChecked();
  });

  it('is absent when LibreChat does not support the setting', async () => {
    await open({});
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });

  it('is disabled without manage:groups', async () => {
    access.canManage = false;
    await open({ visibleByDefault: true });
    expect(screen.getByRole('switch', { name: NAME })).toBeDisabled();
  });
});
