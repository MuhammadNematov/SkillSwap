// Адрес сервера LiveKit для подключения к видеокомнате.
// В разработке с локальным LiveKit (бэкенд отдаёт адрес на localhost/127.0.0.1) он строится из адреса страницы: wss://{location.host}/livekit
// (http-страница даёт ws://). Сигнальный канал идёт через прокси Vite (/livekit → localhost:7880, vite.config.ts), поэтому адрес работает одинаково
// на https://localhost:5173, по адресу Mac в сети и через туннель, и смена IP его не ломает (как относительные ссылки на файлы).
// Если бэкенд отдаёт внешний адрес (LiveKit Cloud, свой сервер: настройка LiveKit:Url), он берётся как есть — и в разработке, и вне её.
export function liveKitServerUrl(fromServer: string, location: Pick<Location, 'protocol' | 'host'> = window.location, dev: boolean = import.meta.env.DEV): string {
  if (!dev || !isLocalServer(fromServer)) return fromServer
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/livekit`
}

// Локальный LiveKit из docker-compose: адрес на этой машине или на её адресе в сети (старые настройки LiveKit:Url с IP).
function isLocalServer(url: string): boolean {
  let host: string
  try {
    host = new URL(url).hostname
  } catch {
    return true
  }
  return host === 'localhost' || host === '[::1]' || /^(127|10|192\.168|172\.(1[6-9]|2\d|3[01]))\.\d+\.\d+(\.\d+)?$/.test(host)
}
