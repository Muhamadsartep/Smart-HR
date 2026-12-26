import React from 'react';
import { Check } from 'lucide-react';

export interface FingerInfo {
  index: number;
  hand: 'left' | 'right';
  label: string;
  shortLabel: string;
}

export const FINGER_META: Record<number, FingerInfo> = {
  0: { index: 0, hand: 'left', label: 'پەنجەی تووتەی چەپ', shortLabel: 'تووتە' },
  1: { index: 1, hand: 'left', label: 'پەنجەی ئەنگوستیلەی چەپ', shortLabel: 'ئەنگوستیلە' },
  2: { index: 2, hand: 'left', label: 'پەنجەی ناوەڕاستی چەپ', shortLabel: 'ناوەڕاست' },
  3: { index: 3, hand: 'left', label: 'پەنجەی ئاماژەی چەپ', shortLabel: 'ئاماژە' },
  4: { index: 4, hand: 'left', label: 'پەنجەی گەورەی چەپ', shortLabel: 'گەورە' },
  5: { index: 5, hand: 'right', label: 'پەنجەی گەورەی ڕاست', shortLabel: 'گەورە' },
  6: { index: 6, hand: 'right', label: 'پەنجەی ئاماژەی ڕاست', shortLabel: 'ئاماژە' },
  7: { index: 7, hand: 'right', label: 'پەنجەی ناوەڕاستی ڕاست', shortLabel: 'ناوەڕاست' },
  8: { index: 8, hand: 'right', label: 'پەنجەی ئەنگوستیلەی ڕاست', shortLabel: 'ئەنگوستیلە' },
  9: { index: 9, hand: 'right', label: 'پەنجەی تووتەی ڕاست', shortLabel: 'تووتە' },
};

export const FINGER_OPTIONS: Array<{ value: number; label: string }> = Object.values(FINGER_META).map(
  (f) => ({ value: f.index, label: `${f.index} — ${f.label}` }),
);

interface FingerGeom {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rx: number;
  rotate: number;
  cx: number;
  cy: number;
  /** Label center inside fingertip (in local unrotated finger coords) */
  tx: number;
  ty: number;
}

const LEFT_HAND_FINGERS: FingerGeom[] = [
  // Pinky (0)
  { index: 0, x: 24, y: 74, w: 23, h: 66, rx: 11.5, rotate: -13, cx: 35.5, cy: 132, tx: 35.5, ty: 91 },
  // Ring (1)
  { index: 1, x: 52, y: 38, w: 25, h: 92, rx: 12.5, rotate: -5, cx: 64.5, cy: 124, tx: 64.5, ty: 56 },
  // Middle (2)
  { index: 2, x: 83, y: 20, w: 27, h: 106, rx: 13.5, rotate: 0, cx: 96.5, cy: 122, tx: 96.5, ty: 38 },
  // Index (3)
  { index: 3, x: 116, y: 36, w: 26, h: 94, rx: 13, rotate: 5, cx: 129, cy: 124, tx: 129, ty: 54 },
  // Thumb (4) — pointing inward toward the center
  { index: 4, x: 152, y: 100, w: 29, h: 66, rx: 14.5, rotate: 38, cx: 162, cy: 152, tx: 166.5, ty: 118 },
];

const RIGHT_HAND_INDEX_MAP: Record<number, number> = {
  0: 9,
  1: 8,
  2: 7,
  3: 6,
  4: 5,
};

const SVG_W = 212;
const SVG_H = 210;

// Clean dorsal palm path for the Left Hand (mirrored via SVG scale for Right Hand)
const PALM_PATH =
  'M 34 134 C 31 124, 38 118, 52 117 L 132 117 C 145 117, 152 125, 151 138 C 151 144, 153 149, 158 153 C 165 159, 162 170, 152 177 C 141 185, 134 191, 131 198 C 129 203, 124 205, 118 205 L 68 205 C 62 205, 57 202, 55 196 C 51 183, 41 171, 36 156 C 33 148, 35 140, 34 134 Z';

function mirrorFinger(f: FingerGeom): FingerGeom {
  const newX = SVG_W - (f.x + f.w);
  return {
    index: RIGHT_HAND_INDEX_MAP[f.index],
    x: newX,
    y: f.y,
    w: f.w,
    h: f.h,
    rx: f.rx,
    rotate: -f.rotate,
    cx: SVG_W - f.cx,
    cy: f.cy,
    tx: SVG_W - f.tx,
    ty: f.ty,
  };
}

const RIGHT_HAND_FINGERS: FingerGeom[] = LEFT_HAND_FINGERS.map(mirrorFinger);

