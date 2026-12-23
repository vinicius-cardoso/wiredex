import type { UseQueryResult } from "@tanstack/react-query";
import { Link, linkOptions } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useFormats } from "../settings/formats";
import type { BenchCounts, BenchDetails } from "./dashboard";

const TILES = [
  { kind: "parts", link: linkOptions({ to: "/parts" }), detail: "parts" },
  { kind: "boards", link: linkOptions({ to: "/units" }), detail: null },
  {
    kind: "tools",
    link: linkOptions({ to: "/workshop/$section", params: { section: "tools" } }),
    detail: "tools",
  },
  {
    kind: "supplies",
    link: linkOptions({ to: "/workshop/$section", params: { section: "supplies" } }),
    detail: "supplies",
  },
  {
    kind: "machines",
    link: linkOptions({ to: "/workshop/$section", params: { section: "machines" } }),
    detail: "machines",
  },
  { kind: "projects", link: linkOptions({ to: "/projects" }), detail: "projects" },
  { kind: "firmware", link: linkOptions({ to: "/firmware" }), detail: "firmware" },
  { kind: "locations", link: linkOptions({ to: "/locations" }), detail: null },
] as const;

/**
 * What the bench holds, one tile for each kind of record, each linking to its list, with a
 * line under the count when there is more to say: supplies that ran out, machines that are the
 * company's. A count that hasn't arrived, or couldn't be read, shows a dash: the tiles are still the way in.
 */
export function BenchCountTiles({ query }: { query: UseQueryResult<BenchCounts> }) {
  const { t } = useTranslation();
  const formats = useFormats();

  return (
    <nav aria-label={t("dashboard.counts.title")}>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 2xl:grid-cols-8">
        {TILES.map(({ kind, link, detail }) => (
          <li key={kind} className="min-w-0">
            <Link
              {...link}
              className="grid h-full content-start gap-0.5 rounded-lg border border-border bg-surface px-4 py-3 hover:border-border-strong hover:bg-surface-2"
            >
              <span className="font-display text-2xl font-semibold tabular-nums">
                {query.data ? formats.number(query.data[kind]) : "–"}
              </span>{" "}
              <span className="text-sm text-muted">{t(`dashboard.counts.${kind}`)}</span>{" "}
              {detail && <Detail kind={detail} count={query.data?.details[detail] ?? 0} />}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A tile's second line; nothing when it is about none. */
function Detail({ kind, count }: { kind: keyof BenchDetails; count: number }) {
  const { t } = useTranslation();
  if (count === 0) return null;
  return (
    <span className={`text-xs ${kind === "supplies" ? "text-crit" : "text-muted"}`}>
      {t(`dashboard.counts.details.${kind}`, { count })}
    </span>
  );
}
