"use client";

import { useEffect, useState, type ReactNode } from "react";
import { AtSign, Building2, Lock } from "lucide-react";
import { formatTaka } from "@big-brain/shared";
import { DateField, Link, MoneyField, SearchField, Select, TextArea, TextField } from "@big-brain/ui";
import { Specimen, States } from "../specimen";

// Specimens for packages/ui/src/forms. Each component in every state from its README.

const FIELD = "w-full sm:w-[300px]";

/** Fields top-aligned in a wrapping row, like the previews. */
function Fields({ children }: { children: ReactNode }) {
  return <div className="flex w-full flex-wrap items-start gap-6">{children}</div>;
}

const workEmail = (value: string) =>
  value === "" || /^[^\s@]+@big-matrix\.com$/i.test(value) ? undefined : "Enter an email ending in @big-matrix.com.";

const BUDGET_HEADS = [
  { value: "equipment", label: "Equipment" },
  { value: "salary", label: "Salary" },
  { value: "travel", label: "Travel" },
  { value: "printing", label: "Printing" },
  { value: "software", label: "Software" },
  { value: "training", label: "Training" },
];

const LONG_REASON =
  "Travel to the Sylhet field site for sensor installation, two nights, including bus fare, hotel and meals for two research assistants, plus a local guide for one day and a small amount for printed consent forms.";

