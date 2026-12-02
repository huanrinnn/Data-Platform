/**
 * Minimal Server-Sent-Events splitter.
 *
 * The AI service streams `data:<json>\n\n` frames (Spring's
 * `MediaType.TEXT_EVENT_STREAM_VALUE`). `fetch` hands us arbitrary chunks, so a
 * frame can be split across two chunks or arrive two-per-chunk. This helper
 * keeps the trailing partial frame in `carry` and returns the complete ones.
 *
 * Kept pure so it can be unit tested without a network.
 */
export interface SseChunkResult {
  /** Complete event payloads, already stripped of the `data:` prefix */
  events: string[]
  /** Trailing incomplete frame to prepend to the next chunk */
  carry: string
}

export function consumeSse(chunk: string, carry = ''): SseChunkResult {
  const text = carry + chunk
  // A frame ends with a blank line (\n\n or \r\n\r\n)
  const blocks = text.split(/\r?\n\r?\n/)
  const rest = blocks.pop() ?? ''
  const events: string[] = []
  for (const block of blocks) {
    const payload = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''))
      .join('\n')
    if (payload.trim().length > 0) events.push(payload)
  }
  return { events, carry: rest }
}

/** Split a completed `data:` payload into the JSON the UI cares about. */
export interface AiStreamFrame {
  code: number
  msg?: string
  data?: {
    send?: AiStreamMessage | null
    receive?: AiStreamMessage | null
  }
}

export interface AiStreamMessage {
  id?: number | null
  type?: string
  replyType?: string | null
  content?: string
  createTime?: string | null
}

export function parseStreamFrame(payload: string): AiStreamFrame | null {
  try {
    const parsed = JSON.parse(payload) as AiStreamFrame
    return typeof parsed?.code === 'number' ? parsed : null
  } catch {
    return null
  }
}
