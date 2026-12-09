/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: "#0B1640",
        cobalt: {
          50: "#EEF2FF",
          100: "#DCE3FF",
          200: "#BDC7FF",
          300: "#8FA6FF",
          400: "#5E7BFF",
          500: "#2F5BFF",
          600: "#284CD9",
          700: "#203EAF",
          800: "#172D81",
          900: "#0B1640",
        },
        sunbeam: "#FFC93C",
        mint: "#22C997",
        rose: "#FF5C7A",
        cloud: "#F5F7FC",
        line: "#E4E7F0",
        ink: "#111528",
        slate: "#5A6178",
        mute: "#9AA0B4",
      },
      fontFamily: {
        display: ['"Plus Jakarta Sans"', "Inter", "sans-serif"],
        sans: ["Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["Inter", "system-ui", "sans-serif"],
      },
    },
  },
  plugins: [],
};
