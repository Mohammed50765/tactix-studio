import { HQ_AGENT_MAP, HQ_AGENTS } from './agents';
import { AgentId, AgentStatus, HqLanguage, WarRoomMessage } from './types';

export interface Vec2 {
  x: number;
  y: number;
}

export interface IsoCamera {
  originX: number;
  originY: number;
  tileW: number;
  tileH: number;
  zoom: number;
  panX: number;
  panY: number;
}

export type OfficeRoomId =
  | 'back_wall'
  | 'research_corner'
  | 'war_room'
  | 'writing_wing'
  | 'fadi_qa_room'
  | 'vfx_studio'
  | 'sound_booth';

export interface OfficeRoomSpec {
  id: OfficeRoomId;
  labelAr: string;
  labelEn: string;
  bounds: { x0: number; y0: number; x1: number; y1: number };
  primaryAgentId: AgentId;
  agentIds: AgentId[];
}

export interface AgentDeskSpec {
  agentId: AgentId;
  roomId: OfficeRoomId;
  deskPos: Vec2;
  seatPos: Vec2;
  meetingSeatPos: Vec2;
  facingDesk: 'ne' | 'nw' | 'se' | 'sw';
  accentColor: string;
  jacketColor: string;
  hairStyle: 'short' | 'glasses' | 'cap' | 'headset' | 'slick' | 'beard';
}

export type AgentActivityMode =
  | 'idle'
  | 'working'
  | 'walking_to_meeting'
  | 'debating'
  | 'fadi_confront_walk'
  | 'fadi_confront_speak'
  | 'fadi_return_walk'
  | 'bassel_deliver_walk'
  | 'bassel_deliver_done'
  | 'returning_to_desk';

export interface SimAgentState {
  agentId: AgentId;
  pos: Vec2;
  targetPos: Vec2;
  waypoints: Vec2[];
  facing: 'ne' | 'nw' | 'se' | 'sw';
  status: AgentStatus;
  mode: AgentActivityMode;
  walkPhase: number;
  typePhase: number;
  idlePhase: number;
  speechText: string | null;
  speechTone: 'normal' | 'debate' | 'reject' | 'approve' | 'ceo';
  lastOutputAr: string;
  lastOutputEn: string;
}

export interface OfficeSimulationState {
  timeSec: number;
  agents: Record<AgentId, SimAgentState>;
  fadiRoomGlow: 'neutral' | 'reject' | 'approve';
  fadiConfrontTimer: number; // >0 while Fadi walks out to Zain & Laith and scolds them
  officeApproveFlash: number; // 0..1 soft gold/emerald celebration pulse
  lastRejectTriggerKey: string;
  lastApproveTriggerKey: string;
  selectedAgentId: AgentId | null;
  hoveredAgentId: AgentId | null;
}

// Logical 16x12 floor coordinate space
export const OFFICE_GRID_COLS = 16;
export const OFFICE_GRID_ROWS = 12;

export const OFFICE_ROOMS: OfficeRoomSpec[] = [
  {
    id: 'research_corner',
    labelAr: 'زاوية الأبحاث والنفسية',
    labelEn: 'Research & Psychology',
    bounds: { x0: 0.4, y0: 1.6, x1: 4.9, y1: 6.7 },
    primaryAgentId: 'tariq',
    agentIds: ['tariq', 'karim'],
  },
  {
    id: 'war_room',
    labelAr: 'طاولة النقاش المركزية (War-Room)',
    labelEn: 'Central War-Room',
    bounds: { x0: 5.1, y0: 4.1, x1: 10.6, y1: 8.2 },
    primaryAgentId: 'samer',
    agentIds: [],
  },
  {
    id: 'writing_wing',
    labelAr: 'جناح الكتابة والتكتيك',
    labelEn: 'Tactics & Writing Wing',
    bounds: { x0: 5.1, y0: 0.6, x1: 11.2, y1: 3.8 },
    primaryAgentId: 'zain',
    agentIds: ['samer', 'zain', 'laith'],
  },
  {
    id: 'fadi_qa_room',
    labelAr: 'غرفة فادي الزجاجية (QA)',
    labelEn: 'QA Gatekeeper · Fadi',
    bounds: { x0: 11.7, y0: 0.6, x1: 15.6, y1: 5.4 },
    primaryAgentId: 'fadi',
    agentIds: ['fadi'],
  },
  {
    id: 'vfx_studio',
    labelAr: 'استوديو الـ 3D والـ VFX',
    labelEn: '3D & VFX Studio',
    bounds: { x0: 10.9, y0: 6.0, x1: 15.6, y1: 11.4 },
    primaryAgentId: 'omar',
    agentIds: ['omar', 'rami'],
  },
  {
    id: 'sound_booth',
    labelAr: 'كابينة الصوت المعزولة',
    labelEn: 'Soundproof Voice Booth',
    bounds: { x0: 4.5, y0: 8.6, x1: 9.8, y1: 11.5 },
    primaryAgentId: 'bassel',
    agentIds: ['bassel'],
  },
];

