/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: ['class', '[data-theme-mode="dark"]'],
  corePlugins: {
    // Avoid breaking existing buttons, inputs, tables, and typography via unconstrained reset
    preflight: false,
  },
  theme: {
    extend: {
      colors: {
        // NagarMitra AI Layered Dark Navy Palette (Rule 2)
        'nm-bg': '#0B1220',
        'nm-sidebar': '#111C30',
        'nm-card': '#17243A',
        'nm-card-hover': '#202F46',
        'nm-card-subtle': '#111C30',
        'nm-elevated': '#202F46',
        'nm-primary': '#4F8CFF',
        'nm-primary-hover': '#3B82F6',
        'nm-ai': '#A78BFA',
        'nm-ai-hover': '#8B5CF6',
        'nm-success': '#34D399',
        'nm-warning': '#FBBF24',
        'nm-critical': '#FB7185',
        'nm-info': '#38BDF8',
        'nm-text-primary': '#F1F5F9',
        'nm-text-secondary': '#B0BDD0',
        'nm-text-muted': '#94A3B8',
        'nm-border': 'rgba(255, 255, 255, 0.08)',
        'nm-border-strong': 'rgba(255, 255, 255, 0.16)',
        'nm-border-focus': 'rgba(79, 140, 255, 0.5)',
      },
      fontFamily: {
        sans: ['Inter', 'Plus Jakarta Sans', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      boxShadow: {
        'nm-card': '0 4px 20px -2px rgba(0, 0, 0, 0.35)',
        'nm-elevated': '0 10px 30px -4px rgba(0, 0, 0, 0.45)',
        'nm-glow-ai': '0 0 25px -5px rgba(167, 139, 250, 0.25)',
        'nm-glow-blue': '0 0 25px -5px rgba(79, 140, 255, 0.25)',
      },
      backgroundImage: {
        'nm-gradient-dark': 'linear-gradient(135deg, #0B1220 0%, #111C30 60%, #17243A 100%)',
        'nm-gradient-card': 'linear-gradient(135deg, rgba(23, 36, 58, 0.95) 0%, rgba(32, 47, 70, 0.98) 100%)',
        'nm-gradient-ai': 'linear-gradient(135deg, #A78BFA 0%, #818CF8 50%, #4F8CFF 100%)',
      }
    },
  },
  plugins: [],
};
