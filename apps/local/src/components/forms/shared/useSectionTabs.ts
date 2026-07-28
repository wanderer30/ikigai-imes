"use client";

import { useCallback, useEffect, useState, type RefObject } from "react";
import type { SectionTab } from "@/components/forms/shared/section-tabs.types";

const SCROLL_SPY_OFFSET = 24;

function getOffsetTop(el: HTMLElement, container: HTMLElement): number {
  const elRect = el.getBoundingClientRect();
  const containerRect = container.getBoundingClientRect();
  return elRect.top - containerRect.top + container.scrollTop;
}

export function useSectionTabs(
  tabs: SectionTab[],
  scrollContainerRef: RefObject<HTMLElement | null>,
) {
  const [activeTab, setActiveTab] = useState(tabs[0]?.id ?? "");

  const scrollToSection = useCallback(
    (tabId: string) => {
      const container = scrollContainerRef.current;
      const el = document.getElementById(tabId);
      if (!container || !el) return;

      const top = getOffsetTop(el, container) - SCROLL_SPY_OFFSET;
      container.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      setActiveTab(tabId);
    },
    [scrollContainerRef],
  );

  useEffect(() => {
    if (tabs[0]?.id) {
      setActiveTab(tabs[0].id);
    }
  }, [tabs]);

  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container || tabs.length === 0) return;

    const updateActiveTab = () => {
      const scrollTop = container.scrollTop + SCROLL_SPY_OFFSET;
      let current = tabs[0]!.id;

      for (const tab of tabs) {
        const el = document.getElementById(tab.id);
        if (!el) continue;
        const top = getOffsetTop(el, container);
        if (scrollTop >= top) {
          current = tab.id;
        }
      }

      setActiveTab(current);
    };

    updateActiveTab();
    container.addEventListener("scroll", updateActiveTab, { passive: true });
    return () => container.removeEventListener("scroll", updateActiveTab);
  }, [tabs, scrollContainerRef]);

  return { activeTab, scrollToSection };
}
