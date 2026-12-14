/** What is left of a coder's time to finish, in its largest whole unit: "3 days left", "2 hours left", "5 minutes left". */
export function timeLeftText(deadline: Date, now: number): string {
  const minutes = Math.floor((deadline.getTime() - now) / 60_000);
  if (minutes < 1) return "Less than a minute left";
  const days = Math.floor(minutes / (24 * 60));
  const hours = Math.floor(minutes / 60);
  if (days >= 2) return `${days} days left`;
  if (hours >= 2) return `${hours} hours left`;
  return minutes === 1 ? "1 minute left" : `${minutes} minutes left`;
}
