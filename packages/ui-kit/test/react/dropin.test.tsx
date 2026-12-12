// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PolymorfaClient,
  type ConversationMessage,
  type InboxConversation,
  type InboxDataSource,
  type PolymorfaPermission,
} from "@polymorfa/ui-kit";
import { resetPermissionWarnings } from "@polymorfa/ui-kit/internal";
import {
  CallButton,
  ConversationListView,
  Inbox,
  PolymorfaProvider,
  QuickLinkButton,
  usePermissions,
} from "../../src/react/index.js";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const conversations: InboxConversation[] = [
  {
    id: "chat_1",
    connection: "support",
    name: "Ada Lovelace",
    phoneNumber: "+15550001",
    lastMessage: {
      text: "Is my order ready?",
      createdAt: 2_000,
      direction: "inbound",
    },
    lastActivity: 2_000,
    unreadCount: 2,
  },
  {
    id: "chat_2",
    connection: "support",
    name: "Grace Hopper",
    lastMessage: { text: "Thanks!", createdAt: 1_000, direction: "outbound" },
    lastActivity: 1_000,
    unreadCount: 0,
  },
];

function fakeSource(): InboxDataSource & { sent: string[] } {
  const sent: string[] = [];
  return {
    sent,
    listConversations: vi.fn(async () => ({ conversations })),
    conversation: (conversation) => ({
      load: async () => ({
        messages: [
          {
            id: `${conversation.id}-m1`,
            text: `Hello from ${conversation.name}`,
            createdAt: 1_000,
            direction: "inbound",
            status: "sent",
          },
        ],
      }),
      subscribe: () => () => undefined,
      send: async (message): Promise<ConversationMessage> => {
        sent.push(message.text);
        return {
          id: `sent-${sent.length}`,
          clientId: message.clientId,
          text: message.text,
          createdAt: 3_000,
          direction: "outbound",
          status: "sent",
        };
      },
    }),
    contact: vi.fn(async (conversation) => ({
      id: conversation.id,
      name: conversation.name ?? "",
      email: "ada@example.test",
    })),
  };
}

function clientWith(allow: readonly PolymorfaPermission[]) {
  const fetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === "/api/polymorfa/connect")
      return Response.json({
        data: {
          id: "ql_1",
          url: "https://link.polymorfa.com/ql_1",
          expiresAt: null,
        },
      });
    if (url === "/api/polymorfa/templates")
      return Response.json({
        templates: [
          {
            id: "tpl_1",
            name: "order_ready",
            category: "UTILITY",
            language: "en_US",
            status: "APPROVED",
            kind: "standard",
            definition: {
              version: 1,
              kind: "standard",
              category: "UTILITY",
              language: "en_US",
              body: "Your order is ready",
              variables: [],
            },
            cloudLinks: [],
            createdAt: 1,
            updatedAt: 2,
          },
        ],
      });
    return Response.json({
      value: "pmfa_ct_Zml4dHVyZQ",
      audience: "browser",
      expiresAt: Date.now() + 600_000,
      grant: { connection: "support", conversations: "all", allow },
    });
  });
  return { client: new PolymorfaClient({ fetch }), fetch };
}

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  resetPermissionWarnings();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

async function settle() {
  await act(async () => {
    for (let index = 0; index < 20; index += 1) await Promise.resolve();
  });
}

function click(element: Element | null | undefined) {
  if (!(element instanceof HTMLElement)) throw new Error("missing element");
  act(() => element.click());
}

