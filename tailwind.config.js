/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,jsx,ts,tsx}',
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      colors: {
        // Node type colours — mirrors the Python visualiser's COLOR_MAP
        'node-entry':    '#2ecc71',
        'node-exit':     '#e74c3c',
        'node-dropoff':  '#3498db',
        'node-inter':    '#f39c12',
        'node-ped':      '#9b59b6',
        'node-id':       '#e84393',

        // Vehicle state colours
        'veh-moving':    '#4ade80',
        'veh-waiting':   '#f97316',
        'veh-dropping':  '#a78bfa',
      },
    },
  },
  plugins: [],
}
