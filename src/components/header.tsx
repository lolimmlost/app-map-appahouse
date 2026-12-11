import { useState } from "react";
import { UserButton } from "@daveyplate/better-auth-ui";
import { Link } from "@tanstack/react-router";
import { Map, Settings, Tags, Layers, Menu, Plug, LayoutGrid, BarChart3, Activity, Key } from "lucide-react";
import { ModeToggle } from "./mode-toggle";
import { Button } from "./ui/button";
import { CommandPalette } from "./command-palette";
import { AppaHouseMark, WhatsNew } from "./whats-new";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "./ui/sheet";

export function Header() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navItems = [
    { to: "/", icon: Layers, label: "Dashboard" },
    { to: "/apps", icon: LayoutGrid, label: "Apps" },
    { to: "/categories", icon: Tags, label: "Categories" },
    { to: "/analytics", icon: BarChart3, label: "Analytics" },
    { to: "/status-pages", icon: Activity, label: "Status Pages" },
    { to: "/integrations", icon: Plug, label: "Integrations" },
    { to: "/api-keys", icon: Key, label: "API Keys" },
    { to: "/settings", icon: Settings, label: "Settings" },
  ];

  const handleNavClick = () => {
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-50 flex h-14 justify-between border-b border-glass-border bg-[var(--glass-bg)] px-safe-or-4 backdrop-blur-[22px] backdrop-saturate-150 md:px-safe-or-6">
      <div className="flex items-center gap-4 md:gap-6">
        {/* Mobile hamburger menu */}
        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="md:hidden h-11 w-11">
              <Menu className="h-6 w-6" />
              <span className="sr-only">Open menu</span>
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-[280px] sm:w-[320px]">
            <SheetHeader>
              <SheetTitle className="flex items-center gap-2 font-display text-lg font-extrabold tracking-tight">
                <Map className="h-5 w-5 text-primary" />
                App Map
              </SheetTitle>
            </SheetHeader>
            <nav className="mt-6 flex flex-col gap-1 px-2">
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={handleNavClick}
                  activeOptions={{ exact: item.to === "/" }}
                  className="flex items-center gap-3 rounded-xl px-4 py-3 text-[15px] font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.06] hover:text-foreground data-[status=active]:bg-primary/15 data-[status=active]:text-primary"
                >
                  <item.icon className="h-5 w-5" />
                  {item.label}
                </Link>
              ))}
            </nav>
          </SheetContent>
        </Sheet>

        <Link to="/" className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-xl glass-flat text-primary">
            <Map className="h-4 w-4" />
          </span>
          <span className="hidden font-display text-[17px] font-extrabold tracking-tight sm:inline">App Map</span>
          <AppaHouseMark className="hidden sm:block" />
        </Link>

        {/* Desktop nav - responsive: hidden on mobile, icons on md-lg, full labels on xl */}
        <nav className="hidden md:flex items-center gap-0.5 xl:gap-1">
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              title={item.label}
              activeOptions={{ exact: item.to === "/" }}
              className="inline-flex h-8 w-8 items-center justify-center gap-2 rounded-full text-[13px] font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.07] hover:text-foreground data-[status=active]:bg-primary/15 data-[status=active]:text-primary xl:h-9 xl:w-auto xl:px-3.5"
            >
              <item.icon className="h-4 w-4" />
              <span className="hidden xl:inline">{item.label}</span>
            </Link>
          ))}
        </nav>
      </div>

      <div className="flex items-center gap-3 sm:gap-2">
        <WhatsNew />
        <CommandPalette />
        <ModeToggle />
        <UserButton size="icon" />
      </div>
    </header>
  );
}
