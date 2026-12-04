import { useState } from "react";
import type { ServerApi } from "../../../api/serverApi";
import { formatWhen } from "../../../admin/format";
import { useAdminList } from "./shared";
import { Table } from "./ui";
import { MoreButton, SearchBox } from "../listControls";

// The server admin's Log page: what admins did, newest first.

export function LogTab({ server }: { server: ServerApi }) {
  const [q, setQ] = useState("");
  const log = useAdminList("log", q, "entries", (query) => server.listLog(query));
  return (
    <div className="flex flex-col gap-3">
      <SearchBox placeholder="Search by admin, action or target" value={q} onChange={setQ} />
      <Table head={["When", "Admin", "Action", "On", "Details"]}>
        {log.items.map((e) => (
          <tr key={e.id} className="border-b align-top last:border-0">
            <td className="p-2 whitespace-nowrap text-muted-foreground">{formatWhen(e.at)}</td>
            <td className="p-2">{e.admin}</td>
            <td className="p-2">{e.action}</td>
            <td className="p-2">{e.target}</td>
            <td className="p-2 font-mono text-[11px] break-all text-muted-foreground">
              {Object.keys(e.details).length ? JSON.stringify(e.details) : ""}
            </td>
          </tr>
        ))}
      </Table>
      <MoreButton list={log.list} />
    </div>
  );
}