function SingleHandSvg({
  hand,
  fingers,
  value,
  enrolledSet,
  onChange,
  compact,
  disabled,
}: {
  hand: 'left' | 'right';
  fingers: FingerGeom[];
  value: number;
  enrolledSet: Set<number>;
  onChange: (index: number) => void;
  compact: boolean;
  disabled: boolean;
}) {
  const handleKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (disabled) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onChange(idx);
    }
  };

  return (
    <div className="flex flex-col items-center flex-1 min-w-0">
      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className={`w-full select-none overflow-visible ${
          compact ? 'max-w-[144px] h-[132px]' : 'max-w-[192px] h-[176px]'
        }`}
        aria-label={hand === 'left' ? 'دەستی چەپ' : 'دەستی ڕاست'}
      >
        {/* Palm silhouette */}
        <g transform={hand === 'right' ? `translate(${SVG_W}, 0) scale(-1, 1)` : undefined}>
          <path
            d={PALM_PATH}
            className="fill-slate-100/80 dark:fill-slate-800/70 stroke-slate-300 dark:stroke-slate-600 transition-colors"
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
          {/* Subtle minimal palm contour arcs */}
          <path
            d="M 55 152 Q 94 140 132 150"
            fill="none"
            className="stroke-slate-200/90 dark:stroke-slate-700"
            strokeWidth={1.4}
            strokeLinecap="round"
          />
          <path
            d="M 60 174 Q 95 166 122 178"
            fill="none"
            className="stroke-slate-200/70 dark:stroke-slate-700/70"
            strokeWidth={1.2}
            strokeLinecap="round"
          />
        </g>

        {/* Interactive Fingers */}
        {fingers.map((f) => {
          const meta = FINGER_META[f.index];
          const isSelected = value === f.index;
          const isEnrolled = enrolledSet.has(f.index);

          // Rotate the finger capsule around its base
          const rotTransform = `rotate(${f.rotate} ${f.cx} ${f.cy})`;

          return (
            <g
              key={f.index}
              role="button"
              tabIndex={disabled ? -1 : 0}
              aria-label={`${meta.label} (FID ${f.index})${isEnrolled ? ' — تۆمارکراوە' : ''}`}
              aria-pressed={isSelected}
              onClick={() => !disabled && onChange(f.index)}
              onKeyDown={(e) => handleKeyDown(e, f.index)}
              className={`group outline-none focus-visible:opacity-95 ${
                disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
              }`}
              transform={rotTransform}
            >
              {/* Active soft outer glow ring */}
              {isSelected && (
                <rect
                  x={f.x - 3.5}
                  y={f.y - 3.5}
                  width={f.w + 7}
                  height={f.h + 7}
                  rx={f.rx + 3.5}
                  className="fill-indigo-500/15 stroke-indigo-400/50 dark:fill-indigo-400/20 dark:stroke-indigo-400/60"
                  strokeWidth={1.5}
                />
              )}

              {/* Finger body */}
              <rect
                x={f.x}
                y={f.y}
                width={f.w}
                height={f.h}
                rx={f.rx}
                strokeWidth={isSelected ? 1.8 : 1.5}
                className={
                  isSelected
                    ? 'fill-indigo-600 stroke-indigo-700 dark:fill-indigo-500 dark:stroke-indigo-300 transition-all duration-150'
                    : isEnrolled
                      ? 'fill-emerald-50 stroke-emerald-400 group-hover:fill-emerald-100 group-hover:stroke-emerald-500 dark:fill-emerald-950/60 dark:stroke-emerald-500 dark:group-hover:fill-emerald-900/60 transition-all duration-150'
                      : 'fill-slate-100 stroke-slate-300 group-hover:fill-indigo-50 group-hover:stroke-indigo-300 dark:fill-slate-800 dark:stroke-slate-600 dark:group-hover:fill-indigo-950/50 dark:group-hover:stroke-indigo-500 transition-all duration-150'
                }
              />

              {/* Subtle knuckle crease lines */}
              <line
                x1={f.x + f.w * 0.28}
                x2={f.x + f.w * 0.72}
                y1={f.y + f.h * 0.44}
                y2={f.y + f.h * 0.44}
                strokeLinecap="round"
                strokeWidth={1.1}
                className={
                  isSelected
                    ? 'stroke-white/25'
                    : isEnrolled
                      ? 'stroke-emerald-300/80 dark:stroke-emerald-700'
                      : 'stroke-slate-300/80 dark:stroke-slate-600'
                }
              />
              <line
                x1={f.x + f.w * 0.32}
                x2={f.x + f.w * 0.68}
                y1={f.y + f.h * 0.67}
                y2={f.y + f.h * 0.67}
                strokeLinecap="round"
                strokeWidth={1.1}
                className={
                  isSelected
                    ? 'stroke-white/20'
                    : isEnrolled
                      ? 'stroke-emerald-300/60 dark:stroke-emerald-700/70'
                      : 'stroke-slate-300/60 dark:stroke-slate-600/70'
                }
              />

              {/* Crisp upright number badge inside fingertip */}
              <text
                x={f.tx}
                y={f.ty + 4}
                textAnchor="middle"
                transform={f.rotate !== 0 ? `rotate(${-f.rotate} ${f.tx} ${f.ty})` : undefined}
                fontSize={compact ? 11.5 : 11}
                fontWeight={isSelected ? 700 : 600}
                fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                className={
                  isSelected
                    ? 'fill-white pointer-events-none'
                    : isEnrolled
                      ? 'fill-emerald-700 dark:fill-emerald-300 pointer-events-none'
                      : 'fill-slate-500 group-hover:fill-indigo-600 dark:fill-slate-400 dark:group-hover:fill-indigo-300 pointer-events-none'
                }
              >
                {f.index}
              </text>

              {/* Tiny enrolled checkmark dot (upright) */}
              {isEnrolled && (
                <g
                  transform={`translate(${f.x + f.w / 2}, ${f.y + 3.5})${
                    f.rotate !== 0 ? ` rotate(${-f.rotate})` : ''
                  }`}
                >
                  <circle
                    r={6.5}
                    className="fill-emerald-500 stroke-white dark:stroke-slate-900"
                    strokeWidth={1.6}
                  />
                  <path
                    d="M -2.7 0.2 L -0.7 2.2 L 2.9 -1.9"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth={1.6}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </g>
              )}
            </g>
          );
        })}
      </svg>

      <span
        className={`font-medium text-slate-500 dark:text-slate-400 mt-1 ${
          compact ? 'text-[10.5px]' : 'text-[11px]'
        }`}
      >
        {hand === 'left' ? 'دەستی چەپ' : 'دەستی ڕاست'}
      </span>
    </div>
  );
}

