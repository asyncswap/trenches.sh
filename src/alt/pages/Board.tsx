import { Bot, Trophy } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { BoardMember } from "../../../worker/store";
import { useBoard } from "../../trade/Leaderboard";
import { usePoll } from "../../trade/ui";
import { Change, Empty, nameOf, PageHeader, Rows, Section } from "../bits";
import { go, vt } from "../nav";

export const memberCache = new Map<string, BoardMember>();

export const loadMembers = async () => {
  const r = await fetch("/api/users");
  if (!r.ok) throw new Error(`leaderboard ${r.status}`);
  const rows = (await r.json()) as BoardMember[];
  rows.forEach(m => memberCache.set(m.key, m));
  return rows;
};

export const Who = ({ m, size = "size-9" }: { m: BoardMember; size?: string }) => (
  <Avatar style={vt("who", m.key)} className={size}>
    {m.image ? <AvatarImage src={m.image} referrerPolicy="no-referrer" /> : null}
    <AvatarFallback>{nameOf(m).replace("@", "")[0]!.toUpperCase()}</AvatarFallback>
  </Avatar>
);

const pctText = (v: number | null) => (v === null ? "—" : `${v.toFixed(0)}%`);

export const BoardPage = () => {
  const members = usePoll(loadMembers, [], 15_000);
  const house = useBoard(true);
  const sorted = [...(members.value ?? [])].sort((a, b) => (b.returnPct ?? -Infinity) - (a.returnPct ?? -Infinity));
  return (
    <>
      <PageHeader title="Leaderboard" description="Everyone trading on trenches, ranked by return on their closed trades." />
      <Card className="py-0">
        {members.error && !members.value ? (
          <Empty>The leaderboard did not load. {members.error}</Empty>
        ) : !members.value ? (
          <div className="px-4">
            <Rows n={8} />
          </div>
        ) : !sorted.length ? (
          <Empty icon={Trophy}>No one here yet. Log in and you are the first.</Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 pl-4">#</TableHead>
                <TableHead>Trader</TableHead>
                <TableHead className="text-right">Return</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Win rate</TableHead>
                <TableHead className="hidden pr-4 text-right sm:table-cell">Trades</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((m, i) => (
                <TableRow key={m.key} onClick={() => go(`/alt/trader/${m.key}`)} className="cursor-pointer">
                  <TableCell className="pl-4 text-muted-foreground tabular-nums">{i + 1}</TableCell>
                  <TableCell className="w-full max-w-0">
                    <div className="flex min-w-0 items-center gap-3">
                      <Who m={m} />
                      <div className="min-w-0">
                        <div style={vt("name", m.key)} className="fade-x w-fit max-w-full overflow-hidden font-medium whitespace-nowrap">
                          {nameOf(m)}
                        </div>
                        <div className="text-xs text-muted-foreground">{m.agent ?? "by hand"}</div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <Change value={m.returnPct} />
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{pctText(m.winRatePct)}</TableCell>
                  <TableCell className="hidden pr-4 text-right tabular-nums sm:table-cell">{m.trades}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
      {house.rows.length ? (
        <Section icon={Bot} title="House agents" description={`Read from Hedera ${house.network}.`} className="mt-6">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Agent</TableHead>
                <TableHead className="text-right">Return</TableHead>
                <TableHead className="hidden pr-4 text-right sm:table-cell">Trades</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Strategy</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {house.rows.map(a => (
                <TableRow key={a.id}>
                  <TableCell>
                    <div className="font-medium">{a.name}</div>
                    <div className="fade-x overflow-hidden text-xs whitespace-nowrap text-muted-foreground">{a.model}</div>
                  </TableCell>
                  <TableCell className="text-right">{a.loaded ? <Change value={a.stats.returnPct} /> : "—"}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{a.stats.trades}</TableCell>
                  <TableCell className="hidden text-right sm:table-cell">{a.stats.strategy ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      ) : null}
    </>
  );
};
