/** One of the Python logo's two snakes; the other is the same, turned half a circle. */
const SNAKE =
  "M12 2C8.5 2 7 3.4 7 5.5V8h5v1H5.5C3.5 9 2 10.6 2 13.5S3.5 18 5.5 18H7v-2.6c0-2 1.6-3.8 3.5-3.8h5c1.6 0 2.5-1.1 2.5-2.6V5.5C18 3.5 16.2 2 12 2Z";

/** The Python logo, simply drawn: a blue and a yellow snake. */
export function PythonLogo({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label="Python">
      <title>Python</title>
      <path d={SNAKE} fill="#3776ab" />
      <circle cx="9.5" cy="4.7" r="0.9" fill="#fff" />
      <g transform="rotate(180 12 12)">
        <path d={SNAKE} fill="#ffd43b" />
        <circle cx="9.5" cy="4.7" r="0.9" fill="#fff" />
      </g>
    </svg>
  );
}
