import { useProgress } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  Component,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { PerspectiveCamera, Vector3 } from "three";
import { CREW, CREW_SPAWN } from "@/ship3d/crew.config";
import { watchContextLoss } from "@/ship3d/contextGuard";
import {
  CAMERAS,
  ROOMS,
  exteriorShot,
  type CrewId,
  type RoomId,
} from "@/ship3d/ship.config";
import { ShipScene } from "@/ship3d/scene/ShipScene";
import { anchorPose } from "@/ship3d/scene/crew/anchorPoses";
import { useGlbReady } from "@/ship3d/scene/hull/glbStatus";
import type { InteriorVariant } from "@/ship3d/scene/interior_v2/variant";
import { anchorWorldPos } from "@/ship3d/sim/navigation";
import type { ShipWorld } from "@/ship3d/sim/scheduler";
import {
  ShipStageProvider,
  useShipStage,
} from "@/ship3d/stage/ShipStageContext";
import { WorldProvider, useShipWorld } from "@/ship3d/stage/WorldContext";

export type ExperienceShot =
  | { kind: "exterior" }
  | { kind: "cutaway" }
  | { kind: "room"; room: RoomId; camIndex?: number }
  | { kind: "follow"; crew: CrewId };

export interface ExperienceSceneProps {
  shot: ExperienceShot;
  /** The scene is a staged episode with its own world, independent of the live broadcast. */
  participants?: readonly CrewId[];
  roomForParticipants?: RoomId;
  talking?: CrewId | null;
  paused?: boolean;
  interior?: InteriorVariant;
  className?: string;
  fallback?: ReactNode;
  onReady?: () => void;
  onError?: (error?: unknown) => void;
}

const DEFAULT_PARTICIPANTS: readonly CrewId[] = [
  "lu_ye",
  "lin_zhiwan",
  "zhou_shenxing",
];
const HOLD_SECONDS = 24 * 60 * 60;

/**
 * This is presentation blocking for the authored introductory episode. Reserving
 * through sendTo keeps the normal world's anchor bookkeeping consistent; only
 * this locally owned world is moved to the destination before its first frame.
 */
function placeCrew(
  world: ShipWorld,
  crew: CrewId,
  room: RoomId,
  anchor: string,
) {
  const agent = world.byId[crew];
  const pos = anchorWorldPos(room, anchor);
  world.sendTo(agent, { room, anchor, deck: ROOMS[room].deck, pos });
  agent.room = room;
  agent.anchor = anchor;
  agent.deck = ROOMS[room].deck;
  agent.pos = { ...pos };
  agent.state = "idle";
  agent.target = null;
  agent.moving = false;
  world.setDirective(crew, { room, intent: "event" });
  world.holdCrew(crew, HOLD_SECONDS);
}

function EpisodeBlocking({
  participants,
  room,
}: {
  participants: readonly CrewId[];
  room: RoomId;
}) {
  const { world, setSnapshot } = useShipWorld();
  const { perf } = useShipStage();
  const members = participants.join(",");

  useLayoutEffect(() => {
    world.setMode("remote");
    perf.setMock(false);
    // Reset the previous blocking before applying a new chapter's cast. Every
    // crew member has a unique cabin spawn, so this also releases old seats.
    for (const crew of CREW) {
      const spawn = CREW_SPAWN[crew.id];
      placeCrew(world, crew.id, spawn.room, spawn.anchor);
    }
    const anchors = ROOMS[room].anchors;
    [...new Set(participants)].slice(0, anchors.length).forEach((id, index) => {
      placeCrew(world, id, room, anchors[index].id);
    });
    setSnapshot(world.getSnapshot());
  }, [world, perf, setSnapshot, members, room]);

  return null;
}

function ShotController({
  shot,
  talking,
}: {
  shot: ExperienceShot;
  talking: CrewId | null;
}) {
  const { api } = useShipStage();
  const room = shot.kind === "room" ? shot.room : null;
  const camIndex = shot.kind === "room" ? (shot.camIndex ?? 0) : 0;
  const crew = shot.kind === "follow" ? shot.crew : null;

  useLayoutEffect(() => {
    if (shot.kind === "room" && room) api.focusRoom(room, camIndex);
    else if (shot.kind === "follow" && crew) api.followCharacter(crew);
    else if (shot.kind === "exterior") api.focusExterior("front34");
    else api.resetView();
  }, [api, shot.kind, room, camIndex, crew]);

  useEffect(() => {
    if (talking) api.setTalking(talking, true);
    return () => {
      if (talking) api.setTalking(talking, false);
    };
  }, [api, talking]);
  return null;
}

