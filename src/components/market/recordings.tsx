import { EmptyState, Section } from "@/components/app/page";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { recordingsFor, type Viewer } from "@/server/video/recordings";

/** The viewer's class recordings with a Watch button (opens a short-lived link in a new tab). */
export async function RecordingsList({ viewer }: { viewer: Viewer }) {
  const { enabled, rows, error } = await recordingsFor(viewer);
  return (
    <Section title="Class recordings" description="Every demo and class in the Nexora class room is recorded. Recordings appear a few minutes after the class ends and are kept for the last 4 months." flush>
      {!enabled ? (
        <EmptyState title="Recording isn't switched on yet" description="Recordings start once the Nexora class room is switched on by the team." />
      ) : error ? (
        <p className="px-5 py-4 text-sm text-red-600">{error}</p>
      ) : rows.length === 0 ? (
        <EmptyState title="No recordings yet" description="Your demos and classes will appear here after they happen." />
      ) : (
        <Table>
          <THead><TR><TH>Class</TH><TH>When (IST)</TH><TH>Length</TH><TH /></TR></THead>
          <TBody>{rows.map((r) => (
            <TR key={r.id} data-testid="recording-row">
              <TD className="font-medium">{r.title}</TD>
              <TD>{r.when}</TD>
              <TD>{r.minutes} min</TD>
              <TD className="text-right">{r.ready ? <Button asChild size="sm" variant="outline"><a href={`/api/recordings/${r.id}`} target="_blank" rel="noreferrer">Watch</a></Button> : <Badge>Processing</Badge>}</TD>
            </TR>
          ))}</TBody>
        </Table>
      )}
    </Section>
  );
}
