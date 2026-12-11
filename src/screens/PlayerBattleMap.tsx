// Player screen: the shared battle map, built only from the player view
// (run.roomView.map), so nothing hidden ever reaches it. A player can move
// only their own characters' tokens (and summons); the DM's "view as player"
// preview moves nothing.
import type { RunState } from '../model/run'
import { moveToken, roomKeyOf, useTokens } from '../runStore'
import { artUrl } from '../art'
import { playSound } from '../moments/audio'
import { roomSizeOf } from '../moments/soundDesign'
import { inPhase, mapPhase } from '../rules/battleMap'
import { falseWallSquare, roomLook } from '../rules/map3dLook'
import { Fallback2dNote, LazyMap3D, MapViewSwitch } from '../map3d/switch'
import { useMapView } from '../map3d/mapView'
import { BattleBoard, type BattleBoardProps } from './BattleBoard'
import { playerBoardPieces, spotAfterMove, tokenOwner, useLooks } from './mapPieces'
import { Grid3x3 } from 'lucide-react'
import { Panel } from '../ui/Panel'
import { Pill } from '../ui/Pill'

interface Props {
  state: RunState
  /** The characters this viewer owns in the run. */
  myIds: string[]
  readOnly: boolean
  /** The help line under the map (off on the shared table display). */
  showNote?: boolean
  /** Overrides the CSS max-width on the board so the table display can size it to the viewport. */
  boardMaxWidth?: string
  /** Show column letters and row numbers along the top and left edges (off on phones, optional on TV). */
  labels?: boolean
}

export function PlayerBattleMap({ state, myIds, readOnly, showNote = true, boardMaxWidth, labels = false }: Props) {
  const { run } = state
  const view = run.roomView
  const tokens = useTokens(run.id)
  const looks = useLooks()
  const mapView = useMapView()
  const map = view?.map ?? null
  if (!view || !map) return null

  const roomKey = roomKeyOf(view)
  const mine = (id: string) => myIds.includes(id)
  const phase = mapPhase(map, Boolean(view.bossBloodied))
  const mapArt = map.arena
    ? ((phase === 2 ? artUrl('arenas', `${map.arena}-phase-2`) : null) ?? artUrl('arenas', map.arena))
    : artUrl('maps', view.shape)

  const pieces = playerBoardPieces({ state, myIds, readOnly, tokens, looks })

  // The 2D/3D switch shows on every player map (phones included) once the
  // device has the 3D flag; mapView.view is always '2d' without it.
  const showSwitch = mapView.enabled
  const is3d = mapView.view === '3d'

  const boardProps: BattleBoardProps = {
    squares: map.squares,
    entrance: map.entrance,
    door: map.door,
    areas: (map.areas ?? []).filter((a) => inPhase(a, phase)),
    mapArt,
    flipArt: Boolean(map.flipped),
    lighting: view.lighting,
    labels,
    pieces,
    templates: view.templates ?? [],
    busy: false,
    ringWidth: view.ring?.width ?? 0,
    style: boardMaxWidth ? { maxWidth: boardMaxWidth } : undefined,
    onMove: (key, x, y) => {
      const owner = tokenOwner(key)
      if (readOnly || !owner || !mine(owner)) return
      playSound('tokenStep', { room: roomSizeOf(view) })
      moveToken(run.id, owner, spotAfterMove(pieces, key, x, y), roomKey).catch((e) => console.error('Could not move your token', e))
    },
  }

  return (
    <Panel
      tone={map.arena ? 'rose' : 'sky'}
      icon={<Grid3x3 size={15} />}
      title={
        <>
          {map.arena ? 'Boss arena' : 'Battle map'}
          <span className="font-normal text-stone-400">
            {map.squares} × {map.squares} ({map.squares * 5} ft)
          </span>
          {typeof view.round === 'number' && <Pill>Round {view.round}</Pill>}
          {view.ring && view.ring.width > 0 && <Pill tone="rose">Ring {view.ring.width * 5} ft</Pill>}
        </>
      }
      actions={showSwitch ? <MapViewSwitch view={mapView.view} onChange={mapView.setView} /> : undefined}
    >
      {is3d ? (
        <LazyMap3D
          {...boardProps}
          look={roomLook(view, run.id)}
          exitState={{ trueExit: view.trueExit, revealed: view.trueExit !== null, dm: false }}
          falseWall={falseWallSquare(view)}
          round={view.round ?? null}
          shiftStamp={view.shiftStamp ?? null}
          stepStamp={view.stepStamp ?? null}
          sprung={view.sprung ?? []}
          onFallback2d={mapView.fallBackTo2d}
        />
      ) : (
        <BattleBoard {...boardProps} />
      )}
      {mapView.fallback2d && <Fallback2dNote onRetry={mapView.retry3d} />}
      {showNote && (
        <p className="m-0 text-[0.6875rem] text-stone-500">
          {readOnly
            ? 'Preview: tokens can\'t be moved here.'
            : myIds.length
              ? 'Drag your tokens (gold outline) and summons, or select one and use the arrow keys.'
              : 'The party\'s battle map.'}
        </p>
      )}
    </Panel>
  )
}
