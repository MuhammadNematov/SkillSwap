import assert from 'node:assert/strict'
import { test } from 'node:test'
import { isLocalDevHost } from './devTools.ts'

test('панели разработчика только на localhost', () => {
  for (const h of ['localhost', 'LOCALHOST', '127.0.0.1', '::1', '[::1]']) assert.equal(isLocalDevHost(h), true, h)
})

test('по ссылке туннеля и адресу в сети панелей нет', () => {
  for (const h of ['particularly-seas-wagner-subsidiary.trycloudflare.com', '172.20.10.2', '192.168.0.220', 'skillswap.tj', 'localhost.evil.com']) assert.equal(isLocalDevHost(h), false, h)
})
