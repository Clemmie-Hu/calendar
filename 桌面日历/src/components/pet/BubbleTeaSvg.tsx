import type { PetOutfit } from '@/components/pet/wardrobe';

export interface BubbleTeaSvgProps {
  /** 配饰：帽子戴杯盖、围巾系杯身 */
  outfit: PetOutfit;
  className?: string;
  style?: React.CSSProperties;
}

const INK: string = '#171512';
const MILK_TEA: string = '#F9EFDD';
const LID_WHITE: string = '#FFFFFF';
const STRAW: string = '#E2844A';
const PEARL: string = '#4B3621';
const BLUSH: string = '#F4A9A8';
const STROKE_WIDTH: number = 3.8;

const CUP_PATH: string =
  'M32 44 L88 44 L81 90 Q80.5 101 71 101 L49 101 Q39.5 101 39 90 Z';

const BubbleTeaSvg: React.FC<BubbleTeaSvgProps> = ({
  outfit,
  className,
  style,
}) => {
  const bandColor: string | undefined = outfit?.scarf ?? outfit?.collar;
  const hasHat: boolean = outfit?.hat !== undefined;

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
          d={CUP_PATH}
          fill={MILK_TEA}
          stroke={INK}
          strokeWidth={STROKE_WIDTH}
          strokeLinejoin="round"
        />
        <rect
          x="26"
          y="34"
          width="68"
          height="12"
          rx="6"
          fill={LID_WHITE}
          stroke={INK}
          strokeWidth={3}
        />
        {hasHat ? (
          <>
            <path
              d="M46 35 q9 -18 14 -18 q5 0 14 17 Z"
              fill={outfit.hat}
              stroke={INK}
              strokeWidth={STROKE_WIDTH}
              strokeLinejoin="round"
            />
            <path
              d="M40 35 q20 -6 40 0"
              stroke={INK}
              strokeWidth={STROKE_WIDTH}
              strokeLinecap="round"
            />
            <circle
              cx="60"
              cy="13"
              r="5"
              fill={outfit.hat}
              stroke={INK}
              strokeWidth={3}
            />
          </>
        ) : (
          <rect
            x="62"
            y="10"
            width="10"
            height="28"
            rx="4.5"
            fill={STRAW}
            stroke={INK}
            strokeWidth={3}
            transform="rotate(9 67 24)"
          />
        )}

        <circle cx="47" cy="93" r="5" fill={PEARL} stroke={INK} strokeWidth="2.5" />
        <circle cx="60" cy="96" r="5" fill={PEARL} stroke={INK} strokeWidth="2.5" />
        <circle cx="73" cy="93" r="5" fill={PEARL} stroke={INK} strokeWidth="2.5" />
        <circle cx="53" cy="87" r="5" fill={PEARL} stroke={INK} strokeWidth="2.5" />
        <circle cx="67" cy="87" r="5" fill={PEARL} stroke={INK} strokeWidth="2.5" />

        {bandColor !== undefined ? (
          <>
            <path
              d="M38 82 q22 8 44 0"
              stroke={bandColor}
              strokeWidth={7}
              strokeLinecap="round"
            />
            <path
              d="M74 84 q4 8 1 12"
              stroke={bandColor}
              strokeWidth={6}
              strokeLinecap="round"
            />
          </>
        ) : null}

        <circle cx="38" cy="69" r="4" fill={BLUSH} opacity="0.55" />
        <circle cx="82" cy="69" r="4" fill={BLUSH} opacity="0.55" />
        <circle cx="46" cy="64" r="3.4" fill={INK} className="pet-eye" />
        <circle cx="74" cy="64" r="3.4" fill={INK} className="pet-eye" />
        <path
          d="M52 72 q4 5.5 8 1.5 q4 4 8 -1.5"
          stroke={INK}
          strokeWidth={3.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
};

export default BubbleTeaSvg;
