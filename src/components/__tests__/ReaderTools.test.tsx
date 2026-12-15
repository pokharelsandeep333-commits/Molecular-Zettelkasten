import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { authFetchJson } from '@/lib/authFetch';
import StudyMode from '../StudyMode';
import KnowledgeGraph from '../KnowledgeGraph';
import { schedule } from '@/lib/study';

vi.mock('@/lib/authFetch', () => ({ authFetchJson: vi.fn() }));
const note = { slug: 'Courses/One', title: 'One' };
const question = { prompt: 'Capital of France?', answer: 'Paris', distractors: ['Lisbon', 'Madrid', 'Rome'], explanation: 'Paris is the capital.' };
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(() => { vi.resetAllMocks(); localStorage.clear(); });

it('navigates backlinks, search and isolated notes and opens the canonical path', async () => {
  vi.mocked(authFetchJson).mockResolvedValueOnce({ notes: [
    { ...note, links: [] },
    { slug: 'Wiki/Two', title: 'Two', links: [note.slug] },
    { slug: 'Wiki/Three', title: 'Three', links: [] },
  ] });
  const open = vi.fn();
  render(<KnowledgeGraph note={note} onOpen={open} />);
  expect(await screen.findByText('Connected notes (1)')).toBeInTheDocument();
  click('Focus Two');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Three' } });
  expect(screen.queryByRole('button', { name: 'Focus Two' })).toBeNull();
  click('Focus Three');
  expect(screen.getByText('No links to or from this note.')).toBeVisible();
  click('Open note');
  expect(open).toHaveBeenCalledWith('Wiki/Three');
});

it('generates one deck, schedules cards, persists by account and grades a quiz without regenerating', async () => {
  vi.mocked(authFetchJson).mockResolvedValueOnce({ questions: [question], model: 'gemini-4-hydrogen', truncated: false });
  const study = <StudyMode note={note} onOpen={vi.fn()} uid="a" />;
  const first = render(study);
  click('Create deck');
  await screen.findByText('Flashcards');
  click('Flashcards');
  expect(screen.queryByText('Paris')).toBeNull();
  click('Reveal answer');
  click('Got it');
  expect(screen.getByText('1 of 1 remembered')).toBeVisible();
  first.unmount();
  const second = render(study);
  expect(screen.getByText(/Next review on/)).toBeVisible();
  click('Take quiz');
  fireEvent.click(screen.getByText('Madrid'));
  expect(screen.getByText('Incorrect')).toBeVisible();
  click('See results');
  expect(screen.getByText('0 of 1 correct')).toBeVisible();
  expect(vi.mocked(authFetchJson)).toHaveBeenCalledTimes(1);
  second.unmount();
  render(<StudyMode note={note} onOpen={vi.fn()} uid="b" />);
  expect(screen.getByText('Create deck')).toBeVisible();
});

it('increases spacing, preserves early reviews and schedules missed cards again', () => {
  const first = schedule({ ...question, level: 0, due: 0 }, true, 0);
  expect(first.due).toBe(86400000);
  expect(schedule(first, false, 1000)).toEqual(first);
  const second = schedule(first, true, first.due);
  expect(second.due - first.due).toBe(3 * 86400000);
  expect(schedule(second, false, second.due)).toMatchObject({ level: 0, due: second.due + 600000 });
});