export const AGENT_DESK_SPECS: Record<AgentId, AgentDeskSpec> = {
  tariq: {
    agentId: 'tariq',
    roomId: 'research_corner',
    deskPos: { x: 1.5, y: 2.5 },
    seatPos: { x: 2.3, y: 2.9 },
    meetingSeatPos: { x: 6.2, y: 5.4 },
    facingDesk: 'nw',
    accentColor: '#D4AF37',
    jacketColor: '#1E2430',
    hairStyle: 'glasses',
  },
  karim: {
    agentId: 'karim',
    roomId: 'research_corner',
    deskPos: { x: 1.6, y: 5.2 },
    seatPos: { x: 2.5, y: 5.4 },
    meetingSeatPos: { x: 6.2, y: 6.8 },
    facingDesk: 'nw',
    accentColor: '#F59E0B',
    jacketColor: '#25211D',
    hairStyle: 'beard',
  },
  samer: {
    agentId: 'samer',
    roomId: 'writing_wing',
    deskPos: { x: 6.1, y: 1.5 },
    seatPos: { x: 6.3, y: 2.3 },
    meetingSeatPos: { x: 7.8, y: 4.7 },
    facingDesk: 'ne',
    accentColor: '#10B981',
    jacketColor: '#162722',
    hairStyle: 'cap',
  },
  zain: {
    agentId: 'zain',
    roomId: 'writing_wing',
    deskPos: { x: 8.2, y: 1.5 },
    seatPos: { x: 8.4, y: 2.3 },
    meetingSeatPos: { x: 9.2, y: 5.4 },
    facingDesk: 'ne',
    accentColor: '#EAB308',
    jacketColor: '#262319',
    hairStyle: 'headset',
  },
  laith: {
    agentId: 'laith',
    roomId: 'writing_wing',
    deskPos: { x: 10.1, y: 1.5 },
    seatPos: { x: 10.2, y: 2.3 },
    meetingSeatPos: { x: 9.2, y: 6.8 },
    facingDesk: 'ne',
    accentColor: '#34D399',
    jacketColor: '#182421',
    hairStyle: 'slick',
  },
  fadi: {
    agentId: 'fadi',
    roomId: 'fadi_qa_room',
    deskPos: { x: 13.7, y: 2.5 },
    seatPos: { x: 13.1, y: 3.2 },
    meetingSeatPos: { x: 9.8, y: 6.1 },
    facingDesk: 'se',
    accentColor: '#EF4444',
    jacketColor: '#2B171A',
    hairStyle: 'short',
  },
  omar: {
    agentId: 'omar',
    roomId: 'vfx_studio',
    deskPos: { x: 13.8, y: 7.4 },
    seatPos: { x: 12.9, y: 7.6 },
    meetingSeatPos: { x: 8.4, y: 7.4 },
    facingDesk: 'se',
    accentColor: '#D4AF37',
    jacketColor: '#1C2029',
    hairStyle: 'short',
  },
  rami: {
    agentId: 'rami',
    roomId: 'vfx_studio',
    deskPos: { x: 13.8, y: 9.8 },
    seatPos: { x: 12.9, y: 9.8 },
    meetingSeatPos: { x: 7.2, y: 7.4 },
    facingDesk: 'se',
    accentColor: '#F59E0B',
    jacketColor: '#231E18',
    hairStyle: 'glasses',
  },
  bassel: {
    agentId: 'bassel',
    roomId: 'sound_booth',
    deskPos: { x: 7.1, y: 10.3 },
    seatPos: { x: 7.1, y: 9.5 },
    meetingSeatPos: { x: 7.8, y: 7.5 },
    facingDesk: 'sw',
    accentColor: '#34D399',
    jacketColor: '#172326',
    hairStyle: 'headset',
  },
};

