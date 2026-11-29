// Панели «Режим разработчика» показываются только на самом компьютере разработчика (адрес localhost):
// бэкенд отвечает на /dev/* только с loopback, а по ссылке туннеля или адресу в сети панель была бы видна чужим и не работала бы.
// В местах вызова условие пишется как import.meta.env.DEV && ... && isLocalDevHost(...), чтобы панель не попала в продакшен-сборку.
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '::1', '[::1]']

export function isLocalDevHost(hostname: string): boolean {
  return LOCAL_HOSTS.includes(hostname.toLowerCase())
}
