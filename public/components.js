/*
 * Local React adapters of the shadcn/ui Card, Badge, Button, Input and Table
 * patterns (MIT). Semantic slots are styled with the desk's CSS tokens.
 * https://ui.shadcn.com/docs/components
 */
"use strict";
window.deskUI = (() => {
  const { createElement: h, forwardRef } = React;
  const slot = (tag, name) => forwardRef(({ className = "", ...props }, ref) =>
    h(tag, { ref, "data-slot": name, className: [name, className].filter(Boolean).join(" "), ...props }));
  const TableElement = slot("table", "table");
  const ButtonElement = slot("button", "button");
  return {
    Field: slot("div", "field"),
    Label: slot("label", "label"),
    Item: slot("div", "item"),
    Pagination: slot("nav", "pagination"),
    NavigationMenu: slot("nav", "navigation-menu"),
    Menubar: slot("div", "desk-menubar"),
    Drawer: slot("dialog", "drawer"),
    Popover: slot("div", "desk-popover"),
    MessageScroller: slot("div", "message-scroller"),
    // Slots for the shadcn AI Elements Chat composition.
    // https://ui.shadcn.com/docs/ai-elements/radix/chat
    Message: slot("article", "chat-message"),
    Bubble: slot("div", "chat-bubble"),
    PromptInput: slot("form", "chat-prompt"),
    Toast: slot("div", "desk-toast"),
    Spinner: (props) => h("span", { className: "desk-spinner", "aria-hidden": true, ...props }),
    Marker: (props) => h("span", { className: "mini-dot", "aria-hidden": true, ...props }),
    Direction: ({ action }) => h("span", { className: action === "BUY" ? "up" : action === "SELL" ? "negative" : "" },
      action === "BUY" ? "↑ Buy" : action === "SELL" ? "↓ Sell" : action),
    ThemeSwitcher: ({ value, onChange }) => h("div", { className: "kibo-theme", role: "group", "aria-label": "Appearance" },
      [["light", "☀"], ["dark", "☾"], ["system", "◫"]].map(([mode, icon]) =>
        h("button", { type: "button", key: mode, title: mode, "aria-label": mode + " theme",
          "aria-pressed": mode === value, onClick: () => onChange(mode) }, icon))),
    Status: ({ status, children }) => h("span", { className: "kibo-status", "data-status": status },
      h("span", { className: "kibo-status-dot", "aria-hidden": true }), children),
    Card: slot("section", "card"),
    CardHeader: slot("div", "card-header"),
    CardTitle: slot("h2", "card-title"),
    CardDescription: slot("p", "card-description"),
    CardContent: slot("div", "card-content"),
    Badge: ({ variant = "secondary", ...props }) =>
      h("span", { "data-slot": "badge", className: "badge " + variant, ...props }),
    Button: forwardRef(({ variant, ...props }, ref) => h(ButtonElement, { ref, "data-variant": variant, ...props })),
    Input: slot("input", "input"),
    Table: (props) => h("div", { "data-slot": "table-container", className: "table-container" }, h(TableElement, props)),
    TableHeader: slot("thead", "table-header"),
    TableBody: slot("tbody", "table-body"),
    TableRow: slot("tr", "table-row"),
    TableHead: slot("th", "table-head"),
    TableCell: slot("td", "table-cell"),
  };
})();
