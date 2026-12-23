import { Link } from "@tanstack/react-router";
import type { WorkshopItem } from "@wiredex/api-client";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FilterBar,
  FilterField,
  filterControl,
  listCell,
  listHead,
  listHeadCell,
  listPage,
  listRow,
  listTable,
  PageHeader,
  primaryAction,
  TableFrame,
} from "../../shared/ui/list";
import { Place } from "./Place";
import { Quantity } from "./Quantity";
import { matchesItem, SECTION_OF, type SectionSlug, slugOf, useWorkshopItems } from "./workshop";

/** One of the workshop's tabs: every tool, supply or machine, narrowed by text and by whose. */
export function SectionPage({ slug }: { slug: SectionSlug }) {
  const { t } = useTranslation();
  const searchId = useId();
  const accessId = useId();
  const [text, setText] = useState("");
  const [access, setAccess] = useState("");
  const items = useWorkshopItems(SECTION_OF[slug]);
  const shown = (items.data ?? []).filter(
    (item) => matchesItem(item, text) && (access === "" || item.access === access),
  );

  return (
    <section className={listPage}>
      <PageHeader
        title={t(`workshop.${slug}.title`)}
        intro={t(`workshop.${slug}.intro`)}
        actions={
          <Link to="/workshop/$section/new" params={{ section: slug }} className={primaryAction}>
            {t(`workshop.${slug}.new`)}
          </Link>
        }
      />
      <FilterBar>
        <FilterField label={t("workshop.list.search")} htmlFor={searchId} grow>
          <input
            id={searchId}
            type="search"
            value={text}
            placeholder={t("workshop.list.searchPlaceholder")}
            onChange={(event) => setText(event.target.value)}
            className={filterControl}
          />
        </FilterField>
        <FilterField label={t("workshop.list.access")} htmlFor={accessId}>
          <select
            id={accessId}
            value={access}
            onChange={(event) => setAccess(event.target.value)}
            className={`${filterControl} sm:w-44`}
          >
            <option value="">{t("workshop.list.anyAccess")}</option>
            <option value="owned">{t("workshop.access.owned")}</option>
            <option value="company">{t("workshop.access.company")}</option>
          </select>
        </FilterField>
      </FilterBar>

      {items.isPending && <p className="text-muted">{t("workshop.list.loading")}</p>}
      {items.isError && (
        <p role="alert" className="text-crit">
          {t("workshop.list.error")}
        </p>
      )}
      {items.data && shown.length === 0 && (
        <p className="max-w-prose rounded-lg border border-dashed border-border-strong bg-surface p-6 text-muted">
          {items.data.length === 0 ? t(`workshop.${slug}.empty`) : t("workshop.list.noMatches")}
        </p>
      )}
      {shown.length > 0 && <ItemsTable title={t(`workshop.${slug}.title`)} items={shown} />}
    </section>
  );
}

function ItemsTable({ title, items }: { title: string; items: WorkshopItem[] }) {
  const { t } = useTranslation();
  const columns = ["name", "model", "quantity", "location", "access"] as const;

  return (
    <TableFrame>
      <table className={listTable}>
        <caption className="sr-only">{title}</caption>
        <thead className={listHead}>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col" className={listHeadCell}>
                {t(`workshop.list.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className={listRow}>
              <th scope="row" className={`${listCell} font-semibold`}>
                <Link
                  to="/workshop/$section/$itemId"
                  params={{ section: slugOf(item.section), itemId: item.id }}
                  className="hover:text-primary"
                >
                  {item.name}
                </Link>
              </th>
              <td className={listCell}>{[item.brand, item.model].filter(Boolean).join(" ")}</td>
              <td className={listCell}>
                <Quantity item={item} />
              </td>
              <td className={listCell}>
                <Place locationId={item.location_id} />
              </td>
              <td className={listCell}>{t(`workshop.access.${item.access}`)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableFrame>
  );
}
