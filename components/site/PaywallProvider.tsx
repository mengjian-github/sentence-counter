"use client";
// PaywallProvider (site's own copy; the platform adds no code to a page)
//
// Server components cannot read client cookies, so a card with an offer and
// limits rendered on the server cannot tell whether this visitor is signed in
// or on a free plan. This component owns that question in the client and renders
// the card the moment the answer arrives:
//
//   - ready   -> /api/pay/plan answered; signed in -> OfferCard (strong, at the
//                result or export), free plan -> the limit the free plan meets
//                as a LimitCard, pro/annual -> nothing (the tool works).
//   - pending -> nothing (no card while we do not know which is true).
//   - error   -> nothing (a broken status endpoint never turns into a sales
//                card on a page that does not know the visitor's plan).
//
// Until /api/pay/plan answers, every visitor sees the free tool and no card, so
// a visitor who cannot pay never meets an offer by accident; the offer arrives
// exactly when the site knows they are on the free plan, which is the rule the
// pricing contract asks for ("the entry offer only to free-plan visitors").

import * as React from "react";
import { OfferCard, LimitCard, offerIsShowable, type PaywallOffer } from "@/components/Paywall";

type PlanResponse =
  | { signedIn: false; plan: "none"; ready: boolean; remaining?: number }
  | { signedIn: true; plan: "free" | "pro" | "pro-annual"; ready: boolean; planLabel?: string; remaining?: number; periodEnd?: string }
  | { error: string };

type Props = {
  offer: PaywallOffer;
  /** The free plan's real allowance for the thing the visitor just hit. */
  limit: { free: number; paid: number; unit: string };
  /** The single line the free plan offers instead ("trim it to the limit"). */
  workaround?: string;
  /** What the result is worth behind this card. */
  title: string;
  bullets: string[];
  /** "result" renders the strong card at the result; "export" at export; "limit" the free-plan limit card. */
  moment: "result" | "export" | "limit";
  /** Which free allowance this card names, when the card shows that limit. */
  limitLabel: string;
  /** Optional experiment marking, forwarded to the card. */
  experiment?: { id: string; variant: string };
  /** Marks the tool root the card belongs to (QA finds the card here). */
  rootId?: string;
};

function isProPlan(plan: string | undefined): boolean {
  return plan === "pro" || plan === "pro-annual" || plan === "paid";
}

export function PaywallProvider(props: Props) {
  const { offer, limit, workaround, title, bullets, moment, limitLabel, experiment, rootId } = props;
  const [state, setState] = React.useState<"pending" | "ready" | "error">("pending");
  const [plan, setPlan] = React.useState<string | null>(null);
  const [signedIn, setSignedIn] = React.useState(false);
  const [remaining, setRemaining] = React.useState<number | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch("/api/pay/plan", { headers: { Accept: "application/json" } });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as PlanResponse;
        if (cancelled) return;
        if ("error" in data) throw new Error(data.error);
        setSignedIn(Boolean(data.signedIn));
        setPlan(data.plan ?? null);
        setRemaining(typeof data.remaining === "number" ? data.remaining : null);
        setState("ready");
      } catch {
        if (!cancelled) setState("error");
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (state !== "ready") return null;
  if (signedIn && isProPlan(plan ?? undefined)) return null;

  // Not signed in, or signed in on the free plan: the tool hit a free allowance.
  // The offer card is the card for a visitor who may buy; the limit card is the
  // one for a visitor who cannot yet. Free-first defers both behind the pricing
  // page, which says the paid plan is coming soon.
  return (
    <div id={rootId} data-paywall-provider="free-plan">
      {moment === "limit" ? (
        <LimitCard
          offer={offer}
          title={title}
          limit={limit}
          freeLabel={limitLabel}
          paidLabel="Pro"
          workaround={workaround}
          experiment={experiment ?? { id: "free-plan", variant: "control" }}
        />
      ) : (
        <OfferCard
          moment={moment}
          offer={offer}
          title={title}
          bullets={bullets}
          workaround={workaround}
          experiment={experiment ?? { id: "free-plan", variant: "control" }}
        />
      )}
      {remaining !== null ? (
        <p className="sc-plan-remaining" data-shipsite-plan data-plan-name={plan ?? "free"}>
          Free plan · {remaining} runs left this month
        </p>
      ) : null}
    </div>
  );
}

/** Re-exported so a page that also renders its own offer card can gate it. */
export { offerIsShowable };
