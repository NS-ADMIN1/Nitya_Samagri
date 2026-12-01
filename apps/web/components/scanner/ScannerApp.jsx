"use client";

// components/scanner/ScannerApp.jsx — the AI list scanner, start to finish
// (the page at /scan-list):
//
//   start → (photo) preview → scanning → review → sizes → brands → summary
//         → (typed) type ────┘
//
// The scan itself is done by the cart_scanner service (lib/scannerApi.ts):
// the AI reads the names; every product, size, price and stock shown comes
// from the store. The list in progress is saved on this device
// (lib/scannerStore.ts) and adding to the cart never clears it. The rules of
// the steps are in lib/scannerFlow.js.

import { useEffect, useRef, useState } from "react";
import { getStoredUser, isLoggedIn } from "../../lib/auth";
import { useCartStore } from "../../lib/cartStore";
import { scanPhoto, scanText } from "../../lib/scannerApi";
import { cartInputs, notReadyItems, readyItems, withCartResults } from "../../lib/scannerFlow";
import { PhotoError, prepareUpload, rotateQuarter } from "../../lib/scannerImage";
import { listFor, useScannerStore } from "../../lib/scannerStore";
import Icon from "../ui/Icon";
import AddedSheet from "./AddedSheet";
import BrandStep from "./BrandStep";
import ListAside from "./ListAside";
import ListReview from "./ListReview";
import PhotoPreview from "./PhotoPreview";
import ScannerNotice from "./ScannerNotice";
import ScanProgress from "./ScanProgress";
import ScanStart from "./ScanStart";
import ShoppingSummary from "./ShoppingSummary";
import SizeStep from "./SizeStep";
import TypeListForm from "./TypeListForm";

const STEP_ORDER = ["review", "sizes", "brands", "summary"];
const STEP_NAMES = { review: "Check your list", sizes: "Choose sizes", brands: "Brands & prices", summary: "Your shopping list" };

