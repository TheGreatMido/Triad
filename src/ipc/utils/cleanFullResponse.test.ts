import { cleanFullResponse } from "@/ipc/utils/cleanFullResponse";
import { describe, it, expect } from "vitest";

describe("cleanFullResponse", () => {
  it("should replace < characters in triad-write attributes", () => {
    const input = `<triad-write path="src/file.tsx" description="Testing <a> tags.">content</triad-write>`;
    const expected = `<triad-write path="src/file.tsx" description="Testing ＜a＞ tags.">content</triad-write>`;

    const result = cleanFullResponse(input);
    expect(result).toBe(expected);
  });

  it("should replace < characters in multiple attributes", () => {
    const input = `<triad-write path="src/<component>.tsx" description="Testing <div> tags.">content</triad-write>`;
    const expected = `<triad-write path="src/＜component＞.tsx" description="Testing ＜div＞ tags.">content</triad-write>`;

    const result = cleanFullResponse(input);
    expect(result).toBe(expected);
  });

  it("should handle multiple nested HTML tags in a single attribute", () => {
    const input = `<triad-write path="src/file.tsx" description="Testing <div> and <span> and <a> tags.">content</triad-write>`;
    const expected = `<triad-write path="src/file.tsx" description="Testing ＜div＞ and ＜span＞ and ＜a＞ tags.">content</triad-write>`;

    const result = cleanFullResponse(input);
    expect(result).toBe(expected);
  });

  it("should handle complex example with mixed content", () => {
    const input = `
      BEFORE TAG
  <triad-write path="src/pages/locations/neighborhoods/louisville/Highlands.tsx" description="Updating Highlands neighborhood page to use <a> tags.">
import React from 'react';
</triad-write>
AFTER TAG
    `;

    const expected = `
      BEFORE TAG
  <triad-write path="src/pages/locations/neighborhoods/louisville/Highlands.tsx" description="Updating Highlands neighborhood page to use ＜a＞ tags.">
import React from 'react';
</triad-write>
AFTER TAG
    `;

    const result = cleanFullResponse(input);
    expect(result).toBe(expected);
  });

  it("should handle other triad tag types", () => {
    const input = `<triad-rename from="src/<old>.tsx" to="src/<new>.tsx"></triad-rename>`;
    const expected = `<triad-rename from="src/＜old＞.tsx" to="src/＜new＞.tsx"></triad-rename>`;

    const result = cleanFullResponse(input);
    expect(result).toBe(expected);
  });

  it("should handle triad-delete tags", () => {
    const input = `<triad-delete path="src/<component>.tsx"></triad-delete>`;
    const expected = `<triad-delete path="src/＜component＞.tsx"></triad-delete>`;

    const result = cleanFullResponse(input);
    expect(result).toBe(expected);
  });

  it("should not affect content outside triad tags", () => {
    const input = `Some text with <regular> HTML tags. <triad-write path="test.tsx" description="With <nested> tags.">content</triad-write> More <html> here.`;
    const expected = `Some text with <regular> HTML tags. <triad-write path="test.tsx" description="With ＜nested＞ tags.">content</triad-write> More <html> here.`;

    const result = cleanFullResponse(input);
    expect(result).toBe(expected);
  });

  it("should handle empty attributes", () => {
    const input = `<triad-write path="src/file.tsx">content</triad-write>`;
    const expected = `<triad-write path="src/file.tsx">content</triad-write>`;

    const result = cleanFullResponse(input);
    expect(result).toBe(expected);
  });

  it("should handle attributes without < characters", () => {
    const input = `<triad-write path="src/file.tsx" description="Normal description">content</triad-write>`;
    const expected = `<triad-write path="src/file.tsx" description="Normal description">content</triad-write>`;

    const result = cleanFullResponse(input);
    expect(result).toBe(expected);
  });
});
