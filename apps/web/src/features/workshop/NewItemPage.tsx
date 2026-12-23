import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { ItemForm } from "./ItemForm";
import { SECTION_OF, type SectionSlug, slugOf } from "./workshop";

export function NewItemPage({ slug }: { slug: SectionSlug }) {
  const { t } = useTranslation();
  const navigate = useNavigate();

  return (
    <section className="grid gap-4">
      <h1 className="font-display text-2xl font-semibold tracking-tight">
        {t(`workshop.${slug}.newTitle`)}
      </h1>
      <ItemForm
        section={SECTION_OF[slug]}
        onSaved={(item) =>
          void navigate({
            to: "/workshop/$section/$itemId",
            params: { section: slugOf(item.section), itemId: item.id },
          })
        }
        onCancel={() => void navigate({ to: "/workshop/$section", params: { section: slug } })}
      />
    </section>
  );
}
