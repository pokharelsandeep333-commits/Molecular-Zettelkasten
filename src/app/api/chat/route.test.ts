// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POST } from './route';
import { readNoteBody } from '@/lib/vault';
vi.mock('@/lib/vault', () => ({ readNoteBody: vi.fn(), resolveInVault: vi.fn() }));

const { create, search } = vi.hoisted(() => ({ create: vi.fn(), search: vi.fn() }));
vi.mock('@google/genai', () => ({
  GoogleGenAI: class { interactions = { create }; },
}));
vi.mock('@/lib/firebase-admin', () => ({ guard: async () => ({}) }));
vi.mock('@/lib/semanticSearch', () => ({ performSemanticSearch: search, hitToSlug: vi.fn() }));

const models = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'];
const longInput = 'Explain how a local semantic search index can retrieve passages that are useful for answering a question.';

function post(input = longInput, model?: string) {
  return POST(new Request('http://localhost/api/chat', {
    method: 'POST',
    body: JSON.stringify({ input, model }),
  }));
}

describe('chat model routing', () => {
  beforeEach(() => {
    vi.stubEnv('GEMINI_API_KEY', 'unit-test-placeholder');
    create.mockReset();
    vi.mocked(readNoteBody).mockReset().mockResolvedValue('Only this source.');
    search.mockReset().mockResolvedValue([]);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

  function selected(body: object) {
    return POST(new Request('http://localhost/api/chat', {
      method: 'POST', body: JSON.stringify({ noteSlug: 'Courses/One', ...body }),
    }));
  }

  it('uses only the exact note, skips expansion and caps long content', async () => {
    vi.mocked(readNoteBody).mockResolvedValueOnce('x'.repeat(25000));
    create.mockResolvedValueOnce({ output_text: 'Response' });
    const response = await selected({ input: 'Explain this', model: models[1] });
    expect(await response.json()).toEqual({ text: 'Response', model: models[1], truncated: true });
    expect(readNoteBody).toHaveBeenCalledWith('Courses/One');
    expect(search).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledTimes(1);
    const params = create.mock.calls[0][0];
    expect(JSON.parse(params.input).note.content).toHaveLength(24000);
    expect(params.store).toBe(false);
  });

  it('never falls back to vault chat for a missing, hidden or invalid source', async () => {
    vi.mocked(readNoteBody).mockResolvedValue(null);
    expect((await selected({ input: 'Test' })).status).toBe(404);
    for (const noteSlug of ['../Escape', '_private/Note', '.git/config', 'a\\b', '', 'C:/Notes']) {
      expect((await selected({ mode: 'study', noteSlug })).status).toBe(400);
    }
    expect(readNoteBody).toHaveBeenCalledTimes(1);
    expect(create).not.toHaveBeenCalled();
    expect(search).not.toHaveBeenCalled();
  });

  it('generates a validated study deck with one stateless call', async () => {
    const questions = [{ prompt: 'Which source?', answer: 'This one', distractors: ['A', 'B', 'C'], explanation: 'Only this source.' }];
    create.mockResolvedValueOnce({ output_text: JSON.stringify(questions) });
    expect(await (await selected({ mode: 'study' })).json()).toEqual({ model: models[0], questions, truncated: false });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toMatchObject({
      store: false, response_format: { mime_type: 'application/json', schema: { type: 'array' } },
    });
    expect(search).not.toHaveBeenCalled();
  });

  it('rejects malformed or ambiguous quiz choices', async () => {
    for (const output_text of ['bad json', '[]', JSON.stringify([{ prompt: 'Q', answer: 'A', distractors: ['a', 'b', 'c'], explanation: 'E' }])]) {
      create.mockResolvedValueOnce({ output_text });
      expect((await selected({ mode: 'study' })).status).toBe(502);
    }
  });

  it.each(models)('uses the requested answer model %s', async model => {
    create.mockResolvedValueOnce({ output_text: 'Answer' });
    const response = await post(longInput, model);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ text: 'Answer', model });
    expect(search).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ model, input: longInput, store: false, generation_config: { max_output_tokens: 4096 } }),
      expect.objectContaining({ maxRetries: 0 }),
    );
  });

  it('defaults to Hydrogen when the caller omits the model', async () => {
    create.mockResolvedValueOnce({ output_text: 'Answer' });
    expect(await (await post()).json()).toEqual({ text: 'Answer', model: models[0] });
  });

  it('rejects unsupported models before retrieval or generation', async () => {
    expect((await post(longInput, 'gemini-4-carbon')).status).toBe(400);
    expect(create).not.toHaveBeenCalled();
    expect(search).not.toHaveBeenCalled();
  });

  it.each([[429, 429], [404, 503], [503, 503]])('returns an error after one answer attempt when Gemini returns %i', async (providerStatus, responseStatus) => {
    create.mockRejectedValueOnce({ status: providerStatus });
    const response = await post(longInput, models[1]);
    expect(response.status).toBe(responseStatus);
    expect((await response.json()).error).toContain('Gemini 3.8 Flash');
    expect(create.mock.calls.map(([params]) => params.model)).toEqual([models[1]]);
  });

  it('returns an error when the selected model reaches its deadline', async () => {
    vi.spyOn(AbortSignal, 'timeout').mockReturnValueOnce(AbortSignal.abort(new DOMException('Timed out', 'TimeoutError')));
    create.mockRejectedValueOnce(new Error('SDK aborted'));
    expect((await post()).status).toBe(503);
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][1].fetchOptions.signal.aborted).toBe(true);
  });

  it.each([400, 401, 403])('stops on permanent error %i', async status => {
    create.mockRejectedValue({ status });
    expect((await post()).status).toBe(500);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('does not treat a blocked or empty answer as a successful reply or try another model', async () => {
    create.mockResolvedValue({ output_text: null });
    expect((await post()).status).toBe(500);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('keeps short-query expansion separate from the answer model', async () => {
    create.mockResolvedValueOnce({ output_text: 'search terms' }).mockResolvedValueOnce({ output_text: 'Answer' });
    expect((await post('short query')).status).toBe(200);
    expect(search).toHaveBeenCalledWith('search terms', 3);
    expect(create.mock.calls.map(([params]) => params.model)).toEqual([models[3], models[0]]);
    expect(create.mock.calls[0][0].generation_config.max_output_tokens).toBe(64);
  });

  it('uses the original query when expansion fails and answers with the requested model', async () => {
    create.mockRejectedValueOnce({ status: 429 }).mockResolvedValueOnce({ output_text: 'Answer' });
    const response = await post('short query', models[2]);
    expect(await response.json()).toEqual({ text: 'Answer', model: models[2] });
    expect(search).toHaveBeenCalledWith('short query', 3);
    expect(create.mock.calls.map(([params]) => params.model)).toEqual([models[3], models[2]]);
  });
});
