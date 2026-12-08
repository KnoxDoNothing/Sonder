export type P = [number, number]
export interface Skel { head: P; neck: P; hip: P; elL: P; haL: P; elR: P; haR: P; knL: P; ftL: P; knR: P; ftR: P }
export interface Pose {
  id: string; name: string; cat: string; level: 1 | 2 | 3
  body: string; head: string; hands: string; feet: string; eyes: string
  photographer: string; distance: string; phone: string; shot: string; frame: string
  sit?: boolean; sk: Skel
}
export interface Scene { id: string; name: string; emoji: string; seat: boolean; light: string; bg: string }
export interface Style { id: string; name: string; emoji: string; mood: string; expression: string; favor: string[] }
export interface Step { who: 'husband' | 'wife' | 'both'; text: string }
export interface Task { id: string; title: string; pose: Pose; steps: Step[] }

export const SCENES: Scene[] = [
  { id: 'cafe', name: '咖啡廳', emoji: '☕', seat: true, light: '請老婆靠近窗邊，讓光從側面照在她臉上', bg: '背景選有木頭或綠植的角落，先把桌上雜物收好' },
  { id: 'restaurant', name: '餐廳', emoji: '🍽️', seat: true, light: '請老婆坐在比較亮的位置，不要背對燈', bg: '把桌上多餘的杯盤移到一邊' },
  { id: 'beach', name: '海邊', emoji: '🏖️', seat: false, light: '讓太陽在老婆斜後方，點一下手機螢幕上她的臉，讓臉變亮', bg: '地平線保持水平，不要剛好穿過她的脖子' },
  { id: 'flower', name: '花海', emoji: '🌸', seat: false, light: '找陽光柔和的位置，避開正中午刺眼的光', bg: '花放在老婆前方或旁邊，不要擋住她的臉' },
  { id: 'park', name: '公園', emoji: '🌳', seat: true, light: '站在樹蔭邊緣，讓柔和的光照到臉', bg: '背景選有樹或草地的地方，避開路人' },
  { id: 'street', name: '街道', emoji: '🛣️', seat: false, light: '找有明亮側光的位置，不要讓臉在陰影裡', bg: '避開招牌或電線桿剛好長在頭上' },
  { id: 'night', name: '夜景', emoji: '🌃', seat: false, light: '請老婆站在有燈光的地方，讓臉被照亮', bg: '背景留一點燈光當亮點，手機拿穩不要晃' },
  { id: 'hotel', name: '飯店', emoji: '🏨', seat: true, light: '打開窗簾用窗光，或打開暖色燈', bg: '先把床鋪和桌面整理乾淨' },
  { id: 'travel', name: '旅行景點', emoji: '🗺️', seat: false, light: '找景點最有特色的位置，讓老婆站在旁邊', bg: '等路人走開再拍，景點特色要入鏡' },
  { id: 'home', name: '居家', emoji: '🏠', seat: true, light: '靠近窗邊，關掉黃色頂燈只用自然光', bg: '先收掉雜物，選最乾淨的牆面' },
  { id: 'mall', name: '購物商場', emoji: '🛍️', seat: true, light: '站在燈光明亮的地方，避開頭頂正上方的燈', bg: '背景選有簡單線條的櫥窗或手扶梯' },
  { id: 'forest', name: '山林自然', emoji: '⛰️', seat: false, light: '找光線柔和穿過樹葉的位置，避開斑駁光影打在臉上', bg: '背景選有層次的樹林，小心腳下不平' }
]

export const STYLES: Style[] = [
  { id: 'korean', name: '韓系網美', emoji: '🎀', mood: '可愛自然、乾淨明亮', expression: '嘴角微微上揚，眼神放鬆', favor: ['hair', 'face', 'sit', 'hip'] },
  { id: 'japan', name: '日系清新', emoji: '🍃', mood: '安靜透明、生活感', expression: '放鬆微笑，像在想事情', favor: ['lean', 'walk', 'stand', 'sit'] },
  { id: 'french', name: '法式浪漫', emoji: '🥐', mood: '慵懶優雅、隨性', expression: '淡淡微笑，眼神柔和', favor: ['back', 'hair', 'walk', 'lean'] },
  { id: 'fashion', name: '時尚雜誌', emoji: '📖', mood: '自信有型、有態度', expression: '表情放鬆但有自信，不用大笑', favor: ['hip', 'turn', 'walk', 'lean'] },
  { id: 'cinema', name: '電影感', emoji: '🎞️', mood: '有故事、有情緒', expression: '表情安靜，像電影裡的一幕', favor: ['back', 'walk', 'lean', 'turn'] },
  { id: 'natural', name: '自然生活感', emoji: '🌿', mood: '真實放鬆、不刻意', expression: '自然聊天的表情，想笑就笑', favor: ['stand', 'sit', 'walk', 'lean'] },
  { id: 'sweet', name: '甜美可愛', emoji: '🍓', mood: '俏皮開心', expression: '開心笑，眼睛彎彎的', favor: ['face', 'hair', 'sit', 'stand'] },
  { id: 'elegant', name: '優雅氣質', emoji: '🪞', mood: '端莊溫柔', expression: '嘴角微笑，下巴微收', favor: ['turn', 'sit', 'back', 'hip'] },
  { id: 'travel', name: '旅行紀錄', emoji: '🧳', mood: '看得到地點和心情', expression: '開心自然，像在逛街', favor: ['stand', 'walk', 'turn', 'lean'] },
  { id: 'retro', name: '復古底片', emoji: '📷', mood: '懷舊隨性', expression: '放空一點，不用刻意笑', favor: ['lean', 'back', 'walk', 'sit'] }
]

