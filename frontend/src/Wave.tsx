// A static field of fine curves. Rescale the drawing without losing the thin strands.
function strand(i: number) {
  const t = i / 41
  const pts = []
  for (let x = 0; x <= 520; x += 2) {
    const u = x / 520
    const w = Math.sin(Math.PI * u)
    const y = 63 + w * (
      (18 + 23 * t) * Math.sin(u * 12.3 - 2.65 + 2.48 * t) +
      (8 + 6 * t) * Math.sin(u * 18.5 + 0.5 - 4.3 * t)
      + 12 * (t - 0.5)
    )
    pts.push((x ? 'L' : 'M') + x + ',' + y.toFixed(2))
  }
  return pts.join('')
}

const lines = Array.from({ length: 42 }, (_, i) => strand(i))
export function Wave() {
  return <svg className="wave" viewBox="0 0 520 130" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="wave" x1="0" x2="1">
        <stop stopColor="#6bcbff" stopOpacity="0"/>
        <stop offset=".22" stopColor="#2eb3ff"/>
        <stop offset=".47" stopColor="#326cff"/>
        <stop offset=".72" stopColor="#7659ff"/>
        <stop offset="1" stopColor="#a599ff" stopOpacity="0"/>
      </linearGradient>
      <radialGradient id="light">
        <stop stopColor="#8695ff" stopOpacity=".14"/><stop offset="1" stopColor="#80bdff" stopOpacity="0"/>
      </radialGradient>
    </defs>
    <ellipse cx="260" cy="64" rx="246" ry="64" fill="url(#light)"/>
    <g fill="none" stroke="url(#wave)" strokeWidth=".85">
      {lines.map((d, i) => <path key={i} d={d} opacity={i % 8 === 0 ? .84 : .44}/>)}
    </g>
    {Array.from({length: 48}, (_, i) => <circle key={i} cx={80 + 365 * ((i * .618) % 1)}
      cy={65 + Math.sin(i * 1.16) * (26 + (i % 7) * 5)}
      r={i % 7 === 0 ? 1.9 : .88} fill={i % 2 ? '#458bff' : '#9177ff'} opacity=".48"/>)}
  </svg>
}
