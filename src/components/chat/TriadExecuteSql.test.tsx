import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TriadExecuteSql } from "./TriadExecuteSql";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) =>
      ({
        changesDatabaseSchema: "Changes database schema",
        destructiveDataChange: "Destructive data change",
      })[key] ?? key,
  }),
}));

describe("TriadExecuteSql", () => {
  it("shows a schema mutation indicator for DDL", () => {
    render(<TriadExecuteSql>CREATE TABLE users (id bigint);</TriadExecuteSql>);

    expect(screen.getByText("Changes database schema")).toBeTruthy();
  });

  it("extracts SQL text from string children mixed with React nodes", () => {
    render(
      <TriadExecuteSql>
        {"CREATE "}
        <span>ignored</span>
        {"TABLE users (id bigint);"}
      </TriadExecuteSql>,
    );

    expect(screen.getByText("Changes database schema")).toBeTruthy();
  });

  it("omits the schema mutation indicator for ordinary queries", () => {
    render(<TriadExecuteSql>SELECT * FROM users;</TriadExecuteSql>);

    expect(screen.queryByText("Changes database schema")).toBeNull();
  });

  it("shows a destructive data indicator for deletes", () => {
    render(<TriadExecuteSql>DELETE FROM users WHERE id = 1;</TriadExecuteSql>);

    expect(screen.getByText("Destructive data change")).toBeTruthy();
  });
});
