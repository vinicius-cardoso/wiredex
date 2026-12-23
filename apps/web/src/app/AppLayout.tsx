import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useCurrentUser } from "../features/auth/auth";
import { UserMenu } from "../features/auth/UserMenu";
import { useCategoryTabs } from "../features/catalog/catalog";
import { QuickAddProvider, useQuickAdd } from "../features/inventory/intake/QuickAddProvider";
import { isMac, PaletteProvider, usePalette } from "../features/palette/PaletteProvider";
import { VersionBadge } from "../features/system/VersionBadge";
import { TourProvider } from "../features/tour/TourProvider";
import { LanguageSwitcher } from "../shared/i18n/LanguageSwitcher";
import { ThemeSwitcher } from "../shared/theme/ThemeSwitcher";
import { iconButton, PlusIcon, SearchIcon } from "../shared/ui/icons";
import { Logo } from "./Logo";

const navLink =
  "rounded-md px-2 py-1.5 text-muted hover:bg-surface-2 data-[status=active]:bg-surface-2 data-[status=active]:font-semibold data-[status=active]:text-primary";

export function AppLayout() {
  const { t } = useTranslation();
  const { data: user } = useCurrentUser();

  return (
    // Quick-add and the palette are for the signed-in app only: nobody signed in, no buttons,
    // no Alt+N and no Ctrl+K. The palette sits inside quick-add, so its command can open it.
    <QuickAddProvider enabled={Boolean(user)}>
      {/* The tour is above the palette, whose command starts it and whose opening it ticks. */}
      <TourProvider enabled={Boolean(user)} guest={Boolean(user?.expires_at)}>
        <PaletteProvider enabled={Boolean(user)}>
          {/* On a laptop the shell is the screen: the header and footer stay put and only the
            main area scrolls, so a list can take exactly the height that is left. Main is
            positioned so the visually hidden texts far down a tall page (a table's caption, a
            file input), which are placed absolutely, scroll and clip with it; unpositioned,
            they stretched the document and left the footer mid-screen over an empty band.
            The middle row's minimum is 0 and the shell clips rather than hides its overflow,
            so nothing can grow it past the screen and focus can never scroll it. The one
            column is never wider than the screen, whatever a table's own width: a wide table
            scrolls inside its frame, and on a phone the page never scrolls sideways. Header,
            page and footer start at the left edge behind one small gutter and take the full
            width: a centred column left an empty band beside it on a wide screen. */}
          <div className="grid min-h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] lg:h-dvh lg:overflow-clip">
            <header className="border-b border-border bg-surface">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 lg:px-5">
                <Link to="/" className="flex items-center gap-2 font-display text-lg font-bold">
                  <Logo />
                  {t("app.name")}
                </Link>
                {user && (
                  <nav aria-label={t("nav.label")} className="flex flex-wrap gap-0.5 text-sm">
                    <Link to="/" className={navLink}>
                      {t("nav.dashboard")}
                    </Link>
                    <PartsLinks />
                    <Link to="/reorder" className={navLink}>
                      {t("nav.reorder")}
                    </Link>
                    <Link to="/categories" className={navLink}>
                      {t("nav.categories")}
                    </Link>
                    <Link to="/locations" data-tour="nav-locations" className={navLink}>
                      {t("nav.locations")}
                    </Link>
                    <Link to="/units" data-tour="nav-units" className={navLink}>
                      {t("nav.units")}
                    </Link>
                    <Link to="/projects" data-tour="nav-projects" className={navLink}>
                      {t("nav.projects")}
                    </Link>
                    <Link to="/firmware" data-tour="nav-firmware" className={navLink}>
                      {t("nav.firmware")}
                    </Link>
                    <Link to="/activity" data-tour="nav-activity" className={navLink}>
                      {t("nav.activity")}
                    </Link>
                    {/* Last: where a deleted record waits, one click from anywhere (16's 9.2). */}
                    <Link to="/trash" className={navLink}>
                      {t("nav.trash")}
                    </Link>
                  </nav>
                )}
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  {user && <SearchButton />}
                  {user && <QuickAddButton />}
                  <ThemeSwitcher />
                  <LanguageSwitcher />
                  {user && <UserMenu user={user} />}
                </div>
              </div>
            </header>

            <main className="lg:relative lg:min-h-0 lg:overflow-y-auto">
              <div className="px-4 py-5 lg:h-full lg:px-5">
                <Outlet />
              </div>
            </main>

            <footer className="border-t border-border">
              <div className="px-4 py-1.5 lg:px-5">
                <VersionBadge />
              </div>
            </footer>
          </div>
        </PaletteProvider>
      </TourProvider>
    </QuickAddProvider>
  );
}

/**
 * Parts, then one entry per category the owner made a tab: the parts list narrowed to it and
 * everything under it. Only one of them is ever the current page, so on a tab Parts steps back,
 * and it stays the current one for any other category picked in the filters.
 */
function PartsLinks() {
  const { t } = useTranslation();
  const tabs = useCategoryTabs();
  const category = useRouterState({
    select: ({ location }) =>
      location.pathname === "/parts" ? (location.search as { category?: string }).category : null,
  });
  const onTab = tabs.some((tab) => tab.id === category);

  return (
    <>
      <Link
        to="/parts"
        search={{}}
        activeOptions={{ exact: onTab }}
        data-tour="nav-parts"
        className={navLink}
      >
        {t("nav.parts")}
      </Link>
      {tabs.map((tab) => (
        <Link key={tab.id} to="/parts" search={{ category: tab.id }} className={navLink}>
          {tab.name}
        </Link>
      ))}
    </>
  );
}

/**
 * The palette from every page (19's requirement 3.2), as an icon so the header stays on one
 * line. The chord, Ctrl K or ⌘ K as the platform has it, is in the tooltip and announced
 * through `aria-keyshortcuts`, so it stays out of the button's name.
 */
function SearchButton() {
  const { t } = useTranslation();
  const palette = usePalette();
  const chord = t(isMac() ? "palette.shortcutMac" : "palette.shortcut");

  return (
    <button
      type="button"
      aria-label={t("palette.open")}
      aria-keyshortcuts="Control+K Meta+K"
      title={`${t("palette.open")} (${chord})`}
      onClick={() => palette.open()}
      data-tour="search"
      className={iconButton}
    >
      <SearchIcon />
    </button>
  );
}

/**
 * Quick-add from every page (requirement 2.1), as a plus in the primary colour. The shortcut
 * is in the tooltip and announced through `aria-keyshortcuts`, so it stays out of the
 * button's name.
 */
function QuickAddButton() {
  const { t } = useTranslation();
  const quickAdd = useQuickAdd();

  return (
    <button
      type="button"
      aria-label={t("inventory.quickAdd.open")}
      aria-keyshortcuts="Alt+N"
      title={`${t("inventory.quickAdd.open")} (${t("inventory.quickAdd.shortcut")})`}
      onClick={() => quickAdd.open()}
      data-tour="quick-add"
      className="inline-flex h-8 min-w-8 items-center justify-center rounded-md bg-primary text-on-primary hover:opacity-90"
    >
      <PlusIcon />
    </button>
  );
}
