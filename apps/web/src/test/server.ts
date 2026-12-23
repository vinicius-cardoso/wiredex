import type {
  AdjustRequest,
  AttachmentResponse,
  AttributeChange,
  BalanceResponse,
  BlockingFlash,
  Board,
  Bom,
  BomLine,
  BomLineChange,
  BomPart,
  BomPartFacts,
  BomRefusal,
  CategoryChange,
  CategoryNode,
  CellProblem,
  ChangeAttachmentRequest,
  FacetsResponse,
  FilterRequest,
  FirmwareChange,
  FirmwareDetails,
  FirmwareSummary,
  FirmwareVersion,
  Flash,
  HeldPart,
  HistoryChange,
  HistoryRowChange,
  ImportPreview,
  ImportRequest,
  ImportResult,
  ImportRow,
  ImportSheetRequest,
  ImportSummary,
  Lifecycle,
  LifecycleRefusal,
  LocationChange,
  LocationLot,
  LocationNode,
  MoveRequest,
  MoveResponse,
  Net,
  NetChange,
  Netlist,
  NetPin,
  NetRefusal,
  NewAttribute,
  NewCategory,
  NewFirmware,
  NewFlash,
  NewLocation,
  NewPart,
  NewProject,
  NewRevision,
  NewSourceFiles,
  NewVersion,
  PartDetails,
  PartHolding,
  PartRevision,
  PartSearchRequest,
  PartStock,
  PartSummary,
  PartTotal,
  PastedRow,
  Pin,
  PinoutReplacement,
  PinUsage,
  PinUse,
  Preferences,
  ProjectChange,
  ProjectDetails,
  ProjectSummary,
  ProjectTag,
  QuickAddRequest,
  QuickAddResponse,
  ReceiveRequest,
  ReceiveUnitsRequest,
  RelabelUnitRequest,
  ReorderLine,
  ReorderList,
  RevisionChange,
  RevisionDetails,
  RevisionRef,
  RevisionStatus,
  RunsOn,
  SchemaAttribute,
  SearchGroup,
  SearchHit,
  SearchResult,
  SessionInfo,
  ShortRevision,
  SourceFile,
  SourceFileChange,
  TiedUpPart,
  Transition,
  TrashedItem,
  UnitFirmware,
  UnitPart,
  UnitResponse,
  VersionChange,
  VersionSummary,
  WorkshopItem,
  WorkshopItemRequest,
} from "@wiredex/api-client";
import { HttpResponse, http } from "msw";
import { setupServer } from "msw/node";
import type { PartUse } from "../features/catalog/catalog";
import { readDesignators } from "../features/projects/bom/designators";

/**
 * What every page may ask without a test having said anything about it: a bench with nothing
 * to reorder and the default settings. They outlive `resetHandlers`; a test that cares
 * overrides them with `respondWithReorder` or `acceptPreferences`.
 */
export const server = setupServer(
  http.get("*/api/catalog/reorder", () => HttpResponse.json(aReorderList())),
  http.get("*/api/preferences", () => HttpResponse.json(somePreferences())),
);

/** A tool the workshop holds, with whatever a test overrides. */
export function aWorkshopItem(overrides: Partial<WorkshopItem> = {}): WorkshopItem {
  return {
    id: "0199dddd-0000-7000-8000-000000000001",
    section: "tool",
    name: "Pliers",
    brand: null,
    model: null,
    quantity: 1,
    location_id: null,
    access: "owned",
    notes: null,
    created_at: "2026-12-23T12:00:00Z",
    updated_at: "2026-12-23T12:00:00Z",
    ...overrides,
  };
}

