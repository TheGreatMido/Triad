import { expect, it } from "vitest";
import { claudeTextFilter } from "./text";
it("never turns split model text into host action cards", () => {
  const filter = claudeTextFilter();
  const output =
    filter("Example: <tri") +
    filter('ad-write path="a">x</triad-') +
    filter("write>", true);
  expect(output).toBe('Example: &lt;triad-write path="a">x&lt;/triad-write>');
});
it("preserves ordinary source markup and only permits security findings in review mode", () => {
  expect(claudeTextFilter()("<div>source</div>", true)).toBe(
    "<div>source</div>",
  );
  const input =
    '<triad-security-finding title="x">finding</triad-security-finding>';
  expect(claudeTextFilter(true)(input, true)).toBe(input);
  expect(claudeTextFilter()(input, true)).not.toContain(
    "<triad-security-finding",
  );
});
