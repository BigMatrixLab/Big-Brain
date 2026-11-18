import { date, firstName, formatMoney, text } from "../format";
import type { DocumentLayout, LayoutProps } from "./types";

// Certificates and the no-objection letter: addressed to whom it may concern.

function Concern() {
  return <p className="bbdoc-addressee">To whom it may concern</p>;
}

function Name({ data }: LayoutProps) {
  return <strong>{data.personName}</strong>;
}

export const experienceCertificate: DocumentLayout = {
  signed: true,
  Body: (props) => {
    const { data, letterhead } = props;
    const f = data.fields;
    return (
      <>
        <Concern />
        <p>
          This is to certify that <Name {...props} /> worked at {letterhead.legalName} as {text(f.position)} from{" "}
          {date(f.joiningDate)} to {date(f.lastWorkingDay)}.
        </p>
        {text(f.responsibilities) && <p>{text(f.responsibilities)}</p>}
        <p>
          During this time we found {firstName(data.personName)} sincere, capable and reliable. We wish them every success
          in the future.
        </p>
      </>
    );
  },
};

export const salaryCertificate: DocumentLayout = {
  signed: true,
  Body: (props) => {
    const { data, letterhead } = props;
    const f = data.fields;
    return (
      <>
        <Concern />
        <p>
          This is to certify that <Name {...props} /> has worked at {letterhead.legalName} as {text(f.position)} since{" "}
          {date(f.joiningDate)}.
        </p>
        <table className="bbdoc-terms">
          <tbody>
            <tr>
              <th scope="row">Monthly gross salary</th>
              <td className="bbdoc-num">{formatMoney(f.monthlySalary)}</td>
            </tr>
            <tr>
              <th scope="row">Paid</th>
              <td>Monthly, by bank transfer</td>
            </tr>
          </tbody>
        </table>
        {text(f.purpose) && <p>This certificate is issued at {firstName(data.personName)}&apos;s request for: {text(f.purpose)}.</p>}
        <p>It confirms the salary on the date of issue and is not a guarantee of future employment.</p>
      </>
    );
  },
};

export const employmentCertificate: DocumentLayout = {
  signed: true,
  Body: (props) => {
    const { data, letterhead } = props;
    const f = data.fields;
    return (
      <>
        <Concern />
        <p>
          This is to certify that <Name {...props} /> is employed at {letterhead.legalName} as {text(f.position)}, and has
          been since {date(f.joiningDate)}.
        </p>
        <p>
          This certificate is issued at {firstName(data.personName)}&apos;s request
          {text(f.purpose) ? ` for: ${text(f.purpose)}` : ""}.
        </p>
      </>
    );
  },
};

export const internshipCertificate: DocumentLayout = {
  signed: true,
  Body: (props) => {
    const { data, letterhead } = props;
    const f = data.fields;
    return (
      <>
        <Concern />
        <p>
          This is to certify that <Name {...props} /> completed an internship at {letterhead.legalName} as{" "}
          {text(f.position)} from {date(f.internshipStart)} to {date(f.internshipEnd)}.
        </p>
        {text(f.projectSummary) && <p>{text(f.projectSummary)}</p>}
        <p>We thank {firstName(data.personName)} for their contribution and wish them well in their studies and career.</p>
      </>
    );
  },
};

export const noObjectionLetter: DocumentLayout = {
  signed: true,
  Body: (props) => {
    const { data, letterhead } = props;
    const f = data.fields;
    const from = date(f.fromDate);
    const to = date(f.toDate);
    return (
      <>
        <Concern />
        <p>
          {letterhead.legalName} has no objection to <Name {...props} />, {text(f.position)}, for the following purpose:
        </p>
        <p>{text(f.purpose)}</p>
        {from && to && (
          <p>
            This applies from {from} to {to}.
          </p>
        )}
        <p>This letter does not change the terms of {firstName(data.personName)}&apos;s employment.</p>
      </>
    );
  },
};
