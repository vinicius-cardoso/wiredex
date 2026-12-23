import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { WorkshopItem } from "@wiredex/api-client";
import { describe, expect, it } from "vitest";
import { createAppRouter } from "../../app/router";
import { createTestQueryClient, renderWithProviders } from "../../test/render";
import {
  aLocation,
  aWorkshopItem,
  respondAsLoggedIn,
  respondWithApiVersion,
  respondWithLocations,
  respondWithNoAttachments,
  respondWithWorkshop,
} from "../../test/server";

const drawer = aLocation({ name: "Desk drawer" });
const pliers = () => aWorkshopItem({ location_id: drawer.id });
const glue = () =>
  aWorkshopItem({
    id: "0199dddd-0000-7000-8000-000000000002",
    section: "supply",
    name: "Hot glue sticks",
    quantity: 1,
  });
const laser = () =>
  aWorkshopItem({
    id: "0199dddd-0000-7000-8000-000000000003",
    section: "machine",
    name: "Laser cutter",
    brand: "Visutec",
    model: "6090",
    access: "company",
    notes: "Máquina with LightBurn",
  });
const printer = () =>
  aWorkshopItem({
    id: "0199dddd-0000-7000-8000-000000000004",
    section: "machine",
    name: "3D printer",
  });

function open(path: string, held: WorkshopItem[] = [pliers(), glue(), laser(), printer()]) {
  respondWithApiVersion("0.0.0");
  respondAsLoggedIn();
  respondWithLocations([drawer]);
  respondWithNoAttachments();
  const items = respondWithWorkshop(held);
  const queryClient = createTestQueryClient();
  const router = createAppRouter(queryClient, createMemoryHistory({ initialEntries: [path] }));
  renderWithProviders(<RouterProvider router={router} />, { queryClient });
  return { items, router, user: userEvent.setup() };
}

describe("the workshop", () => {
  it("has a tab of its own for tools, supplies and machines", async () => {
    const { user } = open("/workshop/tools");

    const tools = await screen.findByRole("table", { name: "Tools" });
    expect(within(tools).getByRole("link", { name: "Pliers" })).toBeInTheDocument();
    expect(await within(tools).findByText("Desk drawer")).toBeInTheDocument();
    expect(within(tools).queryByText("Hot glue sticks")).not.toBeInTheDocument();
    // A tool is never used up.
    expect(within(tools).queryByRole("button")).not.toBeInTheDocument();

    const nav = screen.getByRole("navigation", { name: "Main navigation" });
    await user.click(within(nav).getByRole("link", { name: "Machines" }));
    const machines = await screen.findByRole("table", { name: "Machines" });
    expect(within(machines).getByText("Visutec 6090")).toBeInTheDocument();
    expect(within(machines).queryByRole("button")).not.toBeInTheDocument();
  });

  it("narrows a tab by text and by whose the item is", async () => {
    const { user } = open("/workshop/machines");
    await screen.findByRole("link", { name: "3D printer" });

    await user.selectOptions(screen.getByRole("combobox", { name: "Whose" }), "At the company");
    expect(screen.queryByRole("link", { name: "3D printer" })).not.toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Search" }), "maquina visutec");
    expect(screen.getByRole("link", { name: "Laser cutter" })).toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Search" }), " x");
    expect(screen.getByText("Nothing matches these filters.")).toBeInTheDocument();
  });

  it("uses up and restocks a supply from the list", async () => {
    const { items, user } = open("/workshop/supplies");
    const use = await screen.findByRole("button", { name: "Use one Hot glue sticks" });

    await user.click(use);
    await waitFor(() => expect(items[1]?.quantity).toBe(0));
    await waitFor(() => expect(use).toBeDisabled());
    const restock = screen.getByRole("button", { name: "Add one Hot glue sticks" });
    await waitFor(() => expect(restock).toBeEnabled());
    await user.click(restock);
    await waitFor(() => expect(items[1]?.quantity).toBe(1));
  });

  it("adds a machine at the company and opens its page", async () => {
    const { items, router, user } = open("/workshop/machines/new", []);

    await user.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByText("Give it a name.")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Name" }), "Drill press");
    const quantity = screen.getByRole("textbox", { name: "Quantity" });
    await user.clear(quantity);
    await user.type(quantity, "two");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/A whole number/)).toBeInTheDocument();
    await user.clear(quantity);
    await user.type(quantity, "2");
    await user.selectOptions(screen.getByRole("combobox", { name: "Whose" }), "At the company");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("heading", { name: "Drill press" })).toBeInTheDocument();
    expect(items[0]).toMatchObject({ section: "machine", quantity: 2, access: "company" });
    expect(router.state.location.pathname).toBe(`/workshop/machines/${items[0]?.id}`);
  });

  it("moves an item to another tab when its section changes", async () => {
    const { router, user } = open(`/workshop/tools/${pliers().id}`);

    await user.click(await screen.findByRole("button", { name: "Edit" }));
    await user.selectOptions(screen.getByRole("combobox", { name: "Section" }), "Machines");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(await screen.findByRole("link", { name: "Back to machines" })).toBeInTheDocument();
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(`/workshop/machines/${pliers().id}`),
    );
  });

  it("deletes an item for good after asking", async () => {
    const { items, router, user } = open(`/workshop/machines/${laser().id}`);

    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Keep it" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Delete for good" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/workshop/machines"));
    expect(items).toHaveLength(3);
  });

  it("says when a tab or an item isn't there", async () => {
    open("/workshop/parts");
    expect(await screen.findByRole("heading", { name: /not found/i })).toBeInTheDocument();
  });

  it("says when the item was deleted", async () => {
    open("/workshop/tools/0199dddd-0000-7000-8000-00000000dead");
    expect(await screen.findByRole("alert")).toHaveTextContent("It may have been deleted");
  });
});
