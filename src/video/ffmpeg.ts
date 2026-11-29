import { execFile } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { ensureDir } from '../storage'

const run = promisify(execFile)

export async function ffmpeg(args: string[]) {
  try {
    await run('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { maxBuffer: 64 * 1024 * 1024 })
  } catch (e) {
    const err = e as Error & { stderr?: string }
    throw new Error(`FFmpeg greška: ${err.stderr || err.message}`)
  }
}

export interface Probe {
  width: number
  height: number
  duration: number
  hasAudio: boolean
}

export async function probe(file: string): Promise<Probe> {
  const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height:format=duration', '-of', 'json', file])
  const data = JSON.parse(stdout) as { streams: { codec_type: string; width?: number; height?: number }[]; format: { duration?: string } }
  const video = data.streams.find((s) => s.codec_type === 'video')
  return {
    width: video?.width ?? 0,
    height: video?.height ?? 0,
    duration: Number(data.format.duration ?? 0),
    hasAudio: data.streams.some((s) => s.codec_type === 'audio'),
  }
}

const W = 1080
const H = 1920
const FPS = 30
const VCODEC = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', String(FPS)]
const ACODEC = ['-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2']

export async function clipWithOverlay(input: string, overlayPng: string, out: string, fadeIn = true) {
  const info = await probe(input)
  const dur = info.duration.toFixed(2)
  const fade = fadeIn ? `,fade=t=in:st=0:d=0.25` : ''
  const vf = `[0:v]scale=${W}:${H}:force_original_aspect_ratio=increase,crop=${W}:${H},setsar=1,fps=${FPS}${fade}[bg];[bg][1:v]overlay=0:0:format=auto[v]`
  const audio = info.hasAudio ? ['-map', '0:a:0'] : ['-f', 'lavfi', '-t', dur, '-i', 'anullsrc=r=48000:cl=stereo']
  const args = info.hasAudio
    ? ['-i', input, '-i', overlayPng, '-filter_complex', vf, '-map', '[v]', ...audio, ...VCODEC, ...ACODEC, '-t', dur, out]
    : ['-i', input, '-i', overlayPng, ...audio, '-filter_complex', vf, '-map', '[v]', '-map', '2:a', ...VCODEC, ...ACODEC, '-t', dur, out]
  await ensureDir(path.dirname(out))
  await ffmpeg(args)
}

export async function stillClip(png: string, seconds: number, out: string) {
  await ensureDir(path.dirname(out))
  await ffmpeg([
    '-loop', '1', '-t', String(seconds), '-i', png,
    '-f', 'lavfi', '-t', String(seconds), '-i', 'anullsrc=r=48000:cl=stereo',
    '-vf', `scale=${W}:${H},setsar=1,fps=${FPS},fade=t=in:st=0:d=0.3`,
    '-map', '0:v', '-map', '1:a', ...VCODEC, ...ACODEC, '-shortest', out,
  ])
}

export async function concat(segments: string[], out: string) {
  const list = path.join(path.dirname(out), 'concat.txt')
  await fs.writeFile(list, segments.map((s) => `file '${s.replace(/'/g, "'\\''")}'`).join('\n'))
  await ffmpeg(['-f', 'concat', '-safe', '0', '-i', list, ...VCODEC, ...ACODEC, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-movflags', '+faststart', out])
}

export async function extractFrame(input: string, seconds: number, out: string) {
  await ensureDir(path.dirname(out))
  await ffmpeg(['-ss', seconds.toFixed(2), '-i', input, '-frames:v', '1', '-q:v', '2', out])
}

export async function kenBurns(still: string, seconds: number, out: string, variant = 0) {
  const frames = Math.round(seconds * FPS)
  const moves = [
    `z='min(zoom+0.0006,1.15)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'`,
    `z='1.12':x='(iw-iw/zoom)*on/${frames}':y='ih/2-(ih/zoom/2)'`,
    `z='max(1.15-0.0006*on,1.0)':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*0.4'`,
  ]
  await ensureDir(path.dirname(out))
  await ffmpeg([
    '-loop', '1', '-i', still,
    '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
    '-filter_complex', `[0:v]scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=${moves[variant % moves.length]}:d=${frames}:s=${W}x${H}:fps=${FPS},setsar=1[v]`,
    '-map', '[v]', '-map', '1:a', '-t', String(seconds), ...VCODEC, ...ACODEC, out,
  ])
}
