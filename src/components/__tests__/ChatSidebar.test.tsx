import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { authFetch } from '@/lib/authFetch';
import { ChatSidebar } from '../ChatSidebar';

vi.mock('@/context/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
vi.mock('@/lib/authFetch', () => ({ authFetch: vi.fn(), authFetchJson: vi.fn() }));
vi.mock('@/lib/firestoreChat', () => ({ saveChatSessionsToCloud: vi.fn(), subscribeToChatSessions: vi.fn() }));

afterEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
});

it('keeps each note’s chat context separate from other notes and vault questions', async () => {
  vi.mocked(authFetch).mockImplementation(async () => Response.json({ text: 'Reply' }));
  const sidebar = (slug: string) => <ChatSidebar activeNoteSlug={slug} onNodeClick={vi.fn()} setIsChatVisible={vi.fn()} />;
  const { rerender } = render(sidebar('Wiki/One'));
  async function ask(n: number) {
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Question ' + n } });
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
    await waitFor(() => expect(screen.getAllByText('Reply')).toHaveLength(n));
    return JSON.parse(String(vi.mocked(authFetch).mock.calls[n - 1][1]?.body));
  }
  fireEvent.click(screen.getByText('This note'));
  expect(await ask(1)).toMatchObject({ noteSlug: 'Wiki/One', history: [] });
  rerender(sidebar('Wiki/Two'));
  expect(await ask(2)).toMatchObject({ noteSlug: 'Wiki/Two', history: [] });
  rerender(sidebar('Wiki/One'));
  expect((await ask(3)).history).toEqual([{ role: 'user', content: 'Question 1' }, { role: 'assistant', content: 'Reply' }]);
  fireEvent.click(screen.getByText('Whole vault'));
  expect((await ask(4)).history).toEqual([]);
});

it('sends the selected model and remembers both the preference and the model that replied', async () => {
  const model = 'gemini-3.6-flash';
  vi.mocked(authFetch).mockResolvedValueOnce(Response.json({ text: 'An answer from Flash.', model }));
  const sidebar = <ChatSidebar onNodeClick={vi.fn()} setIsChatVisible={vi.fn()} />;
  const { unmount } = render(sidebar);

  const picker = screen.getByRole('combobox', { name: 'Model' });
  expect(picker).toHaveValue('gemini-4-hydrogen');
  expect(screen.getAllByRole('option')).toHaveLength(4);
  fireEvent.change(picker, { target: { value: model } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Message E.D.I.T.H.' }), { target: { value: 'Explain this note.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send message' }));

  expect(authFetch).toHaveBeenCalledWith('/api/chat', expect.objectContaining({
    method: 'POST',
    body: JSON.stringify({ input: 'Explain this note.', history: [], model }),
  }));
  expect(await screen.findByText('An answer from Flash.')).toBeInTheDocument();
  expect(screen.getByText('Gemini 3.6 Flash', { selector: 'div' })).toBeInTheDocument();

  unmount();
  render(sidebar);
  expect(screen.getByRole('combobox', { name: 'Model' })).toHaveValue(model);
  expect(screen.getByText('Gemini 3.6 Flash', { selector: 'div' })).toBeInTheDocument();
});
