// Closed vocabularies shared by the AI function and the client. A unit test (src/features/target/ids.sync.test.ts)
// checks these against src/data so they cannot drift apart.
export const SCENE_IDS = ['cafe', 'restaurant', 'beach', 'flowers', 'park', 'street', 'night', 'hotel', 'landmark', 'home', 'mall', 'forest'] as const;
export const STYLE_IDS = ['korean', 'japanese', 'french', 'editorial', 'cinematic', 'natural', 'cute', 'elegant', 'travel', 'filmRetro'] as const;
export const SHOT_TYPES = ['closeup', 'half', 'threeQuarter', 'full', 'wide'] as const;
export const POSE_CATEGORIES = ['standing', 'sitting', 'walking', 'lookBack', 'half', 'closeup', 'hands', 'interaction'] as const;
export const BODY_DIRECTIONS = ['front', 'threeQuarter', 'side', 'back'] as const;
export const HEAD_DIRECTIONS = ['camera', 'left', 'right', 'down', 'up', 'away', 'partner'] as const;
export const CAMERA_POSITIONS = ['eyeLevel', 'low', 'high', 'waist', 'chest'] as const;
export const ARM_SHAPES = ['down', 'hip', 'hair', 'chin', 'chest', 'forward', 'out', 'behind', 'face', 'up', 'hold', 'pocket'] as const;
export const LEG_SHAPES = ['straight', 'cross', 'step', 'walk', 'sitCross', 'sitSide', 'kneel', 'lean'] as const;

export type SceneId = (typeof SCENE_IDS)[number];
export type StyleId = (typeof STYLE_IDS)[number];
export type ShotType = (typeof SHOT_TYPES)[number];
