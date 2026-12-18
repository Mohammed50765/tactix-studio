import {
  AnimationCategory,
  AnimationContactEvent,
  AnimationOriginType,
  HumanLocomotionState,
} from './types';

export interface CmuMocapClipSpec {
  clipName: string;
  url: string;
  category: AnimationCategory;
  originType: AnimationOriginType;
  mappedState: HumanLocomotionState | 'custom';
  loop: boolean;
  sourceLabel: string;
  licenseLabel: string;
  referenceSpeedMps: number;
  contactEvents: AnimationContactEvent[];
  mirrorLeftRight?: boolean;
  descriptionEn: string;
}

export interface UnavailableAnimationGap {
  category: AnimationCategory;
  actionName: string;
  reason: string;
}

/**
 * The verified CMU soccer strike BVH has 42 frames at 30 Hz; its measured contact marker
 * is frame 26 of the 41-frame interval. Used by the autonomous director to line keeper
 * and defender contact windows up with the actual shot release instead of beat percentages.
 */
export const CMU_SOCCER_KICK_CONTACT_DELAY_SEC = 26 * 0.033333;

/**
 * Verified CMU Graphics Lab Optical Motion Capture BVH catalog (stored locally under /public/assets/human-motion/cmu/).
 * Every entry is genuine optical mocap (CMU + Bruce Hahn cgspeed unrestricted BVH release) — never procedural.
 */
