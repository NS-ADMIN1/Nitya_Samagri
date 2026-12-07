"use client";

// apps/panditji_DashBoard/components/register/PhotoPicker.tsx
//
// Optional photo for the registration form: take one or choose one, see it,
// change or remove it. JPG, PNG or WebP up to 5 MB (the backend checks the
// file itself again). It is only sent with the form, and the team checks it
// before it is shown anywhere.

import { useEffect, useMemo, useRef } from "react";
import Button from "../ui/Button";
import Icon from "../ui/Icon";
import { PHOTO_TYPES } from "../../lib/register";
import type { RegisterText } from "../../lib/registerText";

interface PhotoPickerProps {
  t: RegisterText;
  file: File | null;
  onChange: (file: File | null) => void;
  error?: string;
  /** A photo had been chosen before the page reloaded; it must be chosen again. */
  chooseAgain?: boolean;
}

export default function PhotoPicker({ t, file, onChange, error, chooseAgain }: PhotoPickerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-[1.5px] border-dashed border-saffron-line bg-saffron-soft text-saffron-ink">
          {preview ? (
            // A local preview (blob: address), so next/image is not needed here.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview} alt="" className="h-full w-full object-cover" />
          ) : (
            <Icon name="user" size={32} strokeWidth={1.6} />
          )}
        </div>
        <div className="flex min-w-[200px] flex-1 flex-col gap-1">
          <span className="text-[13px] font-semibold text-navy">
            {t.photo} <span className="font-normal text-muted">{t.optional}</span>
          </span>
          <span className="text-[12.5px] leading-relaxed text-muted">{t.photoHint}</span>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" icon="camera" onClick={() => inputRef.current?.click()}>
            {file ? t.changePhoto : t.addPhoto}
          </Button>
          {file && (
            <Button variant="quiet" onClick={() => onChange(null)}>
              {t.removePhoto}
            </Button>
          )}
        </div>
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={PHOTO_TYPES.join(",")}
        className="hidden"
        aria-hidden
        tabIndex={-1}
        onChange={(e) => {
          onChange(e.target.files?.[0] ?? null);
          e.target.value = ""; // the same photo can be chosen again after removing it
        }}
      />
      {error && <span role="alert" className="text-[12.5px] font-medium text-danger">{error}</span>}
      {!error && chooseAgain && !file && <span className="text-[12.5px] font-medium text-saffron-ink">{t.photoAgain}</span>}
    </div>
  );
}
