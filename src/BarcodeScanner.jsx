import { useEffect, useRef } from 'react'

/**
 * カメラでJAN/ISBNバーコードを読み取る。
 * まず標準の BarcodeDetector を試し、無い環境では ZXing にフォールバックする。
 * dvd-jan-scan-db で使っている構成と同じ。
 */
export function BarcodeScanner({ onDetected, onError }) {
  const videoRef = useRef(null)
  const stopRef = useRef(null)

  useEffect(() => {
    let cancelled = false

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        onError('この端末ではカメラを利用できません。JANコードを直接入力してください。')
        return
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        const video = videoRef.current
        if (!video) return
        video.srcObject = stream
        await video.play()
        stopRef.current = () => stream.getTracks().forEach((track) => track.stop())

        if ('BarcodeDetector' in window) {
          const detector = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a'] })
          const tick = async () => {
            if (cancelled) return
            try {
              const codes = await detector.detect(video)
              const value = codes[0]?.rawValue
              if (value) {
                onDetected(value)
                return
              }
            } catch { /* フレーム単位の失敗は無視して次を試す */ }
            requestAnimationFrame(tick)
          }
          requestAnimationFrame(tick)
          return
        }

        const { BrowserMultiFormatReader } = await import('@zxing/browser')
        const reader = new BrowserMultiFormatReader()
        const controls = await reader.decodeFromVideoElement(video, (result) => {
          if (result && !cancelled) {
            onDetected(result.getText())
            controls.stop()
          }
        })
        const previousStop = stopRef.current
        stopRef.current = () => { controls.stop(); previousStop?.() }
      } catch (error) {
        onError(
          error?.name === 'NotAllowedError'
            ? 'カメラの使用が許可されませんでした。ブラウザの設定を確認してください。'
            : 'カメラを起動できませんでした。JANコードを直接入力してください。',
        )
      }
    }

    start()
    return () => {
      cancelled = true
      stopRef.current?.()
    }
  }, [onDetected, onError])

  return (
    <div className="scanner">
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video ref={videoRef} playsInline muted />
      <p>商品のバーコードを枠内に写してください。</p>
    </div>
  )
}
