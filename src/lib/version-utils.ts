type ParsedVersion = {
  raw: string;
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
};

function parseSemver(version: string): ParsedVersion | null {
  const cleaned = version.trim().replace(/^v/, "");
  const match = cleaned.match(
    /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/
  );
  if (!match) return null;
  return {
    raw: version,
    major: Number.parseInt(match[1], 10),
    minor: Number.parseInt(match[2], 10),
    patch: Number.parseInt(match[3], 10),
    prerelease: match[4] ?? null
  };
}

function compareParsedVersionsDesc(a: ParsedVersion, b: ParsedVersion): number {
  if (a.major !== b.major) return b.major - a.major;
  if (a.minor !== b.minor) return b.minor - a.minor;
  if (a.patch !== b.patch) return b.patch - a.patch;

  // Stable beats pre-release when core version is the same.
  if (!a.prerelease && b.prerelease) return -1;
  if (a.prerelease && !b.prerelease) return 1;
  return a.raw.localeCompare(b.raw);
}

export function chooseDefaultChartVersion(
  availableVersions: string[],
  latestVersion?: string
): string {
  if (availableVersions.length === 0) {
    return latestVersion ?? "";
  }

  const stableCandidates = availableVersions
    .map(parseSemver)
    .filter((parsed): parsed is ParsedVersion => Boolean(parsed && !parsed.prerelease));

  if (stableCandidates.length > 0) {
    stableCandidates.sort(compareParsedVersionsDesc);
    return stableCandidates[0].raw;
  }

  if (latestVersion && availableVersions.includes(latestVersion)) {
    return latestVersion;
  }

  return availableVersions[0];
}
