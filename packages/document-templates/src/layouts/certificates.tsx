import { FieldP, FirstName, Legal, LetterSign, PersonName, SigLine, Terms, TextP } from "../blocks";
import { Fld, Txt, hasValue, tx, useDoc, useEditing } from "../edit";
import { firstName } from "../format";
import type { DocumentLayout } from "./types";

// Certificates: centred, underlined title, addressed to whom it may concern.

const position = <Fld id="position" />;

function Concern() {
  return (
    <p className="bbdoc-addressee">
      <Txt k="concern" d="To whom it may concern" />
    </p>
  );
}

export const experienceCertificate: DocumentLayout = {
  kind: "certificate",
  Body: () => (
    <>
      <Concern />
      <p>
        {tx("p1")`This is to certify that ${<PersonName strong />} worked at ${<Legal />} as ${position} from ${<Fld id="joiningDate" kind="date" />} to ${<Fld id="lastWorkingDay" kind="date" />}.`}
      </p>
      <FieldP id="responsibilities" />
      <p>{tx("p3")`During this time we found ${<FirstName />} sincere, capable and reliable. We wish them every success in the future.`}</p>
      <LetterSign />
    </>
  ),
};

export const salaryCertificate: DocumentLayout = {
  kind: "certificate",
  Body: () => {
    const { data } = useDoc();
    const editing = useEditing();
    return (
      <>
        <Concern />
        <p>{tx("p1")`This is to certify that ${<PersonName strong />} has worked at ${<Legal />} as ${position} since ${<Fld id="joiningDate" kind="date" />}.`}</p>
        <Terms
          rows={[
            { k: "salary", label: "Monthly gross salary", value: <Fld id="monthlySalary" kind="money" />, num: true },
            { k: "paid", label: "Paid", value: <Txt k="paid" d="Monthly, by bank transfer" /> },
          ]}
        />
        {editing || hasValue(data.fields, "purpose") ? (
          <p>{tx("p2")`This certificate is issued at ${<FirstName />}'s request for: ${<Fld id="purpose" />}.`}</p>
        ) : null}
        <TextP k="p3" d="It confirms the salary on the date of issue and is not a guarantee of future employment." />
        <LetterSign />
      </>
    );
  },
};

export const employmentCertificate: DocumentLayout = {
  kind: "certificate",
  Body: () => {
    const { data } = useDoc();
    const editing = useEditing();
    return (
      <>
        <Concern />
        <p>
          {tx("p1")`This is to certify that ${<PersonName strong />} is employed at ${<Legal />} as ${position}, and has been since ${<Fld id="joiningDate" kind="date" />}.`}
        </p>
        {editing || hasValue(data.fields, "purpose") ? (
          <p>{tx("p2")`This certificate is issued at ${<FirstName />}'s request for: ${<Fld id="purpose" />}.`}</p>
        ) : (
          <p>{tx("p2b")`This certificate is issued at ${<FirstName />}'s request.`}</p>
        )}
        <LetterSign />
      </>
    );
  },
};

export const internshipCertificate: DocumentLayout = {
  kind: "certificate",
  Body: () => (
    <>
      <Concern />
      <p>
        {tx("p1")`This is to certify that ${<PersonName strong />} completed an internship at ${<Legal />} as ${position} from ${<Fld id="internshipStart" kind="date" />} to ${<Fld id="internshipEnd" kind="date" />}.`}
      </p>
      <FieldP id="projectSummary" />
      <p>{tx("p3")`We thank ${<FirstName />} for their contribution and wish them well in their studies and career.`}</p>
      <LetterSign />
    </>
  ),
};

/** Lab only. Not tied to a person in Big Brain: participants are usually students. */
export const certificateOfParticipation: DocumentLayout = {
  kind: "certificate",
  Body: () => {
    const { data } = useDoc();
    const editing = useEditing();
    const f = data.fields;
    const show = (id: string) => editing || hasValue(f, id);
    const participant = typeof f.participantName === "string" ? f.participantName : "";
    const ranged = editing || hasValue(f, "endDate");
    return (
      <>
        <p>
          {tx("p1")`This is to certify that ${<strong><Fld id="participantName" /></strong>}${show("participantDetail") ? <>, <Fld id="participantDetail" />,</> : null} took part in ${<strong><Fld id="eventName" /></strong>}, held by ${<Legal />}${show("venue") ? <> at <Fld id="venue" /></> : null}, ${ranged ? <>from <Fld id="startDate" kind="date" /> to <Fld id="endDate" kind="date" /></> : <>on <Fld id="startDate" kind="date" /></>}.`}
        </p>
        <FieldP id="summary" />
        <p>{tx("p3")`We thank ${<Txt k="participantFirst" d={participant ? firstName(participant) : "the participant"} label="Participant first name" />} for taking part.`}</p>
        <SigLine
          signers={[
            { k: "lead", label: null, field: "leadName", title: "Workshop lead" },
            { k: "head", label: null, name: data.signatory?.name || "Authorised signatory", title: data.signatory?.title || "", signature: data.signatory?.signatureUrl },
          ]}
        />
      </>
    );
  },
};
