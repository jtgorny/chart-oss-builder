import { chooseDefaultChartVersion } from "@/lib/version-utils";
import { describe, expect, test } from "vitest";

describe("chooseDefaultChartVersion", () => {
  test("prefers highest stable version over newer prerelease versions", () => {
    const selected = chooseDefaultChartVersion(
      ["2.0.0-rc.1", "1.10.0", "1.9.8", "1.11.0-beta.1"],
      "2.0.0-rc.1"
    );

    expect(selected).toBe("1.10.0");
  });

  test("falls back to latest version when no stable version exists", () => {
    const selected = chooseDefaultChartVersion(
      ["2.0.0-alpha.1", "2.0.0-rc.1"],
      "2.0.0-rc.1"
    );

    expect(selected).toBe("2.0.0-rc.1");
  });

  test("falls back to first available version when latest is not present", () => {
    const selected = chooseDefaultChartVersion(["dev-build-3", "dev-build-2"], "unknown");
    expect(selected).toBe("dev-build-3");
  });
});
