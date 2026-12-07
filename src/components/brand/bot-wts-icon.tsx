import * as React from "react";
import { cn } from "@/lib/utils";

interface BotWtsLogoProps {
  className?: string;
  size?: number;
  variant?: "default" | "mono" | "badge";
}

/**
 * Icono de marca BOT WTS: burbuja de chat azul (#2563EB -> #1A5FAD) con letras "TWS" en su interior.
 */
export function BotWtsLogo({
  className,
  size = 24,
  variant = "default",
}: BotWtsLogoProps) {
  const uid = React.useId().replace(/:/g, "");

  if (variant === "mono") {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={cn("shrink-0", className)}
        aria-hidden="true"
      >
        <path
          d="M18 4C9.716 4 3 9.82 3 17C3 20.36 4.48 23.42 6.91 25.72L4.8 31.8L11.48 29.55C13.48 30.17 15.69 30.5 18 30.5C26.284 30.5 33 24.68 33 17.5C33 10.32 26.284 4 18 4Z"
          fill="currentColor"
          fillOpacity="0.2"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <text
          x="18"
          y="20.6"
          textAnchor="middle"
          fill="currentColor"
          fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
          fontSize="10.2"
          fontWeight="800"
          letterSpacing="-0.3"
        >
          TWS
        </text>
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("shrink-0", className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id={`tws-chat-bg-${uid}`}
          x1="4"
          y1="4"
          x2="36"
          y2="36"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1A5FAD" />
        </linearGradient>
      </defs>

      {/* Burbuja de chat azul */}
      <path
        d="M20 4.5C10.887 4.5 3.5 10.992 3.5 19C3.5 22.74 5.107 26.15 7.75 28.72L5.35 35.5L12.78 33.02C15.02 33.7 17.45 34.08 20 34.08C29.113 34.08 36.5 27.588 36.5 19.58C36.5 11.572 29.113 4.5 20 4.5Z"
        fill={`url(#tws-chat-bg-${uid})`}
      />

      {/* Brillo sutil superior */}
      <path
        d="M20 6C11.716 6 5 11.82 5 19C5 22.28 6.4 25.27 8.71 27.55"
        stroke="white"
        strokeOpacity="0.22"
        strokeWidth="1.2"
        strokeLinecap="round"
      />

      {/* Letras TWS centradas */}
      <text
        x="20"
        y="22.8"
        textAnchor="middle"
        fill="#FFFFFF"
        fontFamily="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
        fontSize="11.2"
        fontWeight="800"
        letterSpacing="-0.3"
      >
        TWS
      </text>
    </svg>
  );
}
