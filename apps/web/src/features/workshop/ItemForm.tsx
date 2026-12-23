import { zodResolver } from "@hookform/resolvers/zod";
import type { WorkshopAccess, WorkshopItem, WorkshopSection } from "@wiredex/api-client";
import type { TFunction } from "i18next";
import { useId, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { useTranslation } from "react-i18next";
import { z } from "zod";
import { LocationPicker } from "../inventory/LocationPicker";
import { SECTION_OF, SECTION_SLUGS, useSaveItem } from "./workshop";

/** The server's caps, checked here so the form says so first. */
const MAX_LINE = 120;
const MAX_NOTES = 4_000;
const MAX_QUANTITY = 1_000_000;

const control = "rounded-md border border-border-strong bg-surface px-3 py-2 text-text";

type Values = {
  section: WorkshopSection;
  name: string;
  brand: string;
  model: string;
  quantity: string;
  location: string | null;
  access: WorkshopAccess;
  notes: string;
};
type TextField = "name" | "brand" | "model" | "quantity" | "notes";

type Props = {
  /** The section a new item starts in; an edit starts in the item's own. */
  section: WorkshopSection;
  /** The item being edited; absent, the form adds one. */
  item?: WorkshopItem;
  onSaved: (item: WorkshopItem) => void;
  onCancel: () => void;
};

/** A tool's, a supply's or a machine's description. A save replaces it whole. */
export function ItemForm({ section, item, onSaved, onCancel }: Props) {
  const { t } = useTranslation();
  const save = useSaveItem(item?.id);
  const resolver = useMemo(() => zodResolver(schema(t)), [t]);
  const baseId = useId();
  const form = useForm<Values>({
    defaultValues: {
      section: item?.section ?? section,
      name: item?.name ?? "",
      brand: item?.brand ?? "",
      model: item?.model ?? "",
      quantity: String(item?.quantity ?? 1),
      location: item?.location_id ?? null,
      access: item?.access ?? "owned",
      notes: item?.notes ?? "",
    },
    resolver,
  });

  function submit(values: Values) {
    save.mutate(
      {
        section: values.section,
        name: values.name,
        // The API reads a blank line as none.
        brand: values.brand,
        model: values.model,
        quantity: Number(values.quantity),
        location_id: values.location,
        access: values.access,
        notes: values.notes,
      },
      { onSuccess: onSaved },
    );
  }

  function field(name: TextField) {
    const id = `${baseId}-${name}`;
    const error = form.formState.errors[name];
    const props = {
      id,
      className: control,
      "aria-invalid": error ? true : undefined,
      "aria-describedby": error ? `${id}-error` : undefined,
      ...form.register(name),
    };
    return (
      <div className="grid gap-1">
        <label htmlFor={id} className="text-sm font-medium">
          {t(`workshop.form.${name}`)}
        </label>
        {name === "notes" ? (
          <textarea rows={4} {...props} />
        ) : (
          <input type="text" inputMode={name === "quantity" ? "numeric" : undefined} {...props} />
        )}
        {error && (
          <p id={`${id}-error`} className="text-sm text-crit">
            {error.message}
          </p>
        )}
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void form.handleSubmit(submit)(event)}
      className="grid max-w-2xl gap-4"
    >
      {field("name")}
      <div className="grid gap-4 sm:grid-cols-2">
        {field("brand")}
        {field("model")}
        {field("quantity")}
        <Controller
          control={form.control}
          name="location"
          render={({ field: location }) => (
            <LocationPicker
              label={t("workshop.form.location")}
              value={location.value}
              onChange={location.onChange}
            />
          )}
        />
        <div className="grid gap-1">
          <label htmlFor={`${baseId}-access`} className="text-sm font-medium">
            {t("workshop.form.access")}
          </label>
          <select id={`${baseId}-access`} className={control} {...form.register("access")}>
            <option value="owned">{t("workshop.access.owned")}</option>
            <option value="company">{t("workshop.access.company")}</option>
          </select>
        </div>
        <div className="grid gap-1">
          <label htmlFor={`${baseId}-section`} className="text-sm font-medium">
            {t("workshop.form.section")}
          </label>
          <select id={`${baseId}-section`} className={control} {...form.register("section")}>
            {SECTION_SLUGS.map((slug) => (
              <option key={slug} value={SECTION_OF[slug]}>
                {t(`workshop.sections.${SECTION_OF[slug]}`)}
              </option>
            ))}
          </select>
        </div>
      </div>
      {field("notes")}

      {save.isError && (
        <p role="alert" className="rounded-md border border-crit px-3 py-2 text-sm text-crit">
          {t("workshop.form.error")}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          disabled={save.isPending}
          className="rounded-md bg-primary px-4 py-2 font-semibold text-on-primary hover:opacity-90 disabled:opacity-60"
        >
          {save.isPending ? t("workshop.form.saving") : t("workshop.form.save")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-border-strong px-4 py-2 hover:bg-surface-2"
        >
          {t("workshop.form.cancel")}
        </button>
      </div>
    </form>
  );
}

function schema(t: TFunction) {
  const text = (max: number) =>
    z.string().refine((value) => value.trim().length <= max, t("workshop.form.tooLong", { max }));
  return z.object({
    section: z.enum(["tool", "supply", "machine"]),
    name: text(MAX_LINE).refine((value) => value.trim() !== "", t("workshop.form.nameRequired")),
    brand: text(MAX_LINE),
    model: text(MAX_LINE),
    quantity: z
      .string()
      .refine(
        (value) => /^\s*\d{1,7}\s*$/.test(value) && Number(value) <= MAX_QUANTITY,
        t("workshop.form.quantityInvalid"),
      ),
    location: z.string().nullable(),
    access: z.enum(["owned", "company"]),
    notes: text(MAX_NOTES),
  });
}
