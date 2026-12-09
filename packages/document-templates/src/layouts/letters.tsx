import { formatTaka } from "@big-brain/shared";
import { FieldP, FirstName, Legal, LetterSign, PersonName, SigLine, Subject, Terms, TextP } from "../blocks";
import { Fld, Txt, hasValue, tx, useDoc, useEditing } from "../edit";
import type { DocumentLayout } from "./types";

// Letters: HR letters addressed to the person, letters to whom it may concern, and office orders.

const position = <Fld id="position" />;

function Dear() {
  return <p className="bbdoc-addressee">{tx("dear")`Dear ${<FirstName />},`}</p>;
}

function Concern() {
  return (
    <p className="bbdoc-addressee">
      <Txt k="concern" d="To whom it may concern" />
    </p>
  );
}

/** Issued by the signatory, signed as received by the person: warnings and terminations. */
function Acknowledged() {
  const { data, letterhead } = useDoc();
  const position = typeof data.fields.position === "string" ? data.fields.position : "";
  return (
    <>
      <LetterSign short />
      <SigLine
        signers={[
          {
            k: "issuer",
            label: "Issued by",
            name: data.signatory?.name || "Authorised signatory",
            title: `${data.signatory?.title ? `${data.signatory.title}, ` : ""}${letterhead.legalName}`,
            signature: data.signatory?.signatureUrl,
          },
          { k: "recipient", label: "Received by", name: data.personName, title: position, dated: true },
        ]}
      />
    </>
  );
}

export const offerLetter: DocumentLayout = {
  kind: "letter",
  to: true,
  Body: () => (
    <>
      <Dear />
      <p>{tx("p1")`We are pleased to offer you the position of ${position} at ${<Legal />}, starting on ${<Fld id="startDate" kind="date" />}, on the terms below.`}</p>
      <Terms
        rows={[
          { k: "position", label: "Position", value: position },
          { k: "start", label: "Start date", value: <Fld id="startDate" kind="date" /> },
          { k: "salary", label: "Monthly gross salary", value: <Fld id="monthlySalary" kind="money" />, num: true },
          { k: "probation", label: "Probation", value: <Fld id="probation" /> },
          { k: "reports", label: "Reports to", value: <Fld id="reportingTo" /> },
        ]}
      />
      <p>{tx("p2")`To accept, sign and return a copy of this letter by ${<Fld id="offerValidUntil" kind="date" />}. The offer lapses after that date.`}</p>
      <TextP k="p3" d="We look forward to welcoming you to the team." />
      <LetterSign />
    </>
  ),
};

export const appointmentLetter: DocumentLayout = {
  kind: "letter",
  to: true,
  Body: () => (
    <>
      <Dear />
      <p>{tx("p1")`We are pleased to confirm your appointment as ${position} at ${<Legal />} with effect from ${<Fld id="joiningDate" kind="date" />}.`}</p>
      <Terms
        rows={[
          { k: "position", label: "Position", value: position },
          { k: "joining", label: "Joining date", value: <Fld id="joiningDate" kind="date" /> },
          { k: "salary", label: "Monthly gross salary", value: <Fld id="monthlySalary" kind="money" />, num: true },
          { k: "place", label: "Place of work", value: <Fld id="workLocation" /> },
          { k: "probation", label: "Probation ends", value: <Fld id="probationEnds" kind="date" />, field: "probationEnds" },
        ]}
      />
      <TextP
        k="p2"
        d="Your other terms of employment follow the company's HR policy, which you can read at any time in Big-Matrix Ops. Please sign and return a copy of this letter to confirm."
      />
      <LetterSign />
    </>
  ),
};

export const releaseLetter: DocumentLayout = {
  kind: "letter",
  to: true,
  Body: () => (
    <>
      <Dear />
      <p>
        {tx("p1")`Your resignation has been accepted. You are released from your duties as ${position} at ${<Legal />} with effect from ${<Fld id="releaseDate" kind="date" />}.`}
      </p>
      <p>{tx("p2")`Our records show that you worked with us from ${<Fld id="joiningDate" kind="date" />} to ${<Fld id="releaseDate" kind="date" />}.`}</p>
      <FieldP id="note" />
      <TextP k="p3" d="We thank you for your work and wish you success in what comes next." />
      <LetterSign />
    </>
  ),
};

