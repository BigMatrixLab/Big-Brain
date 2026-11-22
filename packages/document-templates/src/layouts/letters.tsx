import { date, firstName, formatMoney, text } from "../format";
import type { DocumentLayout } from "./types";

// Letters addressed to the person: offer, appointment and release.

function Dear({ name }: { name: string }) {
  return <p className="bbdoc-addressee">Dear {firstName(name)},</p>;
}

function Terms({ rows }: { rows: Array<[string, string, boolean?]> }) {
  const shown = rows.filter(([, value]) => value);
  return (
    <table className="bbdoc-terms">
      <tbody>
        {shown.map(([label, value, numeric]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td className={numeric ? "bbdoc-num" : undefined}>{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export const offerLetter: DocumentLayout = {
  signed: true,
  Body: ({ data, letterhead }) => {
    const f = data.fields;
    return (
      <>
        <Dear name={data.personName} />
        <p>
          We are pleased to offer you the position of {text(f.position)} at {letterhead.legalName}, starting on{" "}
          {date(f.startDate)}, on the terms below.
        </p>
        <Terms
          rows={[
            ["Position", text(f.position)],
            ["Start date", date(f.startDate)],
            ["Monthly gross salary", formatMoney(f.monthlySalary), true],
            ["Probation", text(f.probation)],
            ["Reports to", text(f.reportingTo)],
          ]}
        />
        <p>
          To accept, sign and return a copy of this letter by {date(f.offerValidUntil)}. The offer lapses after that date.
        </p>
        <p>We look forward to welcoming you to the team.</p>
      </>
    );
  },
};

export const appointmentLetter: DocumentLayout = {
  signed: true,
  Body: ({ data, letterhead }) => {
    const f = data.fields;
    return (
      <>
        <Dear name={data.personName} />
        <p>
          We are pleased to confirm your appointment as {text(f.position)} at {letterhead.legalName} with effect from{" "}
          {date(f.joiningDate)}.
        </p>
        <Terms
          rows={[
            ["Position", text(f.position)],
            ["Joining date", date(f.joiningDate)],
            ["Monthly gross salary", formatMoney(f.monthlySalary), true],
            ["Place of work", text(f.workLocation)],
            ["Probation ends", date(f.probationEnds)],
          ]}
        />
        <p>
          Your other terms of employment follow the company&apos;s HR policy, which you can read at any time in Big-Matrix Ops.
          Please sign and return a copy of this letter to confirm.
        </p>
      </>
    );
  },
};

export const releaseLetter: DocumentLayout = {
  signed: true,
  Body: ({ data, letterhead }) => {
    const f = data.fields;
    return (
      <>
        <Dear name={data.personName} />
        <p>
          Your resignation has been accepted. You are released from your duties as {text(f.position)} at{" "}
          {letterhead.legalName} with effect from {date(f.releaseDate)}.
        </p>
        <p>
          Our records show that you worked with us from {date(f.joiningDate)} to {date(f.releaseDate)}.
        </p>
        {text(f.note) && <p>{text(f.note)}</p>}
        <p>We thank you for your work and wish you success in what comes next.</p>
      </>
    );
  },
};
