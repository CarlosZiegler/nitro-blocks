type FamilyLink = { name: string; url: string };

// Used by content generation so the MDX contains only intrinsic elements.
export function changelogMetaMarkup({
  date,
  dateLabel,
  tagsLabel,
  tags,
  componentsLabel,
  familyLinks,
}: {
  date: string;
  dateLabel: string;
  tagsLabel: string;
  tags: string[];
  componentsLabel: string;
  familyLinks: FamilyLink[];
}) {
  const text = (value: string) => `{${JSON.stringify(value)}}`;
  const tagItems = tags.map((tag) => `<li className="changelog-tag">${text(tag)}</li>`);
  const familyItems = familyLinks.map(
    ({ name, url }) => `<li><a href="${url}">${text(name)}</a></li>`,
  );
  const meta =
    `<div className="changelog-meta"><time dateTime="${date}">${text(dateLabel)}</time>` +
    `<ul className="changelog-tags" role="list" aria-label=${text(tagsLabel)}>${tagItems.join("")}</ul></div>`;
  if (!familyItems.length) return meta;
  return (
    meta +
    `\n<ul className="changelog-families" role="list" aria-label=${text(componentsLabel)}>${familyItems.join("")}</ul>`
  );
}