export const noObjectionLetter: DocumentLayout = {
  kind: "letter",
  Body: () => {
    const { data } = useDoc();
    const editing = useEditing();
    const dated = editing || (hasValue(data.fields, "fromDate") && hasValue(data.fields, "toDate"));
    return (
      <>
        <Concern />
        <p>{tx("p1")`${<Legal />} has no objection to ${<PersonName strong />}, ${position}, for the following purpose:`}</p>
        <p className="bbdoc-quote">
          <Fld id="purpose" kind="longtext" />
        </p>
        {dated ? <p>{tx("p2")`This applies from ${<Fld id="fromDate" kind="date" />} to ${<Fld id="toDate" kind="date" />}.`}</p> : null}
        <p>{tx("p3")`This letter does not change the terms of ${<FirstName />}'s employment.`}</p>
        <LetterSign />
      </>
    );
  },
};

export const probationConfirmationLetter: DocumentLayout = {
  kind: "letter",
  to: true,
  Body: () => {
    const { data } = useDoc();
    const editing = useEditing();
    return (
      <>
        <Dear />
        <p>
          {tx("p1")`We are pleased to confirm that you have completed your probation as ${position} at ${<Legal />}. Your employment is confirmed with effect from ${<Fld id="confirmedFrom" kind="date" />}.`}
        </p>
        <Terms
          rows={[
            { k: "position", label: "Position", value: position },
            { k: "joining", label: "Joining date", value: <Fld id="joiningDate" kind="date" /> },
            { k: "ended", label: "Probation ended", value: <Fld id="probationEnded" kind="date" /> },
            { k: "from", label: "Confirmed from", value: <Fld id="confirmedFrom" kind="date" /> },
            { k: "salary", label: "Monthly gross salary", value: <Fld id="monthlySalary" kind="money" />, num: true },
          ]}
        />
        {editing || hasValue(data.fields, "appointmentRef") ? (
          <p>{tx("p2")`All other terms of your appointment letter (${<span className="bbdoc-mono"><Fld id="appointmentRef" /></span>}) stay the same.`}</p>
        ) : (
          <TextP k="p2b" d="All other terms of your appointment letter stay the same." />
        )}
        <TextP k="p3" d="Thank you for your work during your probation." />
        <LetterSign />
      </>
    );
  },
};

export const promotionLetter: DocumentLayout = {
  kind: "letter",
  to: true,
  Body: () => (
    <>
      <Dear />
      <p>
        {tx("p1")`We are pleased to promote you from ${position} to ${<Fld id="newPosition" />} at ${<Legal />} with effect from ${<Fld id="effectiveFrom" kind="date" />}.`}
      </p>
      <p>{tx("p2")`This promotion recognises ${<Fld id="reason" kind="longtext" />}`}</p>
      <Terms
        rows={[
          { k: "current", label: "Current position", value: position },
          { k: "new", label: "New position", value: <Fld id="newPosition" /> },
          { k: "effective", label: "Effective from", value: <Fld id="effectiveFrom" kind="date" /> },
          { k: "old", label: "Monthly gross salary until then", value: <Fld id="monthlySalary" kind="money" />, num: true },
          { k: "salary", label: "New monthly gross salary", value: <Fld id="newMonthlySalary" kind="money" />, num: true },
          { k: "reports", label: "Reports to", value: <Fld id="reportingTo" />, field: "reportingTo" },
        ]}
      />
      <TextP
        k="p3"
        d="All other terms of your employment stay the same. Please sign and return a copy of this letter to confirm. Congratulations, and thank you for your work."
      />
      <LetterSign />
    </>
  ),
};

export const salaryIncrementLetter: DocumentLayout = {
  kind: "letter",
  to: true,
  Body: () => {
    const { data } = useDoc();
    const f = data.fields;
    const old = typeof f.monthlySalary === "number" ? f.monthlySalary : 0;
    const next = typeof f.newMonthlySalary === "number" ? f.newMonthlySalary : 0;
    const increment = next - old;
    const pct = old > 0 ? Math.round((increment / old) * 1000) / 10 : 0;
    return (
      <>
        <Dear />
        <p>
          {tx("p1")`Following your annual review, we are pleased to increase your monthly gross salary as ${position} at ${<Legal />} with effect from ${<Fld id="effectiveFrom" kind="date" />}.`}
        </p>
        <Terms
          rows={[
            { k: "old", label: "Current monthly gross salary", value: <Fld id="monthlySalary" kind="money" />, num: true },
            { k: "increment", label: `Increment (${pct}%)`, value: next && old ? formatTaka(increment) : "", num: true },
            { k: "new", label: "New monthly gross salary", value: <Fld id="newMonthlySalary" kind="money" />, num: true },
            { k: "effective", label: "Effective from", value: <Fld id="effectiveFrom" kind="date" /> },
          ]}
        />
        <p>
          {tx("p2")`The new salary is paid from the payslip for ${<MonthOf />} onwards. All other terms of your employment stay the same.`}
        </p>
        <TextP k="p3" d="Thank you for your work this year." />
        <LetterSign />
      </>
    );
  },
};