describe("<Inbox/>", () => {
  it("renders conversations from a data source and opens a thread", async () => {
    const { client } = clientWith([
      "read_messages",
      "send_message",
      "read_contact",
    ]);
    const source = fakeSource();
    act(() =>
      root.render(
        <PolymorfaProvider client={client}>
          <Inbox source={source} />
        </PolymorfaProvider>,
      ),
    );
    await settle();
    const rows = host.querySelectorAll('[data-slot="conversationItem"]');
    expect(
      [...rows].map((row) => row.querySelector(".pmfa-conv-name")?.textContent),
    ).toEqual(["Ada Lovelace", "Grace Hopper"]);
    expect(rows[0]?.hasAttribute("data-unread")).toBe(true);
    expect(rows[0]?.textContent).toContain("2 unread");
    expect(rows[1]?.textContent).toContain("You: Thanks!");
    const inbox = host.querySelector('[data-pmfa="inbox"]');
    expect(inbox?.getAttribute("data-view")).toBe("list");

    click(rows[0]);
    await settle();
    expect(inbox?.getAttribute("data-view")).toBe("thread");
    expect(rows[0]?.getAttribute("aria-current")).toBe("true");
    expect(
      host.querySelector('[data-pmfa="message-list"]')?.textContent,
    ).toContain("Hello from Ada Lovelace");
    const textarea = host.querySelector("textarea");
    expect(textarea).not.toBeNull();
    expect(host.querySelector('[data-slot="composerAttach"]')).toBeNull();

    click(host.querySelector('[aria-label="Show contact details"]'));
    await settle();
    expect(
      host.querySelector('[data-pmfa="contact-panel"]')?.textContent,
    ).toContain("ada@example.test");

    click(host.querySelector('[aria-label="Back to conversations"]'));
    expect(inbox?.getAttribute("data-view")).toBe("list");
  });

  it("filters the list with search", async () => {
    const { client } = clientWith(["read_messages"]);
    act(() =>
      root.render(
        <PolymorfaProvider client={client}>
          <Inbox source={fakeSource()} />
        </PolymorfaProvider>,
      ),
    );
    await settle();
    const search = host.querySelector<HTMLInputElement>(
      'input[type="search"]',
    )!;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!;
      setter.call(search, "grace");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(
      host.querySelectorAll('[data-slot="conversationItem"]'),
    ).toHaveLength(1);
  });

  it("hides the composer and contact panel without their permissions, warning once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { client } = clientWith(["read_messages"]);
    act(() =>
      root.render(
        <PolymorfaProvider client={client}>
          <Inbox source={fakeSource()} />
        </PolymorfaProvider>,
      ),
    );
    await settle();
    click(host.querySelector('[data-slot="conversationItem"]'));
    await settle();
    expect(host.querySelector("textarea")).toBeNull();
    expect(host.textContent).toContain(
      "You can read this conversation but not reply.",
    );
    expect(
      host.querySelector('[aria-label="Show contact details"]'),
    ).toBeNull();
    const messages = warn.mock.calls.map(([message]) => String(message));
    expect(messages).toContain(
      '<Inbox/>: composer hidden; the token lacks "send_message". Add it to allow in mint().',
    );
    expect(
      messages.filter((message) => message.includes('"send_message"')),
    ).toHaveLength(1);
    // Re-rendering does not repeat the warning.
    click(host.querySelectorAll('[data-slot="conversationItem"]')[1]);
    await settle();
    expect(
      warn.mock.calls.filter(([message]) =>
        String(message).includes('"send_message"'),
      ),
    ).toHaveLength(1);
  });

  it("sends through the conversation's data source", async () => {
    const { client } = clientWith(["read_messages", "send_message"]);
    const source = fakeSource();
    act(() =>
      root.render(
        <PolymorfaProvider client={client}>
          <Inbox source={source} defaultConversationId="chat_2" />
        </PolymorfaProvider>,
      ),
    );
    await settle();
    const textarea = host.querySelector("textarea")!;
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      )!.set!;
      setter.call(textarea, "On its way");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      textarea.closest("form")!.requestSubmit();
    });
    await settle();
    expect(source.sent).toEqual(["On its way"]);
  });

  it("renders the empty state when the grant cannot read messages", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { client } = clientWith(["send_message"]);
    const source = fakeSource();
    act(() =>
      root.render(
        <PolymorfaProvider client={client}>
          <Inbox source={source} />
        </PolymorfaProvider>,
      ),
    );
    await settle();
    expect(source.listConversations).not.toHaveBeenCalled();
    expect(host.textContent).toContain("No conversations yet");
  });

  it("explains how to fix a missing provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => act(() => root.render(<Inbox />))).toThrow(/tokenEndpoint/);
  });
});

