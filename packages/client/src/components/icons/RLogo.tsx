/** The R logo, simply drawn: a blue "R" in a grey ring. */
export function RLogo({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label="R">
      <title>R</title>
      <ellipse cx="11" cy="10.5" rx="10" ry="7" fill="none" stroke="#9ca3af" strokeWidth="2.5" />
      <path
        d="M9 7h6.2c2.4 0 3.8 1.3 3.8 3.2 0 1.5-.9 2.6-2.3 3l3.3 5.8h-3.4l-2.9-5.4H12v5.4H9Zm3 2.4v2.8h2.8c1 0 1.5-.5 1.5-1.4s-.5-1.4-1.5-1.4Z"
        fill="#276dc3"
      />
    </svg>
  );
}
