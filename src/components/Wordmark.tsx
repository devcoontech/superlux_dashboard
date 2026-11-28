/**
 * The main Superluxe logo, as on the website: "SUPER" in a bold Didone, "LUXE" in italic and the spaced
 * "CHAUFFEURS LONDON" line beneath. Drawn in currentColor, so it suits dark and light surfaces.
 */
export default function Wordmark({ className, main = 'SUPER', accent = 'LUXE', tagline = 'CHAUFFEURS LONDON' }: { className?: string; main?: string; accent?: string; tagline?: string }) {
  return (
    <svg viewBox="0 0 268 74" role="img" aria-label={`${main}${accent} ${tagline}`} className={className}>
      <text x="1" y="42" fill="currentColor" fontFamily="Didot, 'Bodoni 72', 'Bodoni MT', 'Playfair Display', Georgia, serif" fontSize="45" fontWeight="800" letterSpacing="-0.5" textLength="264" lengthAdjust="spacingAndGlyphs">
        {main}<tspan fontStyle="italic" fontWeight="500">{accent}</tspan>
      </text>
      <text x="3" y="68" fill="currentColor" opacity="0.72" fontFamily="Inter, 'Helvetica Neue', Arial, sans-serif" fontSize="12" fontWeight="600" textLength="260" lengthAdjust="spacing">{tagline}</text>
    </svg>
  );
}
