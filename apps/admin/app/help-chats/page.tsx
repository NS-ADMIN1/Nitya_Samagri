"use client";

// apps/admin/app/help-chats/page.tsx
//
// Help chats: customer conversations from the storefront's help chat that
// the assistant handed to the team (or that staff want to follow).
// Desktop: list | conversation | customer & order. Smaller screens show the
// list first and the open chat in its place, with a back button.
// ?open=<chatId> opens one chat directly.

import { useCallback, useEffect, useState } from "react";
import AdminShell from "../../components/layout/AdminShell";
import ChatConversation from "../../components/help-chats/ChatConversation";
import ChatList from "../../components/help-chats/ChatList";
import CustomerOrderPanel from "../../components/help-chats/CustomerOrderPanel";
import Card from "../../components/ui/Card";
import Notice, { errorMessage } from "../../components/ui/Notice";
import Pager from "../../components/ui/Pager";
import SearchInput from "../../components/ui/SearchInput";
import Tabs, { type TabItem } from "../../components/ui/Tabs";
import { getAdminSession, type AdminUser } from "../../lib/adminAuth";
import { formatCount } from "../../lib/format";
import { canUseHelpChats, useChatDetail, useInbox, type InboxView } from "../../lib/helpChats";

const LIMIT = 25;

export default function HelpChatsPage() {
  const [user, setUser] = useState<AdminUser | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<InboxView>("open");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState(""); // `search`, applied after a short pause
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  // The session and ?open= are only known in the browser.
  useEffect(() => {
    setUser(getAdminSession()?.user);
    const open = new URLSearchParams(window.location.search).get("open");
    if (open) setOpenId(open);
    setReady(true);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const allowed = canUseHelpChats(user?.role);
  const inbox = useInbox({ view, q: query || undefined, page, limit: LIMIT }, allowed);
  const detail = useChatDetail(allowed ? openId : null);

  const chats = inbox.data?.conversations || [];
  const counts = inbox.data?.counts;
  const total = inbox.data?.pagination.total || 0;

  const refresh = useCallback(() => {
    detail.mutate();
    inbox.mutate();
  }, [detail, inbox]);

  const tabs: TabItem<InboxView>[] = [
    { id: "open", label: "Open", count: counts?.open },
    { id: "mine", label: "Mine", count: counts?.mine },
    { id: "solved", label: "Solved" },
  ];

  if (ready && !allowed) {
    return (
      <AdminShell title="Help chats">
        <Notice tone="warning">Your role does not have access to Help chats. Ask a Super Admin if you need it.</Notice>
      </AdminShell>
    );
  }

  return (
    <AdminShell
      title="Help chats"
      subtitle={counts?.open ? `${formatCount(counts.open)} open` : "Customer questions from the storefront chat"}
    >
      <Tabs
        label="Filter help chats"
        items={tabs}
        value={view}
        onChange={(id) => {
          setView(id);
          setPage(1);
        }}
      />

      <div className="flex flex-col items-start gap-5 xl:flex-row">
        <div className={`w-full min-w-0 xl:w-[340px] xl:shrink-0 ${openId ? "max-xl:hidden" : ""}`}>
          <Card padded={false}>
            <div className="px-4 pb-3.5 pt-4">
              <SearchInput value={search} onChange={setSearch} placeholder="Search by name, phone, order or ref" />
            </div>
            {inbox.error ? (
              <div className="px-4 pb-4">
                <Notice tone="error">{errorMessage(inbox.error, "help chats")}</Notice>
              </div>
            ) : (
              <>
                <ChatList
                  chats={chats}
                  loading={inbox.isLoading}
                  selectedId={openId}
                  onOpen={(chat) => setOpenId(chat.id)}
                  emptyText={
                    query
                      ? `No chats match "${query}"`
                      : view === "mine"
                        ? "No chats assigned to you"
                        : view === "solved"
                          ? "No solved chats yet"
                          : "No open chats — all caught up"
                  }
                />
                <Pager page={page} limit={LIMIT} total={total} onPage={setPage} />
              </>
            )}
          </Card>
        </div>

        {openId && (
          <div className="flex w-full min-w-0 flex-1 flex-col gap-5 lg:flex-row lg:items-start">
            {detail.error ? (
              <div className="w-full">
                <Notice tone="error">{errorMessage(detail.error, "this chat")}</Notice>
              </div>
            ) : !detail.data ? (
              <p className="text-sm text-slate">Loading chat…</p>
            ) : (
              <>
                <ChatConversation detail={detail.data} myId={user?.id} onChanged={refresh} onBack={() => setOpenId(null)} />
                <aside aria-label="Customer and order" className="w-full min-w-0 lg:w-[300px] lg:shrink-0">
                  <CustomerOrderPanel detail={detail.data} onChanged={refresh} />
                </aside>
              </>
            )}
          </div>
        )}

        {!openId && (
          <div className="hidden min-h-[320px] flex-1 items-center justify-center rounded-[14px] border border-dashed border-line text-sm text-slate xl:flex">
            Pick a chat from the list to read and reply.
          </div>
        )}
      </div>
    </AdminShell>
  );
}