export default function ScannerApp() {
  const [mounted, setMounted] = useState(false);
  const [userId, setUserId] = useState(null);

  const stored = useScannerStore((s) => s.list);
  const startList = useScannerStore((s) => s.start);
  const update = useScannerStore((s) => s.update);
  const setItems = useScannerStore((s) => s.setItems);
  const setStep = useScannerStore((s) => s.setStep);
  const reset = useScannerStore((s) => s.reset);
  const addItems = useCartStore((s) => s.addItems);
  const list = listFor(stored, userId);

  const [phase, setPhase] = useState("start"); // start | type | preview | scanning | list
  const [prepared, setPrepared] = useState(null); // the photo or PDF to send
  const [previewUrl, setPreviewUrl] = useState(null);
  const [notice, setNotice] = useState(null); // { code, message }
  const [busy, setBusy] = useState(false);
  const [typedScan, setTypedScan] = useState(false);
  const [focusId, setFocusId] = useState(null); // the item a step should open at
  const [added, setAdded] = useState(null); // { outcome, sent } after adding to the cart
  const abortRef = useRef(null);
  const lastTextRef = useRef("");

  // Login and the saved list live in localStorage: read them after mount.
  useEffect(() => {
    setMounted(true);
    setUserId(isLoggedIn() ? getStoredUser()?.id || "signed-in" : null);
  }, []);

  useEffect(() => {
    if (!prepared || prepared.kind !== "image") {
      setPreviewUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(prepared.blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [prepared]);

  useEffect(() => {
    if (mounted) window.scrollTo({ top: 0 });
  }, [mounted, phase, list?.step]);

  // ── getting the list ─────────────────────────────────────────────────────
  const pick = async (file) => {
    setNotice(null);
    setBusy(true);
    try {
      setPrepared(await prepareUpload(file));
      setPhase("preview");
    } catch (err) {
      setNotice({ code: "photo", message: err instanceof PhotoError ? err.message : "This photo can't be used. Please try another." });
    } finally {
      setBusy(false);
    }
  };

  const finish = (res, typed) => {
    if (res.ok && !res.data.empty) {
      startList(res.data, userId);
      setPrepared(null);
      setFocusId(null);
      setPhase("list");
      return;
    }
    if (!res.ok && res.code === "cancelled") {
      setPhase(typed ? "type" : "preview");
      return;
    }
    setNotice(
      res.ok
        ? { code: "empty", message: typed ? "We couldn't find any items. Please type one item per line." : "Is this a shopping list? Try another photo, or type the items." }
        : { code: res.code, message: res.message }
    );
    setPhase(typed ? "type" : prepared ? "preview" : "start");
  };

  const scan = async () => {
    if (!prepared) return;
    setNotice(null);
    setTypedScan(false);
    setPhase("scanning");
    abortRef.current = new AbortController();
    const res = await scanPhoto(prepared.blob, prepared.name, abortRef.current.signal);
    abortRef.current = null;
    finish(res, false);
  };

  const scanTyped = async (text) => {
    lastTextRef.current = text;
    setNotice(null);
    setTypedScan(true);
    setPhase("scanning");
    abortRef.current = new AbortController();
    const res = await scanText(text, abortRef.current.signal);
    abortRef.current = null;
    finish(res, true);
  };

  const rotate = async () => {
    setBusy(true);
    try {
      setPrepared(await rotateQuarter(prepared));
    } finally {
      setBusy(false);
    }
  };

  const noticeView = notice && (
    <ScannerNotice
      code={notice.code}
      message={notice.message}
      onRetake={() => {
        setNotice(null);
        setPrepared(null);
        setPhase("start");
      }}
      onType={() => {
        setNotice(null);
        setPhase("type");
      }}
      onRetry={() => {
        if (phase === "type" && lastTextRef.current) scanTyped(lastTextRef.current);
        else if (prepared) scan();
        else setNotice(null);
      }}
      onDismiss={() => setNotice(null)}
    />
  );

  // ── working through the list ────────────────────────────────────────────
  const goStep = (step, itemId = null) => {
    setFocusId(itemId);
    setNotice(null);
    setStep(step);
  };

  const addToCart = async (targets) => {
    setBusy(true);
    setNotice(null);
    const outcome = await addItems(cartInputs(targets));
    setBusy(false);
    if (!outcome.ok) {
      setNotice({ code: "cart", message: outcome.message });
      return;
    }
    setItems(withCartResults(list.items, targets, outcome.results));
    setAdded({ outcome, sent: targets });
  };

  if (!mounted) {
    return <div className="site-container py-16 text-center text-sm text-slate">Loading…</div>;
  }

  if (phase === "list" && list) {
    const step = list.step;
    const index = STEP_ORDER.indexOf(step);
    const back = () => (index === 0 ? setPhase("start") : goStep(STEP_ORDER[index - 1]));

    return (
      <>
        <div className="site-container flex items-center justify-between py-2 md:hidden">
          <button type="button" onClick={back} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold">
            <Icon name="chevronLeft" size={18} />
            Back
          </button>
          <span className="text-[13px] text-slate">
            Step {index + 1} of 4 · {STEP_NAMES[step]}
          </span>
        </div>

        <div className="site-container flex gap-8 pb-8 md:py-8">
          <ListAside list={list} step={step} onStep={(s) => goStep(s)} />
          <div className="flex min-w-0 max-w-[760px] flex-1 flex-col gap-4">
            {notice && (
              <p role="alert" className="rounded border border-danger bg-white p-3 text-sm font-semibold text-danger">
                {notice.message}
              </p>
            )}
            {step === "review" && (
              <ListReview
                list={list}
                onUpdate={update}
                onAddItem={(item) => setItems([...list.items, item])}
                onNext={() => goStep("sizes")}
                onRescan={() => setPhase("start")}
              />
            )}
            {step === "sizes" && (
              <SizeStep
                key={focusId || "sizes"}
                items={list.items}
                startAt={focusId}
                onUpdate={update}
                onBack={() => goStep("review")}
                onDone={() => goStep("brands")}
              />
            )}
            {step === "brands" && (
              <BrandStep
                key={focusId || "brands"}
                items={list.items}
                startAt={focusId}
                onUpdate={update}
                onBack={() => goStep("sizes")}
                onDone={() => goStep("summary")}
                onEditSize={(id) => goStep("sizes", id)}
              />
            )}
            {step === "summary" && (
              <ShoppingSummary
                items={list.items}
                busy={busy}
                onUpdate={update}
                onEditBrand={(id) => goStep("brands", id)}
                onEditSize={(id) => goStep("sizes", id)}
                onReview={() => goStep("review")}
                onAdd={addToCart}
              />
            )}
          </div>
        </div>

        {added && (
          <AddedSheet
            outcome={added.outcome}
            sent={added.sent}
            remaining={readyItems(list.items).filter((i) => !i.inCart).length + notReadyItems(list.items).length}
            onClose={() => setAdded(null)}
          />
        )}
      </>
    );
  }

  if (phase === "scanning") {
    return <ScanProgress previewUrl={previewUrl} typed={typedScan} onCancel={() => abortRef.current?.abort()} />;
  }

  if (phase === "preview" && prepared) {
    return (
      <PhotoPreview
        prepared={prepared}
        previewUrl={previewUrl}
        busy={busy}
        notice={noticeView}
        onScan={scan}
        onRotate={rotate}
        onPick={pick}
        onBack={() => {
          setNotice(null);
          setPrepared(null);
          setPhase("start");
        }}
      />
    );
  }

  if (phase === "type") {
    return (
      <TypeListForm
        notice={noticeView}
        onSubmit={scanTyped}
        onBack={() => {
          setNotice(null);
          setPhase("start");
        }}
      />
    );
  }

  return (
    <ScanStart
      loggedIn={Boolean(userId)}
      saved={list}
      notice={noticeView}
      onPick={pick}
      onType={() => {
        setNotice(null);
        setPhase("type");
      }}
      onResume={() => setPhase("list")}
      onStartOver={() => reset()}
    />
  );
}