function MonthOf() {
  const { data } = useDoc();
  const value = data.fields.effectiveFrom;
  if (typeof value !== "string" || value.length < 7) return <>that month</>;
  const [y, m] = value.split("-");
  const names = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return <>{`${names[Number(m) - 1] ?? ""} ${y}`}</>;
}

export const warningLetter: DocumentLayout = {
  kind: "letter",
  to: true,
  Body: () => (
    <>
      <Dear />
      <p>{tx("p1")`This letter is a written warning about the matter below, in line with the HR policy of ${<Legal />}.`}</p>
      <Terms
        rows={[
          { k: "subject", label: "Subject", value: <Fld id="subject" /> },
          { k: "earlier", label: "Earlier notice", value: <Fld id="earlierNotice" />, field: "earlierNotice" },
          { k: "expect", label: "What we expect", value: <Fld id="expectation" /> },
        ]}
      />
      <FieldP id="facts" />
      <TextP k="p3" d="If this happens again, further action may follow under the HR policy, up to and including termination." />
      <TextP
        k="p4"
        d="Please sign the copy below to confirm you have received this letter. Signing does not mean you agree; you may reply in writing within 7 days."
      />
      <Acknowledged />
    </>
  ),
};

export const terminationLetter: DocumentLayout = {
  kind: "letter",
  to: true,
  Body: () => {
    const { data } = useDoc();
    return (
      <>
        <Dear />
        <p>{tx("p1")`We are writing to tell you that your employment as ${position} at ${<Legal />} ends with effect from ${<Fld id="lastWorkingDay" kind="date" />}.`}</p>
        <p>{tx("p2")`This decision follows ${<Fld id="reason" kind="longtext" />}`}</p>
        <Terms
          rows={[
            { k: "joining", label: "Joining date", value: <Fld id="joiningDate" kind="date" /> },
            { k: "last", label: "Last working day", value: <Fld id="lastWorkingDay" kind="date" /> },
            { k: "notice", label: "Notice", value: <Fld id="notice" /> },
            {
              k: "settlement",
              label: "Final settlement",
              value: hasValue(data.fields, "settlement") ? <Fld id="settlement" /> : <Txt k="settlement" d="Salary to the last working day and unused leave, within 30 days" />,
            },
            { k: "return", label: "Return by last working day", value: <Fld id="returnItems" />, field: "returnItems" },
          ]}
        />
        <TextP
          k="p3"
          d="You will receive a release letter and an experience certificate once the settlement is complete. If you wish to appeal, write to us within 7 days of this letter."
        />
        <Acknowledged />
      </>
    );
  },
};

export const recommendationLetter: DocumentLayout = {
  kind: "letter",
  Body: () => {
    const { data, letterhead } = useDoc();
    const left = hasValue(data.fields, "lastWorkingDay");
    return (
      <>
        <Concern />
        <p>
          {left
            ? tx("p1")`I am pleased to recommend ${<PersonName strong />}, who worked at ${<Legal />} as ${position} from ${<Fld id="joiningDate" kind="date" />} to ${<Fld id="lastWorkingDay" kind="date" />}.`
            : tx("p1b")`I am pleased to recommend ${<PersonName strong />}, who has worked at ${<Legal />} as ${position} since ${<Fld id="joiningDate" kind="date" />}.`}
        </p>
        <FieldP id="about" />
        <p>
          {tx("p3")`I recommend ${<FirstName />} without reservation for ${<Fld id="recommendedFor" />}. I am happy to answer questions about this recommendation at ${letterhead.email}.`}
        </p>
        <LetterSign />
      </>
    );
  },
};

export const officeOrder: DocumentLayout = {
  kind: "letter",
  Body: () => {
    const { data } = useDoc();
    const editing = useEditing();
    return (
      <>
        <p className="bbdoc-addressee">{tx("to")`To: ${<Fld id="addressedTo" />}`}</p>
        <Subject />
        <FieldP id="body" />
        {editing || hasValue(data.fields, "effectiveFrom") ? (
          <p>{tx("p2")`This order takes effect on ${<Fld id="effectiveFrom" kind="date" />} and stays in force until withdrawn.`}</p>
        ) : (
          <TextP k="p2b" d="This order takes effect on the date of issue and stays in force until withdrawn." />
        )}
        <LetterSign closing="By order," />
      </>
    );
  },
};

