"use client";

// Specimens for packages/ui/src/overlays. Each component in every state from its README.
import { useEffect, useState, type CSSProperties } from "react";
import {
  Bell,
  BookOpen,
  Building2,
  Calendar,
  Clock,
  Copy,
  Ellipsis,
  FileText,
  FlaskConical,
  FolderKanban,
  History,
  ListChecks,
  MessageSquare,
  Pencil,
  RotateCcw,
  Share2,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  WifiOff,
} from "lucide-react";
import {
  Alert,
  Banner,
  Breadcrumbs,
  Button,
  LinkTabs,
  Menu,
  Modal,
  Pagination,
  Panel,
  SegmentedControl,
  Stepper,
  Tabs,
  Toast,
  ToastProvider,
  useToast,
  type MenuEntry,
} from "@big-brain/ui";
import { Specimen, States } from "../specimen";

export default function OverlaysSection() {
  return (
    <ToastProvider>
      <PanelSpecimen />
      <ModalSpecimen />
      <ToastSpecimen />
      <AlertSpecimen />
      <MenuSpecimen />
      <TabsSpecimen />
      <SegmentedSpecimen />
      <BreadcrumbsSpecimen />
      <PaginationSpecimen />
      <StepperSpecimen />
    </ToastProvider>
  );
}

function IconButton({ label, icon: Icon = Ellipsis }: { label: string; icon?: typeof Ellipsis }) {
  return (
    <button type="button" className="bb-btn bb-btn--icon bb-btn--ghost bb-btn--sm" aria-label={label} title={label}>
      <Icon className="bb-ico" aria-hidden />
    </button>
  );
}

function PanelSpecimen() {
  const { toast } = useToast();
  return (
    <Specimen name="Panel" note="design/components/standard/Panel">
      <States label="Head with meta and actions, link and footer">
        <Panel
          className="w-full sm:w-80"
          title="Lab budget"
          icon={Wallet}
          meta="Updated 2 min ago"
          actions={
            <Menu
              align="end"
              trigger={<IconButton label="Budget actions" />}
              items={[
                { id: "open", label: "Open budget", icon: Wallet },
                { id: "history", label: "View history", icon: History },
                { id: "share", label: "Share", icon: Share2 },
              ]}
            />
          }
        >
          <div className="bb-stat__value text-[28px] leading-[34px]">৳6,61,000</div>
          <span className="bb-muted text-[13px]">left of ৳12,00,000 this year</span>
        </Panel>
        <Panel
          className="w-full sm:w-80"
          title="This week"
          icon={BookOpen}
          iconTone="attention"
          actions={
            <a className="bb-link text-[13px]" href="#panel">
              View all
            </a>
          }
          footer={
            <Button
              variant="secondary"
              size="sm"
              icon={Bell}
              onClick={() => toast({ title: "Reminders sent", description: "3 people will get an email and a push." })}
            >
              Remind 3 people
            </Button>
          }
        >
          <span className="text-[14px]">12 of 15 logs submitted. Due Thursday 11:59 PM.</span>
        </Panel>
      </States>
      <States label="Selected, alert and collapsible">
        <Panel className="w-full sm:w-72" title="Selected" icon={FolderKanban} meta="Focus" selected>
          <p className="bb-muted m-0">The ring (or FUI brackets) marks the panel that has focus.</p>
        </Panel>
        <Panel className="w-full sm:w-64" title="Overspend" meta="Travel" variant="alert">
          <p className="m-0">Travel is 4% over budget.</p>
        </Panel>
        <Panel
          className="w-full sm:w-72"
          title="Activity"
          icon={History}
          meta="Today"
          collapsible
          storageKey="dev.activity"
        >
          <p className="bb-muted m-0">Collapsed state is remembered in this browser.</p>
        </Panel>
      </States>
    </Specimen>
  );
}

