const BAR_CONFIG = [
  { delay: '0ms', baseHeight: 35, duration: '0.78s' },
  { delay: '90ms', baseHeight: 55, duration: '0.88s' },
  { delay: '180ms', baseHeight: 80, duration: '0.72s' },
  { delay: '60ms', baseHeight: 45, duration: '0.95s' },
  { delay: '240ms', baseHeight: 95, duration: '0.82s' },
  { delay: '140ms', baseHeight: 65, duration: '0.76s' },
  { delay: '30ms', baseHeight: 85, duration: '0.91s' },
  { delay: '210ms', baseHeight: 100, duration: '0.74s' },
  { delay: '110ms', baseHeight: 90, duration: '0.86s' },
  { delay: '270ms', baseHeight: 70, duration: '0.79s' },
  { delay: '45ms', baseHeight: 95, duration: '0.89s' },
  { delay: '165ms', baseHeight: 60, duration: '0.73s' },
  { delay: '85ms', baseHeight: 80, duration: '0.93s' },
  { delay: '225ms', baseHeight: 50, duration: '0.81s' },
  { delay: '125ms', baseHeight: 65, duration: '0.85s' },
  { delay: '15ms', baseHeight: 40, duration: '0.77s' },
]

/**
 * 16-bar terracotta waveform driven purely by CSS keyframes and interim speech pulseKey
 * (avoids getUserMedia so Android Chrome SpeechRecognition stays conflict-free).
 */
export default function Waveform({ active = false, pulseKey = 0 }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={active ? 'Listening audio waveform' : 'Audio waveform idle'}
      className={`flex h-12 w-full max-w-[260px] items-center justify-center gap-1 rounded-xl border px-4 transition-colors ${
        active
          ? 'border-[#C85A32]/35 bg-[#F5E6DF]/70 dark:border-[#E06D44]/40 dark:bg-[#3B251D]/55'
          : 'border-dashed border-[#E8DFD5] bg-white/60 dark:border-[#3A302B] dark:bg-[#231D1A]/60'
      }`}
    >
      {BAR_CONFIG.map((bar, index) => {
        const pulseBoost =
          active && pulseKey > 0 ? ((pulseKey + index * 3) % 4) * 6 : 0
        const heightPct = active
          ? Math.min(100, Math.max(30, bar.baseHeight - 10 + pulseBoost))
          : 22

        return (
          <span
            key={index}
            style={{
              height: `${heightPct}%`,
              animationDelay: bar.delay,
              animationDuration: bar.duration,
            }}
            className={`w-1.5 rounded-full transition-[height,opacity] duration-150 ${
              active
                ? 'karegar-wave-bar bg-[#C85A32] opacity-100 dark:bg-[#E06D44]'
                : 'bg-[#C85A32]/30 opacity-60 dark:bg-[#E06D44]/35'
            }`}
          />
        )
      })}
    </div>
  )
}