export const VERIFIED_CMU_MOCAP_CLIPS: CmuMocapClipSpec[] = [
  {
    clipName: 'CMU_Soccer_Kick',
    url: '/assets/human-motion/cmu/cmu_10_03_soccer_kick.bvh',
    category: 'football-attack',
    originType: 'optical-mocap',
    mappedState: 'kick',
    loop: false,
    sourceLabel: 'CMU Mocap Subject #10 Trial 03 (Optical Mocap)',
    licenseLabel: 'CMU Unrestricted / cgspeed BVH',
    referenceSpeedMps: 0,
    contactEvents: [
      {
        id: 'cmu_kick_strike',
        type: 'shot-release',
        normalizedTime: 0.634,
        foot: 'right',
        note: 'Measured peak right thigh+knee whip frame (26/41)',
      },
    ],
    descriptionEn: 'Genuine optical mocap soccer instep kick (right foot) with approach and follow-through.',
  },
  {
    clipName: 'CMU_Soccer_Kick_Left',
    url: '/assets/human-motion/cmu/cmu_10_03_soccer_kick.bvh',
    category: 'football-attack',
    originType: 'optical-mocap',
    mappedState: 'kick',
    loop: false,
    mirrorLeftRight: true,
    sourceLabel: 'CMU Mocap Subject #10 Trial 03 (Sagittal Left-Foot Mirror)',
    licenseLabel: 'CMU Unrestricted / cgspeed BVH',
    referenceSpeedMps: 0,
    contactEvents: [
      {
        id: 'cmu_kick_left_strike',
        type: 'shot-release',
        normalizedTime: 0.634,
        foot: 'left',
        note: 'Sagittal mirror of CMU #10 Trial 03 for left-footed instep strikes',
      },
    ],
    descriptionEn: 'Sagittal-mirrored optical mocap soccer instep kick (left foot).',
  },
  {
    clipName: 'CMU_Soccer_Pass',
    url: '/assets/human-motion/cmu/cmu_10_05_soccer_pass_kick.bvh',
    category: 'football-attack',
    originType: 'optical-mocap',
    mappedState: 'pass',
    loop: false,
    sourceLabel: 'CMU Subject #10 Trial 05 — recorded soccer-ball kick; adapted by MAYDAN for pass contact',
    licenseLabel: 'CMU Unrestricted / cgspeed BVH',
    referenceSpeedMps: 0,
    contactEvents: [
      {
        id: 'cmu_pass_strike',
        type: 'pass-release',
        normalizedTime: 0.447,
        foot: 'right',
        note: 'MAYDAN pass-contact timing adapted from the recorded kick sequence; not a CMU pass annotation.',
      },
    ],
    descriptionEn: 'Genuine CMU optical soccer-ball kick (right foot); reused as a pass-contact animation, not a separately recorded pass technique.',
  },
  {
    clipName: 'CMU_Soccer_Pass_Left',
    url: '/assets/human-motion/cmu/cmu_10_05_soccer_pass_kick.bvh',
    category: 'football-attack',
    originType: 'optical-mocap',
    mappedState: 'pass',
    loop: false,
    mirrorLeftRight: true,
    sourceLabel: 'CMU Subject #10 Trial 05 — mirrored recorded soccer-ball kick; adapted by MAYDAN for pass contact',
    licenseLabel: 'CMU Unrestricted / cgspeed BVH',
    referenceSpeedMps: 0,
    contactEvents: [
      {
        id: 'cmu_pass_left_strike',
        type: 'pass-release',
        normalizedTime: 0.447,
        foot: 'left',
        note: 'Mirrored MAYDAN pass-contact timing adapted from the recorded kick sequence; not a CMU pass annotation.',
      },
    ],
    descriptionEn: 'Sagittal-mirrored CMU optical soccer-ball kick; reused for left-foot pass contact, not a separately recorded pass technique.',
  },
  {
    clipName: 'CMU_Turn_Left',
    url: '/assets/human-motion/cmu/cmu_134_06_turn_left.bvh',
    category: 'locomotion',
    originType: 'optical-mocap',
    mappedState: 'turn_left',
    loop: true,
    sourceLabel: 'CMU Mocap Subject #134 Trial 06 (Optical Mocap)',
    licenseLabel: 'CMU Unrestricted / cgspeed BVH',
    referenceSpeedMps: 1.55,
    contactEvents: [
      { id: 'cmu_turn_l_plant', type: 'left-foot-plant', normalizedTime: 0.35, foot: 'left' },
    ],
    descriptionEn: 'Genuine optical mocap athletic push-turn left.',
  },
  {
    clipName: 'CMU_Turn_Right',
    url: '/assets/human-motion/cmu/cmu_134_08_turn_right.bvh',
    category: 'locomotion',
    originType: 'optical-mocap',
    mappedState: 'turn_right',
    loop: true,
    sourceLabel: 'CMU Mocap Subject #134 Trial 08 (Optical Mocap)',
    licenseLabel: 'CMU Unrestricted / cgspeed BVH',
    referenceSpeedMps: 1.55,
    contactEvents: [
      { id: 'cmu_turn_r_plant', type: 'right-foot-plant', normalizedTime: 0.35, foot: 'right' },
    ],
    descriptionEn: 'Genuine optical mocap athletic push-turn right.',
  },
  {
    clipName: 'CMU_Lateral_Shuffle',
    url: '/assets/human-motion/cmu/cmu_141_33_sideways_shuffle.bvh',
    category: 'football-defense',
    originType: 'optical-mocap',
    mappedState: 'strafe_left',
    loop: true,
    sourceLabel: 'CMU Mocap Subject #141 Trial 33 (Optical Mocap)',
    licenseLabel: 'CMU Unrestricted / cgspeed BVH',
    referenceSpeedMps: 2.65,
    contactEvents: [
      { id: 'cmu_shuf_l', type: 'left-foot-plant', normalizedTime: 0.25, foot: 'left' },
      { id: 'cmu_shuf_r', type: 'right-foot-plant', normalizedTime: 0.72, foot: 'right' },
    ],
    descriptionEn: 'Genuine optical mocap foot-to-foot lateral defensive shuffle (leftward).',
  },
  {
    clipName: 'CMU_Lateral_Shuffle_Right',
    url: '/assets/human-motion/cmu/cmu_141_33_sideways_shuffle.bvh',
    category: 'football-defense',
    originType: 'optical-mocap',
    mappedState: 'strafe_right',
    loop: true,
    mirrorLeftRight: true,
    sourceLabel: 'CMU Mocap Subject #141 Trial 33 (Sagittal Right Mirror)',
    licenseLabel: 'CMU Unrestricted / cgspeed BVH',
    referenceSpeedMps: 2.65,
    contactEvents: [
      { id: 'cmu_shuf_r_lead', type: 'right-foot-plant', normalizedTime: 0.25, foot: 'right' },
      { id: 'cmu_shuf_l_trail', type: 'left-foot-plant', normalizedTime: 0.72, foot: 'left' },
    ],
    descriptionEn: 'Sagittal-mirrored optical mocap foot-to-foot lateral defensive shuffle (rightward).',
  },
  {
    clipName: 'CMU_Run_To_Stop',
    url: '/assets/human-motion/cmu/cmu_143_02_run_to_stop.bvh',
    category: 'locomotion',
    originType: 'optical-mocap',
    mappedState: 'brake',
    loop: false,
    sourceLabel: 'CMU Mocap Subject #143 Trial 02 (Optical Mocap)',
    licenseLabel: 'CMU Unrestricted / cgspeed BVH',
    referenceSpeedMps: 0,
    contactEvents: [
      { id: 'cmu_brake_plant', type: 'both' === 'both' ? 'right-foot-plant' : 'left-foot-plant', normalizedTime: 0.48, foot: 'right' },
    ],
    descriptionEn: 'Genuine optical mocap run-to-stop braking and weight transfer.',
  },
  {
    clipName: 'CMU_Walk_Backward',
    url: '/assets/human-motion/cmu/cmu_143_39_walk_backward.bvh',
    category: 'football-defense',
    originType: 'optical-mocap',
    mappedState: 'backward',
    loop: true,
    sourceLabel: 'CMU Mocap Subject #143 Trial 39 (Optical Mocap)',
    licenseLabel: 'CMU Unrestricted / cgspeed BVH',
    referenceSpeedMps: 1.85,
    contactEvents: [
      { id: 'cmu_back_l', type: 'left-foot-plant', normalizedTime: 0.24, foot: 'left' },
      { id: 'cmu_back_r', type: 'right-foot-plant', normalizedTime: 0.74, foot: 'right' },
    ],
    descriptionEn: 'Genuine optical mocap backward recovery backpedal.',
  },
];

