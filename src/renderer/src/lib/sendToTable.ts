import type { HandoutPayload } from '../types'

// Putting something from the notes in front of the table. Only ever called
// for a highlighted piece of text or a single picture — never a whole note.

export async function showOnTv(payload: HandoutPayload): Promise<{ ok: boolean; message: string }> {
  const r = await window.api.maps.pushHandout(payload)
  return r.shown
    ? { ok: true, message: 'Showing on the TV. Clear it from Maps → Scene.' }
    : { ok: false, message: 'The TV view isn’t open. Open a map and press Present first.' }
}

export async function sendToPlayers(title: string, payload: { text?: string; imagePath?: string | null }): Promise<{ ok: boolean; message: string }> {
  const r = await window.api.partySync.handout(null, { title, text: payload.text ?? '', imagePath: payload.imagePath ?? null })
  if (r.error) return { ok: false, message: r.error }
  if (r.sent === 0) return { ok: false, message: 'No players are connected right now.' }
  return { ok: true, message: `Sent to ${r.sent} player${r.sent === 1 ? '' : 's'}. It stays in their Handouts.` }
}
