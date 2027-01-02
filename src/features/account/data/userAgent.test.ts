import { describe, expect, it } from 'vitest'
import { deviceLabel } from './userAgent'

/* 各瀏覽器實際送出的 user agent（節錄自各家瀏覽器的公開範例） */
const agents = {
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  windowsEdge:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70',
  windowsOpera:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  macFirefox: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0',
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  ipadSafari:
    'Mozilla/5.0 (iPad; CPU OS 17_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.7 Mobile/15E148 Safari/604.1',
  androidChrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  androidSamsung:
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0',
  chromeOs: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
}

describe('deviceLabel', () => {
  // spectra-scenario: account-security / Device label
  it.each([
    [agents.windowsChrome, 'Windows / Chrome'],
    [agents.windowsEdge, 'Windows / Edge'],
    [agents.windowsOpera, 'Windows / Opera'],
    [agents.macSafari, 'macOS / Safari'],
    [agents.macFirefox, 'macOS / Firefox'],
    [agents.iphoneSafari, 'iPhone / Safari'],
    [agents.iphoneChrome, 'iPhone / Chrome'],
    [agents.ipadSafari, 'iPad / Safari'],
    [agents.androidChrome, 'Android / Chrome'],
    [agents.androidSamsung, 'Android / Samsung Internet'],
    [agents.linuxFirefox, 'Linux / Firefox'],
    [agents.chromeOs, 'ChromeOS / Chrome'],
  ])('%s → %s', (userAgent, label) => {
    expect(deviceLabel(userAgent)).toBe(label)
  })

  it('only one part recognised: the other part is Unknown', () => {
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64)')).toBe('Windows / Unknown')
    expect(deviceLabel('SomeBot Firefox/133.0')).toBe('Unknown / Firefox')
  })

  // spectra-scenario: account-security / Device label
  it('nothing recognised: Unknown', () => {
    expect(deviceLabel('curl/8.5.0')).toBe('Unknown')
  })

  it('no user agent: —', () => {
    expect(deviceLabel(null)).toBe('—')
    expect(deviceLabel('')).toBe('—')
    expect(deviceLabel('   ')).toBe('—')
  })
})
