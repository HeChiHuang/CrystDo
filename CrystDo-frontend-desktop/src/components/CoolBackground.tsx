import { useEffect, useRef, useState } from 'react'
import { getFxLevel, subscribeFx } from '../lib/fx'
import type { FxLevel } from '../lib/fx'

interface Star {
  x: number
  y: number
  vx: number
  vy: number
  r: number
  life?: number
}

interface Pixel {
  x: number
  y: number
  size: number
  hue: number
  life: number
  maxLife: number
  vx?: number
  vy?: number
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean
  const value = Number.parseInt(full, 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

function rgbToHue(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b) / 255
  const min = Math.min(r, g, b) / 255
  const d = max - min
  if (d === 0) return 220
  let h = 0
  if (max === r / 255) h = ((g - b) / 255 / d) % 6
  else if (max === g / 255) h = (b - r) / 255 / d + 2
  else h = (r - g) / 255 / d + 4
  return (h * 60 + 360) % 360
}

/**
 * 酷炫模式：固定底层，不挡点击。
 * - 漂浮粒子 + 近距离连线
 * - 鼠标像素尾迹（方形色块，色相沿轨迹渐变）
 * - 点击爆一小簇像素
 */
export function CoolBackground() {
  const [level, setLevel] = useState<FxLevel>(() => getFxLevel())
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => subscribeFx(setLevel), [])

  useEffect(() => {
    if (level === 'off') return
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const count = level === 'full' ? 78 : 40
    const linkDist = level === 'full' ? 140 : 108
    const mouse = { x: -9999, y: -9999 }
    const stars: Star[] = []
    const pixels: Pixel[] = []
    let width = 0
    let height = 0
    let raf = 0
    let running = true
    let lastX = 0
    let lastY = 0
    let trailHue = 0

    const accent = getComputedStyle(document.documentElement).getPropertyValue('--hl-accent').trim() || '#4d6bfe'
    const [r, g, b] = hexToRgb(accent)
    const baseHue = rgbToHue(r, g, b)

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }

    const seed = () => {
      stars.length = 0
      for (let i = 0; i < count; i++) {
        stars.push({
          x: Math.random() * width,
          y: Math.random() * height,
          vx: (Math.random() - 0.5) * 0.35,
          vy: (Math.random() - 0.5) * 0.35,
          r: 0.7 + Math.random() * 1.4,
        })
      }
    }

    const spawnPixel = (x: number, y: number, life = 36, size?: number) => {
      trailHue = (trailHue + 3) % 360
      pixels.push({
        x,
        y,
        size: size ?? (Math.random() < 0.25 ? 4 : Math.random() < 0.6 ? 3 : 2),
        hue: (baseHue + trailHue) % 360,
        life,
        maxLife: life,
      })
      if (pixels.length > 240) pixels.splice(0, pixels.length - 240)
    }

    const burst = (x: number, y: number) => {
      if (level !== 'full') return
      for (let i = 0; i < 14; i++) {
        const angle = Math.random() * Math.PI * 2
        const speed = 0.9 + Math.random() * 2.6
        const life = 34 + Math.floor(Math.random() * 22)
        trailHue = (trailHue + 7) % 360
        pixels.push({
          x,
          y,
          size: Math.random() < 0.5 ? 2 : 3,
          hue: (baseHue + trailHue) % 360,
          life,
          maxLife: life,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
        })
      }
    }

    const onMove = (event: MouseEvent) => {
      mouse.x = event.clientX
      mouse.y = event.clientY
      const dx = mouse.x - lastX
      const dy = mouse.y - lastY
      const dist = Math.hypot(dx, dy)
      if (dist < 2) return
      const steps = Math.min(6, Math.floor(dist / 8) + 1)
      for (let i = 1; i <= steps; i++) {
        const t = i / (steps + 1)
        spawnPixel(Math.round(lastX + dx * t), Math.round(lastY + dy * t))
      }
      lastX = mouse.x
      lastY = mouse.y
    }
    const onClick = (event: MouseEvent) => burst(event.clientX, event.clientY)

    const frame = () => {
      if (!running) return
      ctx.clearRect(0, 0, width, height)

      for (let i = stars.length - 1; i >= 0; i--) {
        const p = stars[i]
        p.x += p.vx
        p.y += p.vy

        const dx = p.x - mouse.x
        const dy = p.y - mouse.y
        const dist2 = dx * dx + dy * dy
        if (dist2 < 120 * 120 && dist2 > 1) {
          const force = (1 - Math.sqrt(dist2) / 120) * 0.35
          p.vx += (dx / Math.sqrt(dist2)) * force * 0.12
          p.vy += (dy / Math.sqrt(dist2)) * force * 0.12
        }

        p.vx *= 0.995
        p.vy *= 0.995

        if (p.x < -20) p.x = width + 20
        if (p.x > width + 20) p.x = -20
        if (p.y < -20) p.y = height + 20
        if (p.y > height + 20) p.y = -20
      }

      ctx.lineWidth = 1
      for (let i = 0; i < stars.length; i++) {
        const a = stars[i]
        for (let j = i + 1; j < stars.length; j++) {
          const c = stars[j]
          const dist = Math.hypot(a.x - c.x, a.y - c.y)
          if (dist > linkDist) continue
          ctx.strokeStyle = `rgba(${r},${g},${b},${(1 - dist / linkDist) * 0.16})`
          ctx.beginPath()
          ctx.moveTo(a.x, a.y)
          ctx.lineTo(c.x, c.y)
          ctx.stroke()
        }
      }

      for (const p of stars) {
        ctx.fillStyle = `rgba(${r},${g},${b},0.55)`
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
        ctx.fill()
      }

      // 像素尾迹：方块、色相渐变、越旧越淡
      for (let i = pixels.length - 1; i >= 0; i--) {
        const p = pixels[i]
        p.life -= 1
        if (p.vx !== undefined) {
          p.x += p.vx
          p.y += p.vy ?? 0
          p.vx *= 0.94
          p.vy = (p.vy ?? 0) * 0.94
        }
        if (p.life <= 0) {
          pixels.splice(i, 1)
          continue
        }
        const alpha = Math.pow(p.life / p.maxLife, 0.75) * 0.95
        ctx.fillStyle = `hsla(${p.hue}, 90%, 62%, ${alpha})`
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size)
      }

      raf = requestAnimationFrame(frame)
    }

    const onVisibility = () => {
      running = !document.hidden
      if (running) raf = requestAnimationFrame(frame)
      else cancelAnimationFrame(raf)
    }

    resize()
    seed()
    lastX = width / 2
    lastY = height / 2
    raf = requestAnimationFrame(frame)
    window.addEventListener('resize', () => {
      resize()
      seed()
    })
    window.addEventListener('mousemove', onMove)
    window.addEventListener('click', onClick)
    document.addEventListener('visibilitychange', onVisibility)

    return () => {
      running = false
      cancelAnimationFrame(raf)
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('click', onClick)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [level])

  if (level === 'off') return null

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
    </div>
  )
}