function ModalSpecimen() {
  const { toast } = useToast();
  const [dialog, setDialog] = useState(false);
  const [confirm, setConfirm] = useState(false);
  return (
    <Specimen name="Modal" note="design/components/standard/Modal">
      <States label="Dialog and alert dialog">
        <Button icon={ShieldCheck} onClick={() => setDialog(true)}>
          Open dialog
        </Button>
        <Button variant="danger" onClick={() => setConfirm(true)}>
          Deactivate account...
        </Button>
      </States>
      <p className="bb-muted m-0 text-[13px]">
        Escape and Close cancel; a backdrop click closes the dialog but not the alert dialog. Focus starts on the safest
        control and returns here.
      </p>
      <Modal
        open={dialog}
        onClose={() => setDialog(false)}
        title="Turn on 2FA"
        icon={ShieldCheck}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialog(false)}>
              Remind me tomorrow
            </Button>
            <Button
              variant="solid"
              onClick={() => {
                setDialog(false);
                toast({ title: "2FA set up", description: "You will be asked for a code at each sign-in." });
              }}
            >
              Set up 2FA
            </Button>
          </>
        }
      >
        <p className="m-0 mb-2">Admins must use a second step to sign in. It protects salary and document data.</p>
        <p className="bb-muted m-0 text-[13px]">Takes about a minute. You will need your phone.</p>
      </Modal>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        role="alertdialog"
        title="Deactivate Farhan's account?"
        footer={
          <>
            <Button variant="secondary" data-autofocus onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirm(false);
                toast({ title: "Farhan deactivated", description: "His sessions were signed out." });
              }}
            >
              Deactivate
            </Button>
          </>
        }
      >
        <p className="m-0 text-[14px]">
          He will be signed out everywhere and can no longer sign in. His cards, logs and messages stay. You can
          reactivate him later.
        </p>
      </Modal>
    </Specimen>
  );
}

function ToastSpecimen() {
  const { toast } = useToast();
  const [archived, setArchived] = useState(false);
  return (
    <Specimen name="Toast" note="design/components/standard/Toast">
      <States label="Success with Undo, info, error">
        <div className="flex w-full flex-col gap-3">
          <Toast
            title="Card archived"
            description="Draft MoU summary moved to Archive."
            onUndo={() => undefined}
            onDismiss={() => undefined}
            timer={0.6}
          />
          <Toast
            tone="info"
            title="Log submitted"
            description="Week 47 is in. Thank you."
            onDismiss={() => undefined}
          />
          <Toast
            tone="danger"
            icon={WifiOff}
            title="Message not sent"
            description="You seem to be offline. We will retry when you reconnect."
            action={{ label: "Retry now", icon: RotateCcw, onClick: () => undefined }}
            onDismiss={() => undefined}
          />
        </div>
      </States>
      <States label="Fire toasts (top right, newest on top, up to three)">
        <Button
          icon={Trash2}
          onClick={() => {
            setArchived(true);
            toast({
              title: "Card archived",
              description: "Draft MoU summary moved to Archive.",
              onUndo: () => {
                setArchived(false);
                toast({ title: "Card restored", tone: "info" });
              },
            });
          }}
        >
          Archive card
        </Button>
        <Button
          variant="secondary"
          onClick={() => toast({ tone: "info", title: "Log submitted", description: "Week 47 is in. Thank you." })}
        >
          Submit log
        </Button>
        <Button
          variant="secondary"
          onClick={() =>
            toast({
              tone: "danger",
              icon: WifiOff,
              title: "Message not sent",
              description: "You seem to be offline. We will retry when you reconnect.",
              action: { label: "Retry now", icon: RotateCcw, onClick: () => toast({ title: "Message sent" }) },
            })
          }
        >
          Send offline
        </Button>
        <span className="bb-muted text-[13px]" aria-live="polite">
          Card: {archived ? "archived" : "on the board"}
        </span>
      </States>
    </Specimen>
  );
}

function AlertSpecimen() {
  const [banner, setBanner] = useState(true);
  return (
    <Specimen name="Alert" note="design/components/standard/Alert">
      <States label="Tones">
        <div className="flex w-full max-w-[560px] flex-col gap-2.5">
          <Alert
            tone="attention"
            icon={Clock}
            title="Your log for week 47 is due Thursday"
            actions={
              <Button variant="secondary" size="sm" icon={Pencil}>
                Write log
              </Button>
            }
          >
            Three lines are enough. Drafts save as you type.
          </Alert>
          <Alert tone="danger" urgent title="2 fields need attention">
            <a className="bb-link" href="#alert">
              Amount
            </a>{" "}
            and{" "}
            <a className="bb-link" href="#alert">
              Receipt
            </a>{" "}
            are missing.
          </Alert>
          <Alert tone="success" title="October is closed">
            Totals are locked. Reopening needs a Superadmin.
          </Alert>
          <Alert tone="info" title="Tip: drag cards between lanes" onDismiss={() => undefined}>
            Or press M on a focused card to move it from the keyboard.
          </Alert>
        </div>
      </States>
      <States label="Banner, dismissible">
        {banner ? (
          <Banner
            className="w-full max-w-[640px]"
            action={
              <Button variant="solid" size="sm">
                Set up
              </Button>
            }
            onDismiss={() => setBanner(false)}
          >
            <b>2FA is now required for Admins.</b> Set it up by 30 Nov to keep access.
          </Banner>
        ) : (
          <Button variant="ghost" onClick={() => setBanner(true)}>
            Show banner again
          </Button>
        )}
        <Banner className="w-full max-w-[640px]" tone="danger">
          <b>Finance is read-only.</b> October is being closed; try again in a few minutes.
        </Banner>
      </States>
    </Specimen>
  );
}

