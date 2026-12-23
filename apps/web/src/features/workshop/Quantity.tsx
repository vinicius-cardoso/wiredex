import type { WorkshopItem } from "@wiredex/api-client";
import { useTranslation } from "react-i18next";
import { useCountItem } from "./workshop";

const step =
  "inline-flex h-7 w-7 items-center justify-center rounded-md border border-border-strong hover:bg-surface-2 disabled:opacity-50";

/** How many there are. A supply runs out, so it alone has the buttons to use one and add one. */
export function Quantity({ item }: { item: WorkshopItem }) {
  const { t } = useTranslation();
  const count = useCountItem(item.id);

  if (item.section !== "supply") return <span>{item.quantity}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-label={t("workshop.count.use", { name: item.name })}
        disabled={item.quantity === 0 || count.isPending}
        onClick={() => count.mutate(-1)}
        className={step}
      >
        −
      </button>
      <span className={`min-w-6 text-center ${item.quantity === 0 ? "text-crit" : ""}`}>
        {item.quantity}
      </span>
      <button
        type="button"
        aria-label={t("workshop.count.restock", { name: item.name })}
        disabled={count.isPending}
        onClick={() => count.mutate(1)}
        className={step}
      >
        +
      </button>
      {count.isError && (
        <span role="alert" className="text-sm text-crit">
          {t("workshop.count.error")}
        </span>
      )}
    </span>
  );
}
