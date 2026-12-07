// apps/admin/components/pandit-applications/ApplicantPhoto.tsx
//
// The photo an applicant sent (from the media bucket), or their initials
// when they sent none.

import Avatar from "../ui/Avatar";

export default function ApplicantPhoto({ name, url, size = 36 }: { name: string; url?: string; size?: number }) {
  if (!url) return <Avatar name={name} size={size} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- applicant photo from the media bucket (S3 / CloudFront)
    <img
      src={url}
      alt={`Photo of ${name}`}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="shrink-0 rounded-full border border-line object-cover"
    />
  );
}