const PEOPLE = [
  { id: "nk", name: "Nadia Karim", role: "Research Assistant", token: "--role-research-assistant" },
  { id: "fm", name: "Farhan Mahmud", role: "Software Developer", token: "--role-software-developer" },
  { id: "ar", name: "Ayesha Rahman", role: "Researcher", token: "--role-researcher" },
  { id: "th", name: "Tanvir Hossain", role: "Software Developer", token: "--role-software-developer" },
];

function MenuSpecimen() {
  const { toast } = useToast();
  const [assigned, setAssigned] = useState<string[]>(["nk"]);
  const [sort, setSort] = useState("due");

  const cardItems: MenuEntry[] = [
    {
      id: "edit",
      label: "Edit card",
      icon: Pencil,
      shortcut: "E",
      onSelect: () => toast({ tone: "info", title: "Editing card" }),
    },
    { id: "assign", label: "Assign", icon: Users, shortcut: "A" },
    { id: "due", label: "Set due date", icon: Calendar },
    { id: "dup", label: "Duplicate", icon: Copy },
    { id: "share", label: "Copy link", icon: Share2, disabled: true },
    { kind: "separator", id: "sep" },
    {
      id: "archive",
      label: "Archive card",
      icon: Trash2,
      danger: true,
      onSelect: () => toast({ title: "Card archived", onUndo: () => toast({ tone: "info", title: "Card restored" }) }),
    },
  ];

  const people: MenuEntry[] = [
    { kind: "group", id: "assign-to", label: "Assign to" },
    ...PEOPLE.map((p) => ({
      kind: "checkbox" as const,
      id: p.id,
      label: p.name,
      description: p.role,
      checked: assigned.includes(p.id),
      leading: (
        <span className="bb-avatar bb-avatar--sm" style={{ "--role": `var(${p.token})` } as CSSProperties} aria-hidden>
          {p.name
            .split(" ")
            .map((w) => w[0])
            .join("")}
        </span>
      ),
      onSelect: () =>
        setAssigned((current) => (current.includes(p.id) ? current.filter((x) => x !== p.id) : [...current, p.id])),
    })),
  ];

  const sortItems: MenuEntry[] = [
    { kind: "group", id: "sort-by", label: "Sort by" },
    ...[
      { id: "due", label: "Due date" },
      { id: "created", label: "Date created" },
      { id: "title", label: "Title" },
    ].map((o) => ({ kind: "radio" as const, ...o, checked: sort === o.id, onSelect: () => setSort(o.id) })),
  ];

  return (
    <Specimen name="Menu" note="design/components/standard/Menu">
      <States label="Actions with icons, shortcuts, a disabled item and a danger item last">
        <Menu
          trigger={
            <Button variant="secondary" menu>
              Card actions
            </Button>
          }
          items={cardItems}
          className="w-[250px]"
        />
        <Menu
          trigger={
            <Button variant="secondary" menu icon={Users}>
              Assign
            </Button>
          }
          items={people}
          searchPlaceholder="Find a person"
          className="w-[260px]"
        />
        <Menu
          trigger={
            <Button variant="ghost" menu>
              Sort
            </Button>
          }
          items={sortItems}
          align="end"
        />
        <span className="bb-muted text-[13px]">
          Assigned: {assigned.length}. Sort: {sort}.
        </span>
      </States>
      <p className="bb-muted m-0 text-[13px]">
        Arrow keys, Home, End and type-ahead move; Escape and Tab close and return focus. Opens below, flips above near
        the bottom of the window.
      </p>
    </Specimen>
  );
}

