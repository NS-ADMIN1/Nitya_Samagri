// components/help/topics.js — the help chat's topics, in the order shown.
//
// `id` is what the chatbot service receives (ChatTopic in lib/chatApi.ts).
// `needsOrder` topics ask "Which order is this about?" first.
// `icon` names an entry in components/ui/Icon.jsx.

export const TOPICS = [
  {
    id: "order",
    title: "Track my order",
    hint: "Where is it, when will it arrive",
    icon: "truck",
    needsOrder: true,
  },
  {
    id: "return",
    title: "Return or replace an item",
    hint: "Damaged, wrong or missing item",
    icon: "box",
    needsOrder: true,
  },
  {
    id: "payment",
    title: "Payment or refund",
    hint: "Money deducted, refund status",
    icon: "card",
    needsOrder: true,
  },
  {
    id: "product",
    title: "Product or pooja question",
    hint: "Which item, how to use, kits",
    icon: "diya",
    needsOrder: false,
  },
  {
    id: "other",
    title: "Something else",
    hint: "Write to us in your own words",
    icon: "chat",
    needsOrder: false,
  },
];

// Shown under "Prefer to talk to us directly?" — e.g. "Mon–Sat, 9 am – 7 pm".
// Left empty until the real hours are confirmed; the line is hidden while empty.
export const SUPPORT_HOURS = "";

export function topicTitle(id) {
  return TOPICS.find((t) => t.id === id)?.title || "Help";
}
