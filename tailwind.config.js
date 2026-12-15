/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        // Todas as cores vêm de variáveis CSS para que os temas (Configurações)
        // troquem a paleta inteira sem recompilar classes.
        ink: {
          950: 'rgb(var(--c-bg) / <alpha-value>)',
          900: 'rgb(var(--c-bg2) / <alpha-value>)',
          800: 'rgb(var(--c-card) / <alpha-value>)',
          700: 'rgb(var(--c-tile) / <alpha-value>)',
          600: 'rgb(var(--c-line) / <alpha-value>)',
        },
        accent: {
          DEFAULT: 'rgb(var(--c-accent) / <alpha-value>)',
          soft: 'rgb(var(--c-accent-soft) / <alpha-value>)',
          dim: 'rgb(var(--c-accent-dim) / <alpha-value>)',
        },
        second: 'rgb(var(--c-second) / <alpha-value>)',
        danger: '#FF5566',
      },
      fontFamily: {
        sans: ['Inter', 'Segoe UI', 'Roboto', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        xl2: '1.25rem',
      },
      boxShadow: {
        glow: '0 0 0 2px rgb(var(--c-accent) / 0.9), 0 10px 40px -10px rgb(var(--c-accent) / 0.45)',
        panel: '0 24px 80px -20px rgba(0,0,0,0.75)',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'slide-up': {
          from: { opacity: '0', transform: 'translateY(14px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'scale-in': {
          from: { opacity: '0', transform: 'scale(0.96)' },
          to: { opacity: '1', transform: 'scale(1)' },
        },
        shimmer: {
          '100%': { transform: 'translateX(100%)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 220ms ease-out both',
        'slide-up': 'slide-up 260ms cubic-bezier(0.22,1,0.36,1) both',
        'scale-in': 'scale-in 180ms ease-out both',
      },
    },
  },
  plugins: [],
}
