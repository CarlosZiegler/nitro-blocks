import {
  Children,
  cloneElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
  type TableHTMLAttributes,
} from "react";
import { useLocale } from "../lib/locale";

type Cell = ReactElement<{
  children?: ReactNode;
  role?: string;
  scope?: string;
  "data-label"?: string;
}>;

function elements(children: ReactNode): Cell[] {
  return Children.toArray(children).filter(isValidElement) as Cell[];
}

function text(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (isValidElement<{ children?: ReactNode }>(node)) return text(node.props.children);
  return Array.isArray(node) ? node.map(text).join("") : "";
}

export function ReferenceTable({ children, ...props }: TableHTMLAttributes<HTMLTableElement>) {
  const { path } = useLocale();
  const groups = elements(children);
  const header = elements(groups[0]?.props.children)[0];
  const labels = elements(header?.props.children).map((cell) => text(cell.props.children));
  const isCoverage = path.endsWith("/coverage/");
  const stacked = labels.length >= 3 && !isCoverage;

  function renderRow(row: Cell, isHeader: boolean) {
    const cells = elements(row.props.children);
    const annotated = cells.map((cell, index) => {
      if (isHeader) return cloneElement(cell, { role: "columnheader", scope: "col" });
      if (index === 0)
        return (
          <th key={cell.key} role="rowheader" scope="row">
            {cell.props.children}
          </th>
        );

      return cloneElement(
        cell,
        { role: "cell", "data-label": labels[index] },
        <span>{cell.props.children}</span>,
      );
    });
    return cloneElement(row, { role: "row" }, annotated);
  }

  return (
    <table {...props} className={stacked ? "reference-fields" : "reference-table"} role="table">
      {groups.map((group, i) =>
        cloneElement(
          group,
          { role: "rowgroup" },
          elements(group.props.children).map((row) => renderRow(row, i === 0)),
        ),
      )}
    </table>
  );
}
