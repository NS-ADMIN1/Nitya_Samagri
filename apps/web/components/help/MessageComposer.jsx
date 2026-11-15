"use client";

// components/help/MessageComposer.jsx — the text box, photo button and send
// button at the bottom of the chat. Photos help with damaged or wrong items.

import { useRef, useState } from "react";
import { MAX_PHOTO_BYTES } from "../../lib/chatApi";
import { useChatStore } from "../../lib/chatStore";
import Icon from "../ui/Icon";

const MAX_LENGTH = 2000;
const PHOTO_TYPES = "image/jpeg,image/png,image/webp";

export default function MessageComposer() {
  const send = useChatStore((s) => s.send);
  const attachPhoto = useChatStore((s) => s.attachPhoto);
  const busy = useChatStore((s) => s.busy);
  const [text, setText] = useState("");
  const [photoError, setPhotoError] = useState("");
  const fileRef = useRef(null);

  const submit = async (e) => {
    e.preventDefault();
    if (busy || !text.trim()) return;
    const sent = text;
    setText("");
    const ok = await send(sent);
    if (!ok) setText(sent); // keep what they wrote so they can retry
  };

  const onPhoto = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // allow picking the same file again
    if (!file) return;
    setPhotoError("");
    if (!PHOTO_TYPES.split(",").includes(file.type)) {
      setPhotoError("Please choose a JPG, PNG or WebP photo.");
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      setPhotoError("That photo is too large. Please choose one under 5 MB.");
      return;
    }
    await attachPhoto(file);
  };

  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-1.5 border-t border-line bg-white px-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2.5 md:pb-3"
    >
      <div className="flex items-center gap-2">
        <input
          ref={fileRef}
          id="help-chat-photo"
          type="file"
          accept={PHOTO_TYPES}
          onChange={onPhoto}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          aria-label="Add a photo"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-mist text-navy hover:bg-line disabled:opacity-50"
        >
          <Icon name="camera" size={20} strokeWidth={2} />
        </button>
        <label htmlFor="help-chat-message" className="sr-only">
          Type your message
        </label>
        <input
          id="help-chat-message"
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX_LENGTH}
          autoComplete="off"
          placeholder="Type your message"
          className="h-11 min-w-0 flex-1 rounded-full border border-line bg-offwhite px-4 text-[15px] text-navy placeholder:text-slate focus:border-navy focus:outline-none"
        />
        <button
          type="submit"
          disabled={busy || !text.trim()}
          aria-label="Send message"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold text-navy hover:bg-gold-dark disabled:opacity-50"
        >
          <Icon name="send" size={20} strokeWidth={2} />
        </button>
      </div>
      {photoError ? (
        <p role="alert" className="text-center text-xs text-danger">
          {photoError}
        </p>
      ) : (
        <p className="text-center text-[11px] text-slate">Add a photo for damaged or wrong items</p>
      )}
    </form>
  );
}
