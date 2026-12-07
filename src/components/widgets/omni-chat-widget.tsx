import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, ChevronLeft, MessageCircle, Send } from "lucide-react";
import { WidgetContainer } from "./widget-container";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  getOmniChatSession,
  getOmniChatSessions,
  sendOmniChatReply,
  type OmniChatSessionSummary,
} from "@/lib/server/widget-proxy.server";
import type { Widget } from "@/types/database";

interface OmniChatWidgetProps {
  widget: Widget;
  onEdit?: (widget: Widget) => void;
  onDelete?: (widget: Widget) => void;
  onResize?: (widget: Widget, size: "small" | "medium" | "large" | "full") => void;
}

// Same presets as the Omni-Chat dashboard
const QUICK_REPLIES: { label: string; text: string }[] = [
  { label: "Greeting", text: "Hi! How can I help you today?" },
  { label: "On it", text: "Thanks for reaching out! Let me look into that for you." },
  { label: "More info", text: "Could you provide more details about what you're looking for?" },
  { label: "Contact", text: "Feel free to use the contact form for detailed inquiries!" },
  { label: "BRB", text: "I'll get back to you shortly with more information." },
];

function timeAgo(ms: number) {
  const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`;
}

// Visitor closed the page. Replies still reach them if they come back (Omni-Chat resumes the chat).
function isGone(s: OmniChatSessionSummary) {
  return s.online === false;
}

function pagePath(url?: string) {
  if (!url) return "";
  try {
    return new URL(url).pathname || "/";
  } catch {
    return "";
  }
}

export function OmniChatWidget({ widget, onEdit, onDelete, onResize }: OmniChatWidgetProps) {
  const config = widget.config || {};
  const title = config.title || "Omni-Chat";
  const integrationId = widget.integrationId;
  const queryClient = useQueryClient();
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const listEnd = useRef<HTMLDivElement>(null);

  const sessionsQuery = useQuery({
    queryKey: ["omni-chat", integrationId, "sessions"],
    queryFn: () => getOmniChatSessions({ data: { integrationId: integrationId! } }),
    enabled: !!integrationId,
    refetchInterval: 10_000,
    retry: 1,
  });

  const sessionQuery = useQuery({
    queryKey: ["omni-chat", integrationId, "session", openId],
    queryFn: () => getOmniChatSession({ data: { integrationId: integrationId!, sessionId: openId! } }),
    enabled: !!integrationId && !!openId,
    refetchInterval: 4_000,
    retry: 1,
  });

  const reply = useMutation({
    mutationFn: (content: string) =>
      sendOmniChatReply({ data: { integrationId: integrationId!, sessionId: openId!, content } }),
    onSuccess: () => {
      setDraft("");
      queryClient.invalidateQueries({ queryKey: ["omni-chat", integrationId] });
    },
  });

  const messages = sessionQuery.data?.messages ?? [];
  useEffect(() => {
    listEnd.current?.scrollIntoView({ block: "end" });
  }, [messages.length, openId]);

  // A session closed elsewhere disappears from the list: drop back to it
  const sessions = sessionsQuery.data?.sessions ?? [];
  const open = sessions.find((s) => s.id === openId);
  useEffect(() => {
    if (openId && sessionsQuery.isSuccess && !open) setOpenId(null);
  }, [openId, open, sessionsQuery.isSuccess]);

  const waiting = sessionsQuery.data?.waiting ?? 0;

  const send = (text: string) => {
    const content = text.trim();
    if (content && !reply.isPending) reply.mutate(content);
  };

  return (
    <WidgetContainer
      widget={widget}
      title={title}
      icon={<MessageCircle className="h-4 w-4" />}
      isLoading={sessionsQuery.isFetching && !sessionsQuery.data}
      onRefresh={() => queryClient.invalidateQueries({ queryKey: ["omni-chat", integrationId] })}
      onEdit={onEdit}
      onDelete={onDelete}
      onResize={onResize}
      headerActions={
        waiting > 0 ? (
          <Badge className="h-5 px-1.5 text-[11px]" aria-label={`${waiting} waiting for a reply`}>
            {waiting} waiting
          </Badge>
        ) : null
      }
    >
      {!integrationId ? (
        <div className="py-4 text-center text-sm text-muted-foreground">No Omni-Chat integration selected</div>
      ) : sessionsQuery.error ? (
        <div className="py-4 text-center text-sm text-destructive">Can't reach Omni-Chat</div>
      ) : openId && open ? (
        <ConversationView
          session={open}
          messages={messages}
          loading={sessionQuery.isLoading}
          draft={draft}
          setDraft={setDraft}
          onSend={send}
          sending={reply.isPending}
          sendError={reply.error ? "Reply failed" : null}
          onBack={() => setOpenId(null)}
          listEnd={listEnd}
        />
      ) : sessionsQuery.isLoading ? (
        <div className="space-y-2">
          {[0, 1].map((i) => (
            <div key={i} className="h-12 animate-pulse rounded-md bg-muted" />
          ))}
        </div>
      ) : sessions.length === 0 ? (
        <div className="py-4 text-center text-sm text-muted-foreground">No one is chatting right now</div>
      ) : (
        <ul className="-mx-1 space-y-0.5" aria-label="Open chats">
          {sessions.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => setOpenId(s.id)}
                className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-[background-color] duration-150 hover:bg-muted active:scale-[0.99]"
              >
                <span
                  role="img"
                  aria-label={isGone(s) ? "Visitor left" : s.needsResponse ? "Waiting for a reply" : "On the page"}
                  title={isGone(s) ? "Visitor left" : s.needsResponse ? "Waiting for a reply" : "On the page"}
                  className={cn(
                    "h-2 w-2 shrink-0 rounded-full",
                    isGone(s) ? "border border-muted-foreground/60 bg-transparent" : s.needsResponse ? "bg-amber-500" : "bg-emerald-500"
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-1.5">
                    <span className="truncate text-sm font-medium">{s.siteId}</span>
                    <span className="truncate text-xs text-muted-foreground">{pagePath(s.visitor?.pageUrl)}</span>
                  </span>
                  <span className={cn("block truncate text-xs", s.needsResponse && !isGone(s) ? "text-foreground" : "text-muted-foreground")}>
                    {s.lastMessage
                      ? `${s.lastMessage.role === "visitor" ? "" : s.lastMessage.role === "admin" ? "You: " : "AI: "}${s.lastMessage.content}`
                      : "No messages yet"}
                  </span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {isGone(s) ? `left ${timeAgo(s.lastSeenAt ?? s.lastActivity)}` : timeAgo(s.lastActivity)}
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </WidgetContainer>
  );
}

function ConversationView({
  session,
  messages,
  loading,
  draft,
  setDraft,
  onSend,
  sending,
  sendError,
  onBack,
  listEnd,
}: {
  session: OmniChatSessionSummary;
  messages: { id: string; role: string; content: string; timestamp: number }[];
  loading: boolean;
  draft: string;
  setDraft: (v: string) => void;
  onSend: (text: string) => void;
  sending: boolean;
  sendError: string | null;
  onBack: () => void;
  listEnd: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex items-center gap-1.5">
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onBack} aria-label="Back to chats">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="truncate text-sm font-medium">{session.siteId}</span>
        <span className="truncate text-xs text-muted-foreground">{pagePath(session.visitor?.pageUrl)}</span>
        <span className={cn("ml-auto shrink-0 text-xs", isGone(session) ? "text-muted-foreground" : "text-emerald-600 dark:text-emerald-400")}>
          {isGone(session) ? `Left ${timeAgo(session.lastSeenAt ?? session.lastActivity)} ago` : "On the page"}
        </span>
      </div>

      <div className="max-h-64 min-h-24 space-y-1.5 overflow-y-auto pr-1" aria-live="polite">
        {loading && messages.length === 0 ? (
          <div className="h-10 animate-pulse rounded-md bg-muted" />
        ) : (
          messages.map((m) =>
            m.role === "system" ? (
              <div key={m.id} className="text-center text-xs text-muted-foreground">
                {m.content}
              </div>
            ) : (
              <div
                key={m.id}
                className={cn(
                  "max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-1.5 text-sm",
                  m.role === "visitor"
                    ? "rounded-bl-md bg-muted"
                    : m.role === "admin"
                      ? "ml-auto rounded-br-md bg-primary text-primary-foreground"
                      : "ml-auto rounded-br-md border border-primary/30 bg-primary/10"
                )}
              >
                {m.role === "ai" && <span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wide opacity-80">AI</span>}
                {m.content}
              </div>
            )
          )
        )}
        <div ref={listEnd} />
      </div>

      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none]" aria-label="Quick replies">
        {QUICK_REPLIES.map((q) => (
          <Button
            key={q.label}
            type="button"
            variant="secondary"
            size="sm"
            className="h-7 shrink-0 rounded-full px-2.5 text-xs"
            disabled={sending}
            title={q.text}
            onClick={() => onSend(q.text)}
          >
            {q.label}
          </Button>
        ))}
      </div>

      <form
        className="flex gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          onSend(draft);
        }}
      >
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Reply…"
          aria-label="Reply"
          maxLength={2000}
          className="h-9 text-base sm:text-sm"
        />
        <Button type="submit" size="icon" className="h-9 w-9 shrink-0" disabled={sending || !draft.trim()} aria-label="Send">
          <Send className="h-4 w-4" />
        </Button>
      </form>
      {sendError && <div className="text-xs text-destructive">{sendError}</div>}
    </div>
  );
}
