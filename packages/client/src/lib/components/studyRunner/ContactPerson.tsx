import type { StudyContact } from "@annotinder/contracts";

/** The study's contact person, to write to: their name (if known) and address as a mail link. */
export function ContactPerson({ contact }: { contact: StudyContact }) {
  return (
    <>
      {contact.name ? `${contact.name}, ` : ""}
      <a href={`mailto:${contact.email}`}>{contact.email}</a>
    </>
  );
}
