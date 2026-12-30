import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { request } from '../api/client.ts';
import type { Message } from '../api/chats.ts';
import { ThemeProvider } from '../theme/ThemeProvider.tsx';
import { AppHeader } from './AppHeader.tsx';

vi.mock('../api/client.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client.ts')>();
  return { ...actual, request: vi.fn(), setAccessToken: vi.fn() };
});

const mockUser = vi.hoisted(() => ({
  email: 'student@example.com',
  hasPassword: false as boolean,
}));

vi.mock('../auth/AuthContext.tsx', () => ({
  useAuth: () => ({ user: mockUser }),
}));

describe('AppHeader export', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.mocked(request).mockReset();
    mockUser.hasPassword = false;
  });

  it('disables export when there are no messages or a reply is streaming', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    );

    const { rerender } = render(
      <ThemeProvider>
      <AppHeader
        title="New chat"
        sidebarCollapsed={false}
        onMenuClick={vi.fn()}
        onSearchClick={vi.fn()}
        messages={[]}
        busy={false}
      />
      </ThemeProvider>,
      { wrapper: MemoryRouter },
    );
    expect(screen.getByRole('button', { name: 'Export chat as Markdown' })).toBeDisabled();

    const messages: Message[] = [{ id: '1', role: 'user', content: 'Hello' }];
    rerender(
      <ThemeProvider>
        <AppHeader title="New chat" sidebarCollapsed={false} onMenuClick={vi.fn()} onSearchClick={vi.fn()} messages={messages} busy />
      </ThemeProvider>,
    );
    expect(screen.getByRole('button', { name: 'Export chat as Markdown' })).toBeDisabled();
  });

  it('downloads the current chat as Markdown and revokes the object URL', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    );
    let exportedBlob: Blob | undefined;
    const createObjectURL = vi.fn((blob: Blob) => {
      exportedBlob = blob;
      return 'blob:chat-export';
    });
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', {
      ...URL,
      createObjectURL,
      revokeObjectURL,
    });
    let downloadedName = '';
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedName = this.download;
    });
    const messages: Message[] = [
      { id: '1', role: 'user', content: 'What should I pack?' },
      { id: '2', role: 'assistant', content: 'Pack a light jacket.', toolsUsed: ['weather'] },
    ];

    render(
      <ThemeProvider>
        <AppHeader title="Trip to Kyoto" sidebarCollapsed={false} onMenuClick={vi.fn()} onSearchClick={vi.fn()} messages={messages} />
      </ThemeProvider>,
      { wrapper: MemoryRouter },
    );

    await userEvent.click(screen.getByRole('button', { name: 'Export chat as Markdown' }));

    expect(createObjectURL).toHaveBeenCalledOnce();
    const blob = exportedBlob;
    expect(blob).toBeInstanceOf(Blob);
    if (!blob) throw new Error('Export did not create a Blob');
    expect(blob.type).toBe('text/markdown');
    expect(downloadedName).toBe('trip-to-kyoto.md');
    expect(click).toHaveBeenCalledOnce();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:chat-export');
  });

  it('requires confirmation and explains reauthentication before deleting the account', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    );
    mockUser.hasPassword = true;
    const user = userEvent.setup();
    vi.mocked(request).mockRejectedValueOnce(new Error('Please verify your identity again'));
    render(
      <ThemeProvider>
        <AppHeader title="New chat" sidebarCollapsed={false} onMenuClick={vi.fn()} />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Account' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('Danger zone');
    await user.click(screen.getByRole('button', { name: 'Delete account' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('This action cannot be undone.');
    expect(screen.getByText('student@example.com')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Reauthenticate with Google' })).toHaveAttribute(
      'href',
      '/api/auth/google/reauth',
    );
    await user.type(screen.getByLabelText('Current password'), 'valid-pass-123');
    await user.click(screen.getByRole('button', { name: 'Delete account permanently' }));

    await waitFor(() =>
      expect(request).toHaveBeenCalledWith('/auth/me', {
        method: 'DELETE',
        body: JSON.stringify({ password: 'valid-pass-123' }),
      }),
    );
    expect(await screen.findByRole('alert')).toHaveTextContent('Please verify your identity again');
  });

  it('disables account deletion until a password is entered', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    );
    mockUser.hasPassword = true;

    const user = userEvent.setup();

    render(
      <ThemeProvider>
        <AppHeader title="New chat" sidebarCollapsed={false} onMenuClick={vi.fn()} />
      </ThemeProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Account' }));
    await user.click(screen.getByRole('button', { name: 'Delete account' }));

    const deleteButton = screen.getByRole('button', { name: 'Delete account permanently' });

    expect(deleteButton).toBeDisabled();

    await user.type(screen.getByLabelText('Current password'), 'valid-pass-123');

    expect(deleteButton).toBeEnabled();
  });
});

describe('AppHeader account data export', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows a busy state while exporting and downloads the JSON file', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    );
    let resolveFetch!: (value: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const createObjectURL = vi.fn(() => 'blob:account-export');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
    let downloadedName = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      downloadedName = this.download;
    });

    render(
      <ThemeProvider>
        <AppHeader
          title="New chat"
          sidebarCollapsed={false}
          onMenuClick={vi.fn()}
          onSearchClick={vi.fn()}
        />
      </ThemeProvider>,
      { wrapper: MemoryRouter },
    );

    const exportPromise = userEvent.click(screen.getByRole('button', { name: 'Export my data' }));

    const busyButton = await screen.findByRole('button', { name: 'Exporting…' });
    expect(busyButton).toBeDisabled();

    resolveFetch(
      new Response('{"user":{},"chats":[]}', {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Content-Disposition': 'attachment; filename="quietchat-export-2026-12-23.json"',
        },
      }),
    );
    await exportPromise;

    expect(downloadedName).toBe('quietchat-export-2026-12-23.json');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:account-export');
    expect(screen.getByRole('button', { name: 'Export my data' })).toBeEnabled();
  });

  it('shows an error message when exporting fails', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ success: false, message: 'Export failed', error: { code: 'ERR', details: [] } }),
            {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            },
          ),
      ),
    );

    render(
      <ThemeProvider>
        <AppHeader
          title="New chat"
          sidebarCollapsed={false}
          onMenuClick={vi.fn()}
          onSearchClick={vi.fn()}
        />
      </ThemeProvider>,
      { wrapper: MemoryRouter },
    );

    await userEvent.click(screen.getByRole('button', { name: 'Export my data' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Export failed');
  });
});