export const POSES: Pose[] = [
  { id: 'stand', name: '自然站姿', cat: '站姿', level: 1, body: '身體正對鏡頭，肩膀放鬆，重心放在一隻腳上', head: '下巴微收，頭微微偏一邊', hands: '雙手自然垂在身體兩側，手指放鬆不要握拳', feet: '兩腳微微錯開，一腳在前', eyes: '看著手機鏡頭', photographer: '站在老婆正前方', distance: '往後退兩大步，全身要完整入鏡', phone: '拿到胸口高度', shot: '全身', frame: '老婆站在畫面中間偏左，頭頂留一指寬空間，不要把腳切掉',
    sk: { head: [50, 22], neck: [50, 36], hip: [50, 88], elL: [38, 58], haL: [40, 80], elR: [62, 58], haR: [60, 80], knL: [45, 118], ftL: [44, 150], knR: [55, 118], ftR: [56, 150] } },
  { id: 'turn', name: '45 度側身站', cat: '站姿', level: 1, body: '身體轉向左邊約 45 度，臉轉回來看鏡頭', head: '頭轉回正面，下巴微微往前', hands: '靠近鏡頭的手輕放在腰側，另一手自然下垂', feet: '前腳尖朝向鏡頭，後腳打直', eyes: '看著手機鏡頭', photographer: '站在老婆正前方', distance: '往後退兩步', phone: '放到腰部附近，鏡頭略微往上', shot: '全身', frame: '老婆站在畫面中間，身體不要貼到邊緣',
    sk: { head: [53, 22], neck: [50, 36], hip: [50, 88], elL: [38, 62], haL: [44, 86], elR: [62, 60], haR: [56, 80], knL: [46, 118], ftL: [40, 150], knR: [55, 120], ftR: [64, 148] } },
  { id: 'hip', name: '單手叉腰', cat: '手部動作', level: 1, body: '身體稍微側一點，背挺直', head: '頭微微歪向叉腰那一邊', hands: '一手輕輕叉在腰上，手肘往外打開', feet: '重心放後腳，前腳尖點地', eyes: '看著手機鏡頭', photographer: '站在老婆正前方', distance: '往後退兩步', phone: '放到腰部附近', shot: '七分身（到大腿）', frame: '老婆站在畫面中間偏右，膝蓋以上要完整，不要切到手肘',
    sk: { head: [48, 22], neck: [50, 36], hip: [50, 88], elL: [38, 58], haL: [40, 80], elR: [74, 62], haR: [58, 84], knL: [46, 118], ftL: [44, 150], knR: [56, 118], ftR: [62, 146] } },
  { id: 'hair', name: '撥頭髮', cat: '手部動作', level: 2, body: '身體正面微微側，肩膀放鬆', head: '頭稍微歪一邊', hands: '右手輕輕把頭髮撥到耳後，手指不要用力', feet: '站穩，腳不用特別擺', eyes: '看遠方一點點，不看鏡頭', photographer: '站在老婆斜前方', distance: '往前一步，靠近一點', phone: '拿到胸口高度', shot: '半身', frame: '臉在畫面上方三分之一，撥頭髮的手也要入鏡',
    sk: { head: [50, 22], neck: [50, 36], hip: [50, 88], elL: [38, 60], haL: [42, 82], elR: [72, 44], haR: [58, 20], knL: [45, 118], ftL: [44, 150], knR: [55, 118], ftR: [56, 150] } },
  { id: 'back', name: '回眸', cat: '回眸', level: 2, body: '背對鏡頭，慢慢轉頭往後看', head: '頭轉向肩膀後面，下巴靠近肩膀', hands: '一手輕拉頭髮或衣角，另一手自然垂放', feet: '腳尖朝前，微微錯開', eyes: '回頭看著手機鏡頭', photographer: '站在老婆正後方', distance: '往後退兩步', phone: '拿到胸口高度', shot: '七分身', frame: '老婆站在畫面中間，背影和側臉都要看得到',
    sk: { head: [58, 24], neck: [50, 36], hip: [50, 88], elL: [38, 58], haL: [36, 82], elR: [64, 52], haR: [56, 40], knL: [44, 118], ftL: [40, 150], knR: [54, 118], ftR: [62, 148] } },
  { id: 'walk', name: '走姿', cat: '走姿', level: 2, body: '慢慢往前走，上半身保持挺直', head: '下巴微收，頭保持穩定', hands: '雙手自然擺動，一手可輕拿包包', feet: '一腳在前一腳在後，慢慢走', eyes: '看前方，不看鏡頭', photographer: '站在老婆前方偏側邊', distance: '往後退三步', phone: '放到腰部附近，多拍幾張', shot: '全身', frame: '前面留一點空間給她走進來，腳不要切掉',
    sk: { head: [50, 22], neck: [50, 36], hip: [50, 88], elL: [44, 60], haL: [58, 78], elR: [58, 60], haR: [42, 80], knL: [38, 116], ftL: [28, 148], knR: [60, 118], ftR: [72, 148] } },
  { id: 'sit', name: '坐姿放鬆', cat: '坐姿', level: 1, sit: true, body: '坐在椅子前半部，背挺直，身體微微前傾', head: '頭微微歪一邊', hands: '雙手輕放在大腿上', feet: '雙腳併攏，斜向一邊', eyes: '看著手機鏡頭', photographer: '站在老婆正前方', distance: '離她約兩步', phone: '拿到胸口高度', shot: '半身到全身', frame: '老婆坐在畫面中間，椅子不要搶鏡',
    sk: { head: [48, 34], neck: [50, 48], hip: [50, 100], elL: [38, 76], haL: [56, 96], elR: [62, 76], haR: [64, 96], knL: [78, 102], ftL: [80, 142], knR: [84, 106], ftR: [86, 144] } },
  { id: 'face', name: '雙手托臉', cat: '特寫', level: 2, body: '上半身靠近桌面，微微前傾', head: '頭微微歪一邊', hands: '雙手輕輕托住臉頰，手指放鬆', feet: '腳不入鏡，不用擺', eyes: '看著手機鏡頭', photographer: '站在老婆正前方', distance: '靠近一步，約一個手臂長', phone: '放到眼睛高度', shot: '特寫', frame: '臉放在畫面中間偏上，手肘不要切掉',
    sk: { head: [50, 40], neck: [50, 60], hip: [50, 120], elL: [30, 84], haL: [42, 46], elR: [70, 84], haR: [58, 46], knL: [46, 142], ftL: [46, 160], knR: [54, 142], ftR: [54, 160] } },
  { id: 'lean', name: '靠牆斜站', cat: '站姿', level: 1, body: '肩膀輕靠在牆或欄杆上，身體放鬆', head: '頭微微偏向牆的方向', hands: '一手插口袋或輕握衣角', feet: '雙腳交叉，腳尖朝外', eyes: '看遠方一點點', photographer: '站在老婆斜前方', distance: '往後退兩步', phone: '拿到腰部附近', shot: '全身', frame: '老婆站在畫面左三分之一線，右邊留一些背景',
    sk: { head: [44, 22], neck: [46, 36], hip: [54, 88], elL: [34, 60], haL: [30, 84], elR: [60, 60], haR: [62, 82], knL: [52, 120], ftL: [60, 150], knR: [56, 120], ftR: [46, 148] } }
]

