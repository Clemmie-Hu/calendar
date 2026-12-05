import type { PetOutfit } from '@/components/pet/wardrobe';

export interface RiceCookerSvgProps {
  /** 配饰：帽子戴锅盖、围巾系锅身 */
  outfit: PetOutfit;
  className?: string;
  style?: React.CSSProperties;
}

const INK: string = '#171512';
const FILL_WHITE: string = '#FFFFFF';
const LID_GREY: string = '#E9E4DC';
const BLUSH: string = '#F4A9A8';
const STROKE_WIDTH: number = 3.8;

const LID_PATH: string = 'M24 56 Q24 30 60 30 Q96 30 96 56 Z';
const BODY_PATH: string =
  'M24 56 L96 56 L96 90 Q96 102 84 102 L36 102 Q24 102 24 90 Z';

const RiceCookerSvg: React.FC<RiceCookerSvgProps> = ({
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
        <rect
          x="10"
          y="64"
          width="12"
          height="18"
          rx="6"
          fill={LID_GREY}
          stroke={INK}
          strokeWidth={3}
        />
        <rect
          x="98"
          y="64"
          width="12"
          height="18"
          rx="6"
          fill={LID_GREY}
          stroke={INK}
          strokeWidth={3}
        />
        <path
          d={BODY_PATH}
          fill={FILL_WHITE}
          stroke={INK}
          strokeWidth={STROKE_WIDTH}
          strokeLinejoin="round"
        />
        <path
          d={LID_PATH}
          fill={LID_GREY}
          stroke={INK}
          strokeWidth={STROKE_WIDTH}
          strokeLinejoin="round"
        />
        {hasHat ? (
          <>
            <path
              d="M46 33 q9 -18 14 -18 q5 0 14 17 Z"
              fill={outfit.hat}
              stroke={INK}
              strokeWidth={STROKE_WIDTH}
              strokeLinejoin="round"
            />
            <path
              d="M40 33 q20 -6 40 0"
              stroke={INK}
              strokeWidth={STROKE_WIDTH}
              strokeLinecap="round"
            />
            <circle
              cx="60"
              cy="11"
              r="5"
              fill={outfit.hat}
              stroke={INK}
              strokeWidth={3}
            />
          </>
        ) : (
          <>
            <rect
              x="53"
              y="21"
              width="14"
              height="9"
              rx="4.5"
              fill={FILL_WHITE}
              stroke={INK}
              strokeWidth={3}
            />
            <path
              d="M46 26 q-5 -7 1 -13"
              stroke={INK}
              strokeWidth={3}
              strokeLinecap="round"
            />
            <path
              d="M74 26 q5 -7 -1 -13"
              stroke={INK}
              strokeWidth={3}
              strokeLinecap="round"
            />
          </>
        )}

        {bandColor !== undefined ? (
          <>
            <path
              d="M27 91 q33 9 66 0"
              stroke={bandColor}
              strokeWidth={7}
              strokeLinecap="round"
            />
            <path
              d="M83 94 q4 7 1 10"
              stroke={bandColor}
              strokeWidth={6}
              strokeLinecap="round"
            />
          </>
        ) : null}

        <circle cx="38" cy="77" r="4" fill={BLUSH} opacity="0.55" />
        <circle cx="82" cy="77" r="4" fill={BLUSH} opacity="0.55" />
        <circle cx="47" cy="72" r="3.4" fill={INK} className="pet-eye" />
        <circle cx="73" cy="72" r="3.4" fill={INK} className="pet-eye" />
        <path
          d="M52 80 q4 5.5 8 1.5 q4 4 8 -1.5"
          stroke={INK}
          strokeWidth={3.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
};

export default RiceCookerSvg;
