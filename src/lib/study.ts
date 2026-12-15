import { z } from 'zod';
import { CHAT_MODELS } from './chatModels';

const answer = z.string().trim().min(1).max(350);
const question = z.object({
  prompt: z.string().trim().min(1).max(500),
  answer,
  distractors: z.array(answer).length(3),
  explanation: z.string().trim().min(1).max(600),
}).refine(item => new Set([item.answer, ...item.distractors].map(s => s.toLowerCase())).size === 4);

export const studyQuestions = z.array(question).min(1).max(6);
export type Question = z.infer<typeof question>;

const card = question.safeExtend({
  due: z.number().nonnegative(),
  level: z.number().int().min(0).max(5),
});
export const librarySchema = z.array(z.object({
  slug: z.string(),
  title: z.string(),
  model: z.enum(CHAT_MODELS),
  truncated: z.boolean(),
  cards: z.array(card).min(1).max(6),
}));
export type Deck = z.infer<typeof librarySchema>[number];
export type Card = Deck['cards'][number];

const days = [0, 1, 3, 7, 14, 30];
export function schedule(card: Card, remembered: boolean, now: number): Card {
  if (card.due > now) return card; // Extra practice leaves the schedule intact.
  const level = remembered ? Math.min(card.level + 1, days.length - 1) : 0;
  return { ...card, level, due: now + (remembered ? days[level] * 86_400_000 : 600_000) };
}

export function optionsFor(card: Question) {
  const options = [card.answer, ...card.distractors];
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }
  return options;
}