function steps(p: Pose, sc: Scene, st: Style): Step[] {
  return [
    { who: 'husband', text: `老公，手機${p.phone}，${p.distance}。` },
    { who: 'wife', text: `老婆，${p.body}。` },
    { who: 'wife', text: `${p.hands}。` },
    { who: 'wife', text: `${p.eyes}，${st.expression}。` },
    { who: 'husband', text: `老公，${p.frame}。` },
    { who: 'husband', text: `老公，${sc.light}。` },
    { who: 'both', text: '很好，保持動作，準備拍照。' }
  ]
}

/** 規則式拍攝計畫（非 AI）：依場景限制過濾 Pose，再依風格偏好排序。 */
export function generatePlan(sceneId: string, styleId: string, count = 8): Task[] {
  const sc = SCENES.find(s => s.id === sceneId)!
  const st = STYLES.find(s => s.id === styleId)!
  const rank = (p: Pose) => { const r = st.favor.indexOf(p.id); return r < 0 ? 99 : r }
  const pool = POSES.filter(p => !(p.sit && !sc.seat)).sort((a, b) => rank(a) - rank(b) || a.level - b.level)
  return pool.slice(0, count).map((p, i) => ({
    id: `${sc.id}-${st.id}-${p.id}`, title: `第 ${i + 1} 張：${p.name}`, pose: p, steps: steps(p, sc, st)
  }))
}
