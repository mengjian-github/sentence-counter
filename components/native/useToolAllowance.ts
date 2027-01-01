"use client";
import { useRef, useState } from "react";

export function useToolAllowance() {
  const [checking,setChecking] = useState(false);
  const [notice,setNotice] = useState("");
  const current = useRef(0);
  const inFlight = useRef(false);
  function changed() {
    current.current++;
    setNotice("");
  }
  async function check(action: "compare" | "report",documents: number,ready: () => void) {
    if (inFlight.current) return;
    setNotice("");
    if (action === "compare" && documents === 1) {
      ready();
      return;
    }
    inFlight.current = true;
    setChecking(true);
    const before = current.current;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 10000);
    const feature = action === "report" ? "Custom reports" : "Multi-document comparisons";
    const unavailable = "We couldn't verify your plan. Your text is still here. Try again.";
    try {
      const response = await fetch("/api/pay/use-tool", {
        method: "POST", headers: { "Content-Type": "application/json" },
        credentials: "same-origin", cache: "no-store", signal: controller.signal,
        body: JSON.stringify({action,documents})
      });
      const answer = await response.json();
      if (before !== current.current) return;
      if (response.ok && answer?.ok === true) ready();
      else if (answer?.error === "monthly_limit") setNotice("You’ve used all 100 " +
        (action === "report" ? "reports" : "comparisons") + " this month. Your allowance resets on the first day of next month (UTC).");
      else if (answer?.error === "sign_in") setNotice(feature + " require Pro. Sign in with your Pro account to continue.");
      else if (answer?.error === "pro_required") setNotice(feature + " require Pro. Single-document counts are free.");
      else setNotice(unavailable);
    } catch {
      if (before === current.current) setNotice(unavailable);
    } finally {
      window.clearTimeout(timer);
      setChecking(false);
      inFlight.current = false;
    }
  }
  return {checking, notice, check, changed};
}
