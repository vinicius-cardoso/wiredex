import { useTranslation } from "react-i18next";
import { locationPath, useLocations } from "../inventory/inventory";

/** Where an item is kept, by its path. A location deleted since reads as no place. */
export function Place({ locationId }: { locationId: string | null }) {
  const { t } = useTranslation();
  const locations = useLocations();
  const all = locations.data ?? [];
  const location = all.find((known) => known.id === locationId);

  if (location) return <span>{locationPath(location, all)}</span>;
  if (locationId && locations.isPending) return null;
  return <span className="text-muted">{t("workshop.list.noLocation")}</span>;
}
