import type { Config } from 'tailwindcss';

export default {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-geist)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-geist-mono)', 'monospace'],
      },
      colors: {
        white: 'var(--surface)',
        gray: {
          50: 'var(--canvas)', 100: 'var(--elevated)', 200: 'var(--line)', 300: 'var(--line)',
          400: 'var(--muted)', 500: 'var(--muted)', 600: 'var(--muted)', 700: 'var(--text)', 900: 'var(--text)',
        },
        brand: {
          50: 'var(--selected)', 200: 'var(--line)', 500: 'var(--accent)', 600: 'var(--accent)',
          700: 'var(--accent-hover)', 800: 'var(--accent-text)',
        },
        red: { 50: 'var(--error-bg)', 200: 'var(--line)', 600: 'var(--error)', 700: 'var(--error)' },
        green: { 600: 'var(--success)', 700: 'var(--success)' },
      },
    },
  },
  plugins: [],
} satisfies Config;
