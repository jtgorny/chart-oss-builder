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

function compareVersionsDesc(left: string, right: string): number {
  const parsedLeft = parseSemver(left);
  const parsedRight = parseSemver(right);

  if (parsedLeft && parsedRight) {
    return compareParsedVersionsDesc(parsedLeft, parsedRight);
  }

  if (parsedLeft) return -1;
  if (parsedRight) return 1;
  return right.localeCompare(left);
}

export function sortChartVersions(availableVersions: string[]): string[] {
  return [...availableVersions].sort(compareVersionsDesc);
}

export function chooseDefaultChartVersion(
  availableVersions: string[],
  latestVersion?: string
): string {
  if (availableVersions.length === 0) {
    return latestVersion ?? "";
  }

  if (latestVersion && availableVersions.includes(latestVersion)) {
    return latestVersion;
  }

  const sortedVersions = sortChartVersions(availableVersions);
  return sortedVersions[0] ?? availableVersions[0];
}
