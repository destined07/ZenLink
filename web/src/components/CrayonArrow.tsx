/**
 * Hand-drawn crayon arrow + "Click me" label pointing at the setup CTA.
 * The rough stroke comes from an SVG turbulence/displacement filter; the
 * reduced-motion global rule disables the idle nudge.
 */
interface CrayonArrowProps {
  direction?: "right" | "down";
  className?: string;
}

export function CrayonArrow({ direction = "right", className }: CrayonArrowProps) {
  const isDown = direction === "down";
  const filterId = `crayon-rough-${isDown ? "down" : "right"}`;
  const textId = `crayon-text-${isDown ? "down" : "right"}`;

  return (
    <svg
      viewBox={isDown ? "0 0 150 110" : "0 0 170 106"}
      className={className}
      aria-hidden="true"
      focusable="false"
      fill="none"
    >
      <defs>
        <filter id={filterId} x="-20%" y="-20%" width="140%" height="140%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.035 0.06"
            numOctaves="2"
            seed={isDown ? 8 : 4}
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="4.5"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
        <filter id={textId} x="-20%" y="-40%" width="140%" height="180%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.05 0.09"
            numOctaves="2"
            seed={isDown ? 11 : 9}
            result="noise"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale="2.4"
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>
      </defs>

      {isDown ? (
        <g filter={`url(#${filterId})`} strokeLinecap="round" strokeLinejoin="round">
          {/* wobbly vertical shaft pointing down */}
          <path
            d="M76 8 C70 28 82 42 76 62 C72 74 78 82 76 91"
            stroke="#0e9fb8"
            strokeWidth="5.5"
          />
          <path
            d="M77 12 C84 32 72 48 78 67 C80 77 75 84 77 92"
            stroke="#0e9fb8"
            strokeWidth="2.2"
            opacity="0.5"
          />
          {/* big cartoon arrowhead */}
          <path d="M52 72 C60 79 69 88 76 98" stroke="#0e9fb8" strokeWidth="5.5" />
          <path d="M101 70 C92 79 83 88 76 98" stroke="#0e9fb8" strokeWidth="5.5" />
          <path d="M56 78 C64 84 70 90 75 96" stroke="#0e9fb8" strokeWidth="2" opacity="0.45" />
        </g>
      ) : (
        <g filter={`url(#${filterId})`} strokeLinecap="round" strokeLinejoin="round">
          {/* wobbly horizontal shaft pointing right */}
          <path
            d="M8 58 C26 51 42 64 60 58 C80 51 98 63 122 57 C134 54 144 57 154 58"
            stroke="#0e9fb8"
            strokeWidth="5.5"
          />
          <path
            d="M12 63 C30 58 46 68 63 63 C82 57 100 67 124 62 C136 60 145 61 153 62"
            stroke="#0e9fb8"
            strokeWidth="2.2"
            opacity="0.48"
          />
          {/* big cartoon arrowhead */}
          <path d="M132 31 C141 42 150 51 161 58" stroke="#0e9fb8" strokeWidth="5.5" />
          <path d="M131 85 C141 74 151 65 161 58" stroke="#0e9fb8" strokeWidth="5.5" />
          <path d="M136 39 C143 46 150 52 157 56" stroke="#0e9fb8" strokeWidth="2" opacity="0.42" />
          <path d="M136 78 C144 70 150 64 157 60" stroke="#0e9fb8" strokeWidth="2" opacity="0.42" />
        </g>
      )}

      {/* handwritten label sitting over the arrow */}
      <g
        filter={`url(#${textId})`}
        transform={isDown ? "rotate(-7 46 56)" : "rotate(-7 64 78)"}
      >
        <text
          x={isDown ? 12 : 22}
          y={isDown ? 56 : 82}
          fontFamily={'"Marker Felt", "Chalkboard SE", "Comic Sans MS", cursive'}
          fontSize={isDown ? 27 : 28}
          fontWeight={700}
          letterSpacing="0.5"
          fill="#1a1a1a"
          stroke="#fafaf9"
          strokeWidth="6"
          paintOrder="stroke"
        >
          Click me
        </text>
        <text
          x={isDown ? 12 : 22}
          y={isDown ? 56 : 82}
          fontFamily={'"Marker Felt", "Chalkboard SE", "Comic Sans MS", cursive'}
          fontSize={isDown ? 27 : 28}
          fontWeight={700}
          letterSpacing="0.5"
          fill="#1a1a1a"
        >
          Click me
        </text>
      </g>
    </svg>
  );
}
