import { describe, expect, it } from "vitest";

import { docsEditorUrl, driveAccountOf, driveFileUrl } from "./answer-files";

describe("Drive links", () => {
  it("opens as the signed-in account when one is known", () => {
    expect(driveFileUrl("abc_123", "a.b@springboard.vn")).toBe(
      "https://drive.google.com/open?id=abc_123&authuser=a.b%40springboard.vn",
    );
    expect(docsEditorUrl("abc_123", "a.b@springboard.vn")).toBe(
      "https://docs.google.com/document/d/abc_123/edit?authuser=a.b%40springboard.vn",
    );
  });

  it("leaves the link bare without an account", () => {
    expect(driveFileUrl("abc_123")).toBe("https://drive.google.com/open?id=abc_123");
    expect(docsEditorUrl("abc_123", null)).toBe("https://docs.google.com/document/d/abc_123/edit");
  });
});

describe("driveAccountOf", () => {
  it("takes the email, then an email-shaped username", () => {
    expect(driveAccountOf({ email: "x@y.vn", username: "u@y.vn" })).toBe("x@y.vn");
    expect(driveAccountOf({ username: "u@y.vn" })).toBe("u@y.vn");
  });

  it("is null for a username that is not an email, or no user", () => {
    expect(driveAccountOf({ username: "student01" })).toBeNull();
    expect(driveAccountOf(null)).toBeNull();
  });
});