describe("<ConversationListView/>", () => {
  function rows() {
    return [
      ...host.querySelectorAll<HTMLButtonElement>(
        "button[data-conversation-id]",
      ),
    ];
  }
  function filter(name: string) {
    return [
      ...host.querySelectorAll<HTMLButtonElement>(".pmfa-inbox-filters button"),
    ].find((button) => button.textContent === name);
  }
  it("limits a host menu to actions allowed by the source and the row", async () => {
    const onAction = vi.fn(async () => {});
    act(() =>
      root.render(
        <PolymorfaProvider>
          <ConversationListView
            conversations={[{ ...conversations[0]!, pinned: true }]}
            onSelect={vi.fn()}
            onAction={onAction}
            actions={() => ["pin", "unpin"]}
            renderRowMenu={(_, menu) =>
              menu.items.map((item) => (
                <button key={item.action} onClick={item.run}>
                  {item.label}
                </button>
              ))
            }
          />
        </PolymorfaProvider>,
      ),
    );
    const buttons = host.querySelectorAll<HTMLButtonElement>(
      ".pmfa-conv-menu button",
    );
    expect(buttons).toHaveLength(1);
    expect(buttons[0]?.textContent).toBe("Unpin chat");
    await act(async () => buttons[0]?.click());
    expect(onAction).toHaveBeenCalledWith(
      expect.objectContaining({ pinned: true }),
      "unpin",
    );
  });

  it("uses observed unread and archive state, actual drafts and pinned ordering", () => {
    const supplied = [
      ...conversations,
      { ...conversations[1]!, id: "archived", archived: true },
      { ...conversations[1]!, id: "pinned", pinned: true },
    ];
    const select = vi.fn();
    act(() =>
      root.render(
        <PolymorfaProvider>
          <ConversationListView
            conversations={supplied}
            drafts={{ chat_2: "Confirm delivery" }}
            onSelect={select}
          />
        </PolymorfaProvider>,
      ),
    );
    expect(rows().map((row) => row.dataset.conversationId)).toEqual([
      "pinned",
      "chat_1",
      "chat_2",
    ]);
    expect(rows()[2]!.textContent).toContain("Draft: Confirm delivery");
    click(filter("Unread"));
    expect(rows().map((row) => row.dataset.conversationId)).toEqual(["chat_1"]);
    click(filter("Drafts"));
    expect(rows().map((row) => row.dataset.conversationId)).toEqual(["chat_2"]);
    click(filter("Archived"));
    expect(rows().map((row) => row.dataset.conversationId)).toEqual([
      "archived",
    ]);
    click(rows()[0]);
    expect(select).toHaveBeenCalledWith(
      expect.objectContaining({ id: "archived" }),
    );
  });
  it("ignores Enter while an IME composition is active in search", () => {
    const select = vi.fn();
    act(() =>
      root.render(
        <PolymorfaProvider>
          <ConversationListView
            conversations={conversations}
            onSelect={select}
          />
        </PolymorfaProvider>,
      ),
    );
    const search = host.querySelector<HTMLInputElement>(
      'input[type="search"]',
    )!;
    act(() =>
      search.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          isComposing: true,
          bubbles: true,
        }),
      ),
    );
    expect(select).not.toHaveBeenCalled();
    act(() =>
      search.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      ),
    );
    expect(select).toHaveBeenCalledTimes(1);
  });
  it("renders rows whose IDs name inherited properties", () => {
    act(() =>
      root.render(
        <PolymorfaProvider>
          <ConversationListView
            conversations={[{ ...conversations[0]!, id: "constructor" }]}
            onSelect={vi.fn()}
          />
        </PolymorfaProvider>,
      ),
    );
    expect(rows().map((row) => row.dataset.conversationId)).toEqual([
      "constructor",
    ]);
    expect(rows()[0]!.textContent).not.toContain("Draft:");
  });
  it("navigates rows by keyboard and exposes receipts only when supplied", () => {
    act(() =>
      root.render(
        <PolymorfaProvider>
          <ConversationListView
            conversations={[
              conversations[0]!,
              {
                ...conversations[1]!,
                lastMessage: {
                  ...conversations[1]!.lastMessage!,
                  status: "sent",
                  receipt: { state: "read" },
                },
              },
            ]}
            onSelect={vi.fn()}
          />
        </PolymorfaProvider>,
      ),
    );
    rows()[0]!.focus();
    act(() =>
      rows()[0]!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }),
      ),
    );
    expect(document.activeElement).toBe(rows()[1]);
    expect(rows()[1]!.querySelector(".pmfa-conv-preview svg")).not.toBeNull();
    expect(rows()[0]!.querySelector(".pmfa-conv-preview svg")).toBeNull();
    act(() =>
      rows()[1]!.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Home", bubbles: true }),
      ),
    );
    expect(document.activeElement).toBe(rows()[0]);
  });
  it("offers authorized actions, awaits the adapter and preserves observed state on failure", async () => {
    let reject!: (error: Error) => void;
    const action = vi.fn(
      () =>
        new Promise<void>((_resolve, failed) => {
          reject = failed;
        }),
    );
    act(() =>
      root.render(
        <PolymorfaProvider>
          <ConversationListView
            conversations={conversations}
            onSelect={vi.fn()}
            onAction={action}
            actions={() => ["archive"]}
          />
        </PolymorfaProvider>,
      ),
    );
    const menu = host.querySelector<HTMLDetailsElement>("details")!;
    const context = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
    });
    act(() => rows()[0]!.dispatchEvent(context));
    expect(context.defaultPrevented).toBe(true);
    expect(menu.open).toBe(true);
    click(menu.querySelector("button"));
    click(menu.querySelector("button"));
    expect(action).toHaveBeenCalledTimes(1);
    expect(action).toHaveBeenCalledWith(conversations[0], "archive");
    expect(rows()).toHaveLength(2);
    expect(menu.open).toBe(false);
    expect(menu.parentElement!.getAttribute("aria-busy")).toBe("true");
    expect(menu.querySelectorAll("button")).toHaveLength(1);
    await act(async () => reject(new Error("Disconnected")));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain(
      "Could not update this chat",
    );
    expect(rows()).toHaveLength(2);
  });
  it("hides mutation controls without an adapter", () => {
    act(() =>
      root.render(
        <PolymorfaProvider>
          <ConversationListView
            conversations={conversations}
            onSelect={vi.fn()}
          />
        </PolymorfaProvider>,
      ),
    );
    expect(host.querySelector("details")).toBeNull();
  });
});

