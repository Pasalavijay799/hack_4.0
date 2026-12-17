interface ShinyTextProps {
  text: string
  className?: string
}

export function ShinyText({ text, className = '' }: ShinyTextProps) {
  return <span className={`ayu-shiny-text ${className}`}>{text}</span>
}
