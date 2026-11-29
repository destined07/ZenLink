/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#FCFCFD",
        surface: "#F4F3F4",
        ink: "#141314",
        primary: "#111113",
        secondary: "#454545",
        muted: "#5C5C5C",
        line: "#DDDDDD",
        panel: "#FFFFFF",
        accent: "#2563EB",
      },
      fontFamily: {
        display: ["Host Grotesk", "Geist Variable", "sans-serif"],
        sans: ["Instrument Sans", "Geist Variable", "sans-serif"],
        mono: ["JetBrains Mono Variable", "ui-monospace", "monospace"],
      },
      borderRadius: {
        panel: "14px",
      },
      boxShadow: {
        panel: "0 1px 2px rgba(20,19,20,.05), 0 12px 30px rgba(20,19,20,.04)",
        float: "0 24px 70px rgba(20,19,20,.12)",
      },
      keyframes: {
        "flow-dash": {
          to: { strokeDashoffset: "-24" },
        },
        "rise": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
      },
      animation: {
        "flow-dash": "flow-dash 1.2s linear infinite",
        rise: "rise .35s ease-out both",
      },
    },
  },
  plugins: [],
};
