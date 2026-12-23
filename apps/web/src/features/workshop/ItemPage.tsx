import { Link, useNavigate } from "@tanstack/react-router";
import type { WorkshopItem } from "@wiredex/api-client";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Block, PageGrid } from "../../shared/ui/block";
import { AttachmentsSection } from "../files/AttachmentsSection";
import { ItemForm } from "./ItemForm";
import { Place } from "./Place";
import { Quantity } from "./Quantity";
import { type SectionSlug, slugOf, useDeleteItem, useWorkshopItem } from "./workshop";

/** A tool, a supply or a machine: what it is, where, whose, and its photos and manuals. */
export function ItemPage({ slug, itemId }: { slug: SectionSlug; itemId: string }) {
  const { t } = useTranslation();
  const item = useWorkshopItem(itemId);
  // An item moved to another section goes back to the tab it is on now.
  const tab = item.data ? slugOf(item.data.section) : slug;

  return (
    <section className="grid gap-4">
      <Link
        to="/workshop/$section"
        params={{ section: tab }}
        className="text-sm text-muted hover:text-primary"
      >
        {t(`workshop.${tab}.back`)}
      </Link>
      {item.isPending && <p className="text-muted">{t("workshop.page.loading")}</p>}
      {item.isError && !item.data && (
        <p role="alert" className="text-crit">
          {t("workshop.page.error")}
        </p>
      )}
      {item.data && <ItemDetail item={item.data} />}
    </section>
  );
}

function ItemDetail({ item }: { item: WorkshopItem }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);

  function saved(changed: WorkshopItem) {
    setEditing(false);
    if (changed.section !== item.section) {
      void navigate({
        to: "/workshop/$section/$itemId",
        params: { section: slugOf(changed.section), itemId: changed.id },
        replace: true,
      });
    }
  }

  return (
    <>
      <h1 className="font-display text-2xl font-semibold tracking-tight">{item.name}</h1>
      <PageGrid columns={2}>
        <Block title={t("workshop.page.about")}>
          {editing ? (
            <ItemForm
              section={item.section}
              item={item}
              onSaved={saved}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-6 gap-y-2">
                {item.brand && (
                  <>
                    <dt className="text-sm text-muted">{t("workshop.form.brand")}</dt>
                    <dd>{item.brand}</dd>
                  </>
                )}
                {item.model && (
                  <>
                    <dt className="text-sm text-muted">{t("workshop.form.model")}</dt>
                    <dd>{item.model}</dd>
                  </>
                )}
                <dt className="text-sm text-muted">{t("workshop.form.quantity")}</dt>
                <dd>
                  <Quantity item={item} />
                </dd>
                <dt className="text-sm text-muted">{t("workshop.form.location")}</dt>
                <dd>
                  <Place locationId={item.location_id} />
                </dd>
                <dt className="text-sm text-muted">{t("workshop.form.access")}</dt>
                <dd>{t(`workshop.access.${item.access}`)}</dd>
              </dl>
              {item.notes && (
                <p className="max-w-prose whitespace-pre-line wrap-anywhere">{item.notes}</p>
              )}
              <div className="flex flex-wrap items-start gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(true)}
                  className="rounded-md border border-border-strong px-3 py-1.5 text-sm hover:bg-surface-2"
                >
                  {t("workshop.page.edit")}
                </button>
                <DeleteItemButton item={item} />
              </div>
            </>
          )}
        </Block>
        <AttachmentsSection owner={{ kind: "workshop_item", id: item.id }} />
      </PageGrid>
    </>
  );
}

/** Deleting asks first, and says it is for good: the workshop has no trash. */
function DeleteItemButton({ item }: { item: WorkshopItem }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const remove = useDeleteItem(item.id);
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="rounded-md border border-crit px-3 py-1.5 text-sm text-crit hover:bg-surface-2"
      >
        {t("workshop.page.delete")}
      </button>
    );
  }

  async function confirm() {
    await remove.mutateAsync().then(
      () => navigate({ to: "/workshop/$section", params: { section: slugOf(item.section) } }),
      // Shown beside the question, from the mutation's own state.
      () => undefined,
    );
  }

  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm">{t("workshop.page.deleteQuestion", { name: item.name })}</legend>
      {remove.isError && (
        <p role="alert" className="text-sm text-crit">
          {t("workshop.page.deleteError")}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          disabled={remove.isPending}
          onClick={() => void confirm()}
          className="rounded-md bg-crit px-4 py-2 font-semibold text-on-primary hover:opacity-90 disabled:opacity-60"
        >
          {t("workshop.page.deleteConfirm")}
        </button>
        <button
          type="button"
          onClick={() => setAsking(false)}
          className="rounded-md border border-border-strong px-4 py-2 hover:bg-surface-2"
        >
          {t("workshop.page.deleteCancel")}
        </button>
      </div>
    </fieldset>
  );
}
