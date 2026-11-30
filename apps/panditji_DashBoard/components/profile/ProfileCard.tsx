"use client";

// apps/panditji_DashBoard/components/profile/ProfileCard.tsx
//
// Left column of My Profile: photo (with "change photo"), name, Pandit ID,
// account status, how complete the profile is, and the commission facts.
// A new photo is reviewed by Nitya Samagri before it shows to customers.

import { useRef, useState } from "react";
import Avatar from "../ui/Avatar";
import Card from "../ui/Card";
import Icon from "../ui/Icon";
import Skeleton from "../ui/Skeleton";
import StatusBadge from "../ui/StatusBadge";
import { useToast } from "../ui/Toast";
import { uploadPhoto, type Profile } from "../../lib/profile";
import type { PanditMe } from "../../lib/types";
import { formatDate, formatPercent } from "../../lib/format";

const MAX_PHOTO_MB = 5;

interface ProfileCardProps {
  profile?: Profile;
  me?: PanditMe;
  loading?: boolean;
}

export default function ProfileCard({ profile, me, loading = false }: ProfileCardProps) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const name = profile?.name || me?.name || "";

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return toast("Please choose a JPG or PNG photo.", "error");
    if (file.size > MAX_PHOTO_MB * 1024 * 1024) return toast(`Please choose a photo smaller than ${MAX_PHOTO_MB} MB.`, "error");
    setUploading(true);
    try {
      await uploadPhoto(file);
      toast("Photo uploaded · Nitya Samagri will review it");
    } catch (err) {
      toast(err instanceof Error ? err.message : "The photo could not be uploaded. Please try again.", "error");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const status = me?.status;
  const pct = profile?.completeness ?? 0;

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col items-center gap-2.5 py-7 text-center">
        <div className="relative">
          {loading ? (
            <Skeleton className="h-28 w-28 rounded-full" />
          ) : (
            <span className="block rounded-full border-4 border-gold-soft">
              <Avatar name={name} photoUrl={profile?.photoUrl || me?.photoUrl} size={104} />
            </span>
          )}
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            aria-label="Change profile photo"
            className="absolute bottom-0.5 right-0 flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-white bg-gold text-navy disabled:opacity-60"
          >
            <Icon name="camera" size={18} />
          </button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </div>
        <h2 className="mt-1.5 font-display text-2xl font-semibold">{name || <Skeleton className="h-6 w-40" />}</h2>
        <span className="text-slate">
          Pandit ID <b className="text-navy">{me?.panditCode || "—"}</b>
          {me?.city ? ` · ${me.city}` : ""}
        </span>
        <div className="flex flex-wrap justify-center gap-1.5">
          {status === "active" && <StatusBadge tone="paid">Active</StatusBadge>}
          {status === "pending_approval" && <StatusBadge tone="pending">Awaiting approval</StatusBadge>}
          {status === "inactive" && <StatusBadge tone="danger">Inactive</StatusBadge>}
        </div>
        <span className="text-[13px] text-slate">
          {uploading
            ? "Uploading photo…"
            : profile?.photoStatus === "pending"
              ? "New photo under review"
              : profile?.photoStatus === "approved"
                ? "Photo approved"
                : "Add a clear photo of yourself"}
        </span>
      </Card>

      <Card className="flex flex-col gap-3">
        <div className="flex justify-between">
          <span className="text-xs font-semibold uppercase tracking-[0.05em] text-muted">Profile complete</span>
          <b className="num">{loading ? "—" : `${pct}%`}</b>
        </div>
        <div className="h-2.5 overflow-hidden rounded-full bg-mist" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Profile complete">
          <div className="h-full rounded-full bg-gold" style={{ width: `${pct}%` }} />
        </div>
        {profile?.completenessHint && <span className="text-[13px] text-slate">{profile.completenessHint}</span>}
      </Card>

      <Card className="flex flex-col !py-2 text-[13.5px]">
        <div className="flex justify-between gap-3 border-b border-[#EEEFF2] py-2.5">
          <span className="text-slate">Commission rate</span>
          <b className="flex items-center gap-1.5"><Icon name="lock" size={14} />{me ? formatPercent(me.commissionRate) : "—"}</b>
        </div>
        <div className="flex justify-between gap-3 border-b border-[#EEEFF2] py-2.5"><span className="text-slate">Rate set by</span><b>Nitya Samagri admin</b></div>
        <div className="flex justify-between gap-3 border-b border-[#EEEFF2] py-2.5"><span className="text-slate">Partner since</span><b>{formatDate(profile?.partnerSince || me?.joinedAt)}</b></div>
        <div className="flex justify-between gap-3 py-2.5"><span className="text-slate">Sign-in</span><b>OTP only · no password</b></div>
      </Card>
    </div>
  );
}
