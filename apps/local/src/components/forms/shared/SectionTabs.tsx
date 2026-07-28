"use client";

import type { SectionTab } from "@/components/forms/shared/section-tabs.types";
import { cn } from "@/lib/utils";

interface SectionTabsProps {
  tabs: SectionTab[];
  activeTab: string;
  onTabClick: (tabId: string) => void;
}

export function SectionTabs({ tabs, activeTab, onTabClick }: SectionTabsProps) {
  return (
    <div
      className={cn(
        "no-print z-40 flex gap-2 overflow-x-auto border-b border-gray-200 bg-white px-4 py-2 dark:border-gray-700 dark:bg-gray-900",
        "[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
      )}
    >
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabClick(tab.id)}
            className={cn(
              "cursor-pointer whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition-colors duration-150",
              isActive
                ? "bg-blue-600 text-white"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700",
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
