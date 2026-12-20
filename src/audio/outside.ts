// Outside capture: Grab from things that are NOT in the song.
//
// "Listening" feeds a live source into its own Grab ring under the id
// 'input', so the Bank's Grab input works retroactively like any track:
//   • Browser: a microphone / audio-interface input (getUserMedia), or a
//     shared browser tab / the screen with its audio (getDisplayMedia —
//     Chrome and Edge; on Windows "share system audio" captures every app).
// (The Synthyy desktop app adds native inputs and Windows loopback devices.)

import { engine as toneEngine } from './engine'
import { toast } from '../state/store'

export type ListenSource = { id: string; label: string; kind: 'input' | 'screen' }

let current: { id: string; stop: () => void } | null = null
let version = 0
const listeners = new Set<() => void>()
const emit = () => { version++; listeners.forEach(l => l()) }
export const subscribeListen = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
export const listenVersion = () => version
export const listeningTo = () => current?.id ?? null

/** What can be listened to on this platform. */
export async function listenSources(): Promise<ListenSource[]> {
  const out: ListenSource[] = []
  const md = navigator.mediaDevices
  if (typeof md?.getDisplayMedia === 'function') out.push({ id: 'screen', label: 'A browser tab or the screen (with its audio)', kind: 'screen' })
  try {
    const devs = (await md.enumerateDevices()).filter(d => d.kind === 'audioinput')
    devs.forEach((d, i) => out.push({ id: `dev:${d.deviceId}`, label: d.label || (i === 0 ? 'Default input' : `Input ${i + 1}`), kind: 'input' }))
    if (!devs.length) out.push({ id: 'dev:', label: 'Microphone / input', kind: 'input' })
  } catch { out.push({ id: 'dev:', label: 'Microphone / input', kind: 'input' }) }
  return out
}

export function stopListening() {
  if (!current) return
  try { current.stop() } catch { /* ok */ }
  current = null
  emit()
}

/** Start feeding `id` (from listenSources) into the 'input' Grab ring. */
export async function startListening(id: string): Promise<boolean> {
  stopListening()
  try {
    await toneEngine.ensureStarted()
    let stream: MediaStream
    if (id === 'screen') {
      // Chrome only delivers audio with a video track; the video is dropped
      stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } as any })
      stream.getVideoTracks().forEach(t => t.stop())
      if (!stream.getAudioTracks().length) {
        toast('No audio was shared — tick “Share tab audio” (or “Share system audio”) in the picker')
        return false
      }
    } else {
      const deviceId = id.replace(/^dev:/, '')
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { ...(deviceId ? { deviceId: { exact: deviceId } } : {}), echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      })
    }
    const ctx = (await import('tone')).getContext().rawContext as AudioContext
    const src = ctx.createMediaStreamSource(stream)
    toneEngine.attachGrabSource('input', src)
    const onEnded = () => { if (current?.id === id) stopListening() }
    stream.getAudioTracks().forEach(t => t.addEventListener('ended', onEnded))
    current = {
      id,
      stop: () => {
        toneEngine.detachGrabSource('input')
        try { src.disconnect() } catch { /* ok */ }
        stream.getTracks().forEach(t => t.stop())
      },
    }
    emit()
    return true
  } catch (e) {
    toast(id === 'screen' ? 'Screen/tab sharing was cancelled or blocked' : 'Microphone permission denied')
    return false
  }
}