/**
 * Default configurable contact-time markers for non-CMU clips (Quaternius UAL, Xbot native, Procedural).
 */
export function getDefaultContactEventsForClip(
  clipName: string,
  mappedState: HumanLocomotionState | 'custom'
): AnimationContactEvent[] {
  const cmu = VERIFIED_CMU_MOCAP_CLIPS.find((c) => c.clipName === clipName);
  if (cmu) return cmu.contactEvents;

  if (mappedState === 'kick') {
    return [{ id: `${clipName}_shot`, type: 'shot-release', normalizedTime: 0.48, foot: 'right' }];
  }
  if (mappedState === 'pass') {
    return [{ id: `${clipName}_pass`, type: 'pass-release', normalizedTime: 0.45, foot: 'right' }];
  }
  if (mappedState === 'receive') {
    return [{ id: `${clipName}_trap`, type: 'ball-trap', normalizedTime: 0.42, foot: 'right' }];
  }
  if (mappedState === 'walk' || mappedState === 'jog' || mappedState === 'sprint') {
    return [
      { id: `${clipName}_l_plant`, type: 'left-foot-plant', normalizedTime: 0.18, foot: 'left' },
      { id: `${clipName}_r_plant`, type: 'right-foot-plant', normalizedTime: 0.68, foot: 'right' },
    ];
  }
  return [];
}

/**
 * Honest unavailability record for requested football actions without a verified free CC0/MIT/unrestricted mocap asset.
 */
export const UNAVAILABLE_FREE_MOCAP_GAPS: UnavailableAnimationGap[] = [
  {
    category: 'football-attack',
    actionName: 'Diving / Aerial Header',
    reason: 'Not present in verified CMU BVH soccer trials or Quaternius CC0 UAL; Mixamo requires Adobe login.',
  },
  {
    category: 'football-attack',
    actionName: 'Acrobatic Bicycle / Overhead Kick',
    reason: 'Requires specialized full-body acrobatics mocap not available in verified free CC0/CMU assets.',
  },
  {
    category: 'football-defense',
    actionName: 'Sliding Tackle / Standing Lunge Tackle',
    reason: 'Not present in verified free CC0/CMU football datasets; standing defensive jockey, lateral shuffle L/R, pressing, interception, and backward recovery are provided.',
  },
  {
    category: 'recovery',
    actionName: 'Diving Goalkeeper Save & Ground Fall Recovery',
    reason: 'Not present in verified free CC0/CMU football datasets; upright jump/landing (`Jump_Start`/`Jump_Loop`/`Jump_Land`) and recovery sprints are provided.',
  },
];
