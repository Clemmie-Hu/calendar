import { getDayLunarInfo } from '@/utils/lunar';

export interface PetOutfit {
  id: string;
  name: string;
  scarf?: string;
  hat?: string;
  collar?: string;
}

export const JIEQI_OUTFITS: PetOutfit[] = [
  { id: 'lichun', name: '立春·柳芽围巾', scarf: '#A8C686', collar: '#7FA05A' },
  { id: 'yushui', name: '雨水·青苔雨帽', hat: '#6FA8A0', scarf: '#8FC1B8' },
  { id: 'jingzhe', name: '惊蛰·春雷项圈', collar: '#C98B4B', scarf: '#D9A85C' },
  { id: 'chunfen', name: '春分·花信围巾', scarf: '#E8A6B8', hat: '#F2C7D3' },
  { id: 'qingming', name: '清明·新茶围巾', scarf: '#7FA86B', collar: '#5E8A4F' },
  { id: 'guyu', name: '谷雨·润土披巾', scarf: '#B08968', hat: '#C9A882' },
  { id: 'lixia', name: '立夏·荷风凉帽', hat: '#8CC0A0', scarf: '#A9D6B8' },
  { id: 'xiaoman', name: '小满·麦浪围巾', scarf: '#E3C16F', collar: '#C9A03F' },
  { id: 'mangzhong', name: '芒种·稻青项圈', collar: '#96B35A', scarf: '#B6CC80' },
  { id: 'xiazhi', name: '夏至·骄阳领巾', scarf: '#F2A63B', hat: '#F7C56B' },
  { id: 'xiaoshu', name: '小暑·薄荷凉帽', hat: '#8FD3C7', scarf: '#B5E3DA' },
  { id: 'dashu', name: '大暑·西瓜围巾', scarf: '#E4655C', hat: '#F0928A' },
  { id: 'liqiu', name: '立秋·桐叶小帽', hat: '#C08A4A', scarf: '#D9AB6C' },
  { id: 'chushu', name: '处暑·晚凉围巾', scarf: '#9AA7C7', collar: '#7B89AB' },
  { id: 'bailu', name: '白露·晨霜围帽', hat: '#D6DEE8', scarf: '#BFCBDA' },
  { id: 'qiufen', name: '秋分·雁羽围巾', scarf: '#B79A78', collar: '#94795C' },
  { id: 'hanlu', name: '寒露·菊黄帽', hat: '#E0B24A', scarf: '#EFCB80' },
  { id: 'shuangjiang', name: '霜降·枫红围巾', scarf: '#C4623F', hat: '#DB8763' },
  { id: 'lidong', name: '立冬·炉火毛帽', hat: '#C96A4A', scarf: '#E08A63' },
  { id: 'xiaoxue', name: '小雪·初雪毛帽', hat: '#E6EDF3', scarf: '#CBD8E3' },
  { id: 'daxue', name: '大雪·白松围巾', scarf: '#CFDEEA', hat: '#EAF2F8' },
  {
    id: 'dongzhi',
    name: '冬至·雪绒围巾',
    scarf: '#E8F0F7',
    hat: '#C7D8E8',
    collar: '#A8C0D8',
  },
  { id: 'xiaohan', name: '小寒·寒梅围巾', scarf: '#C15B72', hat: '#E39AA8' },
  { id: 'dahan', name: '大寒·暖炉围巾', scarf: '#B0653F', hat: '#CF8B5E' },
];

export const CASUAL_OUTFITS: PetOutfit[] = [
  { id: 'casual-plaid', name: '格纹围巾', scarf: '#B08968', collar: '#8C6A4C' },
  { id: 'casual-denim', name: '牛仔项圈', collar: '#5B7FA6', scarf: '#89A7C4' },
  { id: 'casual-cream', name: '奶白毛线帽', hat: '#F1E7D6', scarf: '#DCC9AC' },
  { id: 'casual-wheat', name: '麦田拼色围巾', scarf: '#E0B75C', collar: '#BF9440' },
  { id: 'casual-matcha', name: '抹茶项圈', collar: '#8FB07A', scarf: '#B4CBA3' },
  { id: 'casual-citrus', name: '柑橘贝雷帽', hat: '#F0A845', scarf: '#F6C87E' },
  { id: 'casual-mist', name: '雾蓝围巾', scarf: '#9DB2C6', collar: '#7B92A8' },
  { id: 'casual-charcoal', name: '炭灰毛线帽', hat: '#7C7A76', scarf: '#A9A5A0' },
  { id: 'casual-bean', name: '豆沙项圈', collar: '#B97F86', scarf: '#D8A9AE' },
  { id: 'casual-olive', name: '橄榄围巾', scarf: '#8A8F5E', collar: '#6E7349' },
];

const MS_PER_DAY: number = 86400000;

const getDayOfYear = (date: Date): number => {
  const yearStart: number = new Date(date.getFullYear(), 0, 1).getTime();
  const currentDay: number = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
  ).getTime();
  return Math.floor((currentDay - yearStart) / MS_PER_DAY) + 1;
};

const getJieqiOfOutfit = (outfit: PetOutfit): string => outfit.name.split('·')[0];

export const getTodayOutfit = (date: Date): PetOutfit => {
  const { jieqi }: { jieqi: string } = getDayLunarInfo(date);

  if (jieqi !== '') {
    const matched: PetOutfit | undefined = JIEQI_OUTFITS.find(
      (outfit: PetOutfit) => getJieqiOfOutfit(outfit) === jieqi,
    );

    if (matched !== undefined) {
      return matched;
    }
  }

  const casualIndex: number = getDayOfYear(date) % CASUAL_OUTFITS.length;
  return CASUAL_OUTFITS[casualIndex];
};