/** A workshop that keeps what it is sent; the array holds the items as they stand. */
export function respondWithWorkshop(items: WorkshopItem[]): WorkshopItem[] {
  const missing = () => HttpResponse.json({ detail: "that item doesn't exist" }, { status: 404 });
  const at = (id: unknown) => items.findIndex((item) => item.id === id);
  server.use(
    http.get("*/api/workshop/items", ({ request }) => {
      const section = new URL(request.url).searchParams.get("section");
      return HttpResponse.json(items.filter((item) => !section || item.section === section));
    }),
    http.post("*/api/workshop/items", async ({ request }) => {
      const added = aWorkshopItem({
        ...((await request.json()) as WorkshopItemRequest),
        id: "0199dddd-0000-7000-8000-0000000000ff",
      });
      items.push(added);
      return HttpResponse.json(added, { status: 201 });
    }),
    http.get("*/api/workshop/items/:id", ({ params }) => {
      const item = items[at(params.id)];
      return item ? HttpResponse.json(item) : missing();
    }),
    http.put("*/api/workshop/items/:id", async ({ params, request }) => {
      const item = items[at(params.id)];
      if (!item) return missing();
      Object.assign(item, (await request.json()) as WorkshopItemRequest);
      return HttpResponse.json(item);
    }),
    http.post("*/api/workshop/items/:id/count", async ({ params, request }) => {
      const item = items[at(params.id)];
      if (!item) return missing();
      item.quantity += ((await request.json()) as { change: number }).change;
      return HttpResponse.json(item);
    }),
    http.delete("*/api/workshop/items/:id", ({ params }) => {
      if (at(params.id) < 0) return missing();
      items.splice(at(params.id), 1);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return items;
}

export function aReorderList(overrides: Partial<ReorderList> = {}): ReorderList {
  return { basis: "free", items: [], ...overrides };
}

export function aReorderLine(overrides: Partial<ReorderLine> = {}): ReorderLine {
  return {
    part_id: "0199cccc-0000-7000-8000-0000000000e1",
    name: "M3 heat-set insert",
    mpn: null,
    category: { id: "0199cccc-0000-7000-8000-0000000000c1", name: "Inserts" },
    minimum: 50,
    minimum_from: null,
    minimum_from_workspace: false,
    have: 40,
    missing: 10,
    ...overrides,
  };
}

/** The settings of a workspace that never changed any, with OVERRIDES. */
export function somePreferences(overrides: Partial<Preferences> = {}): Preferences {
  return {
    stock_basis: "free",
    default_minimum_stock: null,
    code_prefix: "WX",
    date_format: "language",
    number_format: "language",
    trash_retention_days: null,
    ...overrides,
  };
}

export function respondWithReorder(list: ReorderList) {
  server.use(http.get("*/api/catalog/reorder", () => HttpResponse.json(list)));
}

/** Serves the settings and saves what is sent; the array holds each body. */
export function acceptPreferences(initial: Preferences = somePreferences()): Preferences[] {
  let saved = initial;
  const sent: Preferences[] = [];
  server.use(
    http.get("*/api/preferences", () => HttpResponse.json(saved)),
    http.put("*/api/preferences", async ({ request }) => {
      saved = (await request.json()) as Preferences;
      sent.push(saved);
      return HttpResponse.json(saved);
    }),
  );
  return sent;
}

export function respondWithApiVersion(version: string, commit = "0123456789abcdef") {
  server.use(
    http.get("*/api/version", () => HttpResponse.json({ version, commit, built_at: null })),
  );
}

export function failApiVersion() {
  server.use(http.get("*/api/version", () => HttpResponse.error()));
}

export const OWNER = {
  id: "0199aaaa-0000-7000-8000-000000000001",
  email: "owner@example.com",
  name: "Owner",
  expires_at: null as string | null,
};

export function respondAsLoggedIn(user = OWNER) {
  server.use(http.get("*/api/auth/me", () => HttpResponse.json(user)));
}

export function respondAsLoggedOut() {
  server.use(
    http.get("*/api/auth/me", () => HttpResponse.json({ detail: "log in first" }, { status: 401 })),
  );
}

/** Accepts OWNER's email with the password "correct horse battery". */
export function acceptLogins({ status = 200 } = {}) {
  server.use(
    http.post("*/api/auth/login", async ({ request }) => {
      const body = (await request.json()) as { email: string; password: string };
      const valid = body.email === OWNER.email && body.password === "correct horse battery";
      if (status !== 200) return HttpResponse.json({ detail: "refused" }, { status });
      if (!valid) return HttpResponse.json({ detail: "wrong email or password" }, { status: 401 });
      respondAsLoggedIn();
      return HttpResponse.json(OWNER);
    }),
  );
}

export function acceptLogout() {
  server.use(
    http.post("*/api/auth/logout", () => {
      respondAsLoggedOut();
      return new HttpResponse(null, { status: 204 });
    }),
  );
}

export const FIREFOX_ON_LINUX =
  "Mozilla/5.0 (X11; Linux x86_64; rv:143.0) Gecko/20100101 Firefox/143.0";

export function aSession(overrides: Partial<SessionInfo> = {}): SessionInfo {
  return {
    id: "0199aaaa-0000-7000-8000-0000000000a1",
    device: FIREFOX_ON_LINUX,
    created_at: "2026-09-20T10:00:00Z",
    last_seen_at: "2026-09-24T12:00:00Z",
    current: true,
    ...overrides,
  };
}

/**
 * Changes OWNER's password the way the API does in outline: the current one has to be
 * "correct horse battery", and every session but the current one goes. REFUSE answers with that
 * status instead. The array holds each body sent.
 */
export function acceptPasswordChanges(
  sessions: SessionInfo[] = [aSession()],
  refuse: { status: number; code?: string } | null = null,
): { current_password: string; new_password: string }[] {
  const sent: { current_password: string; new_password: string }[] = [];
  let remaining = [...sessions];
  server.use(
    http.get("*/api/auth/sessions", () => HttpResponse.json(remaining)),
    http.post("*/api/auth/password", async ({ request }) => {
      const body = (await request.json()) as { current_password: string; new_password: string };
      sent.push(body);
      const refusal = (code: string) =>
        HttpResponse.json(
          { detail: { code, field: "current_password", message: "refused" } },
          { status: 422 },
        );
      if (refuse) {
        return refuse.code
          ? refusal(refuse.code)
          : HttpResponse.json({ detail: "refused" }, { status: refuse.status });
      }
      if (body.current_password !== "correct horse battery") return refusal("wrong_password");
      const others = remaining.filter((session) => !session.current);
      remaining = remaining.filter((session) => session.current);
      return HttpResponse.json({ revoked_sessions: others.length });
    }),
  );
  return sent;
}

/** Lists SESSIONS and deletes from it, like the real API. */
export function respondWithSessions(sessions: SessionInfo[]) {
  let remaining = [...sessions];
  server.use(
    http.get("*/api/auth/sessions", () => HttpResponse.json(remaining)),
    http.delete("*/api/auth/sessions/:id", ({ params }) => {
      remaining = remaining.filter((session) => session.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
}

export function aCategory(overrides: Partial<CategoryNode> = {}): CategoryNode {
  return {
    id: "0199bbbb-0000-7000-8000-000000000001",
    parent_id: null,
    name: "Passives",
    created_at: "2026-09-20T10:00:00Z",
    child_count: 0,
    part_count: 0,
    tracked_individually: null,
    tracked_individually_resolved: false,
    not_stocked: null,
    not_stocked_resolved: false,
    mechanical: null,
    mechanical_resolved: false,
    minimum_stock: null,
    minimum_stock_resolved: null,
    ...overrides,
  };
}

export function aPart(overrides: Partial<PartSummary> = {}): PartSummary {
  return {
    id: "0199cccc-0000-7000-8000-000000000001",
    category_id: aCategory().id,
    name: "4.7 kΩ 1% 0805",
    manufacturer: "Yageo",
    mpn: "RC0805FR-074K7L",
    package: "0805",
    created_at: "2026-09-21T09:00:00Z",
    updated_at: "2026-09-21T09:00:00Z",
    ...overrides,
  };
}

export function respondWithCategories(categories: CategoryNode[]) {
  server.use(http.get("*/api/catalog/categories", () => HttpResponse.json(categories)));
}

export function aSearchResult(overrides: Partial<SearchResult> = {}): SearchResult {
  return {
    ...aPart(),
    attributes: {},
    ...overrides,
  };
}

/**
 * Searches RESULTS the way the API does, enough for the web to be tested: `text` is a
 * case-insensitive substring of name, manufacturer or part number; `category_id` an exact
 * match; each attribute filter narrows on the result's own `attributes`; `sort` and
 * `direction` order the results, and `page` and `page_size` pick the page, a page past the end
 * answered as the last one. The array holds every request body sent, so a test can assert
 * what the page asked for.
 */
export function respondWithSearch(results: SearchResult[]): PartSearchRequest[] {
  const sent: PartSearchRequest[] = [];
  server.use(
    http.post("*/api/catalog/parts/search", async ({ request }) => {
      const body = (await request.json()) as PartSearchRequest;
      sent.push(body);

      let matching = results;
      // Every word in one of the fields, in any order, as the API reads a search's text.
      const words = (body.text ?? "").toLowerCase().split(/\s+/).filter(Boolean);
      matching = matching.filter((part) => {
        const fields = [part.name, part.manufacturer, part.mpn, part.package]
          .filter((field): field is string => field != null)
          .map((field) => field.toLowerCase());
        return words.every((word) => fields.some((field) => field.includes(word)));
      });
      if (body.category_id) {
        matching = matching.filter((part) => part.category_id === body.category_id);
      }
      const maker = body.manufacturer?.toLowerCase();
      if (maker) {
        matching = matching.filter((part) => part.manufacturer?.toLowerCase().includes(maker));
      }
      // The stock lives in inventory, which this fake doesn't hold: a test reads the body
      // `sent` to see the stock filter asked for.
      for (const filter of body.filters ?? []) {
        matching = matching.filter((part) => passesFilter(part, filter));
      }
      matching = sortResults(matching, body.sort, body.direction);

      return HttpResponse.json(pagedBy(matching, body.page ?? 1, body.page_size ?? 50));
    }),
  );
  return sent;
}

function passesFilter(part: SearchResult, filter: FilterRequest): boolean {
  const value = part.attributes[filter.key];
  switch (filter.type) {
    case "range": {
      if (value === undefined || typeof value.value !== "string") return false;
      const held = Number(value.value);
      const min = filter.minimum == null ? null : Number(filter.minimum);
      const max = filter.maximum == null ? null : Number(filter.maximum);
      if (min !== null && held < min) return false;
      if (max !== null && held > max) return false;
      return true;
    }
    case "options":
      return value !== undefined && (filter.options ?? []).includes(String(value.value));
    case "bool":
      return value !== undefined && value.value === filter.value;
    case "text":
      return (
        value !== undefined &&
        typeof value.value === "string" &&
        value.value.toLowerCase().includes((filter.text ?? "").toLowerCase())
      );
  }
}

function sortResults(results: SearchResult[], sort: string, direction: string): SearchResult[] {
  // "newest" keeps the order given, the way the API answers a default search; only an
  // explicit sort reorders, and the direction flips that comparison.
  if (sort !== "name" && !sort.startsWith("attribute:")) return results;
  const sorted = [...results];
  if (sort === "name") {
    sorted.sort((a, b) => a.name.localeCompare(b.name));
  } else {
    const key = sort.slice("attribute:".length);
    sorted.sort(
      (a, b) => Number(a.attributes[key]?.value ?? 0) - Number(b.attributes[key]?.value ?? 0),
    );
  }
  return direction === "asc" ? sorted : sorted.reverse();
}

/** Refuses a search the way the API does when it names a filter it can't read (6.5). */
export function refuseSearch(detail: string, status = 422) {
  server.use(
    http.post("*/api/catalog/parts/search", () => HttpResponse.json({ detail }, { status })),
  );
}

/** A category's facets, keyed by attribute, the way the API answers (requirement 5.1). */
export function respondWithFacets(category: CategoryNode, facets: FacetsResponse) {
  server.use(
    http.get("*/api/catalog/categories/:categoryId/facets", ({ params }) => {
      if (params.categoryId !== category.id) return notFound("that category doesn't exist");
      return HttpResponse.json(facets);
    }),
  );
}

export function anAttribute(overrides: Partial<SchemaAttribute> = {}): SchemaAttribute {
  return {
    id: "0199dddd-0000-7000-8000-000000000001",
    category_id: aCategory().id,
    key: "resistance",
    label: "Resistance",
    kind: "number",
    unit: "Ω",
    required: true,
    options: [],
    position: 0,
    inherited: false,
    ...overrides,
  };
}

export function aPartDetails(overrides: Partial<PartDetails> = {}): PartDetails {
  // `pin_count: 0` is the part most tests want: one with no pin table, which is what a part
  // is until someone enters one. A test about a pinout overrides it.
  return {
    ...aPart(),
    attributes: {},
    needs_review: false,
    problems: [],
    pin_count: 0,
    tracked_individually: false,
    not_stocked: false,
    mechanical: false,
    minimum_stock: null,
    minimum_stock_resolved: null,
    minimum_stock_from: null,
    minimum_stock_from_workspace: false,
    ...overrides,
  };
}

/** The resolved schema of one category; any other id is a 404, as the API answers. */
export function respondWithCategorySchema(
  category: CategoryNode,
  attributes: SchemaAttribute[],
  shadowed: ShadowedAttribute[] = [],
) {
  respondWithCategorySchemas([{ category, attributes, shadowed }]);
}

/** One of a category's own fields that a field it inherits, of the same key, hides. */
export type ShadowedAttribute = Omit<SchemaAttribute, "inherited"> & { hidden_by: string };

/** The resolved schemas of several categories at once; any other id is a 404. */
export function respondWithCategorySchemas(
  schemas: {
    category: CategoryNode;
    attributes: SchemaAttribute[];
    shadowed?: ShadowedAttribute[];
  }[],
) {
  server.use(
    http.get("*/api/catalog/categories/:categoryId/schema", ({ params }) => {
      const found = schemas.find(({ category }) => category.id === params.categoryId);
      if (!found) return notFound("that category doesn't exist");
      const { category, attributes } = found;
      return HttpResponse.json({
        category: {
          id: category.id,
          parent_id: category.parent_id,
          name: category.name,
          created_at: category.created_at,
          tracked_individually: category.tracked_individually,
          tracked_individually_resolved: category.tracked_individually_resolved,
          not_stocked: category.not_stocked,
          not_stocked_resolved: category.not_stocked_resolved,
          mechanical: category.mechanical,
          mechanical_resolved: category.mechanical_resolved,
          minimum_stock: category.minimum_stock,
          minimum_stock_resolved: category.minimum_stock_resolved,
        },
        attributes,
        shadowed: found.shadowed ?? [],
      });
    }),
  );
}

export function respondWithPart(part: PartDetails) {
  server.use(
    http.get("*/api/catalog/parts/:partId", ({ params }) =>
      params.partId === part.id ? HttpResponse.json(part) : notFound("that part doesn't exist"),
    ),
  );
}

/** Takes what the form sends and answers with `saved`. The array holds every body sent. */
export function acceptPartSaves(saved: PartDetails = aPartDetails()): (NewPart | PartRevision)[] {
  const sent: (NewPart | PartRevision)[] = [];
  server.use(
    http.post("*/api/catalog/parts", async ({ request }) => {
      sent.push((await request.json()) as NewPart);
      return HttpResponse.json(saved, { status: 201 });
    }),
    http.patch("*/api/catalog/parts/:partId", async ({ request }) => {
      sent.push((await request.json()) as PartRevision);
      return HttpResponse.json(saved);
    }),
  );
  return sent;
}

export function aPin(overrides: Partial<Pin> = {}): Pin {
  return {
    number: "1",
    label: "GND",
    type: "ground",
    functions: [],
    voltage: null,
    ...overrides,
  };
}

/** The pins of one part, in the order given; any other part has none, as the API answers. */
export function respondWithPinout(partId: string, pins: Pin[]) {
  server.use(
    http.get("*/api/catalog/parts/:partId/pinout", ({ params }) =>
      HttpResponse.json({ pins: params.partId === partId ? pins : [] }),
    ),
  );
}

/** Takes a whole table and answers with `saved`. The array holds every body sent. */
export function acceptPinoutSaves(saved: Pin[] = [aPin()]): PinoutReplacement[] {
  const sent: PinoutReplacement[] = [];
  server.use(
    http.put("*/api/catalog/parts/:partId/pinout", async ({ request }) => {
      sent.push((await request.json()) as PinoutReplacement);
      return HttpResponse.json({ pins: saved });
    }),
  );
  return sent;
}

/**
 * Refuses a table the way the API does: the row and the cell as data, both null when the
 * whole table is refused (requirements 3.1 to 3.3).
 */
export function refusePinoutSaves(
  message: string,
  { row = null, field = null }: { row?: number | null; field?: string | null } = {},
) {
  server.use(
    http.put("*/api/catalog/parts/:partId/pinout", () =>
      HttpResponse.json({ detail: { message, row, field } }, { status: 422 }),
    ),
  );
}

/** Refuses a save the way the API does: a status and a message naming what went wrong. */
export function refusePartSaves(detail: string, status = 422) {
  server.use(
    http.post("*/api/catalog/parts", () => HttpResponse.json({ detail }, { status })),
    http.patch("*/api/catalog/parts/:partId", () => HttpResponse.json({ detail }, { status })),
  );
}

export function acceptPartDeletion() {
  server.use(
    http.delete("*/api/catalog/parts/:partId", () => new HttpResponse(null, { status: 204 })),
  );
}

/**
 * A part deletion refused because bills of materials name the part, answered as the API
 * does: the first few BOMs and how many more (09's requirement 8.1).
 */
export function refusePartDeletion(uses: PartUse[], more = 0) {
  const total = uses.length + more;
  server.use(
    http.delete("*/api/catalog/parts/:partId", () =>
      HttpResponse.json(
        {
          detail: {
            message: `the part is on ${total} bills of materials; take it off them first`,
            uses,
            more,
          },
        },
        { status: 409 },
      ),
    ),
  );
}

export function anAttachment(overrides: Partial<AttachmentResponse> = {}): AttachmentResponse {
  const id = overrides.id ?? "0199eeee-0000-7000-8000-000000000001";
  return {
    id,
    subject: "part:0199cccc-0000-7000-8000-000000000001",
    kind: "datasheet",
    title: "Datasheet",
    media_type: "application/pdf",
    size: 1_258_291,
    created_at: "2026-09-25T10:00:00Z",
    content_url: `/api/files/attachments/${id}/content`,
    ...overrides,
  };
}

/**
 * Lists ATTACHMENTS for the matching subject and deletes from that list, the way the API
 * does: removing one and listing again shows it gone. Any other subject has none.
 */
export function respondWithAttachments(subject: string, attachments: AttachmentResponse[]) {
  let remaining = [...attachments];
  server.use(
    http.get("*/api/files/attachments", ({ request }) => {
      const asked = new URL(request.url).searchParams.get("subject");
      return HttpResponse.json(asked === subject ? remaining : []);
    }),
    http.delete("*/api/files/attachments/:attachmentId", ({ params }) => {
      remaining = remaining.filter((attachment) => attachment.id !== params.attachmentId);
      return new HttpResponse(null, { status: 204 });
    }),
  );
}

/**
 * Takes a multipart upload and answers 201 with `saved`, echoing the chosen kind the way the
 * API does. The array holds the `{ subject, kind, title, hasFile }` of every upload sent, so
 * a test can check the DropZone posted the right kind with a file attached.
 */
export function acceptUploads(saved: AttachmentResponse = anAttachment()): {
  subject: string | null;
  kind: string;
  title: string | null;
  hasFile: boolean;
}[] {
  const sent: { subject: string | null; kind: string; title: string | null; hasFile: boolean }[] =
    [];
  server.use(
    http.post("*/api/files/attachments", async ({ request }) => {
      const form = await request.formData();
      sent.push({
        subject: form.get("subject") as string | null,
        kind: String(form.get("kind")),
        title: form.get("title") as string | null,
        hasFile: form.get("file") != null,
      });
      return HttpResponse.json({ ...saved, kind: form.get("kind") as never }, { status: 201 });
    }),
  );
  return sent;
}

/** Refuses an upload the way the API does: a status and a message (requirement 6.3). */
export function refuseUploads(detail: string, status: number) {
  server.use(http.post("*/api/files/attachments", () => HttpResponse.json({ detail }, { status })));
}

/** Takes a change and answers with `saved`. The array holds every body sent. */
export function acceptAttachmentChanges(
  saved: AttachmentResponse = anAttachment(),
): ChangeAttachmentRequest[] {
  const sent: ChangeAttachmentRequest[] = [];
  server.use(
    http.patch("*/api/files/attachments/:attachmentId", async ({ request }) => {
      sent.push((await request.json()) as ChangeAttachmentRequest);
      return HttpResponse.json(saved);
    }),
  );
  return sent;
}

/** Refuses a change the way the API does: a status and a message. */
export function refuseAttachmentChanges(detail: string, status = 422) {
  server.use(
    http.patch("*/api/files/attachments/:attachmentId", () =>
      HttpResponse.json({ detail }, { status }),
    ),
  );
}

/** Refuses a removal the way the API does when the store can't be reached (503). */
export function refuseAttachmentRemoval(detail: string, status = 503) {
  server.use(
    http.delete("*/api/files/attachments/:attachmentId", () =>
      HttpResponse.json({ detail }, { status }),
    ),
  );
}

function notFound(detail: string) {
  return HttpResponse.json({ detail }, { status: 404 });
}

/** Takes a new category and answers with it, as the API does. Holds every body sent. */
export function acceptNewCategories(created: CategoryNode = aCategory()): NewCategory[] {
  const sent: NewCategory[] = [];
  server.use(
    http.post("*/api/catalog/categories", async ({ request }) => {
      sent.push((await request.json()) as NewCategory);
      return HttpResponse.json(
        {
          id: created.id,
          parent_id: created.parent_id,
          name: created.name,
          created_at: created.created_at,
        },
        { status: 201 },
      );
    }),
  );
  return sent;
}

export function acceptCategoryEdits(edited: CategoryNode = aCategory()): CategoryChange[] {
  const sent: CategoryChange[] = [];
  server.use(
    http.patch("*/api/catalog/categories/:categoryId", async ({ request }) => {
      const body = (await request.json()) as CategoryChange;
      sent.push(body);
      // Echo the tracking flag the way the API answers it: what the body set, or the
      // category's own value when the patch left it out (design's category PATCH).
      const tracked =
        "tracked_individually" in body ? body.tracked_individually : edited.tracked_individually;
      return HttpResponse.json({
        id: edited.id,
        parent_id: edited.parent_id,
        name: edited.name,
        created_at: edited.created_at,
        tracked_individually: tracked ?? null,
        tracked_individually_resolved: tracked ?? edited.tracked_individually_resolved,
      });
    }),
  );
  return sent;
}

export function acceptCategoryDeletion() {
  server.use(
    http.delete(
      "*/api/catalog/categories/:categoryId",
      () => new HttpResponse(null, { status: 204 }),
    ),
  );
}

/** Refuses a delete the way the API refuses one still in use (requirement 1.9). */
export function refuseCategoryDeletion(detail: string, status = 409) {
  server.use(
    http.delete("*/api/catalog/categories/:categoryId", () =>
      HttpResponse.json({ detail }, { status }),
    ),
  );
}

export function acceptNewAttributes(defined: SchemaAttribute = anAttribute()): NewAttribute[] {
  const sent: NewAttribute[] = [];
  server.use(
    http.post("*/api/catalog/categories/:categoryId/attributes", async ({ request }) => {
      sent.push((await request.json()) as NewAttribute);
      const { inherited, ...attribute } = defined;
      return HttpResponse.json(attribute, { status: 201 });
    }),
  );
  return sent;
}

export function acceptAttributeEdits(edited: SchemaAttribute = anAttribute()): AttributeChange[] {
  const sent: AttributeChange[] = [];
  server.use(
    http.patch("*/api/catalog/attributes/:attributeId", async ({ request }) => {
      sent.push((await request.json()) as AttributeChange);
      const { inherited, ...attribute } = edited;
      return HttpResponse.json(attribute);
    }),
  );
  return sent;
}

export function acceptAttributeRemoval() {
  server.use(
    http.delete(
      "*/api/catalog/attributes/:attributeId",
      () => new HttpResponse(null, { status: 204 }),
    ),
  );
}

export function aLocation(overrides: Partial<LocationNode> = {}): LocationNode {
  return {
    id: "0199ffff-0000-7000-8000-000000000001",
    parent_id: null,
    code: "WX-L-0001",
    name: "Lab",
    created_at: "2026-09-20T10:00:00Z",
    child_count: 0,
    lot_count: 0,
    ...overrides,
  };
}

/**
 * Answers the reads behind the dashboard's tiles: a paged list's total, and as many rows as
 * COUNTS says for the lists that answer whole.
 */
export function respondWithBenchCounts(
  counts: Partial<
    Record<"parts" | "boards" | "projects" | "firmware" | "locations" | "categories", number>
  > = {},
  workshop: WorkshopItem[] = [],
) {
  const paged = (total = 0) => HttpResponse.json({ total, page: 1, page_size: 1, items: [] });
  const whole = (length = 0) => HttpResponse.json(Array.from({ length }, () => ({})));
  server.use(
    http.get("*/api/catalog/parts", () => paged(counts.parts)),
    http.get("*/api/inventory/units", () => paged(counts.boards)),
    http.get("*/api/projects", () =>
      HttpResponse.json(Array.from({ length: counts.projects ?? 0 }, () => aProjectSummary())),
    ),
    http.get("*/api/firmware", () =>
      HttpResponse.json(Array.from({ length: counts.firmware ?? 0 }, () => aFirmwareSummary())),
    ),
    http.get("*/api/workshop/items", () => HttpResponse.json(workshop)),
    http.get("*/api/inventory/locations", () => whole(counts.locations)),
    http.get("*/api/catalog/categories", () => whole(counts.categories)),
  );
}

export function respondWithLocations(locations: LocationNode[]) {
  server.use(http.get("*/api/inventory/locations", () => HttpResponse.json(locations)));
}

/** Takes a new location and answers with it and a minted code. Holds every body sent. */
export function acceptNewLocations(created: LocationNode = aLocation()): NewLocation[] {
  const sent: NewLocation[] = [];
  server.use(
    http.post("*/api/inventory/locations", async ({ request }) => {
      sent.push((await request.json()) as NewLocation);
      return HttpResponse.json(
        {
          id: created.id,
          parent_id: created.parent_id,
          code: created.code,
          name: created.name,
          created_at: created.created_at,
        },
        { status: 201 },
      );
    }),
  );
  return sent;
}

/** Refuses a create the way the API does when a sibling already uses the name (1.3). */
export function refuseNewLocations(detail: string, status = 409) {
  server.use(
    http.post("*/api/inventory/locations", () => HttpResponse.json({ detail }, { status })),
  );
}

export function acceptLocationEdits(edited: LocationNode = aLocation()): LocationChange[] {
  const sent: LocationChange[] = [];
  server.use(
    http.patch("*/api/inventory/locations/:locationId", async ({ request }) => {
      sent.push((await request.json()) as LocationChange);
      return HttpResponse.json({
        id: edited.id,
        parent_id: edited.parent_id,
        code: edited.code,
        name: edited.name,
        created_at: edited.created_at,
      });
    }),
  );
  return sent;
}

/** Refuses an edit the way the API does when a sibling already uses the name (1.7). */
export function refuseLocationEdits(detail: string, status = 409) {
  server.use(
    http.patch("*/api/inventory/locations/:locationId", () =>
      HttpResponse.json({ detail }, { status }),
    ),
  );
}

export function acceptLocationDeletion() {
  server.use(
    http.delete(
      "*/api/inventory/locations/:locationId",
      () => new HttpResponse(null, { status: 204 }),
    ),
  );
}

/** Refuses a delete the way the API refuses one still holding lots or children (9.2). */
export function refuseLocationDeletion(detail: string, status = 409) {
  server.use(
    http.delete("*/api/inventory/locations/:locationId", () =>
      HttpResponse.json({ detail }, { status }),
    ),
  );
}

export function aBalance(overrides: Partial<BalanceResponse> = {}): BalanceResponse {
  return {
    lot_id: "0199eeee-0000-7000-8000-0000000000b1",
    on_hand: 100,
    reserved: 0,
    available: 100,
    ...overrides,
  };
}

/**
 * One row of a part's per-location breakdown: on hand, reserved and available (10.3).
 * `reserved` defaults to zero, and `available` follows on hand less reserved unless given.
 */
export function aLotBalance(
  location: PartStock["breakdown"][number]["location"],
  on_hand: number,
  overrides: Partial<Omit<PartStock["breakdown"][number], "location">> = {},
): PartStock["breakdown"][number] {
  const reserved = overrides.reserved ?? 0;
  return { location, on_hand, reserved, available: on_hand - reserved, ...overrides };
}

/**
 * A part's stock in the new v0.5.0 shape: totals and a breakdown carrying on hand, reserved
 * and available (requirement 10.3). The totals default to the breakdown summed, so a caller
 * gives only the rows; `available` is on hand less reserved.
 */
export function aPartStock(
  breakdown: PartStock["breakdown"] = [],
  overrides: Partial<Omit<PartStock, "breakdown">> = {},
): PartStock {
  const total = overrides.total ?? breakdown.reduce((sum, row) => sum + row.on_hand, 0);
  const reserved = overrides.reserved ?? breakdown.reduce((sum, row) => sum + row.reserved, 0);
  return { total, reserved, available: total - reserved, breakdown, ...overrides };
}

/** One part's total and per-location breakdown; any other part is a fresh, empty one (7.4). */
export function respondWithPartStock(partId: string, stock: PartStock) {
  server.use(
    http.get("*/api/inventory/parts/:partId/stock", ({ params }) =>
      params.partId === partId
        ? HttpResponse.json(stock)
        : HttpResponse.json({ total: 0, reserved: 0, available: 0, breakdown: [] }),
    ),
  );
}

/**
 * The batch totals the parts list asks for: only the parts with stock come back, keyed by
 * the ids in the query, the way the API answers (requirements 7.1, 7.2). The array holds the
 * ids each request asked about, so a test can check the page batched them into one query.
 */
export function respondWithPartTotals(totals: PartTotal[]): string[][] {
  const asked: string[][] = [];
  server.use(
    http.get("*/api/inventory/parts/stock", ({ request }) => {
      const ids = new URL(request.url).searchParams.getAll("part_id");
      asked.push(ids);
      return HttpResponse.json(totals.filter((total) => ids.includes(total.part_id)));
    }),
  );
  return asked;
}

/** Takes a receive and answers with the resulting balance. Holds every body sent. */
export function acceptReceive(balance: BalanceResponse = aBalance()): ReceiveRequest[] {
  const sent: ReceiveRequest[] = [];
  server.use(
    http.post("*/api/inventory/receive", async ({ request }) => {
      sent.push((await request.json()) as ReceiveRequest);
      return HttpResponse.json(balance, { status: 201 });
    }),
  );
  return sent;
}

/** Takes an adjust and answers with the resulting balance. Holds every body sent. */
export function acceptAdjust(balance: BalanceResponse = aBalance()): AdjustRequest[] {
  const sent: AdjustRequest[] = [];
  server.use(
    http.post("*/api/inventory/adjust", async ({ request }) => {
      sent.push((await request.json()) as AdjustRequest);
      return HttpResponse.json(balance);
    }),
  );
  return sent;
}

/** Takes a move and answers with both lots' balances. Holds every body sent. */
export function acceptMove(
  response: MoveResponse = { source: aBalance({ on_hand: 60 }), destination: aBalance() },
): MoveRequest[] {
  const sent: MoveRequest[] = [];
  server.use(
    http.post("*/api/inventory/move", async ({ request }) => {
      sent.push((await request.json()) as MoveRequest);
      return HttpResponse.json(response);
    }),
  );
  return sent;
}

/** Refuses a receive the way the API does, e.g. a unit-tracked part (422) or 404. */
export function refuseReceive(detail: string, status = 422) {
  server.use(http.post("*/api/inventory/receive", () => HttpResponse.json({ detail }, { status })));
}

/** Refuses a move the way the API does when the source can't spare the quantity (409). */
export function refuseMove(detail: string, status = 409) {
  server.use(http.post("*/api/inventory/move", () => HttpResponse.json({ detail }, { status })));
}

export function aUnit(overrides: Partial<UnitResponse> = {}): UnitResponse {
  return {
    id: "0199dddd-0000-7000-8000-0000000000c1",
    part_id: aPart().id,
    part_name: aPart().name,
    lot_id: "0199eeee-0000-7000-8000-0000000000b1",
    code: "WX-U-0001",
    serial: null,
    mac: null,
    status: "in_stock",
    revision_id: null,
    location: {
      id: aLocation().id,
      parent_id: aLocation().parent_id,
      code: aLocation().code,
      name: aLocation().name,
      created_at: aLocation().created_at,
    },
    created_at: "2026-09-26T10:00:00Z",
    ...overrides,
  };
}

/** The units of one part; any other part has none, as the API answers (requirement 6.1). */
export function respondWithUnitsOfPart(partId: string, units: UnitResponse[]) {
  server.use(
    http.get("*/api/inventory/parts/:partId/units", ({ params }) =>
      HttpResponse.json(params.partId === partId ? units : []),
    ),
  );
}

/** The boards sitting in one location; any other location holds none, as the API answers. */
export function respondWithUnitsOfLocation(locationId: string, units: UnitResponse[]) {
  server.use(
    http.get("*/api/inventory/locations/:locationId/units", ({ params }) =>
      HttpResponse.json(params.locationId === locationId ? units : []),
    ),
  );
}

/** One lot a location holds, named. */
export function aLocationLot(overrides: Partial<LocationLot> = {}): LocationLot {
  return {
    lot_id: "0199eeee-0000-7000-8000-0000000000d1",
    part_id: aPart().id,
    part_name: aPart().name,
    on_hand: 12,
    reserved: 0,
    available: 12,
    ...overrides,
  };
}

/** What one location holds; any other location holds nothing, as the API answers. */
export function respondWithLocationStock(locationId: string, lots: LocationLot[]) {
  server.use(
    http.get("*/api/inventory/locations/:locationId/stock", ({ params }) =>
      HttpResponse.json(params.locationId === locationId ? lots : []),
    ),
  );
}

/** What a board runs before any flash is logged on it, as the API answers it (spec 15, 2). */
function emptyLogOf(unit: UnitResponse): UnitFirmware {
  return {
    unit: { id: unit.id, code: unit.code },
    retired: unit.status === "retired",
    current: null,
    newer_release: null,
    flashes: [],
  };
}

/**
 * One unit by id, and its flash log, empty; any other id is a 404, as the API answers
 * (requirement 7.2; spec 15, 2.5).
 */
export function respondWithUnit(unit: UnitResponse) {
  server.use(
    http.get("*/api/inventory/units/:unitId", ({ params }) =>
      params.unitId === unit.id ? HttpResponse.json(unit) : notFound("that unit doesn't exist"),
    ),
    http.get("*/api/firmware/units/:unitId", ({ params }) =>
      params.unitId === unit.id
        ? HttpResponse.json(emptyLogOf(unit))
        : notFound("that unit doesn't exist"),
    ),
  );
}

/**
 * A flash as the API answers it: the weather station's `1.0.0` on the first unit, recording no
 * revision, two days before the firmware's own page last changed.
 */
export function aFlash(overrides: Partial<Flash> = {}): Flash {
  return {
    id: "0199ffff-0000-7000-8000-0000000000d0",
    unit: { id: aUnit().id, code: aUnit().code },
    firmware_id: "0199ffff-0000-7000-8000-000000000001",
    firmware_name: "Weather station",
    version: { id: "0199ffff-0000-7000-8000-0000000000a1", version: "1.0.0" },
    revision: null,
    flashed_at: "2026-09-28T10:30:00Z",
    notes: null,
    created_at: "2026-09-28T10:31:00Z",
    ...overrides,
  };
}

/** A board's firmware as the API answers it: the first unit's, with no flash logged yet. */
export function aUnitFirmware(overrides: Partial<UnitFirmware> = {}): UnitFirmware {
  return { ...emptyLogOf(aUnit()), ...overrides };
}

/** One unit's firmware and flash log; any other unit is a 404 (spec 15, 2.5). */
export function respondWithUnitFirmware(log: UnitFirmware) {
  server.use(
    http.get("*/api/firmware/units/:unitId", ({ params }) =>
      params.unitId === log.unit.id ? HttpResponse.json(log) : notFound("that unit doesn't exist"),
    ),
  );
}

/**
 * A board as a firmware's page lists it (spec 15, 4.1): the first unit, running {@link aFlash}
 * and held by no revision, with no newer release.
 */
export function aBoard(overrides: Partial<Board> = {}): Board {
  const flash = overrides.flash ?? aFlash();
  return { unit: flash.unit, revision: null, flash, newer_release: null, ...overrides };
}

/**
 * One firmware's boards, as BOARDS holds them when asked, so a test can answer them from a
 * log that takes writes; any other firmware is a 404 (spec 15, 4.3).
 */
export function respondWithBoards(firmwareId: string, boards: Board[] | (() => Board[])) {
  server.use(
    http.get("*/api/firmware/:firmwareId/boards", ({ params }) =>
      params.firmwareId === firmwareId
        ? HttpResponse.json(typeof boards === "function" ? boards() : boards)
        : notFound("that firmware doesn't exist"),
    ),
  );
}

/** What {@link acceptFlashWrites} was sent, in order, and the unit's log as it stands now. */
export type FlashWrites = {
  log: () => UnitFirmware;
  logged: { unitId: string; body: NewFlash }[];
  removals: string[];
};

/** The ids flashes logged through {@link acceptFlashWrites} get, in order. */
export const NEW_FLASH_IDS = [
  "0199ffff-0000-7000-8000-0000000000e7",
  "0199ffff-0000-7000-8000-0000000000e8",
  "0199ffff-0000-7000-8000-0000000000e9",
];

type FlashWriteOptions = {
  /** The firmware whose versions a flash may name, each listing them highest first. */
  firmware?: FirmwareDetails[];
  /** The revision holding the unit, which a flash records (spec 15, 1.7). */
  revision?: RunsOn | null;
};

/**
 * One unit's flash log, which takes the writes the API offers and answers the log from what
 * it holds now (spec 15, 1 to 3): a flash names a version of FIRMWARE, a draft the API's 409
 * `not_released` on the version, a retired unit its 409 `unit_retired`, a time more than five
 * minutes ahead the 422 `flashed_in_future`; no time is now. The newest flash, by time and
 * then by logging, is current, and its firmware's latest release above it the newer one. A
 * removal takes any flash off. Any other unit or version is a 404.
 */
export function acceptFlashWrites(
  initial: UnitFirmware,
  { firmware = [], revision = null }: FlashWriteOptions = {},
): FlashWrites {
  let flashes = [...initial.flashes];
  const writes: FlashWrites = { log: current, logged: [], removals: [] };

  function newest(a: Flash, b: Flash): number {
    return (
      Date.parse(b.flashed_at) - Date.parse(a.flashed_at) ||
      Date.parse(b.created_at) - Date.parse(a.created_at) ||
      b.id.localeCompare(a.id)
    );
  }

  /** The firmware's latest release when it ranks above FLASH's version, highest first. */
  function newerThan(flash: Flash) {
    const own = firmware.find((item) => item.id === flash.firmware_id);
    const latest = own?.latest_release;
    if (!own || !latest) return null;
    const rank = (versionId: string) => own.versions.findIndex((item) => item.id === versionId);
    const at = rank(flash.version.id);
    return at > 0 && rank(latest.id) < at ? latest : null;
  }

  function current(): UnitFirmware {
    const ordered = [...flashes].sort(newest);
    const top = ordered[0] ?? null;
    return {
      ...initial,
      current: top,
      newer_release: top ? newerThan(top) : null,
      flashes: ordered,
    };
  }

  function refusal(status: number, code: string, field: string | null, item: string | null) {
    const detail = { message: `refused: ${code}`, code, field, item, flashes: [] };
    return HttpResponse.json({ detail }, { status });
  }

  /** An instant as the API answers one: UTC, to the second. */
  function utc(date: Date): string {
    return date.toISOString().replace(/\.\d{3}Z$/, "Z");
  }

  server.use(
    http.get("*/api/firmware/units/:unitId", ({ params }) =>
      params.unitId === initial.unit.id
        ? HttpResponse.json(current())
        : notFound("that unit doesn't exist"),
    ),
    http.post("*/api/firmware/units/:unitId/flashes", async ({ params, request }) => {
      const unitId = String(params.unitId);
      const body = (await request.json()) as NewFlash;
      writes.logged.push({ unitId, body });
      const own = firmware.find((item) =>
        item.versions.some((version) => version.id === body.version_id),
      );
      const version = own?.versions.find((item) => item.id === body.version_id);
      if (unitId !== initial.unit.id || !own || !version) {
        return notFound("that unit or version doesn't exist");
      }
      if (version.status !== "released") {
        return refusal(409, "not_released", "version", version.version);
      }
      if (initial.retired) return refusal(409, "unit_retired", "unit", initial.unit.code);
      const now = new Date();
      const flashedAt = body.flashed_at ? new Date(body.flashed_at) : now;
      if (flashedAt.getTime() > now.getTime() + 5 * 60_000) {
        return refusal(422, "flashed_in_future", "flashed_at", null);
      }
      const logged: Flash = {
        id: NEW_FLASH_IDS[writes.logged.length - 1] ?? `0199ffff-${writes.logged.length}`,
        unit: initial.unit,
        firmware_id: own.id,
        firmware_name: own.name,
        version: { id: version.id, version: version.version },
        revision,
        flashed_at: utc(flashedAt),
        notes: body.notes?.trim().replace(/\s+/g, " ") || null,
        created_at: utc(now),
      };
      flashes = [...flashes, logged];
      return HttpResponse.json(logged, { status: 201 });
    }),
    http.delete("*/api/firmware/flashes/:flashId", ({ params }) => {
      const flashId = String(params.flashId);
      writes.removals.push(flashId);
      if (!flashes.some((flash) => flash.id === flashId)) {
        return notFound("that flash doesn't exist");
      }
      flashes = flashes.filter((flash) => flash.id !== flashId);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return writes;
}

/**
 * Searches UNITS the way the API does: `search` is a case-insensitive substring of code,
 * serial or MAC, answered a page at a time. The array holds every term asked about, so a test
 * can check the box searched.
 */
export function respondWithUnitSearch(units: UnitResponse[]): string[] {
  const asked: string[] = [];
  server.use(
    http.get("*/api/inventory/units", ({ request }) => {
      const term = (new URL(request.url).searchParams.get("search") ?? "").toLowerCase();
      asked.push(term);
      const matching = units.filter((unit) =>
        [unit.code, unit.serial, unit.mac]
          .filter((field): field is string => field != null)
          .some((field) => field.toLowerCase().includes(term)),
      );
      const { page, page_size } = pageAsked(request);
      return HttpResponse.json(pagedBy(matching, page, page_size));
    }),
  );
  return asked;
}

/**
 * The boards list the way the API answers it: every unit in the order given (newest first),
 * narrowed by `search` as a substring of code, serial or MAC, by `status` and by `part_id`,
 * a page at a time. The array holds each query string asked, so a test can check what the
 * page sent.
 */
export function respondWithBoardList(units: UnitResponse[]): string[] {
  const asked: string[] = [];
  server.use(
    http.get("*/api/inventory/units", ({ request }) => {
      const params = new URL(request.url).searchParams;
      asked.push(params.toString());
      const term = (params.get("search") ?? "").toLowerCase();
      const status = params.get("status");
      const partId = params.get("part_id");
      const matching = units.filter(
        (unit) =>
          [unit.code, unit.serial, unit.mac]
            .filter((field): field is string => field != null)
            .some((field) => field.toLowerCase().includes(term)) &&
          (status === null || unit.status === status) &&
          (partId === null || unit.part_id === partId),
      );
      const { page, page_size } = pageAsked(request);
      return HttpResponse.json(pagedBy(matching, page, page_size));
    }),
  );
  respondWithBoardParts(partsOf(units));
  return asked;
}

/** The parts UNITS are of, each with how many, by name case aside, the unnamed last, as the API
 * answers `GET /api/inventory/units/parts`. */
function partsOf(units: UnitResponse[]): UnitPart[] {
  const parts = new Map<string, UnitPart>();
  for (const unit of units) {
    const known = parts.get(unit.part_id);
    if (known) known.units += 1;
    else parts.set(unit.part_id, { part_id: unit.part_id, part_name: unit.part_name, units: 1 });
  }
  return [...parts.values()].sort(
    (a, b) =>
      Number(a.part_name === null) - Number(b.part_name === null) ||
      (a.part_name ?? "").toLowerCase().localeCompare((b.part_name ?? "").toLowerCase()) ||
      a.part_id.localeCompare(b.part_id),
  );
}

/**
 * The parts the boards list's part filter offers, as given. `respondWithBoardList` answers
 * the ones its units are of; a test calls this after it to offer others. The array holds each
 * query string asked, one entry per read.
 */
export function respondWithBoardParts(parts: UnitPart[]): string[] {
  const asked: string[] = [];
  server.use(
    http.get("*/api/inventory/units/parts", ({ request }) => {
      asked.push(new URL(request.url).searchParams.toString());
      return HttpResponse.json(parts);
    }),
  );
  return asked;
}

/** Takes a receive and answers with the created units and the balance. Holds every body. */
export function acceptReceiveUnits(units: UnitResponse[]): ReceiveUnitsRequest[] {
  const sent: ReceiveUnitsRequest[] = [];
  server.use(
    http.post("*/api/inventory/units", async ({ request }) => {
      sent.push((await request.json()) as ReceiveUnitsRequest);
      return HttpResponse.json({ units, balance: aBalance() }, { status: 201 });
    }),
  );
  return sent;
}

/** Refuses a receive the way the API does, e.g. a lot-counted part (422) or a 404. */
export function refuseReceiveUnits(detail: string, status = 422) {
  server.use(http.post("*/api/inventory/units", () => HttpResponse.json({ detail }, { status })));
}

/** Takes a relabel and answers with the updated unit. Holds every body sent. */
export function acceptRelabelUnit(updated: UnitResponse = aUnit()): RelabelUnitRequest[] {
  const sent: RelabelUnitRequest[] = [];
  server.use(
    http.patch("*/api/inventory/units/:unitId", async ({ request }) => {
      const body = (await request.json()) as RelabelUnitRequest;
      sent.push(body);
      return HttpResponse.json({ ...updated, serial: body.serial ?? null, mac: body.mac ?? null });
    }),
  );
  return sent;
}

/** Refuses a relabel the way the API does when the serial or MAC is taken (409). */
export function refuseRelabelUnit(detail: string, status = 409) {
  server.use(
    http.patch("*/api/inventory/units/:unitId", () => HttpResponse.json({ detail }, { status })),
  );
}

/** Takes a move and answers with the moved unit. Holds every body sent. */
export function acceptMoveUnit(moved: UnitResponse = aUnit()): { to_location_id: string }[] {
  const sent: { to_location_id: string }[] = [];
  server.use(
    http.post("*/api/inventory/units/:unitId/move", async ({ request }) => {
      sent.push((await request.json()) as { to_location_id: string });
      return HttpResponse.json(moved);
    }),
  );
  return sent;
}

/** Refuses a move the way the API does for the same location or a retired unit (422). */
export function refuseMoveUnit(detail: string, status = 422) {
  server.use(
    http.post("*/api/inventory/units/:unitId/move", () =>
      HttpResponse.json({ detail }, { status }),
    ),
  );
}

/** Takes a retire and answers with the retired unit. Holds every reason sent. */
export function acceptRetireUnit(retired: UnitResponse = aUnit({ status: "retired" })): string[] {
  const sent: string[] = [];
  server.use(
    http.post("*/api/inventory/units/:unitId/retire", async ({ request }) => {
      const body = (await request.json()) as { reason: string };
      sent.push(body.reason);
      return HttpResponse.json(retired);
    }),
  );
  return sent;
}

/** Takes an un-retire and answers with the in-stock unit. Counts the calls. */
export function acceptUnretireUnit(restored: UnitResponse = aUnit({ status: "in_stock" })): {
  count: number;
} {
  const calls = { count: 0 };
  server.use(
    http.post("*/api/inventory/units/:unitId/unretire", () => {
      calls.count += 1;
      return HttpResponse.json(restored);
    }),
  );
  return calls;
}

/** Deletes a unit, the way the API answers a retired one: 204 and gone. Holds the ids. */
export function acceptDeleteUnit(): string[] {
  const sent: string[] = [];
  server.use(
    http.delete("*/api/inventory/units/:unitId", ({ params }) => {
      sent.push(String(params.unitId));
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return sent;
}

/** Refuses a delete the way the API refuses an in-stock unit (409). */
export function refuseDeleteUnit(detail: string, status = 409) {
  server.use(
    http.delete("*/api/inventory/units/:unitId", () => HttpResponse.json({ detail }, { status })),
  );
}

export function aQuickAddResponse(overrides: Partial<QuickAddResponse> = {}): QuickAddResponse {
  return { part_id: aPart().id, name: aPart().name, balance: null, units: [], ...overrides };
}

/** Takes a quick-add and answers 201 with `added`, as the API does. Holds every body sent. */
export function acceptQuickAdds(added: QuickAddResponse = aQuickAddResponse()): QuickAddRequest[] {
  const sent: QuickAddRequest[] = [];
  server.use(
    http.post("*/api/inventory/quick-add", async ({ request }) => {
      sent.push((await request.json()) as QuickAddRequest);
      return HttpResponse.json(added, { status: 201 });
    }),
  );
  return sent;
}

export function aCellProblem(overrides: Partial<CellProblem> = {}): CellProblem {
  return {
    row: null,
    column: "name",
    code: "missing",
    message: "a new part needs a name",
    ...overrides,
  };
}

/** Refuses a quick-add with every problem at once, as the API's 422 does (requirement 1.5). */
export function refuseQuickAdds(problems: CellProblem[]) {
  server.use(
    http.post("*/api/inventory/quick-add", () =>
      HttpResponse.json(
        { detail: { message: "the part can't be added as it is", problems } },
        { status: 422 },
      ),
    ),
  );
}

/** Refuses a quick-add whose part number `holder` already has, as the API's 409 does (1.6). */
export function refuseQuickAddsAsTaken(holder: { id: string; name: string }) {
  server.use(
    http.post("*/api/inventory/quick-add", () =>
      HttpResponse.json(
        {
          detail: {
            message: `the number is already the part ${holder.name}`,
            part_id: holder.id,
            name: holder.name,
          },
        },
        { status: 409 },
      ),
    ),
  );
}

/** Refuses a quick-add with a plain message, as a 404 for a duplicate's missing source is. */
export function refuseQuickAddsWith(detail: string, status = 404) {
  server.use(
    http.post("*/api/inventory/quick-add", () => HttpResponse.json({ detail }, { status })),
  );
}

export function anImportSummary(overrides: Partial<ImportSummary> = {}): ImportSummary {
  return {
    rows: 1,
    new_parts: 1,
    existing_parts: 0,
    receipts: 1,
    pieces: 200,
    units: 0,
    rows_with_problems: 0,
    ...overrides,
  };
}

/** Row 2 of a sheet: a new resistor and 200 of it into Drawer 3, with no problem. */
export function anImportRow(overrides: Partial<ImportRow> = {}): ImportRow {
  const drawer = aLocation({
    id: "0199ffff-0000-7000-8000-000000000003",
    name: "Drawer 3",
    code: "WX-L-0003",
  });
  return {
    row: 2,
    part: {
      kind: "new",
      part_id: null,
      name: "10k 0805",
      category: "Passives / Resistors",
      same_as_row: null,
    },
    stock: {
      kind: "lot",
      location: {
        id: drawer.id,
        parent_id: drawer.parent_id,
        code: drawer.code,
        name: drawer.name,
        created_at: drawer.created_at,
      },
      quantity: 200,
      units: [],
    },
    problems: [],
    ...overrides,
  };
}

export function anImportPreview(overrides: Partial<ImportPreview> = {}): ImportPreview {
  return {
    digest: "9f2c".padEnd(64, "0"),
    summary: anImportSummary(),
    problems: [],
    rows: [anImportRow()],
    ...overrides,
  };
}

/** Answers every preview with `plan`, as the API does, problems or not (7.5). Holds each sheet. */
export function respondWithImportPreviews(plan: ImportPreview = anImportPreview()): string[] {
  const sent: string[] = [];
  server.use(
    http.post("*/api/inventory/imports/preview", async ({ request }) => {
      sent.push(((await request.json()) as ImportSheetRequest).csv);
      return HttpResponse.json(plan);
    }),
  );
  return sent;
}

/** Refuses a sheet that can't be read, as the API's 422 does, with its code (4.6). */
export function refuseImportPreviewsAsUnreadable(
  code: string,
  message: string,
  column: string | null = null,
) {
  server.use(
    http.post("*/api/inventory/imports/preview", () =>
      HttpResponse.json({ detail: { message, code, column } }, { status: 422 }),
    ),
  );
}

export function anImportResult(overrides: Partial<ImportResult> = {}): ImportResult {
  return {
    summary: anImportSummary(),
    parts: [{ row: 2, part_id: aPart().id, name: "10k 0805" }],
    units: [],
    ...overrides,
  };
}

/** Takes an import and answers 201 with `result`, as the API does. Holds every body sent. */
export function acceptImports(result: ImportResult = anImportResult()): ImportRequest[] {
  const sent: ImportRequest[] = [];
  server.use(
    http.post("*/api/inventory/imports", async ({ request }) => {
      sent.push((await request.json()) as ImportRequest);
      return HttpResponse.json(result, { status: 201 });
    }),
  );
  return sent;
}

/** Refuses an import whose outcome changed since its preview, as the API's 409 does (8.3). */
export function refuseImportsAsChanged() {
  server.use(
    http.post("*/api/inventory/imports", () =>
      HttpResponse.json(
        { detail: "the sheet's outcome changed since its preview; preview it again" },
        { status: 409 },
      ),
    ),
  );
}

/** Refuses an import whose plan has problems now, as the API's 422 does (8.2). */
export function refuseImports(problems: CellProblem[]) {
  server.use(
    http.post("*/api/inventory/imports", () =>
      HttpResponse.json(
        { detail: { message: "the sheet can't be imported as it is", problems } },
        { status: 422 },
      ),
    ),
  );
}

export function aRevision(overrides: Partial<RevisionDetails> = {}): RevisionDetails {
  return {
    id: "0199eeee-0000-7000-8000-00000000000a",
    project_id: "0199eeee-0000-7000-8000-000000000001",
    label: "A",
    summary: null,
    notes: null,
    status: "draft",
    forked_from: null,
    created_at: "2026-09-27T10:00:00Z",
    updated_at: "2026-09-27T10:00:00Z",
    ...overrides,
  };
}

/** A project with revision A, as the API answers a new one; its latest is its last revision. */
export function aProject(overrides: Partial<ProjectDetails> = {}): ProjectDetails {
  const id = overrides.id ?? "0199eeee-0000-7000-8000-000000000001";
  const revisions = overrides.revisions ?? [aRevision({ project_id: id })];
  return {
    id,
    name: "Weather station",
    description: null,
    tags: [],
    created_at: "2026-09-27T10:00:00Z",
    updated_at: "2026-09-27T10:00:00Z",
    revisions,
    latest_revision_id: revisions.at(-1)?.id ?? "",
    next_label: "B",
    ...overrides,
  };
}

export function aProjectSummary(overrides: Partial<ProjectSummary> = {}): ProjectSummary {
  return {
    id: "0199eeee-0000-7000-8000-000000000001",
    name: "Weather station",
    tags: [],
    revision_count: 1,
    latest_revision: {
      id: "0199eeee-0000-7000-8000-00000000000a",
      label: "A",
      summary: null,
      status: "draft",
    },
    last_activity: "2026-09-27T10:00:00Z",
    ...overrides,
  };
}

/**
 * Lists PROJECTS the way the API narrows them: `q` a case-insensitive substring of the name,
 * every `tag` carried. The array holds each request's search, so a test can check what was asked.
 */
export function respondWithProjects(projects: ProjectSummary[]): URLSearchParams[] {
  const asked: URLSearchParams[] = [];
  server.use(
    http.get("*/api/projects", ({ request }) => {
      const params = new URL(request.url).searchParams;
      asked.push(params);
      const q = (params.get("q") ?? "").toLowerCase();
      const tags = params.getAll("tag");
      return HttpResponse.json(
        projects.filter(
          (project) =>
            project.name.toLowerCase().includes(q) &&
            tags.every((tag) => project.tags.includes(tag)),
        ),
      );
    }),
  );
  return asked;
}

/** One project by id; any other id is a 404, as the API answers (requirement 1.9). */
/**
 * No photos and no files for any subject: the project page asks for both. A test that wants
 * some calls {@link respondWithAttachments} after the project helper, whose handler then wins.
 */
export function respondWithNoAttachments() {
  server.use(http.get("*/api/files/attachments", () => HttpResponse.json([])));
}

export function respondWithProject(project: ProjectDetails) {
  respondWithNoAttachments();
  respondWithEmptyBoms(() => project);
  respondWithEmptyNetlists(() => project);
  respondWithNoRevisionFirmware(() => project);
  respondWithDefaultLifecycles(() => project);
  server.use(
    http.get("*/api/projects/:projectId", ({ params }) => {
      // The API declares /projects/tags first; answering nothing here lets its handler take it.
      if (params.projectId === "tags") return undefined;
      return params.projectId === project.id
        ? HttpResponse.json(project)
        : notFound("that project doesn't exist");
    }),
  );
}

export function respondWithProjectTags(tags: ProjectTag[]) {
  server.use(http.get("*/api/projects/tags", () => HttpResponse.json(tags)));
}

/**
 * Creates projects as the API does: tags stored once and sorted, revision A with it, and the
 * new project answered on its own address too. A name in `taken` is a 409. Holds every body.
 */
export function acceptProjectCreates(taken: string[] = []): NewProject[] {
  const sent: NewProject[] = [];
  server.use(
    http.post("*/api/projects", async ({ request }) => {
      const body = (await request.json()) as NewProject;
      sent.push(body);
      if (taken.some((name) => name.toLowerCase() === body.name.toLowerCase())) {
        return HttpResponse.json(
          { detail: `there is already a project named ${body.name}` },
          { status: 409 },
        );
      }
      const created = aProject({
        id: "0199eeee-0000-7000-8000-0000000000f1",
        name: body.name,
        description: body.description ?? null,
        tags: [...new Set(body.tags ?? [])].sort(),
        revisions: [aRevision({ project_id: "0199eeee-0000-7000-8000-0000000000f1" })],
      });
      respondWithProject(created);
      return HttpResponse.json(created, { status: 201 });
    }),
  );
  return sent;
}

/** What {@link acceptProjectWrites} was sent, in order, and the project as it stands now. */
export type ProjectWrites = {
  project: () => ProjectDetails | null;
  edits: ProjectChange[];
  additions: NewRevision[];
  forks: { source: string; body: NewRevision }[];
  revisionEdits: { revisionId: string; body: RevisionChange }[];
  deletions: string[];
};

type ProjectWriteOptions = {
  /** Answered as the 409 of deleting a project holding a revision that isn't a draft. */
  refuseProjectDelete?: string;
};

/**
 * One project that takes every write the API offers and answers its page from what it holds
 * now: edits replace the details, a new revision or a fork is a draft labelled as asked or as
 * `next_label`, a label a sibling holds (folded) is a 409, and the only revision can't go.
 */
export function acceptProjectWrites(
  initial: ProjectDetails,
  { refuseProjectDelete }: ProjectWriteOptions = {},
): ProjectWrites {
  respondWithNoAttachments();
  let project: ProjectDetails | null = initial;
  respondWithEmptyBoms(() => project);
  respondWithEmptyNetlists(() => project);
  respondWithNoRevisionFirmware(() => project);
  respondWithDefaultLifecycles(() => project);
  let counter = 0;
  const writes: ProjectWrites = {
    project: () => project,
    edits: [],
    additions: [],
    forks: [],
    revisionEdits: [],
    deletions: [],
  };

  function labelTaken(label: string, except?: string) {
    return (project?.revisions ?? []).some(
      (revision) => revision.id !== except && revision.label.toLowerCase() === label.toLowerCase(),
    );
  }

  function settle(current: ProjectDetails, revisions: RevisionDetails[]): ProjectDetails {
    const latest = revisions.at(-1);
    return {
      ...current,
      revisions,
      latest_revision_id: latest?.id ?? "",
      next_label: nextLabel(latest?.label ?? "", revisions),
    };
  }

  function draft(body: NewRevision, forkedFrom: string | null) {
    if (!project) return notFound("that project doesn't exist");
    const label = body.label ?? project.next_label ?? "B";
    if (labelTaken(label)) {
      return HttpResponse.json(
        { detail: `${project.name} already has a revision ${label}` },
        { status: 409 },
      );
    }
    counter += 1;
    const revision = aRevision({
      id: `0199eeee-0000-7000-8000-0000000001${String(counter).padStart(2, "0")}`,
      project_id: project.id,
      label,
      summary: body.summary ?? null,
      notes: body.notes ?? null,
      forked_from: forkedFrom,
      created_at: `2026-09-28T10:${String(counter).padStart(2, "0")}:00Z`,
    });
    project = settle(project, [...project.revisions, revision]);
    return HttpResponse.json(revision, { status: 201 });
  }

  server.use(
    http.get("*/api/projects/:projectId", ({ params }) => {
      if (params.projectId === "tags") return undefined;
      return project && params.projectId === project.id
        ? HttpResponse.json(project)
        : notFound("that project doesn't exist");
    }),
    http.patch("*/api/projects/:projectId", async ({ request, params }) => {
      if (!project || params.projectId !== project.id)
        return notFound("that project doesn't exist");
      const body = (await request.json()) as ProjectChange;
      writes.edits.push(body);
      project = {
        ...project,
        name: body.name,
        description: body.description ?? null,
        tags: [...new Set(body.tags ?? [])].sort(),
      };
      return HttpResponse.json(project);
    }),
    http.delete("*/api/projects/:projectId", ({ params }) => {
      if (!project || params.projectId !== project.id)
        return notFound("that project doesn't exist");
      if (refuseProjectDelete) {
        return HttpResponse.json({ detail: refuseProjectDelete }, { status: 409 });
      }
      project = null;
      return new HttpResponse(null, { status: 204 });
    }),
    http.post("*/api/projects/:projectId/revisions", async ({ request }) => {
      const body = (await request.json()) as NewRevision;
      writes.additions.push(body);
      return draft(body, null);
    }),
    http.post("*/api/projects/revisions/:revisionId/fork", async ({ request, params }) => {
      const body = (await request.json()) as NewRevision;
      const source = String(params.revisionId);
      writes.forks.push({ source, body });
      if (!project?.revisions.some((revision) => revision.id === source)) {
        return notFound("that revision doesn't exist");
      }
      return draft(body, source);
    }),
    http.patch("*/api/projects/revisions/:revisionId", async ({ request, params }) => {
      const body = (await request.json()) as RevisionChange;
      const revisionId = String(params.revisionId);
      writes.revisionEdits.push({ revisionId, body });
      const current = project;
      if (!current?.revisions.some((revision) => revision.id === revisionId)) {
        return notFound("that revision doesn't exist");
      }
      if (labelTaken(body.label, revisionId)) {
        return HttpResponse.json(
          { detail: `${current.name} already has a revision ${body.label}` },
          { status: 409 },
        );
      }
      const revisions = current.revisions.map((revision) =>
        revision.id === revisionId
          ? {
              ...revision,
              label: body.label,
              summary: body.summary ?? null,
              notes: body.notes ?? null,
            }
          : revision,
      );
      project = settle(current, revisions);
      return HttpResponse.json(revisions.find((revision) => revision.id === revisionId));
    }),
    http.delete("*/api/projects/revisions/:revisionId", ({ params }) => {
      const revisionId = String(params.revisionId);
      writes.deletions.push(revisionId);
      const current = project;
      if (!current?.revisions.some((revision) => revision.id === revisionId)) {
        return notFound("that revision doesn't exist");
      }
      if (current.revisions.length === 1) {
        return HttpResponse.json(
          { detail: "a project keeps at least one revision; delete the project instead" },
          { status: 409 },
        );
      }
      project = settle(
        current,
        current.revisions
          .filter((revision) => revision.id !== revisionId)
          .map((revision) =>
            revision.forked_from === revisionId ? { ...revision, forked_from: null } : revision,
          ),
      );
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return writes;
}

/** The next single letter after LABEL that no revision holds; enough for the fakes. */
function nextLabel(label: string, revisions: RevisionDetails[]): string {
  const held = new Set(revisions.map((revision) => revision.label.toUpperCase()));
  let code = /^[A-Y]$/i.test(label) ? label.toUpperCase().charCodeAt(0) + 1 : 65;
  while (held.has(String.fromCharCode(code)) && code < 90) code += 1;
  return String.fromCharCode(code);
}

export function aBomLine(overrides: Partial<BomLine> = {}): BomLine {
  return {
    id: "0199abab-0000-7000-8000-000000000001",
    revision_id: aRevision().id,
    part_id: aPart().id,
    designators: ["R1", "R2", "R3", "R4"],
    designator_text: "R1–R4",
    quantity: 4,
    notes: null,
    created_at: "2026-09-28T10:00:00Z",
    ...overrides,
  };
}

/** What the catalog says of aPart() on a BOM: stocked, counted as a lot. */
export function aBomPartFacts(overrides: Partial<BomPartFacts> = {}): BomPartFacts {
  const part = aPart();
  return {
    name: part.name,
    manufacturer: part.manufacturer,
    mpn: part.mpn,
    package: part.package,
    tracked_individually: false,
    not_stocked: false,
    ...overrides,
  };
}

/** The report's entry for aPart(): stocked, four needed and all four there. */
export function aBomPart(overrides: Partial<BomPart> = {}): BomPart {
  return {
    part_id: aPart().id,
    lines: 1,
    need: 4,
    available: 180,
    short: 0,
    status: "covered",
    part: aBomPartFacts(),
    ...overrides,
  };
}

/**
 * A draft revision's BOM holding LINES, its report built from PARTS the way the API sums it:
 * the counts come from the parts' statuses, and it is complete with none short or unknown.
 */
export function aBom(
  { lines = [aBomLine()], parts = [aBomPart()] }: { lines?: BomLine[]; parts?: BomPart[] } = {},
  overrides: Partial<Bom> = {},
): Bom {
  const count = (status: BomPart["status"]) => parts.filter((p) => p.status === status).length;
  return {
    revision_id: aRevision().id,
    status: "draft",
    editable: true,
    lines,
    report: {
      summary: {
        lines: lines.length,
        parts: parts.length,
        short_parts: count("short"),
        short_pieces: parts.reduce((sum, part) => sum + part.short, 0),
        not_stocked_parts: count("not_stocked"),
        unknown_parts: count("unknown_part"),
        complete: count("short") === 0 && count("unknown_part") === 0,
      },
      parts,
    },
    ...overrides,
  };
}

/**
 * One revision's BOM; any other revision is a 404, as the API answers. The array holds the
 * revision id of every read, so a test can see the BOM fetched again after a write.
 */
export function respondWithBom(bom: Bom): string[] {
  const reads: string[] = [];
  server.use(
    http.get("*/api/projects/revisions/:revisionId/bom", ({ params }) => {
      reads.push(String(params.revisionId));
      return params.revisionId === bom.revision_id
        ? HttpResponse.json(bom)
        : notFound("that revision doesn't exist");
    }),
  );
  return reads;
}

/**
 * An empty BOM for every revision of the project as it stands, editable only for a draft:
 * the revision panel asks for one. A test about the BOM calls {@link respondWithBom} after.
 */
function respondWithEmptyBoms(project: () => ProjectDetails | null) {
  server.use(
    http.get("*/api/projects/revisions/:revisionId/bom", ({ params }) => {
      const revision = project()?.revisions.find((r) => r.id === params.revisionId);
      if (!revision) return notFound("that revision doesn't exist");
      const status: RevisionStatus = revision.status;
      return HttpResponse.json(
        aBom(
          { lines: [], parts: [] },
          { revision_id: revision.id, status, editable: status === "draft" },
        ),
      );
    }),
  );
}

export function aNetPin(overrides: Partial<NetPin> = {}): NetPin {
  return {
    ref: "U1.25",
    designator: "U1",
    pin: "25",
    resolution: "resolved",
    part_id: "0199aaaa-0000-7000-8000-00000000e532",
    part_name: "ESP32-DevKitC",
    label: "GPIO21",
    type: "io",
    voltage: "3.3",
    ...overrides,
  };
}

export function aNet(overrides: Partial<Net> = {}): Net {
  const pins = overrides.pins ?? [aNetPin()];
  return {
    id: "0199aaaa-0000-7000-8000-0000000000e1",
    name: "SDA",
    color: "blue",
    notes: null,
    pins_text: pins.map((pin) => pin.ref).join(", "),
    ...overrides,
    pins,
  };
}

/** A netlist whose summary adds up from its nets, as the API's does (spec 11, 4.5). */
export function aNetlist(overrides: Partial<Netlist> = {}): Netlist {
  const nets = overrides.nets ?? [aNet()];
  const pins = nets.flatMap((net) => net.pins);
  const findings = overrides.findings ?? [];
  return {
    editable: true,
    designators: [],
    parts: [],
    ...overrides,
    nets,
    findings,
    summary: {
      nets: nets.length,
      references: pins.length,
      unchecked: pins.filter((pin) => pin.resolution === "unchecked").length,
      unresolved: pins.filter((pin) => !["resolved", "unchecked"].includes(pin.resolution)).length,
      errors: findings.filter((finding) => finding.severity === "error").length,
      warnings: findings.filter((finding) => finding.severity === "warning").length,
    },
  };
}

/**
 * One revision's netlist; any other revision is a 404. The array holds the revision id of
 * every read, so a test can see the netlist fetched again after a write.
 */
export function respondWithNetlist(revisionId: string, netlist: Netlist): string[] {
  const reads: string[] = [];
  server.use(
    http.get("*/api/projects/revisions/:revisionId/netlist", ({ params }) => {
      reads.push(String(params.revisionId));
      return params.revisionId === revisionId
        ? HttpResponse.json(netlist)
        : notFound("that revision doesn't exist");
    }),
  );
  return reads;
}

export function aPinUse(overrides: Partial<PinUse> = {}): PinUse {
  return {
    project_id: "0199aaaa-0000-7000-8000-00000000a001",
    project_name: "Weather station",
    revision_id: "0199aaaa-0000-7000-8000-00000000b001",
    revision_label: "A",
    status: "draft",
    designator: "U1",
    net_id: "0199aaaa-0000-7000-8000-00000000c001",
    net_name: "SDA",
    color: null,
    ...overrides,
  };
}

/** A part's pin usage: no pinout and no uses unless given (12-wiring-validation). */
export function aPinUsage(overrides: Partial<PinUsage> = {}): PinUsage {
  const pins = overrides.pins ?? [];
  return {
    part_id: "0199aaaa-0000-7000-8000-00000000d001",
    part_name: "ESP32-DevKitC",
    others: [],
    ...overrides,
    pins,
    has_pinout: pins.length > 0,
  };
}

/** One part's pin usage; any other part answers 404, as a part the bench doesn't hold. */
export function respondWithPinUsage(partId: string, usage: PinUsage): string[] {
  const reads: string[] = [];
  server.use(
    http.get("*/api/projects/parts/:partId/pin-usage", ({ params }) => {
      reads.push(String(params.partId));
      return params.partId === partId
        ? HttpResponse.json(usage)
        : notFound("that part doesn't exist");
    }),
  );
  return reads;
}

/**
 * An empty netlist for every revision of the project as it stands, editable only for a draft:
 * the revision panel asks for one. A test about wiring calls {@link respondWithNetlist} after.
 */
function respondWithEmptyNetlists(project: () => ProjectDetails | null) {
  server.use(
    http.get("*/api/projects/revisions/:revisionId/netlist", ({ params }) => {
      const revision = project()?.revisions.find((r) => r.id === params.revisionId);
      if (!revision) return notFound("that revision doesn't exist");
      return HttpResponse.json(aNetlist({ nets: [], editable: revision.status === "draft" }));
    }),
  );
}

/**
 * No firmware for every revision of the project as it stands, and a 404 for any other, as the
 * API answers (spec 13, 3.4 and 3.7), and none in the workspace to link, so a revision panel's
 * *Firmware* is answered. A test about a revision's firmware answers its own after, whose
 * handlers then win.
 */
function respondWithNoRevisionFirmware(project: () => ProjectDetails | null) {
  const none: FirmwareSummary[] = [];
  server.use(
    http.get("*/api/firmware/revisions/:revisionId", ({ params }) => {
      const revision = project()?.revisions.find((r) => r.id === params.revisionId);
      if (!revision) return notFound("that revision doesn't exist");
      return HttpResponse.json(none);
    }),
    http.get("*/api/firmware", () => HttpResponse.json(none)),
  );
}

/**
 * The FIRMWARE the revision REVISION_ID runs, as given; any other revision is a 404, as the API
 * answers (spec 13, 3.4 and 3.7). Called after a project helper, its handler wins over the
 * empty answer that one gives.
 */
export function respondWithRevisionFirmware(revisionId: string, firmware: FirmwareSummary[]) {
  server.use(
    http.get("*/api/firmware/revisions/:revisionId", ({ params }) =>
      params.revisionId === revisionId
        ? HttpResponse.json(firmware)
        : notFound("that revision doesn't exist"),
    ),
  );
}

/** What {@link acceptNetWrites} was sent, in order, and the netlist as it stands now. */
export type NetWrites = {
  netlist: () => Netlist;
  additions: NetChange[];
  edits: { netId: string; body: NetChange }[];
  removals: string[];
  pastes: PastedRow[][];
};

/**
 * One revision's netlist, which takes net writes the way the API does in its simplest form:
 * each typed pin kept as written, upper-cased and resolved. `refuse` answers the next write
 * with that refusal instead, once, as the API would (spec 11, Error Handling).
 */
export function acceptNetWrites(
  revisionId: string,
  initial: Netlist,
  refuse: { status: number; body: Partial<NetRefusal> } | null = null,
): NetWrites {
  let nets = [...initial.nets];
  let pending = refuse;
  let counter = 0;
  const current = () => aNetlist({ ...initial, nets });
  const writes: NetWrites = {
    netlist: current,
    additions: [],
    edits: [],
    removals: [],
    pastes: [],
  };

  function refusal() {
    if (!pending) return null;
    const { status, body } = pending;
    pending = null;
    const detail: NetRefusal = {
      message: "refused",
      code: "unknown_pin",
      field: "pins",
      item: null,
      candidates: [],
      net_id: null,
      net: null,
      ...body,
    };
    return HttpResponse.json({ detail }, { status });
  }

  function netFrom(body: NetChange, id: string): Net {
    const pins = body.pins
      .split(/[\s,]+/)
      .filter(Boolean)
      .map((text) => {
        const ref = text.toUpperCase();
        const [designator = "", pin = ""] = ref.split(".");
        return aNetPin({ ref, designator, pin, label: null });
      });
    return aNet({
      id,
      name: body.name.trim(),
      color: body.color ?? null,
      notes: body.notes ?? null,
      pins,
    });
  }

  server.use(
    http.get("*/api/projects/revisions/:revisionId/netlist", ({ params }) =>
      params.revisionId === revisionId
        ? HttpResponse.json(current())
        : notFound("that revision doesn't exist"),
    ),
    http.post("*/api/projects/revisions/:revisionId/netlist/nets", async ({ request }) => {
      const body = (await request.json()) as NetChange;
      const refused = refusal();
      if (refused) return refused;
      writes.additions.push(body);
      counter += 1;
      const net = netFrom(
        body,
        `0199aaaa-0000-7000-8000-00000000f${String(counter).padStart(3, "0")}`,
      );
      nets = [...nets, net];
      return HttpResponse.json(net, { status: 201 });
    }),
    http.post("*/api/projects/revisions/:revisionId/netlist/paste", async ({ request }) => {
      const { rows } = (await request.json()) as { rows: PastedRow[] };
      const refused = refusal();
      if (refused) return refused;
      writes.pastes.push(rows);
      // Each row its own net here; joining existing nets is the API's to get right.
      const pasted = rows.map((row, at) => {
        counter += 1;
        const body = { name: row.name ?? `PASTED${at + 1}`, color: row.color, pins: row.pins };
        return netFrom(
          { ...body, notes: row.notes ?? null } as NetChange,
          `0199aaaa-0000-7000-8000-00000000f${String(counter).padStart(3, "0")}`,
        );
      });
      nets = [...nets, ...pasted];
      return HttpResponse.json(current());
    }),
    http.patch(
      "*/api/projects/revisions/:revisionId/netlist/nets/:netId",
      async ({ params, request }) => {
        const body = (await request.json()) as NetChange;
        const refused = refusal();
        if (refused) return refused;
        const netId = String(params.netId);
        writes.edits.push({ netId, body });
        const net = netFrom(body, netId);
        nets = nets.map((held) => (held.id === netId ? net : held));
        return HttpResponse.json(net);
      },
    ),
    http.delete("*/api/projects/revisions/:revisionId/netlist/nets/:netId", ({ params }) => {
      const netId = String(params.netId);
      writes.removals.push(netId);
      nets = nets.filter((held) => held.id !== netId);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return writes;
}

/** The transitions a status allows, in the order the API lists them (spec 10, decision 11). */
const TRANSITIONS_FROM: Record<RevisionStatus, Transition[]> = {
  draft: ["reserve"],
  reserved: ["cancel", "build"],
  built: ["dismantle"],
  dismantled: [],
};

/**
 * A lifecycle for every revision of the project as it stands, its transitions following the
 * revision's status and holding nothing. The revision panel asks for one. A test about what a
 * build holds calls {@link respondWithLifecycle} after, whose handler then wins.
 */
function respondWithDefaultLifecycles(project: () => ProjectDetails | null) {
  server.use(
    http.get("*/api/projects/revisions/:revisionId/lifecycle", ({ params }) => {
      const revision = project()?.revisions.find((r) => r.id === params.revisionId);
      if (!revision) return notFound("that revision doesn't exist");
      const status: RevisionStatus = revision.status;
      return HttpResponse.json(
        aLifecycle({
          status,
          transitions: TRANSITIONS_FROM[status],
          deletable: (status === "draft" || status === "dismantled") && hasSiblings(project()),
        }),
      );
    }),
  );
}

function hasSiblings(project: ProjectDetails | null): boolean {
  return (project?.revisions.length ?? 0) > 1;
}

/**
 * Offers PARTS to a part picker the way catalog's search does: the typed text a substring of
 * name, manufacturer, part number or package, at most the limit asked. Holds every search sent.
 */
export function respondWithPartSuggestions(parts: PartSummary[]): PartSearchRequest[] {
  return respondWithSearch(parts.map((part) => aSearchResult(part)));
}

/** What {@link acceptBomWrites} was sent, in order, and the BOM as it stands now. */
export type BomWrites = {
  bom: () => Bom;
  additions: BomLineChange[];
  edits: { lineId: string; body: BomLineChange }[];
  removals: string[];
};

/**
 * One draft revision's BOM that takes every line write and answers from what it holds now,
 * refusing as the API does: a list the designator rules refuse, a designator another line
 * holds (409, naming that line), a part CATALOG doesn't hold, a quantity that disagrees with
 * the designators or is out of range, and notes over 500 characters. CATALOG is what the
 * report knows of each part, its available stock included; the report is summed again at
 * every read, so a test sees the shortages move.
 */
export function acceptBomWrites(
  initial: Bom,
  catalog: BomPart[] = initial.report.parts,
): BomWrites {
  let lines = [...initial.lines];
  let counter = 0;
  const current = () =>
    aBom(
      { lines, parts: reportOf(lines, catalog) },
      {
        revision_id: initial.revision_id,
        status: initial.status,
        editable: initial.editable,
      },
    );
  const writes: BomWrites = { bom: current, additions: [], edits: [], removals: [] };

  function refused(
    status: number,
    refusal: Omit<BomRefusal, "line_id" | "line"> & { line?: BomLine },
  ) {
    const { line, ...rest } = refusal;
    return HttpResponse.json(
      { detail: { ...rest, line_id: line?.id ?? null, line: line?.designator_text ?? null } },
      { status },
    );
  }

  /** The line the body describes, or the refusal the API would answer instead. */
  function lineFrom(body: BomLineChange, id: string, createdAt: string) {
    const reading = readDesignators(body.designators ?? "");
    if (reading.problem) {
      return refused(422, { message: "refused", ...reading.problem, field: "designators" });
    }
    for (const designator of reading.designators) {
      const name = `${designator.letters}${designator.number}`;
      const holder = lines.find((line) => line.id !== id && line.designators.includes(name));
      if (holder) {
        const message = `${name} is already on the line ${holder.designator_text}`;
        return refused(409, {
          message,
          code: "designator_taken",
          field: "designators",
          item: name,
          line: holder,
        });
      }
    }
    if (!catalog.some((part) => part.part_id === body.part_id && part.part !== null)) {
      return refused(422, { message: "refused", code: "unknown_part", field: "part", item: null });
    }
    const quantity = body.quantity ?? null;
    if (reading.count > 0 && quantity !== null && quantity !== reading.count) {
      return refused(422, {
        message: "refused",
        code: "quantity_mismatch",
        field: "quantity",
        item: null,
      });
    }
    if (reading.count === 0 && (quantity === null || quantity < 1 || quantity > 10_000)) {
      return refused(422, {
        message: "refused",
        code: "invalid_quantity",
        field: "quantity",
        item: null,
      });
    }
    const notes = (body.notes ?? "").trim().replace(/\s+/g, " ");
    if (notes.length > 500) {
      return refused(422, {
        message: "refused",
        code: "invalid_notes",
        field: "notes",
        item: null,
      });
    }
    const line: BomLine = {
      id,
      revision_id: initial.revision_id,
      part_id: body.part_id,
      designators: reading.designators.map((d) => `${d.letters}${d.number}`),
      designator_text: reading.text,
      quantity: reading.count > 0 ? reading.count : (quantity ?? 0),
      notes: notes || null,
      created_at: createdAt,
    };
    return line;
  }

  server.use(
    http.get("*/api/projects/revisions/:revisionId/bom", ({ params }) =>
      params.revisionId === initial.revision_id
        ? HttpResponse.json(current())
        : notFound("that revision doesn't exist"),
    ),
    http.post("*/api/projects/revisions/:revisionId/bom/lines", async ({ request }) => {
      const body = (await request.json()) as BomLineChange;
      writes.additions.push(body);
      counter += 1;
      const id = `0199abab-0000-7000-8000-0000000001${String(counter).padStart(2, "0")}`;
      const made = lineFrom(body, id, `2026-09-28T11:${String(counter).padStart(2, "0")}:00Z`);
      if (made instanceof Response) return made;
      lines = [...lines, made];
      return HttpResponse.json(made, { status: 201 });
    }),
    http.patch(
      "*/api/projects/revisions/:revisionId/bom/lines/:lineId",
      async ({ request, params }) => {
        const body = (await request.json()) as BomLineChange;
        const lineId = String(params.lineId);
        writes.edits.push({ lineId, body });
        const held = lines.find((line) => line.id === lineId);
        if (!held) return notFound("that line isn't on this revision's BOM");
        const made = lineFrom(body, lineId, held.created_at);
        if (made instanceof Response) return made;
        lines = lines.map((line) => (line.id === lineId ? made : line));
        return HttpResponse.json(made);
      },
    ),
    http.delete("*/api/projects/revisions/:revisionId/bom/lines/:lineId", ({ params }) => {
      const lineId = String(params.lineId);
      writes.removals.push(lineId);
      lines = lines.filter((line) => line.id !== lineId);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return writes;
}

/** Refuses every line write with DETAIL, as a locked BOM's 409 or FastAPI's own 422 list do. */
export function refuseBomWrites(detail: unknown, status: number) {
  const answer = () => HttpResponse.json({ detail }, { status });
  server.use(
    http.post("*/api/projects/revisions/:revisionId/bom/lines", answer),
    http.patch("*/api/projects/revisions/:revisionId/bom/lines/:lineId", answer),
    http.delete("*/api/projects/revisions/:revisionId/bom/lines/:lineId", answer),
  );
}

/** The report's parts for LINES, summed the way the API sums them, first appearance first. */
function reportOf(lines: BomLine[], catalog: BomPart[]): BomPart[] {
  const needs = new Map<string, { lines: number; need: number }>();
  for (const line of lines) {
    const held = needs.get(line.part_id) ?? { lines: 0, need: 0 };
    needs.set(line.part_id, { lines: held.lines + 1, need: held.need + line.quantity });
  }
  return [...needs].map(([partId, { lines: count, need }]) => {
    const known = catalog.find((part) => part.part_id === partId && part.part !== null);
    if (!known?.part) {
      return aBomPart({
        part_id: partId,
        lines: count,
        need,
        available: null,
        short: 0,
        status: "unknown_part",
        part: null,
      });
    }
    if (known.part.not_stocked) {
      return { ...known, lines: count, need, available: null, short: 0, status: "not_stocked" };
    }
    const available = known.available ?? 0;
    const short = Math.max(0, need - available);
    return {
      ...known,
      lines: count,
      need,
      available,
      short,
      status: short > 0 ? "short" : "covered",
    };
  });
}

/* ---------------------------------------------------------------------------------------- */
/* Build lifecycle (spec 10): the reserve, cancel, build and dismantle routes, the lifecycle */
/* read, revision refs and a part's holdings.                                                */
/* ---------------------------------------------------------------------------------------- */

/** A revision's build as the lifecycle read answers it: a draft holding nothing by default. */
export function aLifecycle(overrides: Partial<Lifecycle> = {}): Lifecycle {
  return {
    status: "draft",
    transitions: ["reserve"],
    deletable: true,
    parts: [],
    ...overrides,
  };
}

/** One part a reserved or built revision holds, with what it reserves, consumes and its units. */
export function aHeldPart(overrides: Partial<HeldPart> = {}): HeldPart {
  return {
    part_id: aPart().id,
    part: aBomPartFacts(),
    reserved: [],
    consumed: 0,
    units: [],
    ...overrides,
  };
}

/** A revision found by its id alone: enough to name it and link to its project. */
export function aRevisionRef(overrides: Partial<RevisionRef> = {}): RevisionRef {
  const revision = aRevision();
  return {
    id: revision.id,
    label: revision.label,
    summary: revision.summary,
    status: revision.status,
    project_id: revision.project_id,
    project_name: "Weather station",
    ...overrides,
  };
}

/**
 * One revision's lifecycle; any other revision is a 404, as the API answers. The array holds
 * the id of every read, so a test can see it fetched again after a transition.
 */
export function respondWithLifecycle(revisionId: string, lifecycle: Lifecycle): string[] {
  const reads: string[] = [];
  server.use(
    http.get("*/api/projects/revisions/:revisionId/lifecycle", ({ params }) => {
      reads.push(String(params.revisionId));
      return params.revisionId === revisionId
        ? HttpResponse.json(lifecycle)
        : notFound("that revision doesn't exist");
    }),
  );
  return reads;
}

/** One revision by its id alone; any other id is a 404 (requirement 10.2). */
export function respondWithRevisionRef(ref: RevisionRef) {
  server.use(
    http.get("*/api/projects/revisions/:revisionId", ({ params }) =>
      params.revisionId === ref.id
        ? HttpResponse.json(ref)
        : notFound("that revision doesn't exist"),
    ),
  );
}

/**
 * Several revisions by their ids, in one request: the ones given that are asked for, in the
 * order asked; any other id is left out, as the API answers. Holds each list of ids asked.
 */
export function respondWithRevisionRefs(refs: RevisionRef[]): string[][] {
  const asked: string[][] = [];
  server.use(
    http.get("*/api/projects/revisions", ({ request }) => {
      const ids = new URL(request.url).searchParams.getAll("revision_id");
      asked.push(ids);
      return HttpResponse.json(
        ids
          .map((id) => refs.find((ref) => ref.id === id))
          .filter((ref): ref is RevisionRef => ref !== undefined),
      );
    }),
  );
  return asked;
}

/** One revision holding a part, with how many it reserves and how many its build consumed. */
export function aPartHolding(overrides: Partial<PartHolding> = {}): PartHolding {
  return { revision: aRevisionRef(), reserved: 0, consumed: 0, ...overrides };
}

/** A part's holdings: each revision holding some of it (requirement 10.4). Any part may hold. */
export function respondWithPartHoldings(partId: string, holdings: PartHolding[]) {
  server.use(
    http.get("*/api/projects/parts/:partId/holdings", ({ params }) =>
      HttpResponse.json(params.partId === partId ? holdings : []),
    ),
  );
}

/** One part tied up in builds (18-dashboard): aPart(), three of it reserved for aRevisionRef(). */
export function aTiedUpPart(overrides: Partial<TiedUpPart> = {}): TiedUpPart {
  return {
    part_id: aPart().id,
    part: aBomPartFacts(),
    reserved: 3,
    consumed: 0,
    revisions: [aPartHolding({ reserved: 3 })],
    ...overrides,
  };
}

/** Pages ITEMS as the dashboard's reads do: the first `limit`, 20 unless asked, and how many more. */
function limited<T>(items: T[], request: Request): { page: T[]; more: number } {
  const limit = Number(new URL(request.url).searchParams.get("limit") ?? 20);
  return { page: items.slice(0, limit), more: Math.max(items.length - limit, 0) };
}

/**
 * The parts tied up in builds, in the order given (requirement 1). The array counts the reads,
 * so a test can see the dashboard read them again.
 */
export function respondWithTiedUpParts(parts: TiedUpPart[]): number[] {
  const reads: number[] = [];
  server.use(
    http.get("*/api/projects/holdings", ({ request }) => {
      reads.push(reads.length + 1);
      const { page, more } = limited(parts, request);
      return HttpResponse.json({ parts: page, more });
    }),
  );
  return reads;
}

/**
 * A draft short of parts (18-dashboard): aRevisionRef(), and PARTS, one short of three by
 * default, with the summary the API sums from them.
 */
export function aShortRevision(
  overrides: Partial<ShortRevision> = {},
  parts: BomPart[] = [aBomPart({ need: 4, available: 1, short: 3, status: "short" })],
): ShortRevision {
  const count = (status: BomPart["status"]) => parts.filter((p) => p.status === status).length;
  return {
    revision: aRevisionRef(),
    summary: {
      lines: parts.length,
      parts: parts.length,
      short_parts: count("short"),
      short_pieces: parts.reduce((sum, part) => sum + part.short, 0),
      not_stocked_parts: 0,
      unknown_parts: count("unknown_part"),
      complete: false,
    },
    parts,
    ...overrides,
  };
}

/** One record the workspace's search found (19-command-palette): aPart(), by its name. */
export function aSearchHit(overrides: Partial<SearchHit> = {}): SearchHit {
  const part = aPart();
  return { id: part.id, title: part.name, detail: "Yageo · RC0805FR-074K7L", ...overrides };
}

/**
 * The workspace's search: GROUPS for any text, or what ANSWER gives for the text, trimmed, as
 * the API trims it. The array holds every text asked, so a test can see the palette waited for
 * typing to pause.
 */
export function respondWithWorkspaceSearch(
  answer: SearchGroup[] | ((text: string) => SearchGroup[]),
): string[] {
  const asked: string[] = [];
  server.use(
    http.get("*/api/search", ({ request }) => {
      const text = (new URL(request.url).searchParams.get("q") ?? "").trim();
      asked.push(text);
      const groups = typeof answer === "function" ? answer(text) : answer;
      return HttpResponse.json({ query: text, groups });
    }),
  );
  return asked;
}

/** The drafts short of parts, in the order given (requirement 2). The array counts the reads. */
export function respondWithShortRevisions(revisions: ShortRevision[]): number[] {
  const reads: number[] = [];
  server.use(
    http.get("*/api/projects/shortages", ({ request }) => {
      reads.push(reads.length + 1);
      const { page, more } = limited(revisions, request);
      return HttpResponse.json({ revisions: page, more });
    }),
  );
  return reads;
}

/**
 * Takes the four transitions and answers each with `revision`, as the API does. The arrays
 * hold what each was sent, so a test can check the units a reserve named or the location a
 * dismantle chose.
 */
export function acceptTransitions(revision: RevisionDetails = aRevision()): {
  reserves: { units: string[] }[];
  cancels: string[];
  builds: string[];
  dismantles: { location_id: string }[];
} {
  const calls = {
    reserves: [] as { units: string[] }[],
    cancels: [] as string[],
    builds: [] as string[],
    dismantles: [] as { location_id: string }[],
  };
  server.use(
    http.post("*/api/projects/revisions/:revisionId/reserve", async ({ request }) => {
      const body = (await request.json().catch(() => ({}))) as { units?: string[] };
      calls.reserves.push({ units: body.units ?? [] });
      return HttpResponse.json({ ...revision, status: "reserved" });
    }),
    http.post("*/api/projects/revisions/:revisionId/cancel", ({ params }) => {
      calls.cancels.push(String(params.revisionId));
      return HttpResponse.json({ ...revision, status: "draft" });
    }),
    http.post("*/api/projects/revisions/:revisionId/build", ({ params }) => {
      calls.builds.push(String(params.revisionId));
      return HttpResponse.json({ ...revision, status: "built" });
    }),
    http.post("*/api/projects/revisions/:revisionId/dismantle", async ({ request }) => {
      const body = (await request.json()) as { location_id: string };
      calls.dismantles.push(body);
      return HttpResponse.json({ ...revision, status: "dismantled" });
    }),
  );
  return calls;
}

/**
 * Refuses a transition the way the API does: `detail` is the `LifecycleRefusalResponse`, with
 * the code the web translates, on the transition's own route.
 */
export function refuseTransition(
  transition: Transition,
  refusal: Partial<LifecycleRefusal> & Pick<LifecycleRefusal, "code">,
  status = 409,
) {
  const detail: LifecycleRefusal = {
    message: "refused",
    transition,
    status: null,
    unit_id: null,
    unit_code: null,
    report: null,
    ...refusal,
  };
  const route = `*/api/projects/revisions/:revisionId/${transition}`;
  server.use(http.post(route, () => HttpResponse.json({ detail }, { status })));
}

/** A firmware as the list answers it: no version yet, as a new one has. */
export function aFirmwareSummary(overrides: Partial<FirmwareSummary> = {}): FirmwareSummary {
  return {
    id: "0199ffff-0000-7000-8000-000000000001",
    name: "Weather station",
    target: "esp32:esp32:esp32",
    framework: "arduino",
    latest_release: null,
    versions: 0,
    drafts: 0,
    updated_at: "2026-09-30T10:00:00Z",
    ...overrides,
  };
}

/** A firmware's page as the API answers a new one: no revision, no version, `0.1.0` next. */
export function aFirmware(overrides: Partial<FirmwareDetails> = {}): FirmwareDetails {
  return {
    id: "0199ffff-0000-7000-8000-000000000001",
    name: "Weather station",
    target: "esp32:esp32:esp32",
    framework: "arduino",
    description: null,
    repository: null,
    created_at: "2026-09-30T10:00:00Z",
    updated_at: "2026-09-30T10:00:00Z",
    runs_on: [],
    versions: [],
    latest_release: null,
    suggested_version: "0.1.0",
    ...overrides,
  };
}

/** A firmware's page read as its row in the list, as the API counts it (spec 13, 2.1). */
function firmwareSummaryOf(firmware: FirmwareDetails): FirmwareSummary {
  return {
    id: firmware.id,
    name: firmware.name,
    target: firmware.target,
    framework: firmware.framework,
    latest_release: firmware.latest_release,
    versions: firmware.versions.length,
    drafts: firmware.versions.filter((version) => version.status === "draft").length,
    updated_at: firmware.updated_at,
  };
}

/** Narrowed as the API narrows the list: `search` in the name or the target, ignoring case. */
function firmwareMatching(firmware: FirmwareSummary[], search: string | null): FirmwareSummary[] {
  const text = (search ?? "").toLowerCase();
  return firmware.filter(
    (item) => item.name.toLowerCase().includes(text) || item.target.toLowerCase().includes(text),
  );
}

/**
 * Lists FIRMWARE the way the API narrows it (spec 13, 2.3). The array holds each request's
 * search, so a test can check what was asked.
 */
export function respondWithFirmwareList(firmware: FirmwareSummary[]): URLSearchParams[] {
  const asked: URLSearchParams[] = [];
  server.use(
    http.get("*/api/firmware", ({ request }) => {
      const params = new URL(request.url).searchParams;
      asked.push(params);
      return HttpResponse.json(firmwareMatching(firmware, params.get("search")));
    }),
  );
  return asked;
}

/**
 * One firmware's page by id, and its boards, none; any other id is a 404, as the API answers
 * (spec 13, 1.10; spec 15, 4.3).
 */
export function respondWithFirmware(firmware: FirmwareDetails) {
  server.use(
    http.get("*/api/firmware/:firmwareId", ({ params }) =>
      params.firmwareId === firmware.id
        ? HttpResponse.json(firmware)
        : notFound("that firmware doesn't exist"),
    ),
    http.get("*/api/firmware/:firmwareId/boards", ({ params }) =>
      params.firmwareId === firmware.id
        ? HttpResponse.json([])
        : notFound("that firmware doesn't exist"),
    ),
  );
}

/** A source file as a version answers it, its size and line count read from its text. */
export function aSourceFile(overrides: Partial<SourceFile> = {}): SourceFile {
  const content = overrides.content ?? "void setup() {}\n\nvoid loop() {}\n";
  return {
    id: "0199ffff-0000-7000-8000-0000000000b1",
    path: "sketch.ino",
    content,
    size: new TextEncoder().encode(content).length,
    lines: content === "" ? 0 : content.split("\n").length - (content.endsWith("\n") ? 1 : 0),
    ...overrides,
  };
}

/**
 * A version as its page answers it: an empty draft `0.1.0` of the weather station, editable
 * while it is a draft, its size the sum of its files'.
 */
export function aVersion(overrides: Partial<FirmwareVersion> = {}): FirmwareVersion {
  const files = overrides.files ?? [];
  const status = overrides.status ?? "draft";
  return {
    id: "0199ffff-0000-7000-8000-0000000000a1",
    firmware_id: "0199ffff-0000-7000-8000-000000000001",
    version: "0.1.0",
    status,
    changelog: null,
    commit: null,
    based_on: null,
    released_at: status === "released" ? "2026-09-30T11:00:00Z" : null,
    created_at: "2026-09-30T10:00:00Z",
    updated_at: "2026-09-30T10:00:00Z",
    editable: status === "draft",
    files,
    size: files.reduce((total, file) => total + file.size, 0),
    size_limit: 1_048_576,
    file_limit: 100,
    ...overrides,
  };
}

/** A version read as its row on its firmware's page, as the API counts it (spec 13, 1.8). */
export function versionSummaryOf(version: FirmwareVersion): VersionSummary {
  return {
    id: version.id,
    version: version.version,
    status: version.status,
    based_on: version.based_on?.id ?? null,
    released_at: version.released_at,
    created_at: version.created_at,
    updated_at: version.updated_at,
    files: version.files.length,
    size: version.size,
  };
}

/** The versions VERSIONS by id; any other id is a 404, as the API answers (spec 13, 5.9). */
export function respondWithVersion(...versions: FirmwareVersion[]) {
  server.use(
    http.get("*/api/firmware/versions/:versionId", ({ params }) => {
      const found = versions.find((version) => version.id === params.versionId);
      return found ? HttpResponse.json(found) : notFound("that version doesn't exist");
    }),
  );
}

/**
 * Plain `MAJOR.MINOR.PATCH` numbers, highest first: all the fake orders. A pre-release would
 * need SemVer's whole precedence, which the API's own tests cover.
 */
function byPrecedence(a: FirmwareVersion, b: FirmwareVersion): number {
  const parts = (version: FirmwareVersion) => version.version.split(".").map(Number);
  const [left, right] = [parts(a), parts(b)];
  for (let index = 0; index < 3; index += 1) {
    const difference = (right[index] ?? 0) - (left[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** What {@link acceptFirmwareWrites} was sent, in order, and the firmware as they stand now. */
export type FirmwareWrites = {
  firmware: () => FirmwareDetails[];
  creates: NewFirmware[];
  edits: { firmwareId: string; body: FirmwareChange }[];
  deletions: string[];
  links: { firmwareId: string; revisionId: string }[];
  unlinks: { firmwareId: string; revisionId: string }[];
  versionStarts: { firmwareId: string; body: NewVersion }[];
  versionEdits: { versionId: string; body: VersionChange }[];
  releases: string[];
  commits: { versionId: string; commit: string | null }[];
  versionDeletions: string[];
  fileAdds: { versionId: string; body: NewSourceFiles }[];
  fileEdits: { versionId: string; fileId: string; body: SourceFileChange }[];
  fileRemovals: { versionId: string; fileId: string }[];
  flashRemovals: string[];
};

/** A version's files in the API's order: `.ino` first, then each group by folded path. */
function bySourceOrder(a: SourceFile, b: SourceFile): number {
  const sketch = (file: SourceFile) => (file.path.toLowerCase().endsWith(".ino") ? 0 : 1);
  const [left, right] = [a.path.toLowerCase(), b.path.toLowerCase()];
  return sketch(a) - sketch(b) || (left < right ? -1 : left > right ? 1 : 0);
}

/**
 * The file of FILES whose path clashes with PATH as the API sees it (spec 13, 7.3): the same
 * path ignoring case, or one of them a folder of the other.
 */
function pathClash(files: SourceFile[], path: string): SourceFile | undefined {
  const folded = path.toLowerCase();
  return files.find((file) => {
    const other = file.path.toLowerCase();
    return other === folded || other.startsWith(`${folded}/`) || folded.startsWith(`${other}/`);
  });
}

type FirmwareWriteOptions = {
  /**
   * The revisions a firmware can be started for, linked to and asked about; any other is a
   * 404 (spec 13, 3.7).
   */
  revisions?: RunsOn[];
  /**
   * The versions of the firmware given, whose pages must list them; each version write then
   * lists its firmware's versions again from what the fake holds.
   */
  versions?: FirmwareVersion[];
  /**
   * Flashes naming some of those versions, which keep each version and its firmware from being
   * deleted until they are removed (spec 15, 5.1, 5.2).
   */
  flashed?: BlockingFlash[];
};

/** The id a firmware created through {@link acceptFirmwareWrites} gets. */
export const NEW_FIRMWARE_ID = "0199ffff-0000-7000-8000-0000000000f1";

/** The id a version started through {@link acceptFirmwareWrites} gets. */
export const NEW_VERSION_ID = "0199ffff-0000-7000-8000-0000000000e1";

/**
 * The workspace's firmware, which take the writes the API offers and answer the list and each
 * page from what they hold now: a create starts one with no version, running on the revision
 * it names; an edit replaces the details; a name another holds, ignoring case, is the API's
 * structured 409 `name_taken` on the name (spec 13, 1.3); a delete takes it off the list.
 * A link adds the revision to the firmware's *Runs on* once and an unlink takes it off, each
 * answering success when nothing changed, and a revision's firmware is read back by name
 * (spec 13, 3). Versions start as drafts copying their base's files, take a number another
 * holds as 409 `version_taken`, refuse every write once released, and release only with a
 * file and a changelog, as the API's do (spec 13, 5 and 6). A version a flash names, or a
 * firmware one of whose versions it names, is the API's 409 `version_flashed` or
 * `firmware_flashed` with those flashes, and a removed flash stops naming it (spec 15, 5).
 */
export function acceptFirmwareWrites(
  initial: FirmwareDetails[] = [],
  {
    revisions = [],
    versions: initialVersions = [],
    flashed: initialFlashes = [],
  }: FirmwareWriteOptions = {},
): FirmwareWrites {
  let current = [...initial];
  let versions = [...initialVersions];
  let flashed = [...initialFlashes];
  const writes: FirmwareWrites = {
    firmware: () => current,
    creates: [],
    edits: [],
    deletions: [],
    links: [],
    unlinks: [],
    versionStarts: [],
    versionEdits: [],
    releases: [],
    commits: [],
    versionDeletions: [],
    fileAdds: [],
    fileEdits: [],
    fileRemovals: [],
    flashRemovals: [],
  };
  let nextFile = 0;

  /** The version holding FILES now, its size their sum, as the API counts it. */
  function withFiles(version: FirmwareVersion, files: SourceFile[]): FirmwareVersion {
    const ordered = [...files].sort(bySourceOrder);
    return {
      ...version,
      files: ordered,
      size: ordered.reduce((total, file) => total + file.size, 0),
      updated_at: "2026-09-30T14:30:00Z",
    };
  }

  /** A file as the API stores it: CRLF and lone CR read as LF, nothing else touched. */
  function stored(id: string, change: SourceFileChange): SourceFile {
    return aSourceFile({
      id,
      path: change.path.trim(),
      content: change.content.replace(/\r\n?/g, "\n"),
    });
  }

  function refusal(
    status: number,
    code: string,
    field: string | null,
    item: string | null,
    flashes: BlockingFlash[] = [],
  ) {
    const detail = { message: `refused: ${code}`, code, field, item, flashes };
    return HttpResponse.json({ detail }, { status });
  }

  /** The firmware's page listing its versions as the fake holds them, after a version write. */
  function relist(firmwareId: string) {
    const own = versions.filter((version) => version.firmware_id === firmwareId);
    own.sort(byPrecedence);
    const latest = own.find((version) => version.status === "released");
    const [major, minor, patch] = (own[0]?.version ?? "").split(".").map(Number);
    current = current.map((firmware) =>
      firmware.id === firmwareId
        ? {
            ...firmware,
            versions: own.map(versionSummaryOf),
            latest_release: latest ? { id: latest.id, version: latest.version } : null,
            suggested_version: own[0] ? `${major}.${minor}.${(patch ?? 0) + 1}` : "0.1.0",
            updated_at: "2026-09-30T14:00:00Z",
          }
        : firmware,
    );
  }

  /** FIRMWARE running on RUNS_ON now, its last change moved, as a new link or unlink does. */
  function relink(firmware: FirmwareDetails, runsOn: RunsOn[]) {
    const edited = { ...firmware, runs_on: runsOn, updated_at: "2026-09-30T16:00:00Z" };
    current = current.map((item) => (item.id === firmware.id ? edited : item));
  }

  function replaceVersion(edited: FirmwareVersion) {
    versions = versions.map((version) => (version.id === edited.id ? edited : version));
    relist(edited.firmware_id);
    return HttpResponse.json(edited);
  }

  function nameTaken(name: string, keeping: string | null) {
    const holder = current.find(
      (firmware) => firmware.id !== keeping && firmware.name.toLowerCase() === name.toLowerCase(),
    );
    if (!holder) return null;
    const detail = {
      message: `there is already a firmware named ${holder.name}`,
      code: "name_taken",
      field: "name",
      item: name,
      flashes: [],
    };
    return HttpResponse.json({ detail }, { status: 409 });
  }

  server.use(
    http.get("*/api/firmware", ({ request }) => {
      const search = new URL(request.url).searchParams.get("search");
      const rows = [...current]
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .map(firmwareSummaryOf);
      return HttpResponse.json(firmwareMatching(rows, search));
    }),
    http.post("*/api/firmware", async ({ request }) => {
      const body = (await request.json()) as NewFirmware;
      writes.creates.push(body);
      const runsOn = revisions.filter((revision) => revision.revision_id === body.revision_id);
      if (body.revision_id && runsOn.length === 0) return notFound("that revision doesn't exist");
      const taken = nameTaken(body.name, null);
      if (taken) return taken;
      const created = aFirmware({
        id: NEW_FIRMWARE_ID,
        name: body.name,
        target: body.target,
        framework: body.framework,
        description: body.description ?? null,
        created_at: "2026-09-30T12:00:00Z",
        updated_at: "2026-09-30T12:00:00Z",
        runs_on: runsOn,
      });
      current = [...current, created];
      return HttpResponse.json(created, { status: 201 });
    }),
    http.get("*/api/firmware/:firmwareId", ({ params }) => {
      const found = current.find((firmware) => firmware.id === params.firmwareId);
      return found ? HttpResponse.json(found) : notFound("that firmware doesn't exist");
    }),
    // No flash is logged here, so a firmware's page lists no board (spec 15, 4.1).
    http.get("*/api/firmware/:firmwareId/boards", ({ params }) =>
      current.some((firmware) => firmware.id === params.firmwareId)
        ? HttpResponse.json([])
        : notFound("that firmware doesn't exist"),
    ),
    http.patch("*/api/firmware/:firmwareId", async ({ params, request }) => {
      const firmwareId = String(params.firmwareId);
      const body = (await request.json()) as FirmwareChange;
      writes.edits.push({ firmwareId, body });
      const found = current.find((firmware) => firmware.id === firmwareId);
      if (!found) return notFound("that firmware doesn't exist");
      const taken = nameTaken(body.name, firmwareId);
      if (taken) return taken;
      const edited: FirmwareDetails = {
        ...found,
        name: body.name,
        target: body.target,
        framework: body.framework,
        description: body.description ?? null,
        updated_at: "2026-09-30T13:00:00Z",
      };
      current = current.map((firmware) => (firmware.id === firmwareId ? edited : firmware));
      return HttpResponse.json(edited);
    }),
    http.delete("*/api/firmware/:firmwareId", ({ params }) => {
      const firmwareId = String(params.firmwareId);
      writes.deletions.push(firmwareId);
      const found = current.find((firmware) => firmware.id === firmwareId);
      if (!found) return notFound("that firmware doesn't exist");
      const own = new Set(found.versions.map((version) => version.id));
      const blocking = flashed.filter((flash) => own.has(flash.version.id));
      if (blocking.length > 0) {
        return refusal(409, "firmware_flashed", null, found.name, blocking);
      }
      current = current.filter((firmware) => firmware.id !== firmwareId);
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("*/api/firmware/revisions/:revisionId", ({ params }) => {
      const revisionId = String(params.revisionId);
      if (!revisions.some((revision) => revision.revision_id === revisionId)) {
        return notFound("that revision doesn't exist");
      }
      const running = current
        .filter((firmware) => firmware.runs_on.some((on) => on.revision_id === revisionId))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(firmwareSummaryOf);
      return HttpResponse.json(running);
    }),
    http.put("*/api/firmware/:firmwareId/revisions/:revisionId", ({ params }) => {
      const [firmwareId, revisionId] = [String(params.firmwareId), String(params.revisionId)];
      writes.links.push({ firmwareId, revisionId });
      const found = current.find((firmware) => firmware.id === firmwareId);
      const revision = revisions.find((item) => item.revision_id === revisionId);
      if (!found || !revision) return notFound("that firmware or revision doesn't exist");
      if (!found.runs_on.some((on) => on.revision_id === revisionId)) {
        relink(found, [...found.runs_on, revision]);
      }
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete("*/api/firmware/:firmwareId/revisions/:revisionId", ({ params }) => {
      const [firmwareId, revisionId] = [String(params.firmwareId), String(params.revisionId)];
      writes.unlinks.push({ firmwareId, revisionId });
      const found = current.find((firmware) => firmware.id === firmwareId);
      if (!found) return notFound("that firmware doesn't exist");
      if (found.runs_on.some((on) => on.revision_id === revisionId)) {
        relink(
          found,
          found.runs_on.filter((on) => on.revision_id !== revisionId),
        );
      }
      return new HttpResponse(null, { status: 204 });
    }),
    http.get("*/api/firmware/versions/:versionId", ({ params }) => {
      const found = versions.find((version) => version.id === params.versionId);
      return found ? HttpResponse.json(found) : notFound("that version doesn't exist");
    }),
    http.post("*/api/firmware/:firmwareId/versions", async ({ params, request }) => {
      const firmwareId = String(params.firmwareId);
      const body = (await request.json()) as NewVersion;
      writes.versionStarts.push({ firmwareId, body });
      const firmware = current.find((item) => item.id === firmwareId);
      if (!firmware) return notFound("that firmware doesn't exist");
      const base = versions.find(
        (version) => version.id === body.from_version_id && version.firmware_id === firmwareId,
      );
      if (body.from_version_id && !base) return notFound("that version doesn't exist");
      const number =
        body.version?.trim().replace(/^v/, "").toLowerCase() || firmware.suggested_version;
      const own = versions.filter((version) => version.firmware_id === firmwareId);
      if (own.some((version) => version.version === number)) {
        return refusal(409, "version_taken", "version", body.version ?? number);
      }
      const started = aVersion({
        id: NEW_VERSION_ID,
        firmware_id: firmwareId,
        version: number,
        based_on: base ? { id: base.id, version: base.version } : null,
        created_at: "2026-09-30T14:00:00Z",
        updated_at: "2026-09-30T14:00:00Z",
        // Copies under new ids, as the API's are (spec 13, 5.5).
        files: (base?.files ?? []).map((file, index) => ({
          ...file,
          id: `0199ffff-0000-7000-8000-0000000000c${index}`,
        })),
      });
      versions = [...versions, started];
      relist(firmwareId);
      return HttpResponse.json(started, { status: 201 });
    }),
    http.patch("*/api/firmware/versions/:versionId", async ({ params, request }) => {
      const versionId = String(params.versionId);
      const body = (await request.json()) as VersionChange;
      writes.versionEdits.push({ versionId, body });
      const found = versions.find((version) => version.id === versionId);
      if (!found) return notFound("that version doesn't exist");
      if (!found.editable) return refusal(409, "version_released", null, null);
      const number = body.version.trim().replace(/^v/, "").toLowerCase();
      const taken = versions.some(
        (version) =>
          version.id !== versionId &&
          version.firmware_id === found.firmware_id &&
          version.version === number,
      );
      if (taken) return refusal(409, "version_taken", "version", body.version);
      return replaceVersion({
        ...found,
        version: number,
        changelog: body.changelog ?? null,
        updated_at: "2026-09-30T14:00:00Z",
      });
    }),
    http.put("*/api/firmware/versions/:versionId/commit", async ({ params, request }) => {
      const versionId = String(params.versionId);
      const { commit } = (await request.json()) as { commit: string | null };
      writes.commits.push({ versionId, commit });
      const found = versions.find((version) => version.id === versionId);
      if (!found) return notFound("that version doesn't exist");
      const name = commit?.trim().toLowerCase() ?? null;
      if (name !== null && !/^[0-9a-f]{7,64}$/.test(name)) {
        return refusal(422, "invalid_commit", "commit", null);
      }
      return replaceVersion({ ...found, commit: name, updated_at: "2026-09-30T14:00:00Z" });
    }),
    http.post("*/api/firmware/versions/:versionId/release", ({ params }) => {
      const versionId = String(params.versionId);
      writes.releases.push(versionId);
      const found = versions.find((version) => version.id === versionId);
      if (!found) return notFound("that version doesn't exist");
      if (!found.editable) return refusal(409, "version_released", null, null);
      if (found.files.length === 0) return refusal(409, "no_files", null, null);
      if (!found.changelog) return refusal(409, "no_changelog", "changelog", null);
      return replaceVersion({
        ...found,
        status: "released",
        editable: false,
        released_at: "2026-09-30T15:00:00Z",
        updated_at: "2026-09-30T15:00:00Z",
      });
    }),
    http.delete("*/api/firmware/versions/:versionId", ({ params }) => {
      const versionId = String(params.versionId);
      writes.versionDeletions.push(versionId);
      const found = versions.find((version) => version.id === versionId);
      if (!found) return notFound("that version doesn't exist");
      const blocking = flashed.filter((flash) => flash.version.id === versionId);
      if (blocking.length > 0) {
        return refusal(409, "version_flashed", null, found.version, blocking);
      }
      // The versions started from it keep going, their base cleared (spec 13, 8.2).
      versions = versions
        .filter((version) => version.id !== versionId)
        .map((version) =>
          version.based_on?.id === versionId ? { ...version, based_on: null } : version,
        );
      relist(found.firmware_id);
      return new HttpResponse(null, { status: 204 });
    }),
    // A draft's files (spec 13, 7): a batch added whole or refused whole, a path that clashes
    // the API's structured 409 `path_taken` on the path, every write refused once released.
    http.post("*/api/firmware/versions/:versionId/files", async ({ params, request }) => {
      const versionId = String(params.versionId);
      const body = (await request.json()) as NewSourceFiles;
      writes.fileAdds.push({ versionId, body });
      const found = versions.find((version) => version.id === versionId);
      if (!found) return notFound("that version doesn't exist");
      if (!found.editable) return refusal(409, "version_released", null, null);
      const files = [...found.files];
      const added: SourceFile[] = [];
      for (const change of body.files) {
        if (pathClash(files, change.path.trim())) {
          return refusal(409, "path_taken", "path", change.path);
        }
        nextFile += 1;
        const file = stored(
          `0199ffff-0000-7000-8000-0000000001${String(nextFile).padStart(2, "0")}`,
          change,
        );
        files.push(file);
        added.push(file);
      }
      replaceVersion(withFiles(found, files));
      return HttpResponse.json(added.sort(bySourceOrder), { status: 201 });
    }),
    http.patch("*/api/firmware/versions/:versionId/files/:fileId", async ({ params, request }) => {
      const [versionId, fileId] = [String(params.versionId), String(params.fileId)];
      const body = (await request.json()) as SourceFileChange;
      writes.fileEdits.push({ versionId, fileId, body });
      const found = versions.find((version) => version.id === versionId);
      if (!found?.files.some((file) => file.id === fileId)) {
        return notFound("that file doesn't exist");
      }
      if (!found.editable) return refusal(409, "version_released", null, null);
      const others = found.files.filter((file) => file.id !== fileId);
      if (pathClash(others, body.path.trim())) return refusal(409, "path_taken", "path", body.path);
      const edited = stored(fileId, body);
      replaceVersion(withFiles(found, [...others, edited]));
      return HttpResponse.json(edited);
    }),
    http.delete("*/api/firmware/flashes/:flashId", ({ params }) => {
      const flashId = String(params.flashId);
      writes.flashRemovals.push(flashId);
      if (!flashed.some((flash) => flash.id === flashId)) {
        return notFound("that flash doesn't exist");
      }
      flashed = flashed.filter((flash) => flash.id !== flashId);
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete("*/api/firmware/versions/:versionId/files/:fileId", ({ params }) => {
      const [versionId, fileId] = [String(params.versionId), String(params.fileId)];
      writes.fileRemovals.push({ versionId, fileId });
      const found = versions.find((version) => version.id === versionId);
      if (!found?.files.some((file) => file.id === fileId)) {
        return notFound("that file doesn't exist");
      }
      if (!found.editable) return refusal(409, "version_released", null, null);
      replaceVersion(
        withFiles(
          found,
          found.files.filter((file) => file.id !== fileId),
        ),
      );
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return writes;
}

export function aTrashedItem(overrides: Partial<TrashedItem> = {}): TrashedItem {
  return {
    kind: "part",
    id: "0199aaaa-0000-7000-8000-0000000000e1",
    name: "BME280 breakout",
    detail: "BME280",
    trashed_at: "2026-10-01T09:30:00Z",
    ...overrides,
  };
}

/**
 * The trash a test holds, which `respondWithTrash` reads and `acceptTrashWrites` changes, and
 * the filters each read asked for.
 */
export type FakeTrash = {
  held: TrashedItem[];
  asked: { kind: string | null; q: string | null; page: number; page_size: number }[];
};

/**
 * Pages the trash the way the API does: in the order given, which a test gives newest first,
 * by the request's page and page size (1 and 50 unless asked), a page past the end the last.
 */
export function respondWithTrash(items: TrashedItem[]): FakeTrash {
  const trash: FakeTrash = { held: [...items], asked: [] };
  server.use(
    http.get("*/api/trash", ({ request }) => {
      const params = new URL(request.url).searchParams;
      const kind = params.get("kind");
      const q = params.get("q")?.toLowerCase();
      const { page, page_size } = pageAsked(request);
      trash.asked.push({ kind, q: params.get("q"), page, page_size });
      // Narrowed as the API narrows: the kind, then the text in the name or the detail.
      const matching = trash.held.filter(
        (item) =>
          (!kind || item.kind === kind) &&
          (!q || [item.name, item.detail].some((field) => field?.toLowerCase().includes(q))),
      );
      return HttpResponse.json(pagedBy(matching, page, page_size));
    }),
  );
  return trash;
}

/**
 * Restores, deletes for good and empties the trash `respondWithTrash` holds, as the API does:
 * a record that isn't there is a 404. Holds what each write named.
 */
export function acceptTrashWrites(trash: FakeTrash) {
  const writes = { restored: [] as string[], deleted: [] as string[], emptied: 0 };
  function take(kind: string, itemId: string): boolean {
    const found = trash.held.find((item) => item.kind === kind && item.id === itemId);
    trash.held = trash.held.filter((item) => item !== found);
    return found !== undefined;
  }
  server.use(
    http.post("*/api/trash/:kind/:itemId/restore", ({ params }) => {
      const [kind, itemId] = [String(params.kind), String(params.itemId)];
      writes.restored.push(`${kind}:${itemId}`);
      if (!take(kind, itemId)) return notFound(`that ${kind} isn't in the trash`);
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete("*/api/trash/:kind/:itemId", ({ params }) => {
      const [kind, itemId] = [String(params.kind), String(params.itemId)];
      writes.deleted.push(`${kind}:${itemId}`);
      if (!take(kind, itemId)) return notFound(`that ${kind} isn't in the trash`);
      return new HttpResponse(null, { status: 204 });
    }),
    http.delete("*/api/trash", () => {
      writes.emptied += 1;
      trash.held = [];
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return writes;
}

export function aRowChange(overrides: Partial<HistoryRowChange> = {}): HistoryRowChange {
  return {
    kind: "part",
    operation: "update",
    label: "4.7 kΩ 1% 0805",
    fields: [{ name: "mpn", before: "RC0805FR-074K7", after: "RC0805FR-074K7L" }],
    ...overrides,
  };
}

export function aChange(overrides: Partial<HistoryChange> = {}): HistoryChange {
  return {
    id: 41,
    occurred_at: "2026-10-01T18:02:00Z",
    actor: "Owner",
    reason: null,
    record: { kind: "part", id: "0199aaaa-0000-7000-8000-0000000000f1", label: "4.7 kΩ 1% 0805" },
    action: "edited",
    rows: [aRowChange()],
    more_rows: 0,
    restorable: true,
    ...overrides,
  };
}

/**
 * One numbered page of ITEMS as every paged endpoint answers it: a page past the end is the
 * last one, an empty list has one empty page, and `page` says which page was served.
 */
export function pagedBy<T>(
  items: readonly T[],
  page: number,
  size: number,
): { items: T[]; total: number; page: number; page_size: number } {
  const served = Math.min(Math.max(page, 1), Math.max(1, Math.ceil(items.length / size)));
  return {
    items: items.slice((served - 1) * size, served * size),
    total: items.length,
    page: served,
    page_size: size,
  };
}

/** The `page` and `page_size` a request's query string asks for, 1 and 50 unless given. */
export function pageAsked(request: Request): { page: number; page_size: number } {
  const params = new URL(request.url).searchParams;
  return {
    page: Number(params.get("page") ?? 1),
    page_size: Number(params.get("page_size") ?? 50),
  };
}

/** Pages CHANGES as the API does: in the order given, by the request's page and page size. */
function pageOf(changes: HistoryChange[], request: Request) {
  const { page, page_size } = pageAsked(request);
  const { items, ...served } = pagedBy(changes, page, page_size);
  return HttpResponse.json({ changes: items, ...served });
}

/** What one read of the activity was narrowed by and which page it asked for. */
export type ActivityAsked = {
  action: string | null;
  kind: string | null;
  q: string | null;
  page: number;
  page_size: number;
};

/**
 * The workspace's activity, every change given, newest first, narrowed as the API narrows it:
 * by what a change did, its record's kind, and its record's name holding the text. Holds what
 * each read asked for.
 */
export function respondWithActivity(
  changes: HistoryChange[] | (() => HistoryChange[]),
): ActivityAsked[] {
  const asked: ActivityAsked[] = [];
  server.use(
    http.get("*/api/history", ({ request }) => {
      const params = new URL(request.url).searchParams;
      const wanted = {
        action: params.get("action"),
        kind: params.get("kind"),
        q: params.get("q"),
        ...pageAsked(request),
      };
      asked.push(wanted);
      const text = wanted.q?.toLowerCase();
      const held = typeof changes === "function" ? changes() : changes;
      const matching = held.filter(
        (change) =>
          (!wanted.action || change.action === wanted.action) &&
          (!wanted.kind || change.record.kind === wanted.kind) &&
          (!text || (change.record.label ?? "").toLowerCase().includes(text)),
      );
      return pageOf(matching, request);
    }),
  );
  return asked;
}

/** Which record's timeline one read asked for, and which page of it. */
export type TimelineAsked = { record: string; page: number; page_size: number };

/** One record's timeline; a record nobody named is a 404, as the API answers. */
export function respondWithTimeline(
  kind: string,
  recordId: string,
  changes: HistoryChange[] | (() => HistoryChange[]),
): TimelineAsked[] {
  const asked: TimelineAsked[] = [];
  server.use(
    http.get("*/api/history/:kind/:recordId", ({ params, request }) => {
      asked.push({
        record: `${String(params.kind)}:${String(params.recordId)}`,
        ...pageAsked(request),
      });
      if (params.kind !== kind || params.recordId !== recordId) {
        return notFound(`that ${String(params.kind)} doesn't exist`);
      }
      return pageOf(typeof changes === "function" ? changes() : changes, request);
    }),
  );
  return asked;
}

/** Restores, answering 204, or refusing with `refuse`'s sentence and status. Holds the ids. */
export function acceptRestores({
  refuse,
  status = 409,
}: {
  refuse?: string;
  status?: number;
} = {}): number[] {
  const restored: number[] = [];
  server.use(
    http.post("*/api/history/changes/:changeId/restore", ({ params }) => {
      restored.push(Number(params.changeId));
      if (refuse !== undefined) return HttpResponse.json({ detail: refuse }, { status });
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return restored;
}