describe("<PolymorfaProvider tokenEndpoint>", () => {
  it("fetches a token from the endpoint and shares its permissions", async () => {
    const fetch = vi.fn(async () =>
      Response.json({
        value: "pmfa_ct_Zml4dHVyZQ",
        audience: "browser",
        expiresAt: Date.now() + 600_000,
        grant: {
          connection: "support",
          conversations: "all",
          allow: ["send_message"],
        },
      }),
    );
    vi.stubGlobal("fetch", fetch);
    const seen: boolean[] = [];
    const statuses: string[] = [];
    function Probe() {
      const { can, status } = usePermissions();
      seen.push(can("send_message"));
      statuses.push(status);
      return null;
    }
    act(() =>
      root.render(
        <PolymorfaProvider tokenEndpoint="/auth/polymorfa/token">
          <Probe />
        </PolymorfaProvider>,
      ),
    );
    await settle();
    expect(fetch).toHaveBeenCalledWith(
      "/auth/polymorfa/token",
      expect.objectContaining({ method: "POST" }),
    );
    expect(seen.at(-1)).toBe(true);
    expect(seen[0]).toBe(false);
    expect(statuses.at(-1)).toBe("ready");
    vi.unstubAllGlobals();
  });
});

describe("<QuickLinkButton/>", () => {
  it("links to a supplied QuickLink without a client or handler call", () => {
    const fetch = vi.spyOn(globalThis, "fetch");
    const onOpen = vi.fn();
    act(() =>
      root.render(
        <QuickLinkButton
          url="https://link.polymorfa.com/ql_1"
          target="popup"
          onOpen={onOpen}
          classNames={{ connectButton: "host-link" }}
        />,
      ),
    );
    const link = host.querySelector<HTMLAnchorElement>(
      '[data-pmfa="quicklink"]',
    );
    expect(link?.tagName).toBe("A");
    expect(link?.getAttribute("href")).toBe("https://link.polymorfa.com/ql_1");
    expect(link?.getAttribute("target")).toBe("_blank");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link?.className).toContain("pmfa-btn-primary");
    expect(link?.className).toContain("host-link");
    expect(link?.textContent).toBe("Connect WhatsApp");
    link?.addEventListener("click", (event) => event.preventDefault());
    click(link);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
    fetch.mockRestore();
  });

  it("opens in this tab by default and accepts a custom label", () => {
    act(() =>
      root.render(
        <QuickLinkButton url="https://link.polymorfa.com/ql_1">
          Link your phone
        </QuickLinkButton>,
      ),
    );
    const link = host.querySelector('[data-pmfa="quicklink"]');
    expect(link?.hasAttribute("target")).toBe(false);
    expect(link?.textContent).toBe("Link your phone");
  });

  it("renders nothing without a warning while the URL is still empty", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    act(() => root.render(<QuickLinkButton url="" />));
    expect(host.querySelector('[data-pmfa="quicklink"]')).toBeNull();
    act(() => root.render(<QuickLinkButton url="  " />));
    expect(host.querySelector('[data-pmfa="quicklink"]')).toBeNull();
    act(() =>
      root.render(<QuickLinkButton url="https://link.polymorfa.com/ql_1" />),
    );
    expect(
      host.querySelector('[data-pmfa="quicklink"]')?.getAttribute("href"),
    ).toBe("https://link.polymorfa.com/ql_1");
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it("renders nothing for a non-https URL and never logs the URL", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    act(() =>
      root.render(<QuickLinkButton url="javascript:alert('ql_secret')" />),
    );
    expect(host.querySelector('[data-pmfa="quicklink"]')).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).not.toContain("ql_secret");
  });
});