// Key studio corridor waypoints so agents navigate cleanly around glass doors & furniture
export const FADI_DOOR_WAYPOINT: Vec2 = { x: 11.4, y: 3.7 };
export const FADI_CONFRONT_POS: Vec2 = { x: 9.3, y: 3.1 };
export const SOUND_BOOTH_DOOR_WAYPOINT: Vec2 = { x: 5.0, y: 8.4 };
export const CEO_APPROVAL_WALL_POS: Vec2 = { x: 3.7, y: 1.35 };
export const CENTRAL_CORRIDOR_HUB: Vec2 = { x: 5.0, y: 4.0 };

/**
 * Projects 3D isometric office coordinates (gx, gy, gz) to 2D canvas pixels.
 * Standard 2:1 isometric diamond projection centered in the canvas.
 */
export function isoToScreen(
  gx: number,
  gy: number,
  gz: number,
  cam: IsoCamera
): Vec2 {
  const halfW = (cam.tileW * cam.zoom) * 0.5;
  const halfH = (cam.tileH * cam.zoom) * 0.5;
  const x = cam.originX + cam.panX + (gx - gy) * halfW;
  const y = cam.originY + cam.panY + (gx + gy) * halfH - gz * (cam.tileH * cam.zoom);
  return { x, y };
}

/**
 * Exact inverse projection from 2D canvas pixel coordinates back to floor (gx, gy) at gz=0.
 */
export function screenToIso(sx: number, sy: number, cam: IsoCamera): Vec2 {
  const halfW = (cam.tileW * cam.zoom) * 0.5;
  const halfH = (cam.tileH * cam.zoom) * 0.5;
  const dx = sx - (cam.originX + cam.panX);
  const dy = sy - (cam.originY + cam.panY);
  const gx = (dx / halfW + dy / halfH) * 0.5;
  const gy = (dy / halfH - dx / halfW) * 0.5;
  return { x: gx, y: gy };
}

/**
 * Computes responsive camera framing so the entire 16x12 office + back walls fit
 * cleanly inside any desktop or tablet viewport with generous breathing room.
 */
export function computeResponsiveCamera(
  canvasWidth: number,
  canvasHeight: number,
  zoom = 1,
  panX = 0,
  panY = 0
): IsoCamera {
  // Horizontal span of 16x12 isometric diamond is (16 + 12) * halfW = 28 * halfW = 14 * tileW
  // Vertical span is (16 + 12) * halfH + wallHeight (~3.2 * tileH) = 17.2 * tileH
  const tileWByWidth = (canvasWidth * 0.92) / ((OFFICE_GRID_COLS + OFFICE_GRID_ROWS) * 0.5);
  const tileHByHeight = (canvasHeight * 0.9) / ((OFFICE_GRID_COLS + OFFICE_GRID_ROWS) * 0.5 + 3.4);
  const tileW = Math.max(24, Math.min(tileWByWidth, tileHByHeight * 2));
  const tileH = tileW * 0.5;

  // Center the diamond horizontally; offset originY downward to leave space for back walls & signage
  const diamondCenterOffsetX = ((OFFICE_GRID_COLS - OFFICE_GRID_ROWS) * 0.5) * (tileW * 0.5 * zoom);
  const totalDiamondH = (OFFICE_GRID_COLS + OFFICE_GRID_ROWS) * (tileH * 0.5 * zoom);
  const wallTopMargin = 3.1 * tileH * zoom;
  const originX = canvasWidth * 0.5 - diamondCenterOffsetX;
  const originY = (canvasHeight - totalDiamondH + wallTopMargin) * 0.5;

  return {
    originX,
    originY,
    tileW,
    tileH,
    zoom,
    panX,
    panY,
  };
}

/**
 * Smooth obstacle-aware waypoint pathfinder inside the studio floor.
 * Routes Fadi through his glass door and Bassel through the sound booth door cleanly.
 */
