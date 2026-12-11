import type { StyleDef, StyleId } from '@/types/content';

export const styles: StyleDef[] = [
  { id: 'korean', name: '韓系網美', mood: '乾淨、明亮、有點俏皮', composition: '人物置中偏三分線，上方留一點空間，背景保持簡潔', lighting: '柔和側光或窗光，避免正午直射', cameraAngle: '略高於胸口，微微往下拍，臉會更小', poseDirection: '三七步、撥髮、托腮、手持飲料', husbandCoaching: '手機拿到胸口高度，微微往下拍；退後半步，把腿拍完整', wifeCoaching: '下巴微收，嘴角輕輕上揚，手不要僵在身體兩側', swatch: ['#F9E4E1', '#D9A5A0'] },
  { id: 'japanese', name: '日系清新', mood: '空氣感、淡淡、安靜', composition: '大量留白，人物偏一側，背景以淺色為主', lighting: '陰天或逆光柔光，整體稍微偏亮', cameraAngle: '平視或略低，保持水平', poseDirection: '側臉看遠方、閉眼、低頭、背影', husbandCoaching: '手機保持水平，人物放在畫面三分之一處；多留一些空白', wifeCoaching: '放鬆肩膀，看向畫面外，不用刻意笑', swatch: ['#EEF1EA', '#B8C4B0'] },
  { id: 'french', name: '法式浪漫', mood: '優雅、慵懶、帶一點神祕', composition: '利用門窗、拱形或欄杆做框架，人物靠一側', lighting: '窗邊柔光、日落前的暖光', cameraAngle: '平視，略帶低角度展現氣質', poseDirection: '回眸、倚窗、手觸髮絲、捧花', husbandCoaching: '找框架（門、窗）把老婆放進去；別拍得太正面', wifeCoaching: '動作放慢，眼神柔和，肩頸放鬆', swatch: ['#F3E7DC', '#C9A98A'] },
  { id: 'editorial', name: '時尚雜誌', mood: '自信、有線條、俐落', composition: '強烈對角線或大量負空間，人物比例大', lighting: '方向性明確的側光，讓輪廓清楚', cameraAngle: '低角度往上拍，拉長腿部線條', poseDirection: 'S 曲線、扠腰、大步走、墨鏡', husbandCoaching: '手機放在腰部高度往上拍；站遠一點拍全身', wifeCoaching: '下巴抬高一點點，眼神直視，姿勢要有稜角', swatch: ['#E8E1D8', '#4A3B32'] },
  { id: 'cinematic', name: '電影感', mood: '有故事、有情緒、有空間', composition: '寬構圖，人物只占畫面一小部分，前景遮擋增加層次', lighting: '黃昏、夜間霓虹、窗邊側光', cameraAngle: '平視或略低，保持穩定', poseDirection: '背影、遠望、走過畫面、靠牆', husbandCoaching: '站遠一點，把環境放進去；等她走進畫面再按', wifeCoaching: '不需要看鏡頭，眼神放在遠方，表情放空', swatch: ['#D9CBB8', '#3E3129'] },
  { id: 'natural', name: '自然生活感', mood: '真實、輕鬆、不擺拍', composition: '隨性構圖，人物在做事情，不求置中', lighting: '現場光，不特別調整', cameraAngle: '平視，像朋友的視角', poseDirection: '走路、大笑、喝飲料、聊天', husbandCoaching: '連拍多拍幾張，不要一直喊擺姿勢；抓她笑的瞬間', wifeCoaching: '做自己平常會做的事，聊天、笑，忘記鏡頭', swatch: ['#F4EEDF', '#C7B898'] },
  { id: 'cute', name: '甜美可愛', mood: '活潑、粉嫩、俏皮', composition: '人物置中，臉部比例稍大，背景有粉嫩色調', lighting: '明亮均勻的光，避免強陰影', cameraAngle: '略高於眼睛，往下拍，臉型更小', poseDirection: '托腮、比愛心、歪頭、手持甜點', husbandCoaching: '手機舉到比她眼睛稍高，靠近一點拍；多說鼓勵的話', wifeCoaching: '頭微歪，眼睛睜大，笑到眼睛彎起來', swatch: ['#FBE3E8', '#E8A9B8'] },
  { id: 'elegant', name: '優雅氣質', mood: '端莊、柔和、從容', composition: '對稱或接近對稱，姿勢端正，背景整潔', lighting: '柔和的窗光、飯店暖光', cameraAngle: '平視，略低讓人更修長', poseDirection: '雙手交握、側身站、交疊腿、輕撥髮', husbandCoaching: '手機平視，保持水平；背景有雜物就換位置', wifeCoaching: '背挺直、肩膀放下，動作優雅放慢', swatch: ['#EFE6D8', '#B89968'] },
  { id: 'travel', name: '旅行紀錄', mood: '真實、有地點感、開朗', composition: '人物加地標，確保能認出地點，留意水平與垂直線', lighting: '利用現場光，避開正午的強陰影', cameraAngle: '平視或略低，把景點拍進來', poseDirection: '走路、張開雙手、回頭、靠欄杆', husbandCoaching: '先拍一張地標清楚的，再拍一張靠近的；注意不要切頭或腳', wifeCoaching: '自然笑，手臂放開，不要縮著身體', swatch: ['#E6EEF0', '#7FA3AB'] },
  { id: 'filmRetro', name: '復古底片', mood: '懷舊、溫暖、有顆粒感', composition: '中心構圖加上不完美的角度，保留生活細節', lighting: '低角度暖光、黃昏、室內鎢絲燈', cameraAngle: '平視，隨意不刻意', poseDirection: '靠牆、倚欄、側臉、拿著小物', husbandCoaching: '拍下她不經意的樣子，不用太完美；多拍幾張', wifeCoaching: '放鬆、不刻意，像沒人在拍你一樣', swatch: ['#EBD9B8', '#9C6B3F'] },
];

export const styleById = new Map<StyleId, StyleDef>(styles.map((s) => [s.id, s]));