describe("permission-aware components", () => {
  it("hides CallButton without its permission", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { client } = clientWith(["read_messages"]);
    act(() =>
      root.render(
        <PolymorfaProvider client={client}>
          <CallButton to="+15550001" />
        </PolymorfaProvider>,
      ),
    );
    await act(async () => void (await client.refresh()));
    await settle();
    expect(host.innerHTML).toBe("");
    expect(warn.mock.calls.map(([message]) => String(message))).toEqual([
      expect.stringContaining(
        '<CallButton/>: button hidden; the token lacks "voip_place"',
      ),
    ]);
  });

  it("stays silent in production builds", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubEnv("NODE_ENV", "production");
    const { client } = clientWith(["read_messages"]);
    act(() =>
      root.render(
        <PolymorfaProvider client={client}>
          <CallButton to="+15550001" />
        </PolymorfaProvider>,
      ),
    );
    await act(async () => void (await client.refresh()));
    expect(warn).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("render in unstyled mode with slot class names", async () => {
    document.getElementById("pmfa-component-styles")?.remove();
    const { client } = clientWith(["read_messages"]);
    act(() =>
      root.render(
        <PolymorfaProvider client={client} appearance={{ unstyled: true }}>
          <Inbox
            source={fakeSource()}
            classNames={{ inbox: "my-inbox", conversationItem: "my-row" }}
          />
        </PolymorfaProvider>,
      ),
    );
    await settle();
    expect(host.querySelector(".my-inbox")).not.toBeNull();
    expect(host.querySelectorAll(".my-row")).toHaveLength(2);
    expect(document.getElementById("pmfa-component-styles")).toBeNull();
  });
});