export function computeOfficePath(
  agentId: AgentId,
  from: Vec2,
  to: Vec2
): Vec2[] {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  if (dist < 0.08) return [];

  const points: Vec2[] = [];

  // Fadi exiting or entering his glass QA office routes cleanly through his glass door
  const fromInFadi = from.x > 11.6 && from.y < 5.5;
  const toInFadi = to.x > 11.6 && to.y < 5.5;
  if (agentId === 'fadi' && fromInFadi !== toInFadi) {
    points.push({ ...FADI_DOOR_WAYPOINT });
  }

  // Bassel exiting or entering the acoustic voice booth routes through booth doorway
  const fromInBooth = from.y > 8.5 && from.x >= 4.4 && from.x <= 9.9;
  const toInBooth = to.y > 8.5 && to.x >= 4.4 && to.x <= 9.9;
  if (agentId === 'bassel' && fromInBooth !== toInBooth) {
    points.push({ ...SOUND_BOOTH_DOOR_WAYPOINT });
    if (to.y < 3.0) {
      points.push({ ...CENTRAL_CORRIDOR_HUB });
    }
  }

  // Avoid cutting straight across the central conference table when crossing long distances
  const crossesTable =
    ((from.x < 5.2 && to.x > 10.2) || (from.x > 10.2 && to.x < 5.2)) &&
    from.y > 4.2 &&
    from.y < 7.8;
  if (crossesTable) {
    points.push({ x: 8.0, y: 3.85 });
  }

  points.push({ x: to.x, y: to.y });
  return points;
}

export function createInitialOfficeSimulation(
  warRoomFeed: WarRoomMessage[] = []
): OfficeSimulationState {
  const agents = {} as Record<AgentId, SimAgentState>;

  for (const agent of HQ_AGENTS) {
    const spec = AGENT_DESK_SPECS[agent.id];
    const latestMsg = [...warRoomFeed].reverse().find((m) => m.agentId === agent.id);
    agents[agent.id] = {
      agentId: agent.id,
      pos: { ...spec.seatPos },
      targetPos: { ...spec.seatPos },
      waypoints: [],
      facing: spec.facingDesk,
      status: 'idle',
      mode: 'idle',
      walkPhase: 0,
      typePhase: 0,
      idlePhase: HQ_AGENTS.indexOf(agent) * 0.9,
      speechText: null,
      speechTone: 'normal',
      lastOutputAr: latestMsg?.textAr ?? agent.bioAr,
      lastOutputEn: latestMsg?.textEn ?? agent.bioEn,
    };
  }

  return {
    timeSec: 0,
    agents,
    fadiRoomGlow: 'neutral',
    fadiConfrontTimer: 0,
    officeApproveFlash: 0,
    lastRejectTriggerKey: '',
    lastApproveTriggerKey: '',
    selectedAgentId: null,
    hoveredAgentId: null,
  };
}

