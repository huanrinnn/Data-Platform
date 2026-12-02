/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,ts,tsx}'],
  darkMode: ['class', '.dark'],
  theme: {
    extend: {
      colors: {
        // ==== Brand / primary scale (design system: professional blue) ====
        brand: {
          50: '#EEF3FF',
          100: '#DCE6FE',
          200: '#BFD0FD',
          300: '#93B0FB',
          400: '#6088F7',
          500: '#3B82F6',
          600: '#2563EB',
          700: '#1E40AF', // primary
          800: '#1B3796',
          900: '#172E7A',
        },
        // amber accent, reserved for CTA / attention marks only
        accent: {
          50: '#FFF8EB',
          100: '#FEEDC7',
          200: '#FDD98A',
          300: '#FBC04D',
          400: '#F9A825',
          500: '#D97706', // accent
          600: '#B45309',
          700: '#92400E',
        },
        // neutral surface & text
        surface: {
          page: '#F8FAFC',
          card: '#FFFFFF',
          sunken: '#F1F5F9',
          hover: '#F1F5F9',
          border: '#E2E8F0',
          'border-strong': '#CBD5E1',
        },
        ink: {
          900: '#0F172A', // primary text
          700: '#334155', // secondary text
          500: '#64748B', // tertiary / caption
          400: '#94A3B8', // placeholder / disabled
        },
        state: {
          success: '#059669',
          'success-bg': '#ECFDF5',
          warning: '#D97706',
          'warning-bg': '#FFFBEB',
          danger: '#DC2626',
          'danger-bg': '#FEF2F2',
          info: '#2563EB',
          'info-bg': '#EFF6FF',
        },
      },
      fontFamily: {
        sans: [
          'Inter',
          'Noto Sans SC',
          'PingFang SC',
          'Microsoft YaHei',
          'system-ui',
          'sans-serif',
        ],
        mono: ['Fira Code', 'JetBrains Mono', 'ui-monospace', 'Consolas', 'monospace'],
      },
      fontSize: {
        // dense console type scale (density 8/10)
        '2xs': ['11px', '16px'],
        xs: ['12px', '18px'],
        sm: ['13px', '20px'],
        base: ['14px', '22px'],
        md: ['15px', '24px'],
        lg: ['17px', '26px'],
        xl: ['20px', '28px'],
        '2xl': ['24px', '32px'],
        '3xl': ['30px', '38px'],
      },
      borderRadius: {
        sm: '6px',
        DEFAULT: '8px',
        md: '8px',
        lg: '10px',
        xl: '12px',
      },
      boxShadow: {
        // soft-ui evolution: softer than flat, clearer than neumorphism
        card: '0 1px 2px rgba(15, 23, 42, 0.04), 0 1px 3px rgba(15, 23, 42, 0.06)',
        raised: '0 2px 4px rgba(15, 23, 42, 0.05), 0 6px 16px rgba(15, 23, 42, 0.08)',
        overlay: '0 8px 24px rgba(15, 23, 42, 0.12), 0 2px 6px rgba(15, 23, 42, 0.06)',
        focus: '0 0 0 3px rgba(30, 64, 175, 0.18)',
      },
      transitionDuration: {
        DEFAULT: '200ms',
      },
      transitionTimingFunction: {
        standard: 'cubic-bezier(0.2, 0, 0.2, 1)',
      },
      spacing: {
        // 4/8 rhythm, dense end of the scale
        '0.5': '2px',
        1: '4px',
        2: '8px',
        3: '12px',
        4: '16px',
        6: '24px',
        8: '32px',
      },
    },
  },
  plugins: [],
}