/** Wait for geometry and two rendered frames before removing the parent's cover. */
function SceneReady({ onReady }: { onReady: () => void }) {
  const ready = useGlbReady();
  const { active } = useProgress();
  const frames = useRef(0);
  const sent = useRef(false);
  useFrame(() => {
    if (sent.current) return;
    if (!ready || active) {
      frames.current = 0;
      return;
    }
    frames.current += 1;
    if (frames.current >= 2) {
      sent.current = true;
      onReady();
    }
  });
  return null;
}

/** Normalized projection bounds; exported so framing can be verified without WebGL. */
export function actorFrame(bounds: {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}) {
  const width = Math.max(0.01, bounds.maxX - bounds.minX);
  const height = Math.max(0.01, bounds.maxY - bounds.minY);
  return {
    x: (bounds.minX + bounds.maxX) / 2,
    y: (bounds.minY + bounds.maxY) / 2,
    // Keep the full group inside the central 78% x 72% of the frame.
    zoom: Math.max(1, Math.min(2.1, 1.56 / width, 1.44 / height)),
  };
}

/**
 * The shared camera reserves space for the broadcast HUD. The experience uses
 * that space for people: alter only this canvas's projection after CameraRig
 * (priority 0), before the existing EffectComposer (priority 1). Positions,
 * directions, clipping distances, layer masks and follow shots remain intact.
 */
function ActorFraming({ participants }: { participants: readonly CrewId[] }) {
  const { state } = useShipStage();
  const { world } = useShipWorld();
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const point = useRef(new Vector3());
  const framing = useRef({ x: 0, y: 0, zoom: 1 });

  useFrame((_, dt) => {
    camera.zoom = 1;
    camera.clearViewOffset();
    if (
      state.shot.kind !== "room" ||
      !state.shot.room ||
      size.width < 1 ||
      size.height < 1
    ) {
      framing.current = { x: 0, y: 0, zoom: 1 };
      camera.updateProjectionMatrix();
      return;
    }
    camera.updateMatrixWorld();
    const bounds = {
      minX: Infinity,
      maxX: -Infinity,
      minY: Infinity,
      maxY: -Infinity,
    };
    for (const id of participants) {
      const agent = world.byId[id];
      if (agent.room !== state.shot.room) continue;
      const pose = anchorPose(agent.room, agent.anchor);
      const seat = pose.kind === "seat";
      // Include head/shoulders and the seated or standing body with a little
      // room for gesture motion. Anchor poses use the same furniture as Crew.
      for (const dx of [-0.38, 0.38])
        for (const dy of [seat ? 0.3 : 0.08, seat ? 1.45 : 1.95]) {
          point.current.set(pose.pos[0] + dx, pose.pos[1] + dy, pose.pos[2]);
          point.current.project(camera);
          if (
            !Number.isFinite(point.current.x) ||
            !Number.isFinite(point.current.y) ||
            point.current.z < -1 ||
            point.current.z > 1
          )
            continue;
          bounds.minX = Math.min(bounds.minX, point.current.x);
          bounds.maxX = Math.max(bounds.maxX, point.current.x);
          bounds.minY = Math.min(bounds.minY, point.current.y);
          bounds.maxY = Math.max(bounds.maxY, point.current.y);
        }
    }
    if (!Number.isFinite(bounds.minX)) return;
    const target = actorFrame(bounds);
    const mix = 1 - Math.exp(-5 * Math.min(dt, 0.1));
    const frame = framing.current;
    frame.x += (target.x - frame.x) * mix;
    frame.y += (target.y - frame.y) * mix;
    frame.zoom += (target.zoom - frame.zoom) * mix;
    camera.zoom = frame.zoom;
    camera.setViewOffset(
      size.width,
      size.height,
      (frame.x * frame.zoom * size.width) / 2,
      (-frame.y * frame.zoom * size.height) / 2,
      size.width,
      size.height,
    );
    camera.updateProjectionMatrix();
  }, 0.5);
  return null;
}

/**
 * A paused viewer must still be able to choose a new camera or chapter. Render
 * that transition until the existing damped camera reaches its destination,
 * then freeze again. The timer uses rendered time, so slow devices do not stop
 * halfway through a long cross-deck camera move.
 */
function FrameLoopGate({
  paused,
  ready,
  viewKey,
}: {
  paused: boolean;
  ready: boolean;
  viewKey: string;
}) {
  const setFrameloop = useThree((state) => state.setFrameloop);
  const get = useThree((state) => state.get);
  const size = useThree((state) => state.size);
  const remaining = useRef(2.5);

  useLayoutEffect(() => {
    remaining.current = 2.5;
    if (get().frameloop !== "always") setFrameloop("always");
  }, [get, setFrameloop, viewKey, size.width, size.height]);

  useLayoutEffect(() => {
    const loop =
      paused && ready && remaining.current <= 0 ? "demand" : "always";
    if (get().frameloop !== loop) setFrameloop(loop);
  }, [get, setFrameloop, paused, ready]);

  useFrame((state, dt) => {
    if (!ready) return;
    remaining.current = Math.max(0, remaining.current - Math.min(dt, 0.1));
    // Canvas.configure can reapply its always prop on a parent update; enforce
    // the paused state again after that single invalidated frame.
    if (remaining.current <= 0 && paused && state.frameloop !== "demand")
      setFrameloop("demand");
  });
  return null;
}