function summarizeBubble(text: string, maxChars = 44): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, maxChars - 1).trim()}…`;
}

function directionFromDelta(dx: number, dy: number, fallback: 'ne' | 'nw' | 'se' | 'sw'): 'ne' | 'nw' | 'se' | 'sw' {
  if (Math.hypot(dx, dy) < 0.01) return fallback;
  if (dx >= 0 && dy >= 0) return 'se';
  if (dx >= 0 && dy < 0) return 'ne';
  if (dx < 0 && dy >= 0) return 'sw';
  return 'nw';
}

/**
 * Pure 60fps simulation step: updates every employee's target, pathfinding movement,
 * animations (Idle, Working, Debating, Rejected walkout, Approved delivery), and speech bubbles.
 */
export function stepOfficeSimulation(
  sim: OfficeSimulationState,
  agentStatuses: Record<AgentId, AgentStatus>,
  warRoomFeed: WarRoomMessage[],
  dtSec: number,
  lang: HqLanguage
): void {
  const dt = Math.min(0.05, Math.max(0.001, dtSec));
  sim.timeSec += dt;

  // Sync latest war-room message per agent
  const latestByAgent = new Map<AgentId, WarRoomMessage>();
  for (const m of warRoomFeed) {
    latestByAgent.set(m.agentId, m);
  }
  const latestOverall = warRoomFeed.length > 0 ? warRoomFeed[warRoomFeed.length - 1] : undefined;

  // Detect fresh Fadi rejection to trigger his walkout sequence to Zain & Laith
  const fadiStatus = agentStatuses.fadi;
  const rejectTriggerKey =
    fadiStatus === 'rejected'
      ? `rej-${latestByAgent.get('fadi')?.id ?? 'active'}`
      : '';
  if (fadiStatus === 'rejected' && rejectTriggerKey !== sim.lastRejectTriggerKey) {
    sim.lastRejectTriggerKey = rejectTriggerKey;
    sim.fadiConfrontTimer = 5.4; // Walk out (~1.8s), scold (~2.2s), walk back (~1.4s)
    sim.fadiRoomGlow = 'reject';
  } else if (fadiStatus === 'approved') {
    sim.fadiRoomGlow = 'approve';
  } else if (fadiStatus === 'rejected') {
    sim.fadiRoomGlow = 'reject';
  } else if (sim.fadiConfrontTimer <= 0) {
    sim.fadiRoomGlow = 'neutral';
  }

  if (sim.fadiConfrontTimer > 0) {
    sim.fadiConfrontTimer = Math.max(0, sim.fadiConfrontTimer - dt);
  }

  // Detect fresh Bassel approval (full episode approved & delivered)
  const basselApproved = agentStatuses.bassel === 'approved';
  const approveTriggerKey = basselApproved
    ? `app-${latestByAgent.get('bassel')?.id ?? 'done'}`
    : '';
  if (basselApproved && approveTriggerKey !== sim.lastApproveTriggerKey) {
    sim.lastApproveTriggerKey = approveTriggerKey;
    sim.officeApproveFlash = 1.0;
  }
  if (sim.officeApproveFlash > 0) {
    sim.officeApproveFlash = Math.max(0, sim.officeApproveFlash - dt * 0.28);
  }

  const WALK_SPEED = 3.2; // grid tiles per second

  for (const agent of HQ_AGENTS) {
    const id = agent.id;
    const st = sim.agents[id];
    const spec = AGENT_DESK_SPECS[id];
    const nextStatus = agentStatuses[id] ?? 'idle';
    st.status = nextStatus;

    const latestMsg = latestByAgent.get(id);
    if (latestMsg) {
      st.lastOutputAr = latestMsg.textAr;
      st.lastOutputEn = latestMsg.textEn;
    }

    // Decide desired destination & speech bubble
    let desiredTarget: Vec2 = spec.seatPos;
    let desiredMode: AgentActivityMode = 'idle';
    let bubbleText: string | null = null;
    let bubbleTone: SimAgentState['speechTone'] = 'normal';

    if (id === 'fadi' && sim.fadiConfrontTimer > 0) {
      if (sim.fadiConfrontTimer > 1.8) {
        desiredTarget = FADI_CONFRONT_POS;
        desiredMode =
          Math.hypot(st.pos.x - FADI_CONFRONT_POS.x, st.pos.y - FADI_CONFRONT_POS.y) < 0.22
            ? 'fadi_confront_speak'
            : 'fadi_confront_walk';
        bubbleText =
          lang === 'en' ? 'Rejected! Fix the hook!' : 'مرفوض! عدّل الهوك فوراً';
        bubbleTone = 'reject';
      } else {
        desiredTarget = spec.seatPos;
        desiredMode = 'fadi_return_walk';
        bubbleText = lang === 'en' ? 'Need 88+/100!' : 'ما يمر تحت 88/100!';
        bubbleTone = 'reject';
      }
    } else if (id === 'bassel' && nextStatus === 'approved') {
      desiredTarget = CEO_APPROVAL_WALL_POS;
      const arrived =
        Math.hypot(st.pos.x - CEO_APPROVAL_WALL_POS.x, st.pos.y - CEO_APPROVAL_WALL_POS.y) < 0.25;
      desiredMode = arrived ? 'bassel_deliver_done' : 'bassel_deliver_walk';
      bubbleText =
        lang === 'en' ? 'Delivered to CEO Wall!' : 'تم التسليم لشاشة الـ CEO!';
      bubbleTone = 'approve';
    } else if (nextStatus === 'debating') {
      desiredTarget = spec.meetingSeatPos;
      const arrived =
        Math.hypot(st.pos.x - spec.meetingSeatPos.x, st.pos.y - spec.meetingSeatPos.y) < 0.2;
      desiredMode = arrived ? 'debating' : 'walking_to_meeting';
      const rawLine =
        latestMsg
          ? lang === 'en'
            ? latestMsg.textEn
            : latestMsg.textAr
          : lang === 'en'
            ? `${HQ_AGENT_MAP[id].nameEn} pitching angle…`
            : `${HQ_AGENT_MAP[id].nameAr} يناقش الزاوية…`;
      bubbleText = summarizeBubble(rawLine, 42);
      bubbleTone = 'debate';
    } else if (nextStatus === 'working' || nextStatus === 'reviewing') {
      desiredTarget = spec.seatPos;
      desiredMode = 'working';
      if (latestMsg && latestOverall?.agentId === id) {
        bubbleText = summarizeBubble(lang === 'en' ? latestMsg.textEn : latestMsg.textAr, 38);
        bubbleTone = latestMsg.tone;
      }
    } else if (nextStatus === 'rejected') {
      desiredTarget = spec.seatPos;
      desiredMode = 'working';
      bubbleText =
        id === 'fadi'
          ? lang === 'en'
            ? 'Rejected! Fix the hook!'
            : 'مرفوض! عدّل الهوك'
          : lang === 'en'
            ? 'Rewriting now…'
            : 'جاري التعديل الفوري…';
      bubbleTone = 'reject';
    } else {
      desiredTarget = spec.seatPos;
      desiredMode = 'idle';
      // Show subtle bubble for the very latest speaker when idle so the room feels alive
      if (latestOverall && latestOverall.agentId === id && sim.timeSec % 10 < 5.5) {
        bubbleText = summarizeBubble(
          lang === 'en' ? latestOverall.textEn : latestOverall.textAr,
          36
        );
        bubbleTone = latestOverall.tone;
      }
    }

    // Recompute waypoints only if target moved noticeably
    if (Math.hypot(desiredTarget.x - st.targetPos.x, desiredTarget.y - st.targetPos.y) > 0.12) {
      st.targetPos = { ...desiredTarget };
      st.waypoints = computeOfficePath(id, st.pos, desiredTarget);
    }

    // Advance along waypoints smoothly
    if (st.waypoints.length > 0) {
      const wp = st.waypoints[0]!;
      const dx = wp.x - st.pos.x;
      const dy = wp.y - st.pos.y;
      const dist = Math.hypot(dx, dy);
      const step = WALK_SPEED * dt;

      if (dist <= step) {
        st.pos.x = wp.x;
        st.pos.y = wp.y;
        st.waypoints.shift();
      } else {
        st.pos.x += (dx / dist) * step;
        st.pos.y += (dy / dist) * step;
        st.facing = directionFromDelta(dx, dy, st.facing);
      }
      st.walkPhase += dt * 11;
      if (desiredMode === 'idle' || desiredMode === 'working') {
        st.mode = 'returning_to_desk';
      } else {
        st.mode = desiredMode;
      }
    } else {
      st.mode = desiredMode;
      st.walkPhase = 0;
      if (desiredMode === 'debating') {
        // Face center of war-room table (7.8, 6.1)
        st.facing = directionFromDelta(7.8 - st.pos.x, 6.1 - st.pos.y, spec.facingDesk);
      } else if (desiredMode === 'fadi_confront_speak') {
        st.facing = 'ne';
      } else if (desiredMode === 'bassel_deliver_done') {
        st.facing = 'nw';
      } else {
        st.facing = spec.facingDesk;
      }
    }

    if (st.mode === 'working' || (id === 'zain' && sim.fadiConfrontTimer > 0) || (id === 'laith' && sim.fadiConfrontTimer > 0)) {
      st.typePhase += dt * 15;
    }
    st.idlePhase += dt * 2.2;
    st.speechText = bubbleText;
    st.speechTone = bubbleTone;
  }
}

/**
 * Hit-tests a canvas click/tap coordinate against all 9 characters first (sorted front-to-back),
 * then against the 6 office rooms so tapping either an employee or their room selects them cleanly.
 */
export function hitTestOffice(
  sim: OfficeSimulationState,
  screenX: number,
  screenY: number,
  cam: IsoCamera
): { type: 'agent'; agentId: AgentId } | { type: 'room'; roomId: OfficeRoomId; agentId: AgentId } | null {
  const hitRadius = Math.max(22, 26 * cam.zoom);

  // Check front-most characters first (higher gx + gy)
  const sorted = Object.values(sim.agents).sort(
    (a, b) => b.pos.x + b.pos.y - (a.pos.x + a.pos.y)
  );

  for (const ag of sorted) {
    const pt = isoToScreen(ag.pos.x, ag.pos.y, 0.55, cam);
    const dx = screenX - pt.x;
    const dy = screenY - pt.y;
    if (dx * dx + dy * dy <= hitRadius * hitRadius) {
      return { type: 'agent', agentId: ag.agentId };
    }
  }

  // Fallback: check room floor polygons
  const iso = screenToIso(screenX, screenY, cam);
  for (const room of OFFICE_ROOMS) {
    const b = room.bounds;
    if (iso.x >= b.x0 && iso.x <= b.x1 && iso.y >= b.y0 && iso.y <= b.y1) {
      return { type: 'room', roomId: room.id, agentId: room.primaryAgentId };
    }
  }

  return null;
}
