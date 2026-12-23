import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { WorkshopItem, WorkshopItemRequest, WorkshopSection } from "@wiredex/api-client";
import { api } from "../../shared/api/client";
import { refreshAfterWrite } from "../../shared/api/refresh";

/**
 * The workshop's three tabs, as the address and the menu name them. What they list isn't a
 * part: a tool and a machine are never reserved, used up or put in a project's parts list,
 * and only a supply's quantity goes down.
 */
export const SECTION_SLUGS = ["tools", "supplies", "machines"] as const;
export type SectionSlug = (typeof SECTION_SLUGS)[number];

export const SECTION_OF: Record<SectionSlug, WorkshopSection> = {
  tools: "tool",
  supplies: "supply",
  machines: "machine",
};

export function isSectionSlug(text: string): text is SectionSlug {
  return SECTION_SLUGS.some((slug) => slug === text);
}

/** The tab an item is on, whatever address it was opened from. */
export function slugOf(section: WorkshopSection): SectionSlug {
  return SECTION_SLUGS.find((slug) => SECTION_OF[slug] === section) ?? "tools";
}

export const workshopKeys = {
  all: ["workshop"] as const,
  sections: ["workshop", "section"] as const,
  section: (section: WorkshopSection) => ["workshop", "section", section] as const,
  one: (itemId: string) => ["workshop", "one", itemId] as const,
};

export function useWorkshopItems(section: WorkshopSection) {
  return useQuery(
    queryOptions({
      queryKey: workshopKeys.section(section),
      queryFn: async (): Promise<WorkshopItem[]> => {
        const { data } = await api.GET("/api/workshop/items", { params: { query: { section } } });
        if (!data) throw new Error("Could not load the items");
        return data;
      },
    }),
  );
}

export function useWorkshopItem(itemId: string) {
  return useQuery(
    queryOptions({
      queryKey: workshopKeys.one(itemId),
      queryFn: async (): Promise<WorkshopItem> => {
        const { data } = await api.GET("/api/workshop/items/{item_id}", {
          params: { path: { item_id: itemId } },
        });
        if (!data) throw new Error("Could not load the item");
        return data;
      },
    }),
  );
}

/** Adds an item, or replaces the description of the one with `itemId`. */
export function useSaveItem(itemId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: WorkshopItemRequest): Promise<WorkshopItem> => {
      const { data } = itemId
        ? await api.PUT("/api/workshop/items/{item_id}", {
            params: { path: { item_id: itemId } },
            body,
          })
        : await api.POST("/api/workshop/items", { body });
      if (!data) throw new Error("Could not save the item");
      return data;
    },
    onSuccess: () => refreshAfterWrite(queryClient, workshopKeys.all),
  });
}

/** Uses up (a negative change) or restocks a supply. */
export function useCountItem(itemId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (change: number): Promise<WorkshopItem> => {
      const { data } = await api.POST("/api/workshop/items/{item_id}/count", {
        params: { path: { item_id: itemId } },
        body: { change },
      });
      if (!data) throw new Error("Could not change the quantity");
      return data;
    },
    // Settled, not only saved: a refusal means the quantity on show is out of date.
    onSettled: () => refreshAfterWrite(queryClient, workshopKeys.all),
  });
}

export function useDeleteItem(itemId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<void> => {
      const { response } = await api.DELETE("/api/workshop/items/{item_id}", {
        params: { path: { item_id: itemId } },
      });
      if (!response.ok) throw new Error("Could not delete the item");
    },
    // The lists alone: the deleted item's own page is still open, and asking for it again
    // would hold the way back to the list behind a 404 and its retries.
    onSuccess: () => refreshAfterWrite(queryClient, workshopKeys.sections),
  });
}

/** Whether the item's text holds every word typed, case and accents aside. */
export function matchesItem(item: WorkshopItem, text: string): boolean {
  const held = folded([item.name, item.brand, item.model, item.notes].join(" "));
  return folded(text)
    .split(/\s+/)
    .every((word) => held.includes(word));
}

function folded(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
