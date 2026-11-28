import assert from 'node:assert/strict'
import { test } from 'node:test'
import { liveKitServerUrl } from './livekitUrl.ts'

test('в разработке адрес строится из адреса страницы: localhost, адрес в сети, http', () => {
  assert.equal(liveKitServerUrl('wss://192.168.0.63:5173/livekit', { protocol: 'https:', host: 'localhost:5173' }, true), 'wss://localhost:5173/livekit')
  assert.equal(liveKitServerUrl('wss://172.20.10.3:5173/livekit', { protocol: 'https:', host: '192.168.0.220:5173' }, true), 'wss://192.168.0.220:5173/livekit')
  assert.equal(liveKitServerUrl('ws://localhost:7880', { protocol: 'http:', host: 'localhost:5173' }, true), 'ws://localhost:5173/livekit')
})

test('в разработке внешний LiveKit (Cloud, свой сервер) берётся из ответа бэкенда', () => {
  assert.equal(liveKitServerUrl('wss://skillswap-abc123.livekit.cloud', { protocol: 'https:', host: 'bean-notified.trycloudflare.com' }, true), 'wss://skillswap-abc123.livekit.cloud')
  assert.equal(liveKitServerUrl('wss://livekit.example.com', { protocol: 'https:', host: 'localhost:5173' }, true), 'wss://livekit.example.com')
})

test('в разработке локальный LiveKit по адресу в сети и 127.0.0.1 идёт через прокси Vite', () => {
  assert.equal(liveKitServerUrl('ws://127.0.0.1:7880', { protocol: 'https:', host: 'bean-notified.trycloudflare.com' }, true), 'wss://bean-notified.trycloudflare.com/livekit')
  assert.equal(liveKitServerUrl('ws://10.0.0.5:7880', { protocol: 'http:', host: 'localhost:5173' }, true), 'ws://localhost:5173/livekit')
})

test('вне разработки адрес берётся из ответа бэкенда как есть', () => {
  assert.equal(liveKitServerUrl('wss://livekit.example.com', { protocol: 'https:', host: 'skillswap.example.com' }, false), 'wss://livekit.example.com')
})
