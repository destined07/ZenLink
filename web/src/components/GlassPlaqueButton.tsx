/**
 * From Uiverse.io by dexter-st - https://uiverse.io/dexter-st/terrible-mule-36
 * MIT License, Copyright (c) dexter-st
 */
import type { ReactNode } from "react";

interface GlassPlaqueButtonProps {
  onClick?: () => void;
  firstLine: ReactNode;
  secondLine: ReactNode;
  hintIdle?: string;
  hintHover?: string;
  hintClick?: string;
  ariaLabel?: string;
  className?: string;
}

export function GlassPlaqueButton({
  onClick,
  firstLine,
  secondLine,
  hintIdle = "Hover to reveal guide",
  hintHover = "Click to open setup",
  hintClick = "Click to open setup",
  ariaLabel,
  className,
}: GlassPlaqueButtonProps) {
  return (
    <div className={`zl-plaque ${className ?? ""}`}>
      <button type="button" className="zl-plaque__btn" onClick={onClick} aria-label={ariaLabel}>
        <span className="zl-plaque__frame">
          <span className="zl-plaque__point zl-plaque__point--top zl-plaque__point--left" />
          <span className="zl-plaque__point zl-plaque__point--top zl-plaque__point--right" />
          <span className="zl-plaque__point zl-plaque__point--bottom zl-plaque__point--left" />
          <span className="zl-plaque__point zl-plaque__point--bottom zl-plaque__point--right" />
        </span>
        <span className="zl-plaque__txt-box">
          <span className="zl-plaque__txt">{firstLine}</span>
          <span className="zl-plaque__txt">{secondLine}</span>
        </span>
      </button>
      <div className="zl-plaque__hint zl-plaque__hint--one" aria-hidden="true">
        {hintIdle}
      </div>
      <div className="zl-plaque__hint zl-plaque__hint--two" aria-hidden="true">
        {hintHover || hintClick}
      </div>
    </div>
  );
}
