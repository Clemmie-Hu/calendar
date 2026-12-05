import type { PetOutfit } from '@/components/pet/wardrobe';

export type PetVariant = 'undone' | 'done';

export interface OnigiriSvgProps {
  variant: PetVariant;
  /** 配饰；不传则为裸饭团（用于小饭团） */
  outfit?: PetOutfit;
  className?: string;
  style?: React.CSSProperties;
}

const INK: string = '#171512';
const FILL_WHITE: string = '#FFFFFF';
const FILL_YELLOW: string = '#F6CB4E';
const NORI: string = '#37423A';
const STROKE_WIDTH: number = 3.8;

const BODY_PATH: string =
  'M53.4 30 Q60 18 66.6 30 L97.4 86 Q104 98 95.2 98 L24.8 98 Q16 98 22.6 86 Z';

const OnigiriSvg: React.FC<OnigiriSvgProps> = ({
  variant,
  outfit,
  className,
  style,
}) => {
  const isDone: boolean = variant === 'done';
  const fill: string = isDone ? FILL_YELLOW : FILL_WHITE;
  const bandColor: string | undefined = outfit?.scarf ?? outfit?.collar;
  const blinkDelay: string = isDone ? '0.9s' : '0s';

  return (
    <svg
      viewBox="0 0 120 120"
      fill="none"
      className={className}
      style={style}
      aria-hidden="true"
    >
      <g className="pet-tilt">
        <path
          d={BODY_PATH}
          fill={fill}
          stroke={INK}
          strokeWidth={STROKE_WIDTH}
          strokeLinejoin="round"
        />

        <rect
          x="45"
          y="80"
          width="30"
          height="18"
          rx="3"
          fill={NORI}
          stroke={INK}
          strokeWidth={3}
        />

        {bandColor !== undefined ? (
          <>
            <path
              d="M32 71 q28 10 56 0"
              stroke={bandColor}
              strokeWidth={7}
              strokeLinecap="round"
            />
            <path
              d="M76 76 q6 9 2 13"
              stroke={bandColor}
              strokeWidth={6}
              strokeLinecap="round"
            />
          </>
        ) : null}

        {outfit?.hat !== undefined ? (
          <>
            <path
              d="M46 27 q9 -17 14 -17 q5 0 14 17 Z"
              fill={outfit.hat}
              stroke={INK}
              strokeWidth={STROKE_WIDTH}
              strokeLinejoin="round"
            />
            <path
              d="M40 28 q20 -6 40 0"
              stroke={INK}
              strokeWidth={STROKE_WIDTH}
              strokeLinecap="round"
            />
            <circle
              cx="60"
              cy="8"
              r="5"
              fill={outfit.hat}
              stroke={INK}
              strokeWidth={3}
            />
          </>
        ) : null}

        <circle
          cx="48"
          cy="56"
          r="3.4"
          fill={INK}
          className="pet-eye"
          style={{ animationDelay: blinkDelay }}
        />
        <circle
          cx="72"
          cy="56"
          r="3.4"
          fill={INK}
          className="pet-eye"
          style={{ animationDelay: blinkDelay }}
        />
        <path
          d="M52 65 q4 5.5 8 1.5 q4 4 8 -1.5"
          stroke={INK}
          strokeWidth={3.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
};

export default OnigiriSvg;