export default function FormsSection() {
  const [title, setTitle] = useState("Draft MoU summary");
  const [query, setQuery] = useState("mou");
  const [searching, setSearching] = useState(false);
  const [amount, setAmount] = useState<number | null>(12_500_000);
  const [due, setDue] = useState("2026-11-20");

  useEffect(() => {
    if (!searching) return;
    const t = setTimeout(() => setSearching(false), 600);
    return () => clearTimeout(t);
  }, [searching]);

  return (
    <>
      <Specimen name="TextField" note="design/components/standard/TextField">
        <States label="Empty, error, clearable with count, success">
          <Fields>
            <TextField
              className={FIELD}
              label="Work email"
              type="email"
              icon={AtSign}
              placeholder="name@big-matrix.com"
              autoComplete="email"
              hint="Invites are sent here. Leave the field to check it."
              validate={workEmail}
            />
            <TextField
              className={FIELD}
              label="Work email"
              type="email"
              icon={AtSign}
              defaultValue="nadia@gmail"
              error="Enter an email ending in @big-matrix.com."
            />
            <TextField
              className={FIELD}
              label="Card title"
              value={title}
              onValueChange={setTitle}
              maxLength={80}
              showCount
              clearable
              clearLabel="Clear card title"
            />
            <TextField
              className={FIELD}
              label="Phone"
              optional
              type="tel"
              autoComplete="tel"
              defaultValue="+880 1711 000000"
              success="Looks good."
            />
          </Fields>
        </States>
        <States label="Password, disabled and read-only">
          <Fields>
            <TextField
              className={FIELD}
              label="Password"
              type="password"
              icon={Lock}
              defaultValue="password123456"
              autoComplete="current-password"
              hint="Turn on Caps Lock while typing here to see the warning."
              labelAction={
                <Link href="#textfield" className="text-[12px]">
                  Forgot password?
                </Link>
              }
            />
            <TextField className={FIELD} label="Employee ID" defaultValue="BM-0142" disabled hint="Set by an Admin." />
            <TextField className={FIELD} label="Entity" defaultValue="Big-Matrix R&D Lab" readOnly />
          </Fields>
        </States>
      </Specimen>

      <Specimen name="TextArea" note="design/components/standard/TextArea">
        <States label="Counter and saved, over the limit, near the limit">
          <Fields>
            <TextArea
              className="w-full sm:w-[320px]"
              label="Card description"
              limit={500}
              defaultValue="Summarise the FF Foundation MoU for the board: scope, payment terms and the NDA timeline."
              saved="Saved 10:41 AM"
            />
            <TextArea className="w-full sm:w-[320px]" label="Reason" limit={200} defaultValue={LONG_REASON} />
            <TextArea
              className="w-full sm:w-[320px]"
              label="Log line"
              limit={100}
              defaultValue="Installed the soil moisture sensors at plot 4 and logged the first readings for the week."
            />
          </Fields>
        </States>
        <States label="Hint, error and disabled">
          <Fields>
            <TextArea
              className="w-full sm:w-[320px]"
              label="Agenda"
              placeholder="1. Board review"
              hint="Shown to every invitee. Grows up to 10 lines, then scrolls."
            />
            <TextArea
              className="w-full sm:w-[320px]"
              label="Rejection reason"
              defaultValue=""
              error="Write a reason so the requester knows what to change."
            />
            <TextArea className="w-full sm:w-[320px]" label="Notes" defaultValue="Locked after approval." disabled />
          </Fields>
        </States>
      </Specimen>

      <Specimen name="Select" note="design/components/standard/Select">
        <States label="Prompt, leading icon with hint, error, disabled">
          <Fields>
            <Select className="w-full sm:w-[260px]" label="Budget head" placeholder="Choose a budget head" options={BUDGET_HEADS} />
            <Select
              className="w-full sm:w-[260px]"
              label="Entity"
              icon={Building2}
              hint="Sets the letterhead and fund."
              options={[
                { value: "solutions", label: "Big-Matrix Solutions" },
                { value: "lab", label: "Big-Matrix R&D Lab" },
              ]}
            />
            <Select
              className="w-full sm:w-[260px]"
              label="Budget head"
              placeholder="Choose a budget head"
              options={BUDGET_HEADS}
              error="Choose a budget head for this expense."
            />
            <Select className="w-full sm:w-[260px]" label="Budget head" options={BUDGET_HEADS} disabled />
          </Fields>
        </States>
      </Specimen>

      <Specimen name="SearchField" note="design/components/standard/SearchField">
        <States label="Empty with shortcut (press /), filled and searching, disabled">
          <div className="flex w-full flex-col gap-3.5">
            <SearchField className="w-full sm:w-[340px]" placeholder="Search cards, people, documents" shortcut="/" />
            <SearchField
              className="w-full sm:w-[340px]"
              value={query}
              onValueChange={setQuery}
              onSearch={() => setSearching(true)}
              busy={searching}
              placeholder="Search cards, people, documents"
            />
            <SearchField className="w-full sm:w-[340px]" placeholder="Search cards, people, documents" disabled />
          </div>
        </States>
      </Specimen>

      <Specimen name="MoneyField" note="design/components/standard/MoneyField">
        <States label="Budget hint with words, over budget, error">
          <Fields>
            <MoneyField
              className="w-full sm:w-[280px]"
              label="Amount"
              value={amount}
              onValueChange={setAmount}
              remaining={{ head: "Equipment", poisha: 18_000_000 }}
            />
            <MoneyField
              className="w-full sm:w-[280px]"
              label="Amount"
              defaultValue={6_200_000}
              remaining={{ head: "Travel", poisha: 5_000_000 }}
              overBudgetNote="A Superadmin must approve."
            />
            <MoneyField
              className="w-full sm:w-[280px]"
              label="Amount"
              hint="Type 12.345 and leave the field to see the error."
              validate={(p) => (p === null ? "Enter the amount on the receipt." : p <= 0 ? "Enter an amount above zero." : undefined)}
            />
          </Fields>
        </States>
        <States label="Value out, disabled">
          <Fields>
            <span className="bb-mono text-[13px]">
              onValueChange: {amount === null ? "null" : `${amount} poisha (${formatTaka(amount)})`}
            </span>
            <MoneyField className="w-full sm:w-[280px]" label="Approved amount" defaultValue={4_850_000} disabled />
          </Fields>
        </States>
      </Specimen>

      <Specimen name="DateField" note="design/components/standard/DateField">
        <States label="Date with quick picks, time in Dhaka">
          <Fields>
            <DateField
              className="w-full sm:w-[220px]"
              label="Due date"
              value={due}
              onValueChange={setDue}
              quickPicks
              clearable
            />
            <DateField className="w-full sm:w-[180px]" label="Time (Dhaka)" type="time" defaultValue="10:00" />
          </Fields>
        </States>
        <States label="Blocked past dates, error, disabled">
          <Fields>
            <DateField
              className="w-full sm:w-[220px]"
              label="Due date"
              min="2026-11-18"
              hint="New cards cannot be due before today."
            />
            <DateField
              className="w-full sm:w-[220px]"
              label="Spent on"
              defaultValue="2026-11-14"
              error="Choose a date in an open month."
            />
            <DateField className="w-full sm:w-[220px]" label="Issued on" defaultValue="2026-11-02" disabled />
          </Fields>
        </States>
      </Specimen>
    </>
  );
}
