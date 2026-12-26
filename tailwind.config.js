/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: [
          'Pretendard Variable',
          'Pretendard',
          '-apple-system',
          'BlinkMacSystemFont',
          'Apple SD Gothic Neo',
          'Noto Sans KR',
          'sans-serif',
        ],
        serif: [
          'Gowun Batang',
          'Noto Serif KR',
          'Georgia',
          'serif',
        ],
      },
      colors: {
        paper: {
          50: '#FAF8F4',
          100: '#F4EFE6',
          200: '#E8DFD0',
          300: '#D4C5AE',
        },
        ink: {
          900: '#1C1917',
          700: '#44403C',
          500: '#78716C',
        },
        brand: {
          50: '#EEF5F1',
          100: '#D7E8DF',
          500: '#2E6F56',
          600: '#245844',
          700: '#1B4434',
        },
      },
    },
  },
  plugins: [],
};
