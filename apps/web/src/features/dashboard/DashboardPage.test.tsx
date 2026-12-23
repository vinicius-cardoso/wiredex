import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { WorkshopItem } from "@wiredex/api-client";
import { delay, HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { createAppRouter } from "../../app/router";
import { refreshAfterWrite } from "../../shared/api/refresh";
import { createTestQueryClient, renderWithProviders } from "../../test/render";
import {
  aBomPart,
  aBomPartFacts,
  aChange,
  aPartHolding,
  aReorderLine,
  aReorderList,
  aRevisionRef,
  aShortRevision,
  aTiedUpPart,
  aWorkshopItem,
  respondAsLoggedIn,
  respondWithActivity,
  respondWithApiVersion,
  respondWithBenchCounts,
  respondWithReorder,
  respondWithShortRevisions,
  respondWithTiedUpParts,
  server,
} from "../../test/server";
import { catalogKeys } from "../catalog/catalog";

const RESISTOR = aTiedUpPart({
  reserved: 3,
  consumed: 5,
  revisions: [
    aPartHolding({
      revision: aRevisionRef({
        id: "0199eeee-0000-7000-8000-0000000000b1",
        project_id: "0199eeee-0000-7000-8000-0000000000b0",
        project_name: "Robot",
        status: "built",
      }),
      consumed: 5,
    }),
    aPartHolding({ revision: aRevisionRef({ summary: "breadboard" }), reserved: 3 }),
  ],
});
const SENSOR_ID = "0199cccc-0000-7000-8000-0000000000c2";
const SHORT = aShortRevision({ revision: aRevisionRef({ summary: "breadboard" }) }, [
  aBomPart({
    part_id: SENSOR_ID,
    part: aBomPartFacts({ name: "BME280" }),
    need: 4,
    available: 1,
    short: 3,
    status: "short",
  }),
  aBomPart({
    part_id: "0199cccc-0000-7000-8000-0000000000c3",
    part: null,
    need: 1,
    available: null,
    short: 0,
    status: "unknown_part",
  }),
]);

function renderDashboard(
  language: "en" | "pt-BR" = "en",
  counts: Parameters<typeof respondWithBenchCounts>[0] = {},
  workshop: WorkshopItem[] = [],
) {
  respondWithBenchCounts(counts, workshop);
  respondWithApiVersion("0.0.0");
  respondAsLoggedIn();
  const queryClient = createTestQueryClient();
  const history = createMemoryHistory({ initialEntries: ["/"] });
  renderWithProviders(<RouterProvider router={createAppRouter(queryClient, history)} />, {
    queryClient,
    language,
  });
  return { queryClient };
}

async function panel(name: string): Promise<HTMLElement> {
  return screen.findByRole("region", { name });
}

describe("DashboardPage", () => {
  it("says how many parts are below their minimum, linking to the list, and nothing when none", async () => {
    // Spec 24, requirement 5.
    respondWithTiedUpParts([]);
    respondWithShortRevisions([]);
    respondWithActivity([]);
    respondWithReorder(aReorderList({ items: [aReorderLine()] }));
    const { queryClient } = renderDashboard();

    expect(await screen.findByText("1 part is below its minimum stock.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the reorder list" })).toHaveAttribute(
      "href",
      "/reorder",
    );

    respondWithReorder(aReorderList());
    await queryClient.invalidateQueries();
    await waitFor(() =>
      expect(screen.queryByText(/below its minimum stock/)).not.toBeInTheDocument(),
    );
  });

  it("shows what the builds hold, each part and revision linking to its page", async () => {
    respondWithTiedUpParts([RESISTOR]);
    respondWithShortRevisions([]);
    respondWithActivity([aChange()]);
    renderDashboard();

    const tiedUp = await panel("Tied up in builds");
    const part = await within(tiedUp).findByRole("link", { name: "4.7 kΩ 1% 0805" });
    expect(part).toHaveAttribute("href", `/parts/${RESISTOR.part_id}`);
    expect(tiedUp).toHaveTextContent("3 reserved · 5 in builds");
    const builds = within(tiedUp).getByRole("list", { name: "Builds holding 4.7 kΩ 1% 0805" });
    const [robot, station] = within(builds).getAllByRole("listitem");
    expect(within(robot as HTMLElement).getByRole("link", { name: "Robot · A" })).toHaveAttribute(
      "href",
      "/projects/0199eeee-0000-7000-8000-0000000000b0/revisions/0199eeee-0000-7000-8000-0000000000b1",
    );
    expect(robot).toHaveTextContent("5 in the build");
    expect(
      within(station as HTMLElement).getByRole("link", {
        name: "Weather station · A – breadboard",
      }),
    ).toBeVisible();
    expect(station).toHaveTextContent("3 reserved");
  });

  it("says how many more parts are tied up past the page, and names an unknown part", async () => {
    const parts = Array.from({ length: 6 }, (_, index) =>
      aTiedUpPart({ part_id: `0199cccc-0000-7000-8000-${String(index).padStart(12, "0")}` }),
    );
    parts[0] = aTiedUpPart({ part_id: "0199cccc-0000-7000-8000-0000000000ff", part: null });
    respondWithTiedUpParts(parts);
    respondWithShortRevisions([]);
    respondWithActivity([]);
    renderDashboard();

    const tiedUp = await panel("Tied up in builds");
    expect(await within(tiedUp).findByText("And 1 more part.")).toBeVisible();
    expect(within(tiedUp).getByRole("link", { name: "Unknown part" })).toHaveAttribute(
      "href",
      "/parts/0199cccc-0000-7000-8000-0000000000ff",
    );
  });

  it("shows each short draft with the parts it is missing", async () => {
    respondWithTiedUpParts([]);
    respondWithShortRevisions([SHORT]);
    respondWithActivity([]);
    renderDashboard();

    const shortages = await panel("Shortages");
    expect(
      await within(shortages).findByRole("link", { name: "Weather station · A – breadboard" }),
    ).toHaveAttribute(
      "href",
      `/projects/${SHORT.revision.project_id}/revisions/${SHORT.revision.id}`,
    );
    expect(shortages).toHaveTextContent("2 parts missing");
    const missing = within(shortages).getByRole("list", {
      name: "What Weather station A is missing",
    });
    const [sensor, unknown] = within(missing).getAllByRole("listitem");
    expect(within(sensor as HTMLElement).getByRole("link", { name: "BME280" })).toHaveAttribute(
      "href",
      `/parts/${SENSOR_ID}`,
    );
    expect(sensor).toHaveTextContent("3 short | , needs 4 | , 1 in stock");
    expect(
      within(unknown as HTMLElement).getByRole("link", { name: "Unknown part" }),
    ).toBeVisible();
    expect(unknown).toHaveTextContent("Unknown part");
  });

  it("says how many more drafts are short past the page", async () => {
    const drafts = Array.from({ length: 7 }, (_, index) =>
      aShortRevision({
        revision: aRevisionRef({
          id: `0199eeee-0000-7000-8000-${String(index).padStart(12, "0")}`,
        }),
      }),
    );
    respondWithTiedUpParts([]);
    respondWithShortRevisions(drafts);
    respondWithActivity([]);
    renderDashboard();

    const shortages = await panel("Shortages");
    expect(await within(shortages).findByText("And 2 more drafts.")).toBeVisible();
  });

  it("counts what the bench holds, each tile linking to its list", async () => {
    respondWithTiedUpParts([]);
    respondWithShortRevisions([]);
    respondWithActivity([]);
    renderDashboard("en", { parts: 1234, boards: 7, projects: 3, firmware: 2, locations: 12 });

    const tiles = await screen.findByRole("navigation", { name: "The bench at a glance" });
    expect(await within(tiles).findByRole("link", { name: "1,234 Parts" })).toHaveAttribute(
      "href",
      "/parts",
    );
    expect(within(tiles).getByRole("link", { name: "7 Boards" })).toHaveAttribute("href", "/units");
    expect(within(tiles).getByRole("link", { name: "3 Projects" })).toHaveAttribute(
      "href",
      "/projects",
    );
    expect(within(tiles).getByRole("link", { name: "2 Firmware 2 not released" })).toHaveAttribute(
      "href",
      "/firmware",
    );
    expect(within(tiles).getByRole("link", { name: "12 Locations" })).toHaveAttribute(
      "href",
      "/locations",
    );
  });

  it("counts the workshop, and says what ran out and what is the company's", async () => {
    respondWithTiedUpParts([]);
    respondWithShortRevisions([]);
    respondWithActivity([]);
    renderDashboard("en", { parts: 60, categories: 12 }, [
      aWorkshopItem(),
      aWorkshopItem({ section: "supply", quantity: 0 }),
      aWorkshopItem({ section: "supply", quantity: 3 }),
      aWorkshopItem({ section: "machine", access: "company" }),
      aWorkshopItem({ section: "machine" }),
      aWorkshopItem({ section: "machine" }),
    ]);

    const tiles = await screen.findByRole("navigation", { name: "The bench at a glance" });
    expect(await within(tiles).findByRole("link", { name: "1 Tools" })).toHaveAttribute(
      "href",
      "/workshop/tools",
    );
    expect(within(tiles).getByRole("link", { name: "2 Supplies 1 ran out" })).toHaveAttribute(
      "href",
      "/workshop/supplies",
    );
    expect(
      within(tiles).getByRole("link", { name: "3 Machines 1 at the company" }),
    ).toHaveAttribute("href", "/workshop/machines");
    expect(
      within(tiles).getByRole("link", { name: "60 Parts in 12 categories" }),
    ).toBeInTheDocument();
  });

  it("counts again, and reads the activity again, when something is written with it on screen", async () => {
    respondWithTiedUpParts([]);
    respondWithShortRevisions([]);
    respondWithActivity([aChange()]);
    const { queryClient } = renderDashboard("en", { parts: 60 });
    const tiles = await screen.findByRole("navigation", { name: "The bench at a glance" });
    expect(await within(tiles).findByRole("link", { name: "60 Parts" })).toBeVisible();
    const activity = await panel("Recent activity");
    expect(await within(activity).findAllByRole("listitem")).toHaveLength(1);

    // A part quick-added from the dashboard: the write names the catalog, not the dashboard.
    respondWithBenchCounts({ parts: 61 });
    respondWithActivity([aChange({ id: 42 }), aChange()]);
    await refreshAfterWrite(queryClient, catalogKeys.all);

    expect(await within(tiles).findByRole("link", { name: "61 Parts" })).toBeVisible();
    await waitFor(() => expect(within(activity).getAllByRole("listitem")).toHaveLength(2));
  });

  it("keeps the tiles as links when the counts can't be read", async () => {
    respondWithTiedUpParts([]);
    respondWithShortRevisions([]);
    respondWithActivity([]);
    renderDashboard();
    server.use(http.get("*/api/catalog/parts", () => HttpResponse.json({}, { status: 500 })));

    const tiles = await screen.findByRole("navigation", { name: "The bench at a glance" });
    expect(await within(tiles).findByRole("link", { name: "– Parts" })).toHaveAttribute(
      "href",
      "/parts",
    );
  });

  it("lists the five newest changes and links to the whole activity", async () => {
    const asked: string[] = [];
    server.use(
      http.get("*/api/history", ({ request }) => {
        asked.push(new URL(request.url).search);
        return HttpResponse.json({ changes: [aChange()], total: 31, page: 1, page_size: 5 });
      }),
    );
    respondWithTiedUpParts([]);
    respondWithShortRevisions([]);
    renderDashboard();

    const activity = await panel("Recent activity");
    const changes = await within(activity).findByRole("list", { name: "Recent changes" });
    const [change] = within(changes).getAllByRole("listitem");
    expect(change).toHaveTextContent("Edited");
    expect(change).toHaveTextContent("by Owner");
    expect(
      within(change as HTMLElement).getByRole("link", { name: "Part 4.7 kΩ 1% 0805" }),
    ).toHaveAttribute("href", `/parts/${aChange().record.id}`);
    expect(within(activity).getByRole("link", { name: "All activity" })).toHaveAttribute(
      "href",
      "/activity",
    );
    // The first page of five: the newest changes, whatever the feed holds beyond them.
    expect(asked).toEqual(["?page_size=5"]);
    // Folded as the activity page folds it: one line of what changed, and a toggle.
    expect(change).toHaveTextContent("Part number: RC0805FR-074K7 → RC0805FR-074K7L");
    const toggle = within(change as HTMLElement).getByRole("button", { name: "Expand" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
  });

  it("opens a recent change to its rows, and leaves the restore to the activity page", async () => {
    respondWithTiedUpParts([]);
    respondWithShortRevisions([]);
    respondWithActivity([aChange()]);
    renderDashboard();
    const user = userEvent.setup();

    const activity = await panel("Recent activity");
    await user.click(await within(activity).findByRole("button", { name: "Expand" }));

    expect(within(activity).getByText("Part number")).toBeVisible();
    expect(within(activity).getByRole("button", { name: "Collapse" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(activity).queryByRole("button", { name: /Restore/ })).toBeNull();
  });

  it("keeps the invitation while every panel is empty", async () => {
    respondWithTiedUpParts([]);
    respondWithShortRevisions([]);
    respondWithActivity([]);
    renderDashboard();

    expect(await screen.findByText(/Nothing on the bench yet\. Describe your parts/)).toBeVisible();
    expect(screen.queryByRole("region", { name: "Tied up in builds" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  });

  it("says when one panel is empty while another has something", async () => {
    respondWithTiedUpParts([]);
    respondWithShortRevisions([]);
    respondWithActivity([aChange()]);
    renderDashboard();

    expect(
      await within(await panel("Tied up in builds")).findByText("No build holds any stock."),
    ).toBeVisible();
    expect(
      within(await panel("Shortages")).getByText("No draft is short of anything."),
    ).toBeVisible();
  });

  it("says nothing has changed yet in the activity panel", async () => {
    respondWithTiedUpParts([RESISTOR]);
    respondWithShortRevisions([]);
    respondWithActivity([]);
    renderDashboard();

    expect(
      await within(await panel("Recent activity")).findByText("Nothing has changed yet."),
    ).toBeVisible();
  });

  it("shows each panel's error on its own, the others still read", async () => {
    server.use(
      http.get("*/api/projects/holdings", () => HttpResponse.json({}, { status: 500 })),
      http.get("*/api/projects/shortages", () => HttpResponse.json({}, { status: 500 })),
      http.get("*/api/history", () => HttpResponse.json({}, { status: 500 })),
    );
    renderDashboard();

    expect(await within(await panel("Tied up in builds")).findByRole("alert")).toHaveTextContent(
      "The parts in builds couldn't be loaded.",
    );
    expect(await within(await panel("Shortages")).findByRole("alert")).toHaveTextContent(
      "The shortages couldn't be loaded.",
    );
    expect(await within(await panel("Recent activity")).findByRole("alert")).toHaveTextContent(
      "The activity couldn't be loaded.",
    );
  });

  it("shows each panel loading until its read answers", async () => {
    const never = async () => {
      await delay("infinite");
      return HttpResponse.json({});
    };
    server.use(
      http.get("*/api/projects/holdings", never),
      http.get("*/api/projects/shortages", never),
      http.get("*/api/history", never),
    );
    renderDashboard();

    expect(await screen.findByText("Loading the parts in builds…")).toBeVisible();
    expect(screen.getByText("Loading the shortages…")).toBeVisible();
    expect(screen.getByText("Loading the activity…")).toBeVisible();
  });

  it("reads every panel again when the dashboard is shown again", async () => {
    // Requirement 5.3: a build moved or a BOM changed elsewhere shows on the way back.
    const tiedUpReads = respondWithTiedUpParts([RESISTOR]);
    const shortageReads = respondWithShortRevisions([SHORT]);
    respondWithActivity([aChange()]);
    renderDashboard();
    const user = userEvent.setup();

    await user.click(
      await within(await panel("Recent activity")).findByRole("link", { name: "All activity" }),
    );
    expect(await screen.findByRole("heading", { name: "Activity", level: 1 })).toBeVisible();
    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    await user.click(within(nav).getByRole("link", { name: "Dashboard" }));

    expect(await screen.findByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect.poll(() => tiedUpReads.length).toBe(2);
    await expect.poll(() => shortageReads.length).toBe(2);
  });

  it("speaks Brazilian Portuguese", async () => {
    respondWithTiedUpParts([RESISTOR]);
    respondWithShortRevisions([SHORT]);
    respondWithActivity([aChange()]);
    renderDashboard("pt-BR");

    expect(await screen.findByRole("heading", { name: "Painel", level: 1 })).toBeVisible();
    const tiedUp = await panel("Presas em montagens");
    expect(await within(tiedUp).findByText("3 reservadas · 5 em montagens")).toBeVisible();
    const shortages = await panel("Faltas");
    expect(await within(shortages).findByText("2 peças em falta")).toBeVisible();
    expect(shortages).toHaveTextContent("faltam 3");
    expect(shortages).toHaveTextContent("precisa de 4 | , 1 em estoque");
    const activity = await panel("Atividade recente");
    expect(within(activity).getByRole("link", { name: "Toda a atividade" })).toBeVisible();
  });
});
