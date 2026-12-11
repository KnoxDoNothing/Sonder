import type { SceneId, StyleId } from './ids.ts';
import type { TargetAttrs } from './target.ts';

const SCENE: Record<SceneId, string> = {
  cafe: 'inside a bright, tidy cafe with a window and a wooden table',
  restaurant: 'in a stylish restaurant with warm ambient light',
  beach: 'on a sandy beach near the water',
  flowers: 'in a field or garden full of flowers',
  park: 'in a green city park with a path and trees',
  street: 'on a clean city street with building facades behind',
  night: 'on a city street at night with soft street lights and neon in the background',
  hotel: 'in a bright, minimalist hotel room near a window',
  landmark: 'in front of a famous-looking landmark building on a travel trip',
  home: 'in a calm, bright home interior with natural window light',
  mall: 'inside a modern shopping mall with large glass and tidy shopfronts',
  forest: 'in a forest with tall trees and dappled light',
};

/** One short English phrase per style: mood, colour tone, and the DIRECTION of the light (the reference must show it). */
const STYLE: Record<StyleId, string> = {
  korean: 'Korean-style portrait: clean, bright, soft pastel colour tone, soft light coming from the front-left',
  japanese: 'Japanese-style portrait: airy, low-contrast, slightly desaturated tone, soft diffused light from the side window',
  french: 'French-style portrait: relaxed, elegant, warm neutral tone, soft natural light from the left',
  editorial: 'fashion-editorial portrait: confident, clean lines, crisp light from the upper right, neutral tone',
  cinematic: 'cinematic portrait: moody contrast, teal-and-warm colour grade, a single light source from the right side',
  natural: 'natural lifestyle portrait: candid, true-to-life colour, soft daylight from the front',
  cute: 'cute, playful portrait: bright, slightly pink-warm tone, soft even light from the front',
  elegant: 'elegant portrait: refined, warm soft tone, gentle side light from the left',
  travel: 'travel portrait: lively, true-to-life saturated colour, bright daylight from the upper left',
  filmRetro: 'retro film-look portrait: warm faded colour, gentle grain, golden light from the side',
};

const SHOT: Record<string, string> = {
  closeup: 'close-up framing from the shoulders up, face fills the frame',
  half: 'half-body framing from the waist up',
  threeQuarter: 'three-quarter framing from the knees up',
  full: 'full-body framing, the whole body visible with some space around it',
  wide: 'wide framing where the person is small within a larger scene',
};
const CAMERA: Record<string, string> = {
  eyeLevel: 'camera at the subject\'s eye level',
  low: 'camera placed low, shooting slightly upward',
  high: 'camera placed high, shooting slightly downward',
  waist: 'camera at waist height',
  chest: 'camera at chest height',
};
const BODY: Record<string, string> = { front: 'body facing the camera', threeQuarter: 'body turned three-quarters from the camera', side: 'body in side profile', back: 'back toward the camera' };
const HEAD: Record<string, string> = { camera: 'looking at the camera', left: 'looking to the left of the frame', right: 'looking to the right of the frame', down: 'looking down', up: 'looking up', away: 'looking away into the distance', partner: 'looking at someone off-frame' };
const ARM: Record<string, string> = {
  down: 'hanging naturally', hip: 'hand on the hip', hair: 'hand touching her hair', chin: 'hand near the chin', chest: 'hand resting at the chest',
  forward: 'reaching forward', out: 'extended outward', behind: 'held behind the back', face: 'hand near the face', up: 'raised up', hold: 'holding a small object', pocket: 'hand in a pocket',
};
const LEG: Record<string, string> = {
  straight: 'standing straight', cross: 'legs crossed at the ankles', step: 'one foot stepped forward', walk: 'mid-stride walking', sitCross: 'seated with legs crossed',
  sitSide: 'seated with legs tucked to one side', kneel: 'kneeling', lean: 'leaning with weight on one leg',
};
const CATEGORY: Record<string, string> = {
  standing: 'a standing pose', sitting: 'a sitting pose', walking: 'a walking pose', lookBack: 'looking back over the shoulder', half: 'a half-body pose', closeup: 'a close-up portrait pose', hands: 'a pose featuring the hands', interaction: 'a pose interacting with the surroundings',
};

export function buildTargetPrompt(a: TargetAttrs): string {
  return [
    'A realistic photograph that will be used as a composition reference for a photography coaching app.',
    `One adult woman, ${SCENE[a.sceneId]}. Style: ${STYLE[a.styleId]}.`,
    `Pose: ${CATEGORY[a.category]}; ${BODY[a.bodyDirection]}; ${HEAD[a.headDirection]}; left arm ${ARM[a.armL]}; right arm ${ARM[a.armR]}; ${LEG[a.legs]}${a.seated ? ', seated' : ''}.`,
    `Framing: ${SHOT[a.shotType]}. ${CAMERA[a.cameraPosition]}.`,
    'The light direction must be clearly visible and consistent across face, body and background.',
    'Anatomically correct hands and limbs, natural proportions, no distortion. Portrait orientation.',
    'No text, no watermark, no logo, no border, no collage, no other people.',
  ].join(' ');
}
