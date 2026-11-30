/** Sello de PlacetaID: la silueta festoneada y la tarjeta «ID» del logotipo. */
const OUTLINE = Array.from({ length: 193 }, (_, step) => {
  const t = (step / 192) * Math.PI * 2
  const r = 44.5 + 4.5 * Math.cos(12 * t)
  return `${step ? 'L' : 'M'}${(50 + r * Math.sin(t)).toFixed(2)} ${(50 - r * Math.cos(t)).toFixed(2)}`
}).join('') + 'Z'

/** `plain` deja solo la silueta, para fondos decorativos. */
export function Seal({ size = 56, className = '', plain = false }: { size?: number; className?: string; plain?: boolean }) {
  return <svg className={`seal ${className}`} width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
    <path d={OUTLINE} fill="currentColor" />
    {!plain && <>
    <rect x="24" y="30" width="55" height="36" rx="11" fill="#6f78fb" transform="rotate(-18 51 48)" />
    <rect x="21" y="33" width="58" height="35" rx="11" fill="#fff" />
    <path d="M30 40h9a7.5 7.5 0 0 1 0 15h-3v6h-6z" fill="#2c1069" />
    <path d="M51 40h10c14 0 14 21 0 21H51z" fill="#4a14d9" />
    </>}
  </svg>
}
