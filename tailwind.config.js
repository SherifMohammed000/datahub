/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./src/app/**/*.{ts,tsx}",
    "./src/components/**/*.{ts,tsx}",
    "./src/lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        mtn: { DEFAULT: "#FFCC00", dark: "#E5B800" },
        telecel: { DEFAULT: "#E60000", dark: "#B80000" },
        at: { DEFAULT: "#005696", dark: "#003F6E" },
        brand: {
          50: "#EFF6FF",
          500: "#2563EB",
          600: "#1D4ED8",
          700: "#1E40AF",
        },
      },
      fontFamily: {
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};
