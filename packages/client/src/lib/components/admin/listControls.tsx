import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// The controls of the long lists the server reads in pages (`usePagedList`):
// a search box, and a button that reads the next page.

/** The search box of a long list: its placeholder is its label too. */
export function SearchBox({
  value,
  onChange,
  placeholder,
  className = "max-w-xs",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <Input
      className={className}
      type="search"
      aria-label={placeholder}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

/** Reads the next page of a long list, while there is one. */
export function MoreButton({
  list,
}: {
  list: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown };
}) {
  if (!list.hasNextPage) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      className="self-start"
      disabled={list.isFetchingNextPage}
      onClick={() => void list.fetchNextPage()}
    >
      Show more
    </Button>
  );
}
