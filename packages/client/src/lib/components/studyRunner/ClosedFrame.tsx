import type { ReactNode } from "react";
import type { CoderApi } from "../../api/httpCoderApi";
import type { StudyManager } from "../../studyManager/StudyManager";
import type { StudyManagerSnapshot } from "../../studyManager/types";
import { CoderMenus } from "./CoderMenus";

/**
 * The coding screen when there is no question to show (the end, or the
 * study closed for the coder): the top bar with the study's title and the
 * coder's menus, and what shows instead of the unit or question. Without a
 * session (`menus` false), the bar has no menus.
 */
export function ClosedFrame({
  snapshot,
  manager,
  coderApi,
  preview,
  menus = true,
  children,
}: {
  snapshot: StudyManagerSnapshot;
  manager: StudyManager;
  coderApi: CoderApi;
  preview?: boolean;
  menus?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-background">
      <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-bar-foreground/10 bg-bar px-3 text-bar-foreground shadow-sm sm:px-4">
        <span className="truncate text-sm font-medium">{snapshot.title}</span>
        <div className="flex shrink-0 items-center gap-1">
          {menus && <CoderMenus snapshot={snapshot} manager={manager} coderApi={coderApi} preview={preview} />}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto">{children}</div>
    </div>
  );
}
