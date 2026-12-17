import { useEffect, useRef, useState } from "react";

/** Set once the toast showed: once per browser session. */
const SHOWN_KEY = "annotinder:draft-toast";

function shownBefore(): boolean {
  try {
    return sessionStorage.getItem(SHOWN_KEY) !== null;
  } catch {
    return false;
  }
}

function markShown() {
  try {
    sessionStorage.setItem(SHOWN_KEY, "1");
  } catch {
    // Without storage it may show again in this session
  }
}

/**
 * The first time in a browser session that a deployed study gets a pending
 * change (nothing pending, then something), a short note that it is a
 * draft until deployed. `pending` is null while loading.
 */
export function DraftToast({ pending }: { pending: string[] | null }) {
  const [show, setShow] = useState(false);
  const count = pending?.length ?? null;
  const before = useRef(count);
  useEffect(() => {
    const wasEmpty = before.current === 0;
    before.current = count;
    if (!wasEmpty || !count || shownBefore()) return;
    markShown();
    setShow(true);
  }, [count]);
  useEffect(() => {
    if (!show) return;
    const timer = setTimeout(() => setShow(false), 5000);
    return () => clearTimeout(timer);
  }, [show]);
  if (!show) return null;
  return (
    <div
      role="status"
      className="fixed right-4 bottom-4 z-50 rounded-md border border-border bg-card px-3 py-2 text-sm shadow-lg"
    >
      Saved as draft. Deploy to apply.
    </div>
  );
}
