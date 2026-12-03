import { LogOut, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { BrandLogo } from "../BrandLogo";

export type MasterNavItem = {
  id: string;
  label: string;
  icon: LucideIcon;
  description: string;
  section: "utama" | "wilayah" | "sistem";
  badge?: number;
};

const SECTION_LABELS: Record<MasterNavItem["section"], string> = {
  utama: "OPERASIONAL LMS PKBM",
  wilayah: "WILAYAH & TAMPILAN",
  sistem: "SISTEM & AUDIT",
};

export function MasterNavSidebar({
  items,
  activeId,
  menuOpen,
  onCloseMenu,
  onSelectMenu,
  adminName,
  initials,
  onLogout,
}: {
  items: MasterNavItem[];
  activeId: string;
  menuOpen: boolean;
  onCloseMenu: () => void;
  onSelectMenu: (id: string) => void;
  adminName: string;
  initials: string;
  onLogout: () => void;
}) {
  const sections: MasterNavItem["section"][] = ["utama", "wilayah", "sistem"];

  return (
    <aside id="master-menu" className={`master-sidebar ${menuOpen ? "master-sidebar-open" : ""}`}>
      <div className="flex items-center justify-between gap-3 px-3 pb-5 pt-2">
        <div className="flex items-center gap-3">
          <BrandLogo alt="Logo SIPUT PKBM" className="h-10 w-10 rounded-xl border border-white/15" />
          <div>
            <p className="font-bold tracking-tight text-white">SIPUT PKBM</p>
            <p className="mt-0.5 text-[11px] text-slate-400">MASTER CONSOLE</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMenu}
          aria-label="Tutup menu"
          className="text-slate-300 md:hidden cursor-pointer"
        >
          <X size={20} />
        </button>
      </div>

      <nav aria-label="Menu master admin" className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
        {sections.map((section) => {
          const group = items.filter((item) => item.section === section);
          if (group.length === 0) return null;
          return (
            <div key={section}>
              <p className="px-3 pb-2 text-[10px] font-bold tracking-[0.18em] text-slate-500">
                {SECTION_LABELS[section]}
              </p>
              <div className="space-y-1">
                {group.map((item) => {
                  const Icon = item.icon;
                  const active = activeId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectMenu(item.id)}
                      aria-current={active ? "page" : undefined}
                      className={`master-nav-item justify-between ${active ? "master-nav-active" : ""}`}
                    >
                      <span className="flex min-w-0 items-center gap-3">
                        <Icon size={17} className="shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {typeof item.badge === "number" && item.badge > 0 && (
                        <span className="rounded-md bg-indigo-500/30 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-100">
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="master-profile">
        <span className="master-avatar">{initials}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{adminName}</p>
          <p className="mt-1 text-xs text-slate-400">
            Master Admin <span className="text-emerald-400">●</span> Online
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          aria-label="Keluar"
          title="Keluar"
          className="text-slate-400 hover:text-white cursor-pointer"
        >
          <LogOut size={18} />
        </button>
      </div>
    </aside>
  );
}
