const probeTimeoutMs = 6000
const endProbeTime = 1e10

export function isVideoFile(file: File) {
  return file.type.startsWith('video/') || /\.(?:webm|mp4|mov|m4v|mkv|avi|ogv)$/i.test(file.name)
}

export function readVideoDuration(file: File, signal: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const video = document.createElement('video')
    const url = URL.createObjectURL(file)
    const events = ['loadedmetadata', 'loadeddata', 'durationchange', 'seeked', 'timeupdate']
    let triedSeeking = false

    const timeout = window.setTimeout(() => fail(new Error('讀取影片長度逾時，請選擇其他影片')), probeTimeoutMs)

    function cleanUp() {
      window.clearTimeout(timeout)
      for (const event of events) video.removeEventListener(event, checkDuration)
      video.removeEventListener('error', onError)
      signal.removeEventListener('abort', onAbort)
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
    }

    function fail(error: unknown) {
      cleanUp()
      reject(error)
    }

    function onError() {
      fail(new Error('無法讀取這支影片，請選擇其他影片'))
    }

    function onAbort() {
      fail(signal.reason)
    }

    function checkDuration() {
      if (video.readyState < 1) return
      if (Number.isFinite(video.duration) && video.duration > 0) {
        const duration = video.duration
        cleanUp()
        resolve(duration)
      } else if (!triedSeeking && !Number.isFinite(video.duration)) {
        // 例如未寫入長度欄位的 WebM，讓瀏覽器定位到影片末端重新計算。
        triedSeeking = true
        video.preload = 'auto'
        try {
          video.currentTime = endProbeTime
        } catch {
          // 等瀏覽器載入更多資料後再嘗試，仍受同一個逾時限制。
          triedSeeking = false
        }
      }
    }

    for (const event of events) video.addEventListener(event, checkDuration)
    video.addEventListener('error', onError)
    signal.addEventListener('abort', onAbort, { once: true })
    video.preload = 'metadata'
    video.src = url
  })
}