export interface HandFingerPickerProps {
  value: number;
  onChange: (fingerIndex: number) => void;
  enrolledFingers?: number[];
  compact?: boolean;
  disabled?: boolean;
  className?: string;
}

export default function HandFingerPicker({
  value,
  onChange,
  enrolledFingers = [],
  compact = false,
  disabled = false,
  className = '',
}: HandFingerPickerProps) {
  const enrolledSet = React.useMemo(() => new Set(enrolledFingers), [enrolledFingers]);
  const selected = FINGER_META[value] ?? FINGER_META[6];
  const isSelectedEnrolled = enrolledSet.has(selected.index);

  return (
    <div
      className={`rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900/60 ${
        compact ? 'p-3' : 'p-4'
      } ${className}`}
      dir="rtl"
    >
      {/* Top minimal row: caption + enrolled legend */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className={`font-medium text-slate-600 dark:text-slate-300 ${compact ? 'text-[11px]' : 'text-xs'}`}>
          پەنجە هەڵبژێرە
        </span>
        {enrolledSet.size > 0 && (
          <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            تۆمارکراوە ({enrolledSet.size})
          </span>
        )}
      </div>

      {/* Physical Left-to-Right Hands Container (must stay LTR so Left Hand is on the left) */}
      <div
        dir="ltr"
        className={`flex items-end justify-center ${compact ? 'gap-2 sm:gap-4' : 'gap-4 sm:gap-6'}`}
      >
        <SingleHandSvg
          hand="left"
          fingers={LEFT_HAND_FINGERS}
          value={value}
          enrolledSet={enrolledSet}
          onChange={onChange}
          compact={compact}
          disabled={disabled}
        />
        <div
          className={`w-px bg-slate-100 dark:bg-slate-800 self-center flex-shrink-0 ${
            compact ? 'h-20' : 'h-28'
          }`}
          aria-hidden="true"
        />
        <SingleHandSvg
          hand="right"
          fingers={RIGHT_HAND_FINGERS}
          value={value}
          enrolledSet={enrolledSet}
          onChange={onChange}
          compact={compact}
          disabled={disabled}
        />
      </div>

      {/* Selected finger pill */}
      <div className={`flex items-center justify-center ${compact ? 'mt-2.5' : 'mt-3.5'}`}>
        <div
          className={`inline-flex items-center gap-2 rounded-full border border-indigo-200/80 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-800 dark:text-indigo-200 ${
            compact ? 'px-2.5 py-1 text-[11px]' : 'px-3.5 py-1.5 text-xs'
          }`}
        >
          <span className="h-2 w-2 rounded-full bg-indigo-600 dark:bg-indigo-400 flex-shrink-0" />
          <span className="font-semibold">{selected.label}</span>
          <span className="text-indigo-300 dark:text-indigo-700">·</span>
          <span className="font-mono font-semibold tabular-nums" dir="ltr">
            FID #{selected.index}
          </span>
          {isSelectedEnrolled && (
            <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.5 text-[10px] font-medium">
              <Check className="w-2.5 h-2.5" />
              تۆمارکراوە
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
