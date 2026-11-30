"use client";

// apps/web/app/r/[code]/page.tsx — where a Pandit's QR code and link land.
//
//   /r/NSP1042?s=qr   the QR code (the scan is counted)
//   /r/NSP1042        the shared link
//
// The visit is reported from the browser (lib/referral.ts), the code is kept
// on this device if it is valid, and the visitor goes on to the home page.
// A wrong or paused code simply opens the home page.

import { Suspense, useEffect, useRef } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { isLoggedIn } from "../../../lib/auth";
import { recordReferralVisit, saveReferral } from "../../../lib/referral";
import { BRAND } from "../../../lib/theme";

function ReferralLanding() {
  const router = useRouter();
  const params = useParams<{ code: string }>();
  const searchParams = useSearchParams();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return; // once, even in React's development double-run
    started.current = true;

    const code = decodeURIComponent(String(params?.code ?? "")).trim();
    const source = searchParams.get("s") === "qr" ? "qr" : "link";

    (async () => {
      if (code) {
        const result = await recordReferralVisit(code, source);
        // Only a new customer can be referred, so there is nothing to keep for someone already signed in.
        if (result.valid && !isLoggedIn()) saveReferral({ code: result.code, source }, result.keepDays);
      }
      router.replace("/");
    })();
  }, [params, searchParams, router]);

  return <Opening />;
}

function Opening() {
  return (
    <main className="flex min-h-[50vh] flex-col items-center justify-center gap-3 px-6 py-16 text-center">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gold">{BRAND.wordmark}</p>
      <p className="text-lg text-navy" role="status">
        Opening {BRAND.name}…
      </p>
    </main>
  );
}

// useSearchParams needs a Suspense boundary.
export default function ReferralPage() {
  return (
    <Suspense fallback={<Opening />}>
      <ReferralLanding />
    </Suspense>
  );
}
