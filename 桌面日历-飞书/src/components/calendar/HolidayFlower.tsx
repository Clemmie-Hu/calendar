import React from 'react';
import type { HolidayKey } from './holidays';

/**
 * 七个法定节假日各配一种花/叶，用作日期格右下的水印。
 * 全部用极简几何路径 + currentColor，颜色和透明度由外层控制，
 * 这样既能跟节日配色走，也能保持同一套视觉语言。
 */
const HolidayFlower: React.FC<{ holiday: HolidayKey }> = ({ holiday }) => {
  const content = (() => {
    switch (holiday) {
      // 元旦：雪花枝
      case 'newyear': {
        const arms: React.ReactNode[] = [];
        for (let i = 0; i < 6; i += 1) {
          arms.push(
            <g key={i} transform={`rotate(${i * 60} 60 60)`}>
              <line x1="60" y1="60" x2="60" y2="14" stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
              <line x1="60" y1="32" x2="45" y2="20" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
              <line x1="60" y1="32" x2="75" y2="20" stroke="currentColor" strokeWidth="5" strokeLinecap="round" />
              <line x1="60" y1="48" x2="50" y2="40" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
              <line x1="60" y1="48" x2="70" y2="40" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
            </g>,
          );
        }
        return (
          <>
            {arms}
            <circle cx="60" cy="60" r="8" fill="currentColor" />
          </>
        );
      }
      // 春节：五瓣梅花
      case 'spring': {
        const petals: React.ReactNode[] = [];
        for (let i = 0; i < 5; i += 1) {
          petals.push(<ellipse key={i} cx="60" cy="32" rx="16" ry="26" transform={`rotate(${i * 72} 60 60)`} />);
        }
        return (
          <>
            <g fill="currentColor">{petals}</g>
            <circle cx="60" cy="60" r="10" fill="#fff" fillOpacity=".65" />
            <g fill="currentColor">
              <circle cx="60" cy="54" r="2.6" />
              <circle cx="54" cy="62" r="2.6" />
              <circle cx="66" cy="62" r="2.6" />
            </g>
          </>
        );
      }
      // 清明：桃花枝
      case 'qingming':
        return (
          <>
            <g stroke="currentColor" strokeWidth="4" fill="none" strokeLinecap="round" opacity=".55">
              <path d="M18 108 C 40 92, 62 74, 92 54" />
              <path d="M52 80 C 58 68, 64 60, 72 54" />
              <path d="M76 66 C 84 60, 90 54, 98 44" />
            </g>
            <g fill="currentColor">
              {[
                { x: 52, y: 92, s: 1 },
                { x: 80, y: 52, s: 0.85 },
                { x: 38, y: 66, s: 0.62 },
              ].map((b, idx) => (
                <g key={idx} transform={`translate(${b.x} ${b.y}) scale(${b.s})`}>
                  {[0, 1, 2, 3, 4].map((i) => (
                    <ellipse
                      key={i}
                      cx="0"
                      cy="0"
                      rx="8"
                      ry="12"
                      transform={`rotate(${i * 72}) translate(0 -13)`}
                    />
                  ))}
                </g>
              ))}
            </g>
            <g fill="#fff" fillOpacity=".55">
              <circle cx="52" cy="92" r="4.5" />
              <circle cx="80" cy="52" r="3.8" />
              <circle cx="38" cy="66" r="2.8" />
            </g>
          </>
        );
      // 劳动节：向日葵
      case 'labour': {
        const petals: React.ReactNode[] = [];
        for (let i = 0; i < 14; i += 1) {
          petals.push(<ellipse key={i} cx="60" cy="30" rx="7" ry="21" transform={`rotate(${i * (360 / 14)} 60 60)`} />);
        }
        return (
          <>
            <g fill="currentColor">{petals}</g>
            <circle cx="60" cy="60" r="19" fill="#fff" fillOpacity=".5" />
            <circle cx="60" cy="60" r="13" fill="currentColor" />
          </>
        );
      }
      // 端午：菖蒲叶 + 艾草
      case 'duanwu':
        return (
          <>
            <g fill="currentColor">
              <path d="M56 112 C 48 84, 38 58, 22 34 C 40 50, 54 78, 62 112 Z" />
              <path d="M60 112 C 62 82, 66 52, 72 22 C 76 54, 74 84, 72 112 Z" />
            </g>
            <g stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round">
              <path d="M76 112 C 82 88, 90 64, 100 44" />
              <path d="M70 112 C 66 90, 62 70, 56 52" />
            </g>
            <g fill="currentColor">
              <ellipse cx="86" cy="80" rx="3.6" ry="11" transform="rotate(40 86 80)" />
              <ellipse cx="94" cy="62" rx="3.4" ry="10" transform="rotate(44 94 62)" />
              <ellipse cx="66" cy="86" rx="3.4" ry="10" transform="rotate(-38 66 86)" />
              <ellipse cx="60" cy="68" rx="3.2" ry="9" transform="rotate(-34 60 68)" />
            </g>
          </>
        );
      // 中秋：桂花
      case 'midautumn': {
        const clusters = [
          { x: 40, y: 74 },
          { x: 62, y: 54 },
          { x: 82, y: 74 },
          { x: 56, y: 90 },
          { x: 74, y: 40 },
        ];
        return (
          <g fill="currentColor">
            {clusters.map((c, idx) => (
              <g key={idx}>
                {[0, 1, 2, 3].map((i) => (
                  <ellipse
                    key={i}
                    cx={c.x}
                    cy={c.y}
                    rx="6"
                    ry="9"
                    transform={`rotate(${i * 90} ${c.x} ${c.y}) translate(0 -8)`}
                    opacity=".9"
                  />
                ))}
                <circle cx={c.x} cy={c.y} r="2.8" fill="#fff" fillOpacity=".7" />
              </g>
            ))}
          </g>
        );
      }
      // 国庆：重瓣牡丹
      case 'national': {
        const outer: React.ReactNode[] = [];
        for (let i = 0; i < 8; i += 1) {
          outer.push(<ellipse key={i} cx="60" cy="29" rx="17" ry="27" transform={`rotate(${i * 45} 60 60)`} />);
        }
        const inner: React.ReactNode[] = [];
        for (let i = 0; i < 5; i += 1) {
          inner.push(
            <ellipse key={i} cx="60" cy="46" rx="12" ry="17" transform={`rotate(${i * 72} 60 60)`} opacity=".85" />,
          );
        }
        return (
          <>
            <g fill="currentColor">
              {outer}
              {inner}
            </g>
            <circle cx="60" cy="60" r="7" fill="#fff" fillOpacity=".5" />
          </>
        );
      }
      default:
        return null;
    }
  })();

  return (
    <svg viewBox="0 0 120 120" aria-hidden="true" className="h-full w-full">
      {content}
    </svg>
  );
};

export default HolidayFlower;
