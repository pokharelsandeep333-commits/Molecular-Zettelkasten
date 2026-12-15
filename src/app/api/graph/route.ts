import { NextResponse } from 'next/server';
import { guard } from '@/lib/firebase-admin';
import { getNoteGraph } from '@/lib/vault';

export async function GET(request: Request) {
  const { response } = await guard(request);
  if (response) return response;
  try {
    return NextResponse.json({ notes: await getNoteGraph() });
  } catch {
    return NextResponse.json({ error: 'Could not load the knowledge graph.' }, { status: 500 });
  }
}
