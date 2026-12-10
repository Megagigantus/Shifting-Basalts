// Web Worker entry: builds a room's stone, gold veins and column geometry off the main thread.
// Receives { id, look, detail }, replies { id, parts, stairs } with the big typed arrays transferred,
// or { id, error } if the build threw (the Stage then builds the room itself).
import {
  buildRoomParts,
  partsForPost,
  partsTransferables,
  type StoneWorkerReply,
  type StoneWorkerRequest,
} from './stoneBuild'

const scope = self as unknown as {
  addEventListener(type: 'message', fn: (e: MessageEvent<StoneWorkerRequest>) => void): void
  postMessage(msg: StoneWorkerReply, transfer: Transferable[]): void
}

scope.addEventListener('message', (e) => {
  const { id, look, detail } = e.data
  try {
    const { parts, stairs } = partsForPost(buildRoomParts(look, detail))
    scope.postMessage({ id, parts, stairs }, partsTransferables(parts))
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) }, [])
  }
})