function TabsSpecimen() {
  const [tab, setTab] = useState("board");
  const [hashTab, setHashTab] = useState("overview");
  useEffect(() => {
    const read = () => {
      const match = /tab=(\w+)/.exec(window.location.hash);
      if (match?.[1]) setHashTab(match[1]);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  return (
    <Specimen name="Tabs" note="design/components/standard/Tabs">
      <States label="Tabs with icons and counts (arrow keys, automatic activation)">
        <div className="w-full max-w-[620px]">
          <Tabs
            label="Project sections"
            value={tab}
            onValueChange={setTab}
            items={[
              { id: "board", label: "Board", icon: FolderKanban },
              { id: "chat", label: "Chat", icon: MessageSquare, count: 2, countAlert: true, countLabel: "2 unread" },
              { id: "files", label: "Files", icon: FileText, count: 14, countLabel: "14 files" },
              { id: "meetings", label: "Meetings", icon: Calendar },
              { id: "activity", label: "Activity", icon: History },
            ]}
            panelClassName="pt-3"
          >
            <p className="bb-muted m-0">Showing the {tab} tab.</p>
          </Tabs>
        </div>
      </States>
      <States label="Link tabs for navigation">
        <div className="w-full max-w-[520px]">
          <LinkTabs
            label="Settings sections"
            current={hashTab}
            items={[
              { id: "overview", label: "Overview", href: "#tab=overview" },
              { id: "members", label: "Members", href: "#tab=members", count: 6, countLabel: "6 members" },
              { id: "budget", label: "Budget", href: "#tab=budget" },
            ]}
          />
        </div>
      </States>
    </Specimen>
  );
}

function SegmentedSpecimen() {
  const [view, setView] = useState<"board" | "list" | "calendar">("board");
  const [entity, setEntity] = useState<"all" | "solutions" | "lab">("solutions");
  const [mode, setMode] = useState<"light" | "dark" | "auto">("dark");
  return (
    <Specimen name="Segmented control" note="design/components/standard/SegmentedControl">
      <States label="With icons, mixed, words only">
        <SegmentedControl
          label="Board view"
          value={view}
          onValueChange={setView}
          options={[
            { value: "board", label: "Board", icon: FolderKanban },
            { value: "list", label: "List", icon: ListChecks },
            { value: "calendar", label: "Calendar", icon: Calendar },
          ]}
        />
        <SegmentedControl
          label="Entity"
          value={entity}
          onValueChange={setEntity}
          options={[
            { value: "all", label: "All" },
            { value: "solutions", label: "Solutions", icon: Building2 },
            { value: "lab", label: "Lab", icon: FlaskConical },
          ]}
        />
        <SegmentedControl
          label="Appearance"
          value={mode}
          onValueChange={setMode}
          options={[
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
            { value: "auto", label: "Auto", disabled: true },
          ]}
        />
      </States>
    </Specimen>
  );
}

function BreadcrumbsSpecimen() {
  const { toast } = useToast();
  return (
    <Specimen name="Breadcrumbs" note="design/components/standard/Breadcrumbs">
      <States label="Trail with home">
        <Breadcrumbs
          homeHref="#breadcrumbs"
          items={[
            { label: "Projects", href: "#breadcrumbs" },
            { label: "Scriptor", href: "#breadcrumbs" },
            { label: "Draft MoU summary" },
          ]}
        />
      </States>
      <States label="Longer than four: the middle hides behind an ellipsis menu">
        <Breadcrumbs
          homeHref="#breadcrumbs"
          onNavigate={(href) => toast({ tone: "info", title: "Would open", description: href })}
          items={[
            { label: "Documents", href: "#documents" },
            { label: "Lab", href: "#lab" },
            { label: "Agreements", href: "#agreements" },
            { label: "2026", href: "#2026" },
            { label: "Partners", href: "#partners" },
            { label: "MoU with BUET" },
          ]}
        />
      </States>
    </Specimen>
  );
}

function PaginationSpecimen() {
  const [page, setPage] = useState(2);
  const [first, setFirst] = useState(1);
  return (
    <Specimen name="Pagination" note="design/components/standard/Pagination">
      <States label="Middle of a long list">
        <Pagination page={page} pageSize={20} total={312} onPageChange={setPage} />
      </States>
      <States label="First page (Previous disabled), short list">
        <Pagination page={first} pageSize={50} total={134} onPageChange={setFirst} />
      </States>
    </Specimen>
  );
}

const EXPENSE_STEPS = [
  { id: "submitted", label: "Submitted", detail: "Nadia · 12 Nov" },
  { id: "approved", label: "Approved", detail: "COO · 14 Nov" },
  { id: "paid", label: "Paid", detail: "Waiting for finance" },
  { id: "filed", label: "Receipt filed" },
];

function StepperSpecimen() {
  const [current, setCurrent] = useState(2);
  return (
    <Specimen name="Stepper" note="design/components/standard/Stepper">
      <States label="Done, current, upcoming (finished steps can be reopened)">
        <Stepper label="Expense request progress" steps={EXPENSE_STEPS} current={current} onStepSelect={setCurrent} />
        <Button variant="ghost" size="sm" onClick={() => setCurrent((c) => Math.min(c + 1, EXPENSE_STEPS.length))}>
          Next step
        </Button>
      </States>
      <States label="Start and all done">
        <div className="flex flex-col gap-4">
          <Stepper
            label="2FA setup"
            steps={[
              { id: "password", label: "Password" },
              { id: "profile", label: "Profile" },
              { id: "2fa", label: "2FA" },
            ]}
            current={0}
          />
          <Stepper
            label="Expense request progress"
            steps={EXPENSE_STEPS.map((s) => ({ ...s, detail: undefined }))}
            current={EXPENSE_STEPS.length}
          />
        </div>
      </States>
    </Specimen>
  );
}
