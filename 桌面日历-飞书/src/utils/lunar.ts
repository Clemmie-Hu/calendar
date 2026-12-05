import { Solar } from 'lunar-javascript';

export interface DayLunarInfo {
  /** 农历文本：非初一日显示「初三」，初一日显示月名「冬月」 */
  lunarText: string;
  /** 当天节气名，非节气日为空字符串 */
  jieqi: string;
}

export const getDayLunarInfo = (date: Date): DayLunarInfo => {
  const solar = Solar.fromDate(date);
  const lunar = solar.getLunar();
  const dayInChinese: string = lunar.getDayInChinese();
  const lunarText =
    dayInChinese === '初一' ? `${lunar.getMonthInChinese()}月` : dayInChinese;
  const jieqi: string = lunar.getJieQi();
  return { lunarText, jieqi };
};
