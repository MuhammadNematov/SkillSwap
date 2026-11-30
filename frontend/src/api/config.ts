// Заглушки (mock) вместо бэкенда. В разработке включены, пока не задано VITE_USE_MOCKS=false.
// В сборке для сайта (npm run build) наоборот: выключены, если явно не задано VITE_USE_MOCKS=true, —
// забытая переменная в Vercel не должна превратить настоящий сайт в демо на заглушках.
export const USE_MOCKS = import.meta.env.PROD
  ? import.meta.env.VITE_USE_MOCKS === 'true'
  : import.meta.env.VITE_USE_MOCKS !== 'false'

export const API_URL: string = import.meta.env.VITE_API_URL ?? '/api/v1'
