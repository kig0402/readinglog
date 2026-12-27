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
          'MaruBuri',
          'MaruBuriBold',
          'Noto Serif KR',
          'Georgia',
          'serif',
        ],
        ridibatang: [
          'RIDIBatang',
          'MaruBuri',
          'Noto Serif KR',
          'Georgia',
          'serif',
        ],
      },
      colors: {
        paper: {
          50: '#FFFFFF',
          100: '#F4F4F5',
          200: '#E4E4E7',
          300: '#D4D4D8',
        },
        ink: {
          900: '#09090B',
          700: '#3F3F46',
          500: '#71717A',
        },
        brand: {
          50: '#F4F4F5',
          100: '#E4E4E7',
          500: '#3F3F46',
          600: '#18181B',
          700: '#09090B',
        },
      },
    },
  },
  plugins: [],
};