class SceneBoundary extends Component<
  {
    children: ReactNode;
    fallback: ReactNode;
    onError: (error: unknown) => void;
  },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    this.props.onError(error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * One responsive camera canvas for the web introduction. Its scene, crew IDs,
 * geometry and animation are the existing ship implementation. It intentionally
 * has no live socket, OBS overlays or debug globals.
 *
 * The parent can keep an image underneath until onReady, and show that same
 * image after onError. Unmount/remount the component to explicitly retry.
 */
export function ExperienceScene({
  shot,
  participants = DEFAULT_PARTICIPANTS,
  roomForParticipants = "mess",
  talking = null,
  paused = false,
  // v2 changed furniture positions without matching the existing actor anchors
  // (notably the mess round table). v1 keeps staged seated actors on their seats.
  interior = "v1",
  className,
  fallback,
  onReady,
  onError,
}: ExperienceSceneProps) {
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const callbackRef = useRef({ onReady, onError });
  callbackRef.current = { onReady, onError };
  const settled = useRef(false);
  const errorReported = useRef(false);
  const unwatch = useRef<(() => void) | null>(null);

  const reportReady = useCallback(() => {
    if (settled.current || errorReported.current) return;
    settled.current = true;
    setReady(true);
    callbackRef.current.onReady?.();
  }, []);
  const reportError = useCallback((error?: unknown) => {
    if (errorReported.current) return;
    errorReported.current = true;
    unwatch.current?.();
    unwatch.current = null;
    setFailed(true);
    callbackRef.current.onError?.(error);
  }, []);

  useEffect(() => {
    if (ready || failed) return;
    const timeout = window.setTimeout(
      () => reportError(new Error("The ship scene did not finish loading.")),
      45000,
    );
    return () => window.clearTimeout(timeout);
  }, [ready, failed, reportError]);
  useEffect(() => () => unwatch.current?.(), []);
  const viewKey = [
    shot.kind,
    shot.kind === "room"
      ? `${shot.room}/${shot.camIndex ?? 0}`
      : shot.kind === "follow"
        ? shot.crew
        : "",
    roomForParticipants,
    participants.join(","),
  ].join(":");

  const initial = exteriorShot("front34", 16 / 9);
  const unavailable =
    fallback !== undefined ? (
      fallback
    ) : (
      <div
        role="status"
        style={{
          position: "absolute",
          inset: 0,
          display: "grid",
          placeItems: "center",
          padding: 24,
          color: "#c6d0dd",
          fontSize: 14,
        }}
      >
        3D 画面暂时不可用，仍可继续阅读与选择。
      </div>
    );

  return (
    <div
      className={className}
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
      }}
      data-testid="experience-scene"
      data-ready={ready ? "true" : "false"}
    >
      {failed ? (
        unavailable
      ) : (
        <SceneBoundary onError={reportError} fallback={unavailable}>
          <ShipStageProvider
            initialLayout="landscape"
            initialMode={shot.kind === "exterior" ? "exterior" : "cutaway"}
          >
            <WorldProvider seed={612}>
              <EpisodeBlocking
                participants={participants}
                room={roomForParticipants}
              />
              <ShotController shot={shot} talking={paused ? null : talking} />
              <Canvas
                dpr={[1, 1.5]}
                frameloop="always"
                gl={{ antialias: false, powerPreference: "high-performance" }}
                camera={{
                  fov: initial.fov,
                  near: initial.near ?? CAMERAS.near,
                  far: CAMERAS.far,
                  position: initial.pos,
                }}
                onCreated={({ gl }) => {
                  gl.localClippingEnabled = true;
                  gl.toneMappingExposure = 1.12;
                  unwatch.current?.();
                  unwatch.current = watchContextLoss(
                    gl.domElement,
                    () => reportError(new Error("WebGL context was lost.")),
                    3000,
                    () => reportError(new Error("WebGL context was lost.")),
                  );
                }}
                aria-label="红船舱内三维场景"
                fallback={unavailable}
              >
                <ShipScene
                  debug={false}
                  interior={interior}
                  uiScale={0.9}
                  webExperience
                />
                <ActorFraming participants={participants} />
                <SceneReady onReady={reportReady} />
                <FrameLoopGate
                  paused={paused}
                  ready={ready}
                  viewKey={viewKey}
                />
              </Canvas>
            </WorldProvider>
          </ShipStageProvider>
        </SceneBoundary>
      )}
    </div>
  );
}

export default ExperienceScene;
