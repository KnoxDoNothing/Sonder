export type SceneId =
  | 'cafe' | 'restaurant' | 'beach' | 'flowers' | 'park' | 'street'
  | 'night' | 'hotel' | 'landmark' | 'home' | 'mall' | 'forest';

export type StyleId =
  | 'korean' | 'japanese' | 'french' | 'editorial' | 'cinematic'
  | 'natural' | 'cute' | 'elegant' | 'travel' | 'filmRetro';

export type ShotType = 'closeup' | 'half' | 'threeQuarter' | 'full' | 'wide';
export type Difficulty = 1 | 2 | 3;

export interface Scene {
  id: SceneId;
  name: string;
  tagline: string;
  tips: string[];
  tasks: ShootingTaskTemplate[];
}

export interface ShootingTaskTemplate {
  id: string;
  sceneId: SceneId;
  title: string;
  goal: string;
  shotType: ShotType;
  poseIds: string[];
}

export interface StyleDef {
  id: StyleId;
  name: string;
  mood: string;
  composition: string;
  lighting: string;
  cameraAngle: string;
  poseDirection: string;
  husbandCoaching: string;
  wifeCoaching: string;
  swatch: [string, string];
}

export type PoseCategory =
  | 'standing' | 'sitting' | 'walking' | 'lookBack'
  | 'half' | 'closeup' | 'hands' | 'interaction';

export type BodyDirection = 'front' | 'threeQuarter' | 'side' | 'back';
export type HeadDirection = 'camera' | 'left' | 'right' | 'down' | 'up' | 'away' | 'partner';
export type CameraPosition = 'eyeLevel' | 'low' | 'high' | 'waist' | 'chest';

export interface Pose {
  pose_id: string;
  name: string;
  category: PoseCategory;
  reference_image: string;
  description: string;
  difficulty: Difficulty;
  body_direction: BodyDirection;
  head_direction: HeadDirection;
  hand_position: string;
  leg_position: string;
  facial_expression: string;
  suitable_scenes: SceneId[];
  suitable_styles: StyleId[];
  camera_position: CameraPosition;
  recommended_distance: string;
  shot_type: ShotType;
  /** Drives the schematic diagram only; not a measured body angle. */
  diagram: PoseDiagramParams;
}

export type ArmShape =
  | 'down' | 'hip' | 'hair' | 'chin' | 'chest' | 'forward'
  | 'out' | 'behind' | 'face' | 'up' | 'hold' | 'pocket';
export type LegShape =
  | 'straight' | 'cross' | 'step' | 'walk' | 'sitCross' | 'sitSide' | 'kneel' | 'lean';

export interface PoseDiagramParams {
  facing: BodyDirection;
  armL: ArmShape;
  armR: ArmShape;
  legs: LegShape;
  seated?: boolean;
  headTurn?: -1 | 0 | 1;
  headTilt?: -1 | 0 | 1;
}
