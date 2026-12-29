/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#fafaf9",
        surface: "#f3f2ef",
        sunken: "#eceae6",
        ink: "#1a1a1a",
        primary: "#1a1a1a",
        secondary: "#5c5b57",
        muted: "#8a8883",
        line: "#e6e4df",
        panel: "#ffffff",
        accent: "#0e7490",
        peach: "#8fe8f5",
        sky: "#7ddff0",
        lilac: "#a5e8f2",
        rose: "#7edce8",
        amber: "#22b8cf",
      },
      fontFamily: {
        display: ['"Geist Variable"', '"Geist"', "ui-sans-serif", "system-ui", "sans-serif"],
        serif: ['"Playfair Display Variable"', "Georgia", "serif"],
        sans: ['"Geist Variable"', '"Geist"', "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ['"Geist Mono Variable"', '"Geist Mono"', "ui-monospace", "monospace"],
      },
      borderRadius: {
        panel: "16px",
      },
      boxShadow: {
        panel: "0 1px 2px rgba(26,26,26,.04), 0 14px 34px -18px rgba(26,26,26,.12)",
        float: "0 40px 80px -32px rgba(8,51,68,.35)",
        lift: "0 10px 24px -14px rgba(26,26,26,.28)",
      },
      transitionTimingFunction: {
        premium: "cubic-bezier(0.22, 1, 0.36, 1)",
        hop: "cubic-bezier(0.2, 0.7, 0.2, 1)",
      },
      keyframes: {
        "flow-dash": {
          to: { strokeDashoffset: "-24" },
        },
        rise: {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "float-soft": {
          "0%, 100%": { transform: "translateY(0)" },
          "50%": { transform: "translateY(-8px)" },
        },
      },
      animation: {
        "flow-dash": "flow-dash 1.2s linear infinite",
        rise: "rise .35s ease-out both",
        "float-soft": "float-soft 9s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
