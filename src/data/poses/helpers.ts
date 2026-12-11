import type {
  Pose, PoseCategory, BodyDirection, HeadDirection, SceneId, StyleId,
  CameraPosition, ShotType, Difficulty, ArmShape, LegShape,
} from '@/types/content';

export const ALL_SCENES: SceneId[] = [
  'cafe', 'restaurant', 'beach', 'flowers', 'park', 'street',
  'night', 'hotel', 'landmark', 'home', 'mall', 'forest',
];
export const INDOOR: SceneId[] = ['cafe', 'restaurant', 'hotel', 'home', 'mall'];
export const OUTDOOR: SceneId[] = ['beach', 'flowers', 'park', 'street', 'night', 'landmark', 'forest'];
export const ALL_STYLES: StyleId[] = [
  'korean', 'japanese', 'french', 'editorial', 'cinematic',
  'natural', 'cute', 'elegant', 'travel', 'filmRetro',
];

export interface PoseRow {
  id: string;
  name: string;
  cat: PoseCategory;
  desc: string;
  diff: Difficulty;
  body: BodyDirection;
  head: HeadDirection;
  hands: string;
  legs: string;
  face: string;
  scenes: SceneId[];
  styles: StyleId[];
  cam: CameraPosition;
  dist: string;
  shot: ShotType;
  armL: ArmShape;
  armR: ArmShape;
  legShape: LegShape;
  seated?: boolean;
  turn?: -1 | 0 | 1;
  tilt?: -1 | 0 | 1;
}

export function toPose(r: PoseRow): Pose {
  return {
    pose_id: r.id,
    name: r.name,
    category: r.cat,
    reference_image: `/images/poses/${r.id}.svg`,
    description: r.desc,
    difficulty: r.diff,
    body_direction: r.body,
    head_direction: r.head,
    hand_position: r.hands,
    leg_position: r.legs,
    facial_expression: r.face,
    suitable_scenes: r.scenes,
    suitable_styles: r.styles,
    camera_position: r.cam,
    recommended_distance: r.dist,
    shot_type: r.shot,
    diagram: {
      facing: r.body,
      armL: r.armL,
      armR: r.armR,
      legs: r.legShape,
      seated: r.seated,
      headTurn: r.turn ?? 0,
      headTilt: r.tilt ?? 0,
    },
  };
}
